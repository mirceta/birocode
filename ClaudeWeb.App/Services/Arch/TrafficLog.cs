using ClaudeWeb.Services.Agents;
using ClaudeWeb.Services.Autopilot;

namespace ClaudeWeb.Services.Arch;

/// <summary>
/// The message log of the Repo Agent Requests tab (openspec send-as-written): every message that
/// went, or was asked to go, from one agent to another through this hub — built from what the hub
/// already records (the request store and the send audit), so reading it prompts nobody. Pure.
/// </summary>
public static class TrafficLog
{
    public const string KindBrief = "brief";          // an agent's text, sent as written to another agent
    public const string KindAnswer = "answer";        // that agent's reply, passed back to the asker
    public const string KindArchTask = "arch-task";   // a task the arch sent to a repo agent
    public const string KindRequest = "request";      // an agent's request to the arch
    public const string KindNotice = "notice";        // the harness telling an asker its brief is not through

    public const string BriefPrefix = "[brief from ";
    public const string AnswerPrefix = "[answer to your request ";
    public const string NoticePrefix = "[delivery report for your request ";
    public const string ApprovalHarness = "harness";
    public const string ApprovalWithdrawn = "withdrawn";
    public const string StateWithdrawn = "withdrawn by the asker";

    public sealed record Message(
        string Id, long At, string Kind, string From, string To, string? Title, string Text,
        string Approval, string? ApprovedBy, string State, string? Detail,
        // A brief: did the receiver reply, and did the reply reach the asker?
        string? Reply = null, long? ReplyAt = null, string? ReplyText = null, string? RequestId = null);

    public static IReadOnlyList<Message> Build(IEnumerable<AgentRequestStore.AgentRequest> requests,
        IEnumerable<AutopilotAuditLog.Entry> audit, string selfLabel, int limit = 400)
    {
        var list = new List<Message>();
        foreach (var r in requests)
        {
            var asker = $"{r.Machine}/{r.Agent}";
            if (r.Mode == AgentRequestStore.ModeSend || (r.IsTask && r.Status != AgentRequestStore.Approved))
            {
                // A bare recipient is resolved on this hub, so this hub's label is its machine.
                var to = r.TargetLabel ?? (r.To is { } bare ? (bare.Contains('/') ? bare : $"{selfLabel}/{bare}") : "?");
                var withdrawn = r.WithdrawnAt is not null;
                var state = withdrawn ? StateWithdrawn
                    : r.Status == AgentRequestStore.Pending ? "waiting for approval"
                    : r.Status == AgentRequestStore.Dismissed ? "dismissed"
                    : r.Delivery switch
                    {
                        AgentRequestStore.DeliveryDelivered => "delivered",
                        AgentRequestStore.DeliveryWaiting => "waiting for the agent",
                        AgentRequestStore.DeliveryReconfirm => "needs the Operator's OK again",
                        AgentRequestStore.DeliveryFailed => "failed",
                        AgentRequestStore.DeliveryCancelled => "cancelled",
                        _ => "approved",
                    };
                var reply = r.Delivery != AgentRequestStore.DeliveryDelivered ? null : r.Answer is null ? "no reply yet" : "replied";
                list.Add(new Message(r.Id, r.DeliveryAt ?? r.DecidedAt ?? r.CreatedAt, KindBrief, asker, to, r.Title, r.Brief ?? r.Text,
                    withdrawn ? ApprovalWithdrawn : r.Status == AgentRequestStore.Pending ? "pending" : r.Status == AgentRequestStore.Dismissed ? "dismissed" : r.IsAuto ? "auto" : "operator",
                    withdrawn && r.Status == AgentRequestStore.Dismissed ? null : r.DecidedBy,
                    state, r.DeliveryDetail ?? r.AutoNote, reply, r.AnswerAt, r.Answer, r.Id));
                if (r.Answer is not null)
                    list.Add(new Message(r.Id + ":answer", r.AnswerRelayAt ?? r.AnswerAt ?? r.CreatedAt, KindAnswer, to, asker, r.Title, r.Answer,
                        "with-brief", r.DecidedBy,
                        r.AnswerRelay switch
                        {
                            AgentRequestStore.RelayDelivered => "delivered",
                            AgentRequestStore.RelayWaiting => "waiting for the agent",
                            AgentRequestStore.RelayFailed => "failed",
                            _ => "stored on the request",
                        }, r.AnswerRelayDetail, RequestId: r.Id));
            }
            else
            {
                var state = r.Status == AgentRequestStore.Pending ? "waiting for approval"
                    : r.Status == AgentRequestStore.Dismissed ? "dismissed"
                    : r.Mode == AgentRequestStore.ModeGoal ? "driven as a goal"
                    : r.DeliveredAt is null ? "waiting for the arch" : "delivered";
                list.Add(new Message(r.Id, r.DeliveredAt ?? r.DecidedAt ?? r.CreatedAt, KindRequest, asker, $"{selfLabel}/arch", r.Title, r.Text,
                    r.Status == AgentRequestStore.Pending ? "pending" : r.Status == AgentRequestStore.Dismissed ? "dismissed" : "operator", r.DecidedBy,
                    state, null, RequestId: r.Id));
            }
        }
        // Tasks the arch sent. The delivery of a brief or an answer is in the same audit; those are the rows above.
        foreach (var e in audit)
        {
            if (e.Kind != ArchAgentService.AuditKind || e.Outcome != ArchAgentService.AuditOutcomeSend) continue;
            var text = e.SentText ?? e.Prompt ?? "";
            if (text.StartsWith(BriefPrefix, StringComparison.Ordinal) || text.StartsWith(AnswerPrefix, StringComparison.Ordinal)) continue;
            var to = e.RepoId.Contains('/') ? e.RepoName : $"{selfLabel}/{e.RepoName}";
            // The harness's own delivery report to an asker: its message, not an arch task (found on the first real run).
            if (text.StartsWith(NoticePrefix, StringComparison.Ordinal))
            {
                var about = text.Length > NoticePrefix.Length ? text[NoticePrefix.Length..].Split(' ', 2)[0] : null;
                list.Add(new Message($"n{e.At}:{e.RepoId}", e.At, KindNotice, $"{selfLabel}/harness", to, null, text, ApprovalHarness, null, "delivered", null, RequestId: about));
                continue;
            }
            var remoteArch = e.Phase.StartsWith(Chat.MessageActors.FleetPhasePrefix, StringComparison.Ordinal) && !e.RepoId.Contains('/');
            var from = remoteArch ? $"{e.Phase[Chat.MessageActors.FleetPhasePrefix.Length..]}/arch" : $"{selfLabel}/arch";
            list.Add(new Message($"a{e.At}:{e.RepoId}", e.At, KindArchTask, from, to, null, text,
                remoteArch ? "arch-remote" : "arch", null, "delivered", null));
        }
        return list.OrderByDescending(m => m.At).Take(Math.Clamp(limit, 1, 2000)).ToList();
    }
}
