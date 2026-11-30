using ClaudeWeb.Services.Events;
using ClaudeWeb.Services.Logging;
using Microsoft.Extensions.Hosting;

namespace ClaudeWeb.Services.Network;

/// <summary>
/// The Wi-Fi keep-alive loop (openspec wifi-keepalive): every interval, read the wireless
/// interface; off the required network (or on it with nothing answering, when that check is
/// on), reconnect through the saved profile, wait, judge again, back off, and after N failed
/// tries toggle the adapter when the Operator allowed it and the harness is elevated. Pure
/// decisions in <see cref="KeepAliveMachine"/>; this class is the clock, the hands and the log.
/// Off by default on every machine. Never hot: a failed try waits its backoff before the next.
/// </summary>
public sealed class WifiKeepAliveService : BackgroundService
{
    public const string EventType = "network.wifi";

    private readonly KeepAliveSettings _settings;
    private readonly KeepAliveJournal _journal;
    private readonly IWlanOps _ops;
    private readonly HarnessEventFeed? _feed;
    private readonly Logger _logger;
    private readonly Func<long> _now;
    private readonly SemaphoreSlim _wake = new(0, int.MaxValue);
    private readonly SemaphoreSlim _tickGate = new(1, 1);
    private readonly object _gate = new();
    private KeepAliveState _state = KeepAliveState.Initial;
    private WlanStatus? _lastWlan;
    private string? _lastReach;
    private bool _pendingJudgement;   // a connect was issued; the next unhealthy reading counts as its failure
    private volatile bool _forceNext;
    private long _lastTickAt;

    /// <summary>The one instance, for the peer describe (the same static-read trick as
    /// <c>FleetProxyService.Current</c>: no new dependency on the arch).</summary>
    public static WifiKeepAliveService? Instance { get; private set; }

    public WifiKeepAliveService(KeepAliveSettings settings, KeepAliveJournal journal, IWlanOps ops, Logger logger, HarnessEventFeed? feed = null, Func<long>? now = null)
    {
        _settings = settings;
        _journal = journal;
        _ops = ops;
        _logger = logger;
        _feed = feed;
        _now = now ?? (() => DateTimeOffset.UtcNow.ToUnixTimeMilliseconds());
        Instance = this;
    }

    public KeepAliveSettings Settings => _settings;
    public KeepAliveJournal Journal => _journal;
    public KeepAliveState State { get { lock (_gate) return _state; } }
    public bool Elevated => _ops.Elevated;

    /// <summary>Replace the settings (the Settings card's save); logged; the loop re-reads them
    /// on its next tick, which this wakes.</summary>
    public KeepAliveSettings.Values Save(KeepAliveSettings.Values v)
    {
        var before = _settings.Current;
        var after = _settings.Replace(v);
        var what = before.Enabled != after.Enabled ? (after.Enabled ? $"enabled for \"{after.Ssid}\"" : "disabled") : $"settings saved (ssid \"{after.Ssid}\", every {after.IntervalSeconds} s)";
        _journal.Add("settings", what, _now());
        _logger.Info($"[WIFI] {what}");
        if (!after.Enabled) lock (_gate) { _state = _state with { Phase = KeepAlivePhase.Disabled, NextAttemptAt = null }; }
        _wake.Release();
        return after;
    }

    /// <summary>The Operator's "reconnect now": the next tick ignores the backoff, and runs now.</summary>
    public void ReconnectNow()
    {
        _forceNext = true;
        _journal.Add("operator", "reconnect now requested", _now());
        _wake.Release();
    }

    /// <summary>The Operator's "check now": one tick, now.</summary>
    public void CheckNow() => _wake.Release();

    protected override async Task ExecuteAsync(CancellationToken ct)
    {
        await Task.Yield();   // never hold Kestrel off the network with a first pass
        try { await Task.Delay(TimeSpan.FromSeconds(5), ct); } catch (OperationCanceledException) { return; }
        while (!ct.IsCancellationRequested)
        {
            try { await TickAsync(ct); }
            catch (OperationCanceledException) { break; }
            catch (Exception ex) { _logger.Error($"[WIFI] tick failed: {ex.Message}"); }
            var wait = NextDelay();
            try { await _wake.WaitAsync(wait, ct); } catch (OperationCanceledException) { break; }
            // Drain extra wakes so a burst of saves is one tick.
            while (_wake.CurrentCount > 0) _wake.Wait(0);
        }
    }

    /// <summary>How long to sleep: disabled → a lazy 15 s (a save wakes us anyway); a retry
    /// pending → until it is due (capped by the interval); else the interval.</summary>
    private TimeSpan NextDelay()
    {
        var cfg = _settings.Current;
        if (!cfg.Enabled) return TimeSpan.FromSeconds(15);
        var s = State;
        var interval = TimeSpan.FromSeconds(cfg.IntervalSeconds);
        if (s.NextAttemptAt is long at)
        {
            var until = TimeSpan.FromMilliseconds(Math.Max(1000, at - _now()));
            return until < interval ? until : interval;
        }
        return interval;
    }

    /// <summary>One pass. Public for the controller's "check / reconnect now" and for tests.</summary>
    public async Task TickAsync(CancellationToken ct = default)
    {
        if (!await _tickGate.WaitAsync(0, ct)) return;   // a tick is already running
        try
        {
            var now = _now();
            _lastTickAt = now;
            var cfg = _settings.Current;
            var force = _forceNext;
            _forceNext = false;
            KeepAliveState before;
            lock (_gate) before = _state;

            if (!cfg.Enabled)
            {
                var (off, _) = KeepAliveMachine.Step(before, cfg, new KeepAliveObservation(WlanStatus.Unsupported("disabled"), null), now);
                lock (_gate) _state = off with { LastAttemptResult = before.LastAttemptResult };
                _pendingJudgement = false;
                return;
            }

            var (code, output) = await _ops.ShowInterfacesAsync(ct);
            var wlan = WlanStatus.Parse(output, code);
            bool? reach = null;
            _lastReach = null;
            if (cfg.ReachabilityEnabled && wlan.State == WlanState.Connected && string.Equals(wlan.Ssid, cfg.Ssid, StringComparison.OrdinalIgnoreCase))
            {
                var (ok, detail) = await _ops.ReachableAsync(cfg.ReachabilityTarget, cfg.ReachabilityTimeoutMs, ct);
                reach = ok;
                _lastReach = detail;
            }
            lock (_gate) _lastWlan = wlan;

            var (next, action) = KeepAliveMachine.Step(before, cfg, new KeepAliveObservation(wlan, reach), now, force);

            // A connect we issued did not bring the network back: that is its failure (backoff).
            if (_pendingJudgement && next.Phase is KeepAlivePhase.Reconnecting or KeepAlivePhase.Down && action != KeepAliveAction.None && !force)
            {
                _pendingJudgement = false;
                next = KeepAliveMachine.StillDownAfterAttempt(next, cfg, now);
                lock (_gate) _state = next;
                Note("reconnect", $"still off \"{cfg.Ssid}\" after the reconnect — next try in {next.BackoffSeconds} s" + (next.Phase == KeepAlivePhase.Down ? " (down)" : ""), now, before.Phase, next.Phase);
                return;
            }
            if (next.Phase == KeepAlivePhase.Ok) _pendingJudgement = false;

            lock (_gate) _state = next;
            Transition(before, next, wlan, reach, now);

            switch (action)
            {
                case KeepAliveAction.Reconnect:
                {
                    var profile = cfg.EffectiveProfile;
                    var (ok, detail) = await _ops.ConnectAsync(profile, ct);
                    var after = KeepAliveMachine.AfterAttempt(next, cfg, action, ok, detail, _now());
                    lock (_gate) _state = after;
                    _pendingJudgement = ok;
                    Note("reconnect", ok ? $"netsh wlan connect name={profile}: {detail}" : $"netsh wlan connect name={profile} failed: {detail} — next try in {after.BackoffSeconds} s", now, next.Phase, after.Phase);
                    break;
                }
                case KeepAliveAction.ResetAdapter:
                {
                    var adapter = string.IsNullOrWhiteSpace(cfg.AdapterName) ? (wlan.InterfaceName ?? "") : cfg.AdapterName;
                    (bool ok, string detail) r = _ops.Elevated
                        ? await _ops.ResetAdapterAsync(adapter, ct)
                        : (false, "adapter reset needs an elevated harness (run as administrator); skipped");
                    var after = KeepAliveMachine.AfterAttempt(next, cfg, action, r.ok, r.detail, _now());
                    lock (_gate) _state = after;
                    _pendingJudgement = r.ok;
                    Note("adapter", r.ok ? r.detail : $"{r.detail} — next try in {after.BackoffSeconds} s", now, next.Phase, after.Phase);
                    break;
                }
            }
        }
        finally { _tickGate.Release(); }
    }

    private void Transition(KeepAliveState before, KeepAliveState next, WlanStatus wlan, bool? reach, long now)
    {
        if (before.Phase == next.Phase) return;
        var cfg = _settings.Current;
        switch (next.Phase)
        {
            case KeepAlivePhase.Ok:
                Note("connected", before.Phase is KeepAlivePhase.Reconnecting or KeepAlivePhase.Down ? $"back on \"{wlan.Ssid}\"" : $"on \"{wlan.Ssid}\"" + (wlan.SignalPercent is int s ? $" ({s}% signal)" : ""), now, before.Phase, next.Phase);
                break;
            case KeepAlivePhase.Reconnecting:
                Note("drop", wlan.State == WlanState.Connected
                    ? (reach == false ? $"on \"{wlan.Ssid}\" but nothing answers ({_lastReach})" : $"on \"{wlan.Ssid}\", not \"{cfg.Ssid}\"")
                    : $"disconnected ({wlan.Detail ?? "no SSID"})", now, before.Phase, next.Phase);
                break;
            case KeepAlivePhase.Unsupported:
                Note("unsupported", next.LastAttemptResult ?? "no Wi-Fi on this machine", now, before.Phase, next.Phase);
                break;
            case KeepAlivePhase.Down:
                Note("down", "every reconnect failed; still retrying at the maximum backoff", now, before.Phase, next.Phase);
                break;
        }
    }

    private void Note(string kind, string text, long now, KeepAlivePhase from, KeepAlivePhase to)
    {
        _journal.Add(kind, text, now);
        _logger.Info($"[WIFI] {kind}: {text}");
        _feed?.Publish(EventType, source: new { machine = Environment.MachineName }, data: new { kind, text, from = from.ToString().ToLowerInvariant(), to = to.ToString().ToLowerInvariant() });
    }

    /// <summary>The fleet word: ok | reconnecting | down | disabled | unsupported.</summary>
    public static string Word(KeepAlivePhase p) => p.ToString().ToLowerInvariant();

    /// <summary>What the Settings card and the API show.</summary>
    public object View()
    {
        KeepAliveState s; WlanStatus? w;
        lock (_gate) { s = _state; w = _lastWlan; }
        var now = _now();
        var cfg = _settings.Current;
        return new
        {
            phase = Word(s.Phase),
            enabled = cfg.Enabled,
            requiredSsid = cfg.Ssid,
            currentSsid = w?.Ssid,
            interfaceName = w?.InterfaceName,
            signal = w?.SignalPercent,
            wlanState = w?.State.ToString().ToLowerInvariant(),
            connectedSince = s.ConnectedSince,
            lastDropAt = s.LastDropAt,
            lastAttemptAt = s.LastAttemptAt,
            lastAttemptResult = s.LastAttemptResult,
            dropsLast24h = s.DropsLast24h(now),
            consecutiveFailures = s.ConsecutiveFailures,
            backoffSeconds = s.BackoffSeconds,
            nextAttemptAt = s.NextAttemptAt,
            reachability = _lastReach,
            lastTickAt = _lastTickAt == 0 ? (long?)null : _lastTickAt,
            elevated = _ops.Elevated,
        };
    }

    /// <summary>The compact record a peer describe carries (openspec wifi-keepalive), so the hub's
    /// Status tab and the arch's <c>list_machines</c> can say "wifi: ok | reconnecting | down".</summary>
    public Arch.FleetClient.PeerWifi Describe()
    {
        KeepAliveState s; WlanStatus? w;
        lock (_gate) { s = _state; w = _lastWlan; }
        var cfg = _settings.Current;
        return new Arch.FleetClient.PeerWifi(Word(s.Phase), cfg.Enabled, w?.Ssid, cfg.Enabled ? cfg.Ssid : null,
            s.ConnectedSince, s.LastDropAt, s.DropsLast24h(_now()), s.LastAttemptResult);
    }
}
