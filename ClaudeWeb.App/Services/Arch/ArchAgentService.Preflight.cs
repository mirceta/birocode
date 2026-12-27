using System.Collections.Concurrent;
using System.Diagnostics;
using ClaudeWeb.Services.Events;

namespace ClaudeWeb.Services.Arch;

/// <summary>
/// The preflight of the Agent to agent tab (openspec a2a-preflight), the harness-bound half:
/// probe every peer along the way a brief travels and say per machine whether the tunnel is
/// open; and the ping — one real one-line task to an agent, local or on a peer, watched until
/// its reply is read back, so "open" is proven by a round trip and not only by probes.
/// </summary>
public partial class ArchAgentService
{
    public const string PreflightPingPrefix = "[preflight ping from ";

    /// <summary>One row per machine with its checks. <paramref name="refresh"/> dials every peer now
    /// (bounded by the HTTP timeout each); otherwise the cached describe is read and only the pull
    /// and push probes go out.</summary>
    public object PreflightView(bool refresh = true)
    {
        var now = Now();
        var managedLocal = ManagedRepoIds().ToHashSet(StringComparer.Ordinal);
        var local = AgentSnapshotOrCompute().Local;
        var selfChecks = new List<FleetPreflight.Check>
        {
            new(FleetPreflight.CheckGateOpen, _gate.Enabled, _gate.Enabled ? "the autopilot gate is open: this hub may start turns" : "the autopilot gate is closed: no brief leaves this hub"),
            new(FleetPreflight.CheckAcceptsSends, AcceptFleetSends, AcceptFleetSends ? "other hubs may send to agents here" : "other hubs may not send to agents here (Arch tab → accept fleet sends)"),
            new(FleetPreflight.CheckScope, managedLocal.Count > 0, $"{managedLocal.Count} local agent(s) in this hub's scope, {local.Count(a => a.TabId is not null)} docked"),
        };
        var (selfVerdict, selfWhy) = FleetPreflight.Verdict(selfChecks);
        var rows = new List<object>
        {
            new { machine = SelfLabel, sourceId = CollectorService.SelfId, self = true, address = (string?)null, verdict = selfVerdict, why = selfWhy, checks = selfChecks,
                  agents = local.Where(a => managedLocal.Contains(a.RepoId)).Select(a => new { repoId = a.RepoId, handle = a.Label(SelfLabel), availability = a.Availability }).ToList(), version = BuildVersion },
        };
        var fleetKeys = ManagedFleet().Select(k => ArchStateStore.ParseFleetKey(k)).Where(k => k is not null).Select(k => k!.Value).ToList();
        foreach (var src in _collector.ListSources().Where(s => s.Kind == "remote"))
        {
            var checks = new List<FleetPreflight.Check>();
            var sw = Stopwatch.StartNew();
            var snap = refresh ? _fleet.Refresh(src.Id) : _fleet.Snapshot(src.Id, 60_000, refresh: false);
            var dialMs = sw.ElapsedMilliseconds;
            var answers = snap.Status == FleetClient.StatusOk;
            var alive = answers || snap.Status is FleetClient.StatusUnauthorized or FleetClient.StatusNoPeerApi;
            checks.Add(new(FleetPreflight.CheckAnswers, alive, alive ? $"answers at {src.Address}" : $"{snap.Status}: {snap.Detail}", dialMs));
            checks.Add(new(FleetPreflight.CheckCredential, alive ? snap.Status != FleetClient.StatusUnauthorized : null,
                snap.Status == FleetClient.StatusUnauthorized ? snap.Detail : alive ? "credential accepted" : null));
            var info = snap.Info;
            checks.Add(new(FleetPreflight.CheckProtocol, answers ? info is not null && info.Protocol == FleetClient.Protocol : null,
                snap.Status == FleetClient.StatusNoPeerApi ? snap.Detail : info is null ? null : info.Protocol == FleetClient.Protocol ? $"peer protocol {info.Protocol}" : $"peer protocol {info.Protocol}, ours {FleetClient.Protocol}"));
            var sameBuild = info?.Version is { } v && v == BuildVersion;
            checks.Add(new(FleetPreflight.CheckBuild, answers ? sameBuild : null, info is null ? null : sameBuild ? $"same build ({ShortBuild(info.Version!)})" : $"peer build {ShortBuild(info.Version ?? "?")}, ours {ShortBuild(BuildVersion)} — older ends lack newer fields"));
            checks.Add(new(FleetPreflight.CheckAcceptsSends, answers ? info!.AcceptsSends : null, info is null ? null : info.AcceptsSends ? "the peer accepts fleet sends" : "the peer does not accept fleet sends (its Operator must opt in on its Arch tab)"));
            checks.Add(new(FleetPreflight.CheckSendsAllowed, src.AllowSends, src.AllowSends ? "this hub may send to it (Operator consent on the Fleet tab)" : "this hub may not send to it yet (allow sends on the Fleet tab)"));
            checks.Add(new(FleetPreflight.CheckGateOpen, answers ? info!.GateOpen : null, info is null ? null : info.GateOpen ? "its autopilot gate is open" : "its autopilot gate is closed: it will not start a turn"));
            var inScope = fleetKeys.Where(k => k.SourceId == src.Id).Select(k => k.RepoId).ToList();
            var there = info?.Repos ?? new List<FleetClient.PeerRepo>();
            var scoped = inScope.Where(id => there.Any(r => r.RepoId == id)).ToList();
            var managedThere = there.Count(r => r.Managed == true);
            checks.Add(new(FleetPreflight.CheckScope, answers ? scoped.Count > 0 : inScope.Count > 0 ? null : false,
                $"{scoped.Count} of its agent(s) in this hub's scope" + (answers ? $"; {managedThere} managed by its own arch; {there.Count} repo(s) registered there" : inScope.Count > 0 ? $" ({inScope.Count} key(s) kept, unverified while it is dark)" : "")));
            // The two legs of a request's own route, dialled for real: pull its rows, push a dry-run decision.
            if (answers)
            {
                sw.Restart(); var pull = _fleet.AgentRequests(src.Id);
                checks.Add(new(FleetPreflight.CheckPull, pull.Ok, pull.Ok ? $"its requests can be pulled ({ArchAgentService.ParsePulled(pull.Data).Count} row(s))" : $"{pull.Status}: {pull.Detail}", sw.ElapsedMilliseconds));
                sw.Restart(); var push = _fleet.AgentRequestDecision(src.Id, "preflight-" + Guid.NewGuid().ToString("N")[..8], Services.Agents.AgentRequestStore.Dismissed, SelfLabel, now);
                checks.Add(FleetPreflight.PushCheck(push.Ok, push.Status, push.Detail, sw.ElapsedMilliseconds));
            }
            else
            {
                checks.Add(new(FleetPreflight.CheckPull, null));
                checks.Add(new(FleetPreflight.CheckPush, null));
            }
            var (verdict, why) = FleetPreflight.Verdict(checks);
            rows.Add(new
            {
                machine = src.Label, sourceId = src.Id, self = false, address = src.Address, verdict, why, checks,
                version = info?.Version, probedAt = snap.At,
                agents = there.Where(r => scoped.Contains(r.RepoId)).Select(r => new { repoId = r.RepoId, handle = Handles.AgentLabel(src.Label, r.Handle ?? Handles.Slug(r.Name)), availability = r.Availability ?? "unknown" }).ToList(),
            });
        }
        return new { hub = SelfLabel, at = now, refreshed = refresh, rows, pings = _pings.Values.OrderByDescending(p => p.StartedAt).Take(20).Select(PingView).ToList() };
    }

    private static string ShortBuild(string v) { var i = v.IndexOf('+'); return i > 0 && v.Length > i + 9 ? v[..(i + 9)] : v; }

    // ---- the ping: one real round trip -----------------------------------------------------

    private sealed record Ping(string Nonce, string? SourceId, string RepoId, string Label, long StartedAt, string SendStatus, string SendDetail)
    {
        public long? RepliedAt { get; set; }
        public string? Reply { get; set; }
    }
    private readonly ConcurrentDictionary<string, Ping> _pings = new(StringComparer.Ordinal);

    private object PingView(Ping p) => new
    {
        nonce = p.Nonce, sourceId = p.SourceId ?? CollectorService.SelfId, repoId = p.RepoId, label = p.Label, startedAt = p.StartedAt,
        sendStatus = p.SendStatus, sendDetail = p.SendDetail, replied = p.RepliedAt is not null, repliedAt = p.RepliedAt,
        ms = p.RepliedAt is { } at ? at - p.StartedAt : (long?)null, reply = p.Reply,
        via = p.SourceId is null ? $"a builder-lane turn in {p.Label}'s dock on {SelfLabel} (local, no network)" : $"fleet route: POST /api/arch/peer/send to {p.Label.Split('/')[0]}, reply read with GET /api/arch/peer/transcript",
    };

    /// <summary>Send one real one-line task to an agent and remember the attempt; the reply is looked for by <see cref="PreflightPingStatus"/>.</summary>
    public ToolOutcome PreflightPing(string? sourceId, string? repoId)
    {
        if (string.IsNullOrWhiteSpace(repoId)) return new ToolOutcome(false, "error", "repoId is required");
        var sid = IsSelfSource(sourceId) ? null : sourceId;
        var view = FindAgentView(sid, repoId);
        var label = view?.Label(SelfLabel) ?? (sid is null ? $"{SelfLabel}/{repoId}" : $"{_collector.ResolveSource(sid)?.Label ?? sid}/{repoId}");
        var nonce = Guid.NewGuid().ToString("N")[..8];
        var text = $"{PreflightPingPrefix}{SelfLabel}, {Now()}] This is a connectivity check by the Operator, not a task. Reply with exactly this one line and nothing else, using no tools: PONG {nonce}";
        var startedAt = Now();
        ToolOutcome o;
        try { o = SendTask(sid, repoId, text, null, requireArmed: false, overrideClaimed: false); }
        catch (Exception ex) { o = new ToolOutcome(false, "error", ex.Message); }
        var p = new Ping(nonce, sid, repoId, label, startedAt, o.Status, o.Detail);
        _pings[nonce] = p;
        _logger.Info($"[PREFLIGHT] ping {nonce} → {label}: {o.Status} — {o.Detail}");
        return new ToolOutcome(o.Ok || o.Status == Unconfirmed, o.Status, o.Detail, PingView(p));
    }

    /// <summary>Did the pinged agent answer with the nonce yet? Reads its last reply (local transcript or the peer's).</summary>
    public object? PreflightPingStatus(string? nonce)
    {
        if (string.IsNullOrWhiteSpace(nonce) || !_pings.TryGetValue(nonce, out var p)) return null;
        if (p.RepliedAt is null)
        {
            try
            {
                var reply = ((Recurring.IRecurringPort)this).LastReply(p.SourceId, p.RepoId, p.StartedAt);
                if (reply is { } r && r.Contains(p.Nonce, StringComparison.Ordinal)) { p.RepliedAt = Now(); p.Reply = r.Trim(); }
            }
            catch (Exception ex) { _logger.Info($"[PREFLIGHT] ping {p.Nonce}: could not read {p.Label}'s reply: {ex.Message}"); }
        }
        return PingView(p);
    }
}
