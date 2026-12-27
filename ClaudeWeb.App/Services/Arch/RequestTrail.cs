using ClaudeWeb.Services.Agents;
using ClaudeWeb.Services.Autopilot;
using ClaudeWeb.Services.Chat;
using static ClaudeWeb.Services.Agents.AgentRequestStore;

namespace ClaudeWeb.Services.Arch;

/// <summary>
/// The audit trail of one agent-to-agent request (openspec a2a-audit-trail): what happened to it,
/// step by step, who did each step and VIA WHAT WAY — the MCP tool on this machine, the Operator's
/// click, the approval switch, a local dock turn, the fleet route to another machine, a peer
/// transcript read, a decision pushed over the fleet channel. Built from the store's appended
/// events, the row itself (which knows the route) and the send audit (which proves a turn
/// actually started). Pure: reading it prompts nobody. A row older than the trail (no events)
/// gets its steps derived from the timestamps on the row, marked <c>derived</c>.
/// </summary>
public static class RequestTrail
{
    public sealed record Step(long At, string What, string Who, string Via, string? Detail = null, bool Proof = false);
    public sealed record Trail(string Id, string Asker, string? To, string? Title, string Status, string? Delivery, string? Answer,
        IReadOnlyList<Step> Steps, bool Derived, long LastAt);

    public const string WhoHarness = "harness";
    public const string WhatAuditBrief = "audit:brief-turn";
    public const string WhatAuditAnswer = "audit:answer-turn";
    public const string WhatAuditNotice = "audit:notice-turn";

    public static Trail Build(AgentRequest r, IEnumerable<TrailEvent> events, IEnumerable<AutopilotAuditLog.Entry> audit, string selfLabel)
    {
        var asker = $"{r.Machine}/{r.Agent}";
        var to = r.TargetLabel ?? (r.To is { } bare ? (bare.Contains('/') ? bare : $"{selfLabel}/{bare}") : null);
        var mine = events.Where(e => e.RequestId == r.Id).OrderBy(e => e.At).ToList();
        var steps = mine.Count > 0 ? mine.Select(e => Describe(r, e, selfLabel, asker, to)).ToList() : Derive(r, selfLabel, asker, to);
        // The send audit is the proof that a turn really started, and its phase says over which way.
        foreach (var e in audit)
        {
            if (e.Kind != ArchAgentService.AuditKind || e.Outcome != ArchAgentService.AuditOutcomeSend) continue;
            var text = e.SentText ?? e.Prompt ?? "";
            if (text.StartsWith(TrafficLog.BriefPrefix, StringComparison.Ordinal) && text.Contains($" request {r.Id},", StringComparison.Ordinal))
                steps.Add(new Step(e.At, WhatAuditBrief, $"{selfLabel}/{WhoHarness}", PhaseVia(e, selfLabel), $"the send audit on {selfLabel}: a turn carrying the brief started in {e.RepoName}", true));
            else if (text.StartsWith(TrafficLog.AnswerPrefix + r.Id + " ", StringComparison.Ordinal))
                steps.Add(new Step(e.At, WhatAuditAnswer, $"{selfLabel}/{WhoHarness}", PhaseVia(e, selfLabel), $"the send audit on {selfLabel}: a turn carrying the answer started in {e.RepoName}", true));
            else if (text.StartsWith(TrafficLog.NoticePrefix + r.Id + " ", StringComparison.Ordinal))
                steps.Add(new Step(e.At, WhatAuditNotice, $"{selfLabel}/{WhoHarness}", PhaseVia(e, selfLabel), $"the send audit on {selfLabel}: a turn carrying the delivery report started in {e.RepoName}", true));
        }
        var ordered = steps.OrderBy(s => s.At).ToList();
        return new Trail(r.Id, asker, to, r.Title, r.Status, r.Delivery, r.Answer, ordered, mine.Count == 0, ordered.Count > 0 ? ordered[^1].At : r.CreatedAt);
    }

    /// <summary>Every request's trail, the most recently changed first.</summary>
    public static IReadOnlyList<Trail> BuildAll(IEnumerable<AgentRequest> rows, IReadOnlyList<TrailEvent> events, IReadOnlyList<AutopilotAuditLog.Entry> audit, string selfLabel, int limit = 200)
    {
        var sends = audit.Where(e => e.Kind == ArchAgentService.AuditKind && e.Outcome == ArchAgentService.AuditOutcomeSend).ToList();
        return rows.Select(r => Build(r, events, sends, selfLabel)).OrderByDescending(t => t.LastAt).Take(Math.Clamp(limit, 1, 2000)).ToList();
    }

    // ---- the ways -------------------------------------------------------------------------------

    private static string MachineOf(string? label)
    {
        if (label is null) return "?";
        var i = label.IndexOf('/');
        return i > 0 ? label[..i] : label;
    }

    /// <summary>How this request reached this store.</summary>
    public static string RecordedVia(AgentRequest r, string selfLabel) => r.SourceId is null
        ? $"request_arch, the MCP tool of {r.Machine}/{r.Agent}, on {selfLabel} (local, no network)"
        : $"fleet channel: {selfLabel} pulled it from {r.Machine} (GET /api/arch/peer/requests)";

    /// <summary>How the decision was made, as the row tells it.</summary>
    public static string DecidedVia(AgentRequest r, string selfLabel, string? detail)
    {
        if (detail == TrailWithdrawn) return $"the asker took it back ({r.Machine}/{r.Agent})";
        if (r.IsAuto) return $"the approval switch on {selfLabel} — no click";
        var by = r.DecidedBy ?? "?";
        if (r.SourceId is null && !string.Equals(by, selfLabel, StringComparison.OrdinalIgnoreCase) && !by.Contains('/'))
            return $"fleet channel: the hub {by} pushed its Operator's decision here (POST /api/arch/peer/requests/decision)";
        return $"the Operator's click on {by} (Agents → Agent to agent → To decide)";
    }

    /// <summary>How a brief travels to its recipient.</summary>
    public static string TargetVia(AgentRequest r, string selfLabel, string? to)
    {
        if (r.TargetSourceId is null)
            return r.SourceId is null && r.DecidedBy is { } hub && !string.Equals(hub, selfLabel, StringComparison.OrdinalIgnoreCase)
                ? $"as the hub {hub} reported it over the fleet channel" : $"not sent from {selfLabel}";
        return r.TargetSourceId == Events.CollectorService.SelfId
            ? $"a builder-lane turn in {to}'s dock on {selfLabel} (local, no network)"
            : $"fleet route: POST /api/arch/peer/send to {MachineOf(to)} (attempt {ArchAgentService.BriefAttemptId(r)})";
    }

    /// <summary>How the recipient's reply is read.</summary>
    public static string AnswerVia(AgentRequest r, string selfLabel, string? to) =>
        r.TargetSourceId is null ? TargetVia(r, selfLabel, to)
        : r.TargetSourceId == Events.CollectorService.SelfId ? $"read from {to}'s transcript on {selfLabel} (local)"
        : $"fleet route: GET /api/arch/peer/transcript on {MachineOf(to)}";

    /// <summary>How anything travels back to the asker.</summary>
    public static string AskerVia(AgentRequest r, string selfLabel, string asker) => r.SourceId is null
        ? $"a builder-lane turn in {asker}'s dock on {selfLabel} (local, no network)"
        : $"fleet route: POST /api/arch/peer/send to {r.Machine}";

    /// <summary>What the send audit's phase says about the way of a turn this harness started.</summary>
    public static string PhaseVia(AutopilotAuditLog.Entry e, string selfLabel)
    {
        var fleet = e.Phase.StartsWith(MessageActors.FleetPhasePrefix, StringComparison.Ordinal);
        var label = fleet ? e.Phase[MessageActors.FleetPhasePrefix.Length..] : null;
        if (fleet && e.RepoId.Contains('/')) return $"fleet route: sent to {label} (POST /api/arch/peer/send)";
        if (fleet) return $"fleet route: received from {label} and run on {selfLabel}";
        return $"a builder-lane turn in that agent's dock on {selfLabel} (local)";
    }

    private static Step Describe(AgentRequest r, TrailEvent e, string selfLabel, string asker, string? to)
    {
        var harness = $"{selfLabel}/{WhoHarness}";
        switch (e.What)
        {
            case TrailRecorded:
                return new Step(e.At, e.What, asker, e.Detail == TrailViaPulled ? RecordedVia(r with { SourceId = r.SourceId ?? "peer" }, selfLabel) : RecordedVia(r, selfLabel));
            case TrailApproved:
            case TrailDismissed:
                return new Step(e.At, e.What, e.By ?? r.DecidedBy ?? "?", DecidedVia(r, selfLabel, e.Detail), e.Detail);
            case TrailConfirmedAgain:
                return new Step(e.At, e.What, $"{selfLabel}/Operator", $"the Operator's click on {selfLabel} (Deliver anyway / Try again)", e.Detail);
            case TrailSending:
                return new Step(e.At, e.What, harness, TargetVia(r, selfLabel, to), e.Detail);
            case TrailAnswered:
                return new Step(e.At, e.What, to ?? e.By ?? "?", AnswerVia(r, selfLabel, to), e.Detail);
            case TrailAskerTold:
                return new Step(e.At, e.What, harness, AskerVia(r, selfLabel, asker), e.Detail);
            case TrailPostedToArch:
                return new Step(e.At, e.What, harness, $"the arch's conversation on {selfLabel}", e.Detail);
            case TrailPushed:
                return new Step(e.At, e.What, harness, $"fleet channel: POST /api/arch/peer/requests/decision to {r.Machine}", e.Detail);
        }
        if (e.What.StartsWith(TrailDeliveryPrefix, StringComparison.Ordinal))
        {
            var d = e.Detail ?? "";
            var via = d.StartsWith("withdrawn by", StringComparison.Ordinal) ? $"the asker took it back ({e.By ?? asker})"
                : d.StartsWith("expired", StringComparison.Ordinal) ? $"the harness's expiry sweep on {selfLabel}"
                : TargetVia(r, selfLabel, to);
            return new Step(e.At, e.What, harness, via, e.Detail);
        }
        if (e.What.StartsWith(TrailRelayPrefix, StringComparison.Ordinal))
            return new Step(e.At, e.What, harness, AskerVia(r, selfLabel, asker), e.Detail);
        return new Step(e.At, e.What, e.By ?? harness, "?", e.Detail);
    }

    private static List<Step> Derive(AgentRequest r, string selfLabel, string asker, string? to)
    {
        var harness = $"{selfLabel}/{WhoHarness}";
        var steps = new List<Step> { new(r.CreatedAt, TrailRecorded, asker, RecordedVia(r, selfLabel)) };
        if (r.Status != Pending && r.DecidedAt is { } dAt)
        {
            var how = r.WithdrawnAt is not null && r.Status == Dismissed ? TrailWithdrawn : r.Mode == ModeSend ? "send as written" : r.Mode == ModeGoal ? "drive as a goal" : r.Status == Approved ? "into the arch chat" : null;
            steps.Add(new Step(dAt, r.Status == Approved ? TrailApproved : TrailDismissed, r.DecidedBy ?? "?", DecidedVia(r, selfLabel, how), how));
        }
        if (r.ConfirmedAt is { } cAt && r.DecidedAt is { } d2 && cAt != d2) steps.Add(new Step(cAt, TrailConfirmedAgain, $"{selfLabel}/Operator", $"the Operator's click on {selfLabel} (Deliver anyway / Try again)"));
        if (r.Delivery is { } del && r.DeliveryAt is { } delAt)
        {
            var dd = r.DeliveryDetail ?? "";
            var via = dd.StartsWith("withdrawn by", StringComparison.Ordinal) ? $"the asker took it back ({asker})" : dd.StartsWith("expired", StringComparison.Ordinal) ? $"the harness's expiry sweep on {selfLabel}" : TargetVia(r, selfLabel, to);
            steps.Add(new Step(delAt, TrailDeliveryPrefix + del, harness, via, r.DeliveryDetail));
        }
        if (r.Answer is { } a && r.AnswerAt is { } aAt) steps.Add(new Step(aAt, TrailAnswered, to ?? "?", AnswerVia(r, selfLabel, to), $"{a.Length} chars"));
        if (r.AnswerRelay is { } rel && r.AnswerRelayAt is { } rAt) steps.Add(new Step(rAt, TrailRelayPrefix + rel, harness, AskerVia(r, selfLabel, asker), r.AnswerRelayDetail));
        if (r.NoticeFor is { } n && r.NoticeAt is { } nAt) steps.Add(new Step(nAt, TrailAskerTold, harness, AskerVia(r, selfLabel, asker), $"told that the brief is: {n}"));
        if (r.DeliveredAt is { } pAt) steps.Add(new Step(pAt, TrailPostedToArch, harness, $"the arch's conversation on {selfLabel}", r.Mode));
        return steps;
    }
}
