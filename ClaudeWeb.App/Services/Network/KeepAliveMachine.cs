namespace ClaudeWeb.Services.Network;

/// <summary>The loop's phase as the dashboard and the fleet see it.</summary>
public enum KeepAlivePhase
{
    /// <summary>Switched off in the settings (the default everywhere).</summary>
    Disabled,
    /// <summary>This box cannot do Wi-Fi (no WLAN service / no wireless interface).</summary>
    Unsupported,
    /// <summary>On the required network (and reachable, when that is checked).</summary>
    Ok,
    /// <summary>Off the required network; reconnects are being tried with backoff.</summary>
    Reconnecting,
    /// <summary>Every strategy failed for now; still retrying at the maximum backoff.</summary>
    Down,
}

/// <summary>What the loop should do after a step.</summary>
public enum KeepAliveAction
{
    None,
    /// <summary><c>netsh wlan connect name=&lt;profile&gt;</c>.</summary>
    Reconnect,
    /// <summary>Toggle the adapter off and on (elevated harness only).</summary>
    ResetAdapter,
}

/// <summary>One observation the loop feeds the machine: the WLAN reading and, when the
/// reachability check is on, whether the target answered (null = not checked).</summary>
public sealed record KeepAliveObservation(WlanStatus Wlan, bool? Reachable);

/// <summary>
/// The keep-alive's memory between ticks (openspec wifi-keepalive). Immutable; <see cref="KeepAliveMachine.Step"/>
/// returns the next one. Times are unix ms. <see cref="DropTimes"/> keeps the last day of
/// drop timestamps for the "drops over 24 h" count.
/// </summary>
public sealed record KeepAliveState(
    KeepAlivePhase Phase,
    string? CurrentSsid,
    long? ConnectedSince,
    long? LastDropAt,
    long? LastAttemptAt,
    string? LastAttemptResult,
    int ConsecutiveFailures,
    int BackoffSeconds,
    long? NextAttemptAt,
    IReadOnlyList<long> DropTimes,
    int ResetsDone)
{
    public static KeepAliveState Initial => new(KeepAlivePhase.Disabled, null, null, null, null, null, 0, 0, null, Array.Empty<long>(), 0);

    public int DropsLast24h(long now) => DropTimes.Count(t => now - t <= 24 * 3600_000L);
}

/// <summary>
/// The decision table, pure (openspec wifi-keepalive): given the previous state, the
/// settings, one observation and the clock, what the loop does next. The service around it
/// runs netsh and feeds the result back through <see cref="AfterAttempt"/>. Never hot: a
/// failed attempt sets <c>NextAttemptAt</c> with exponential backoff (min → doubling → max),
/// and a tick before that time does nothing but observe.
/// </summary>
public static class KeepAliveMachine
{
    /// <summary>One tick: observe, decide. <paramref name="force"/> is the Operator's
    /// "reconnect now": it ignores the backoff wait.</summary>
    public static (KeepAliveState State, KeepAliveAction Action) Step(KeepAliveState s, KeepAliveSettings.Values cfg, KeepAliveObservation o, long now, bool force = false)
    {
        var drops = s.DropTimes.Where(t => now - t <= 24 * 3600_000L).ToList();
        if (!cfg.Enabled)
            return (s with { Phase = KeepAlivePhase.Disabled, CurrentSsid = o.Wlan.Ssid, NextAttemptAt = null, DropTimes = drops }, KeepAliveAction.None);

        var w = o.Wlan;
        if (w.State is WlanState.Unsupported or WlanState.NoInterface)
            return (s with { Phase = KeepAlivePhase.Unsupported, CurrentSsid = null, NextAttemptAt = null, DropTimes = drops, LastAttemptResult = w.Detail ?? (w.State == WlanState.NoInterface ? "no wireless interface" : "netsh wlan is not available on this machine") }, KeepAliveAction.None);

        var onNetwork = w.State == WlanState.Connected && string.Equals(w.Ssid, cfg.Ssid, StringComparison.OrdinalIgnoreCase);
        var healthy = onNetwork && (o.Reachable ?? true);

        if (healthy)
        {
            var since = s.Phase == KeepAlivePhase.Ok && s.ConnectedSince is not null ? s.ConnectedSince : now;
            var result = s.Phase is KeepAlivePhase.Reconnecting or KeepAlivePhase.Down ? "reconnected" : s.LastAttemptResult;
            return (s with { Phase = KeepAlivePhase.Ok, CurrentSsid = w.Ssid, ConnectedSince = since, ConsecutiveFailures = 0, BackoffSeconds = 0, NextAttemptAt = null, DropTimes = drops, LastAttemptResult = result }, KeepAliveAction.None);
        }

        // Not healthy. A fresh drop is recorded once, when we leave Ok (or start unhealthy).
        var wasFine = s.Phase is KeepAlivePhase.Ok or KeepAlivePhase.Disabled or KeepAlivePhase.Unsupported;
        if (wasFine) drops.Add(now);
        var next = s with
        {
            Phase = s.Phase == KeepAlivePhase.Down ? KeepAlivePhase.Down : KeepAlivePhase.Reconnecting,
            CurrentSsid = w.State == WlanState.Connected ? w.Ssid : null,
            ConnectedSince = null,
            LastDropAt = wasFine ? now : s.LastDropAt,
            DropTimes = drops,
        };

        // Respect the backoff unless forced.
        if (!force && next.NextAttemptAt is long at && now < at)
            return (next, KeepAliveAction.None);

        // Adapter reset after N consecutive failed reconnects, once per streak of N.
        if (cfg.AdapterResetEnabled && next.ConsecutiveFailures > 0 && next.ConsecutiveFailures % cfg.ResetAfterFailures == 0 && next.ResetsDone < next.ConsecutiveFailures / cfg.ResetAfterFailures)
            return (next with { LastAttemptAt = now }, KeepAliveAction.ResetAdapter);

        return (next with { LastAttemptAt = now }, KeepAliveAction.Reconnect);
    }

    /// <summary>Record what an action did. A success does not flip the phase by itself — the
    /// next observation does (the network needs a moment); a failure schedules the next try
    /// with doubled backoff and, past the max, marks the loop Down.</summary>
    public static KeepAliveState AfterAttempt(KeepAliveState s, KeepAliveSettings.Values cfg, KeepAliveAction action, bool ok, string detail, long now)
    {
        var label = action == KeepAliveAction.ResetAdapter ? "adapter reset" : "reconnect";
        if (ok)
        {
            // Wait one short backoff before judging, so a connect in flight is not counted as a failure.
            var settle = cfg.MinBackoffSeconds;
            return s with
            {
                LastAttemptResult = $"{label}: issued — {detail}".TrimEnd(' ', '—'),
                NextAttemptAt = now + settle * 1000L,
                ResetsDone = action == KeepAliveAction.ResetAdapter ? s.ResetsDone + 1 : s.ResetsDone,
            };
        }
        var failures = s.ConsecutiveFailures + 1;
        var backoff = s.BackoffSeconds <= 0 ? cfg.MinBackoffSeconds : Math.Min(cfg.MaxBackoffSeconds, s.BackoffSeconds * 2);
        var down = backoff >= cfg.MaxBackoffSeconds && failures >= 2;
        return s with
        {
            Phase = down ? KeepAlivePhase.Down : KeepAlivePhase.Reconnecting,
            LastAttemptResult = $"{label} failed: {detail}",
            ConsecutiveFailures = failures,
            BackoffSeconds = backoff,
            NextAttemptAt = now + backoff * 1000L,
            ResetsDone = action == KeepAliveAction.ResetAdapter ? s.ResetsDone + 1 : s.ResetsDone,
        };
    }

    /// <summary>Count a failed reconnect that the next observation revealed (the connect
    /// command returned ok but the network did not come back): same backoff rule.</summary>
    public static KeepAliveState StillDownAfterAttempt(KeepAliveState s, KeepAliveSettings.Values cfg, long now) =>
        AfterAttempt(s, cfg, KeepAliveAction.Reconnect, false, "network did not come back", now);
}
