namespace ClaudeWeb.Services.Agents;

/// <summary>
/// A repo agent's request UP to its managing arch (openspec repo-agent-requests; the picture of
/// the arch and the structured fields since openspec repo-agent-arch-picture):
/// <c>request_arch</c> RECORDS the request on this harness's <see cref="AgentRequestStore"/>
/// and nothing else — no arch turn starts, no message is posted, the arch is not woken. The
/// request reaches the arch only when the Operator approves it on the Management dashboard's
/// Repo Agent Requests tab (the hub pulls a managed peer's requests over the fleet channel);
/// a dismissed request never reaches the arch at all. <c>my_requests</c> is how the agent
/// tells silence, approval, rejection and an answer apart.
/// </summary>
public sealed partial class RepoAgentToolbox
{
    public ToolOutcome RequestArch(string? repoId, string? text, string? title, string? probe = null, string? ifFits = null, string? ifNone = null, string? meanwhile = null)
    {
        if (string.IsNullOrWhiteSpace(repoId)) return new ToolOutcome(false, "error", NoIdentity);
        var env = Environment;
        if (env?.Requests is null) return new ToolOutcome(false, "unavailable", "request_arch is not available on this harness (no request store wired)");
        var repo = env.Repo(repoId);
        if (repo is null) return new ToolOutcome(false, "error", $"unknown repo {repoId}");
        var agent = string.IsNullOrWhiteSpace(repo.Handle) ? _label(null, repoId) : repo.Handle;
        var fields = new AgentRequestStore.Fields(probe, ifFits, ifNone, meanwhile);
        var (row, status, error) = env.Requests.Record(repoId, agent, env.Machine, title, text, fields);
        env.Audit?.Invoke("request_arch", repoId, repo.Name, status);
        if (row is null) return new ToolOutcome(false, status, error ?? status);
        var detail = status == "duplicate"
            ? $"you already have this exact request pending (recorded {RequestView.When(row.CreatedAt, _now())}); nothing new was recorded — my_requests shows its status"
            : "recorded for the Operator — the arch is NOT woken by this and nothing comes back in this turn. The Operator approves it on the Repo Agent Requests tab (the arch then sees it, probes peers if you gave a probe, and may answer you) or dismisses it (the arch never sees it). Any answer arrives later as a prompt tagged arch@<machine> in this dock, never as a tool result: leave your work in a state a peer could pick up (branch pushed, notes in the repo) and carry on. my_requests shows pending | approved | dismissed | answered."
              + (fields.Any ? "" : " Tip: a request that needs another machine reads best with probe / ifFits / ifNone / meanwhile filled in.");
        return new ToolOutcome(true, status, detail, new
        {
            request = RequestView.Row(row),
            pendingForYou = env.Requests.PendingCount(repoId),
            reaches = "the arch only after the Operator approves; never on its own",
        });
    }

    /// <summary><c>request_arch(tasks)</c> (openspec send-as-written): work for NAMED agents. Each task —
    /// who should do it and the exact text for it — is recorded as its own request; the tasks of one call
    /// share a group. Nothing is sent: the Operator approves each, and the harness then delivers the brief
    /// to that agent word for word, with no arch rewrite. All-or-nothing: a bad task records none.</summary>
    public ToolOutcome RequestArchTasks(string? repoId, string? title, IReadOnlyList<(string? To, string? Brief)> tasks)
    {
        if (string.IsNullOrWhiteSpace(repoId)) return new ToolOutcome(false, "error", NoIdentity);
        var env = Environment;
        if (env?.Requests is null) return new ToolOutcome(false, "unavailable", "request_arch is not available on this harness (no request store wired)");
        var repo = env.Repo(repoId);
        if (repo is null) return new ToolOutcome(false, "error", $"unknown repo {repoId}");
        if (tasks.Count == 0) return new ToolOutcome(false, "error", "tasks is empty: give at least one {to, brief}");
        if (tasks.Count > AgentRequestStore.MaxTasksPerRequest)
            return new ToolOutcome(false, "error", $"{tasks.Count} tasks; at most {AgentRequestStore.MaxTasksPerRequest} per call — a job with more parts wants a coordinator: describe it in text and ask for a goal");
        for (var i = 0; i < tasks.Count; i++)
        {
            var (to, brief) = tasks[i];
            if (string.IsNullOrWhiteSpace(to)) return new ToolOutcome(false, "error", $"task {i + 1} has no `to`: name the agent (a handle from my_peers, e.g. SPACEX4/prg)");
            if (string.IsNullOrWhiteSpace(brief)) return new ToolOutcome(false, "error", $"task {i + 1} has no `brief`: the exact text that agent should receive");
            if (brief.Trim().Length > AgentRequestStore.MaxBriefChars)
                return new ToolOutcome(false, "error", $"task {i + 1}'s brief is {brief.Trim().Length} chars; at most {AgentRequestStore.MaxBriefChars} — put the detail in a file and name it in the brief");
        }
        var agent = string.IsNullOrWhiteSpace(repo.Handle) ? _label(null, repoId) : repo.Handle;
        var group = Guid.NewGuid().ToString("N")[..12];
        var rows = new List<object>();
        var recorded = 0;
        foreach (var (to, brief) in tasks)
        {
            var head = string.IsNullOrWhiteSpace(title) ? $"→ {to!.Trim()}" : $"{title.Trim()} → {to!.Trim()}";
            var (row, status, error) = env.Requests.Record(repoId, agent, env.Machine, head, brief, null, to, brief, group);
            env.Audit?.Invoke("request_arch", repoId, repo.Name, status);
            if (row is null) return new ToolOutcome(false, status, $"{error ?? status} ({recorded} of {tasks.Count} task(s) were recorded before this one)");
            if (status == "recorded") recorded++;
            rows.Add(RequestView.Row(row));
        }
        return new ToolOutcome(true, "recorded",
            $"{recorded} task(s) recorded for the Operator, {tasks.Count - recorded} already pending. Nothing is sent yet: when the Operator approves a task, the harness delivers its brief to that agent WORD FOR WORD — no arch rewrite, no goal conversation — when that agent is free. my_requests shows each task's delivery state (waiting / delivered / needs re-confirm / failed). When that agent's turn ends, its final reply is stored on the request (my_requests → answer) and sent to you as one message tagged with the request id — say in the brief what the reply should contain.",
            new { group, requests = rows, pendingForYou = env.Requests.PendingCount(repoId) });
    }

    /// <summary><c>my_requests(withdraw: id)</c> (openspec send-as-written): the agent takes its own
    /// request back — a pending one, or an approved brief that has not been delivered — so it can
    /// never be sent late, and plans another way.</summary>
    public ToolOutcome WithdrawRequest(string? repoId, string? id)
    {
        if (string.IsNullOrWhiteSpace(repoId)) return new ToolOutcome(false, "error", NoIdentity);
        var env = Environment;
        if (env?.Requests is null) return new ToolOutcome(false, "unavailable", "my_requests is not available on this harness (no request store wired)");
        var repo = env.Repo(repoId);
        if (repo is null) return new ToolOutcome(false, "error", $"unknown repo {repoId}");
        var agent = string.IsNullOrWhiteSpace(repo.Handle) ? _label(null, repoId) : repo.Handle;
        var (row, err) = env.Requests.Withdraw(repoId, id?.Trim(), $"{env.Machine}/{agent}");
        env.Audit?.Invoke("my_requests", repoId, repo.Name, row is null ? "withdraw-refused" : "withdrawn");
        if (row is null) return new ToolOutcome(false, "error", err!);
        return new ToolOutcome(true, "withdrawn", $"request {row.Id} is withdrawn: it is closed and cannot be sent any more. If you still need the work, ask another way — a recipient my_peers shows as reachable and managed, or a plain request to the arch.", RequestView.Row(row));
    }

    /// <summary><c>my_requests</c>: this agent's own requests with a status that tells silence,
    /// approval, rejection and an answer apart. <c>answered</c> = approved and the arch has sent
    /// this agent a prompt since (the harness stamps every arch send).</summary>
    public ToolOutcome MyRequests(string? repoId, bool includeDecided = true)
    {
        if (string.IsNullOrWhiteSpace(repoId)) return new ToolOutcome(false, "error", NoIdentity);
        var env = Environment;
        if (env?.Requests is null) return new ToolOutcome(false, "unavailable", "my_requests is not available on this harness (no request store wired)");
        var sentAt = env.ArchSentAt?.Invoke(repoId);
        var rows = env.Requests.Local().Where(r => r.RepoId == repoId).Select(r =>
        {
            var status = RequestStatusFor(r, sentAt);
            return new
            {
                id = r.Id, title = r.Title, text = r.Text, probe = r.Probe, ifFits = r.IfFits, ifNone = r.IfNone, meanwhile = r.Meanwhile,
                createdAt = r.CreatedAt, status, decidedAt = r.DecidedAt, decidedBy = r.DecidedBy, mode = r.Mode,
                to = r.To, group = r.GroupId, delivery = r.Delivery, deliveryDetail = r.DeliveryDetail,
                answer = r.Answer, answerAt = r.AnswerAt, withdrawn = r.WithdrawnAt is not null,
                meaning = r.Mode == AgentRequestStore.ModeSend ? DeliveryMeaning(r.Delivery) : StatusMeaning(status),
            };
        }).Where(x => includeDecided || x.status == AgentRequestStore.Pending).ToList();
        var counts = rows.GroupBy(x => x.status).ToDictionary(g => g.Key, g => g.Count());
        var detail = rows.Count == 0
            ? "you have made no requests to the arch"
            : string.Join(", ", counts.Select(kv => $"{kv.Value} {kv.Key}")) + ". pending = not decided yet (silence, not rejection); approved = the arch has it, any answer comes as an arch@ prompt here; dismissed = the Operator declined; answered = the arch has sent you a prompt since — read your transcript.";
        return new ToolOutcome(true, "ok", detail, new { requests = rows, counts });
    }

    public const string StatusAnswered = "answered";

    /// <summary>pending | approved | dismissed | answered — answered when the arch sent this agent a
    /// prompt after the approval (the arch's send stamp is newer than the decision).</summary>
    public static string RequestStatusFor(AgentRequestStore.AgentRequest r, long? archSentAt)
    {
        if (r.Status != AgentRequestStore.Approved) return r.Status;
        if (r.Mode == AgentRequestStore.ModeSend) return r.Status;   // its progress is the delivery state, not an arch prompt
        var since = r.DeliveredAt ?? r.DecidedAt ?? r.CreatedAt;
        return archSentAt is { } at && at > since ? StatusAnswered : r.Status;
    }

    public static string DeliveryMeaning(string? delivery) => delivery switch
    {
        AgentRequestStore.DeliveryWaiting => "approved; the brief waits for the other agent to be free and is then delivered word for word",
        AgentRequestStore.DeliveryDelivered => "the other agent received your brief word for word; when its turn ends its reply appears here as `answer` and is sent to you as one message",
        AgentRequestStore.DeliveryReconfirm => "approved, but NOT sent: the Operator must confirm the delivery again (the target changed, is in use by the Operator, or too much time passed). Do not wait for it; withdraw it (my_requests withdraw: id) if you go another way",
        AgentRequestStore.DeliveryFailed => "approved, but the delivery FAILED — see deliveryDetail. Do not wait for it: the Operator can retry it, or you withdraw it (my_requests withdraw: id) and ask another way. It expires by itself after 12 hours",
        AgentRequestStore.DeliveryCancelled => "the Operator cancelled the delivery; the brief was not sent",
        _ => "approved; delivery has not started",
    };

    public static string StatusMeaning(string status) => status switch
    {
        AgentRequestStore.Pending => "the Operator has not decided yet — silence, not rejection; carry on with your work",
        AgentRequestStore.Approved => "the arch has your request; its answer, if any, arrives as a prompt tagged arch@<machine> in this dock",
        AgentRequestStore.Dismissed => "the Operator declined — do not resend the same text; change the ask or carry on without it",
        StatusAnswered => "the arch has sent you a prompt since the approval — read your own transcript for it",
        _ => status,
    };
}

/// <summary>The JSON shape of a request wherever it is shown (the tool's answer, the peer API,
/// the Operator's tab) — one shape, so the hub's merge and the tab read the same fields.</summary>
public static class RequestView
{
    public static object Row(AgentRequestStore.AgentRequest r) => new
    {
        id = r.Id, sourceId = r.SourceId, machine = r.Machine, repoId = r.RepoId, agent = r.Agent, title = r.Title, text = r.Text,
        probe = r.Probe, ifFits = r.IfFits, ifNone = r.IfNone, meanwhile = r.Meanwhile,
        createdAt = r.CreatedAt, status = r.Status, decidedAt = r.DecidedAt, decidedBy = r.DecidedBy, deliveredAt = r.DeliveredAt,
        decisionSynced = r.DecisionSynced, conversationId = r.ConversationId, mode = r.Mode, goalId = r.GoalId,
        to = r.To, brief = r.Brief, groupId = r.GroupId, isTask = r.IsTask,
        targetLabel = r.TargetLabel, targetBranch = r.TargetBranch,
        delivery = r.Delivery, deliveryDetail = r.DeliveryDetail, deliveryAt = r.DeliveryAt,
        answer = r.Answer, answerAt = r.AnswerAt, answerRelay = r.AnswerRelay, answerRelayDetail = r.AnswerRelayDetail,
        auto = r.IsAuto, autoNote = r.AutoNote, withdrawnAt = r.WithdrawnAt,
    };

    public static string When(long at, long now)
    {
        var s = Math.Max(0, (now - at) / 1000);
        if (s < 60) return $"{s} s ago";
        if (s < 3600) return $"{s / 60} min ago";
        if (s < 86400) return $"{s / 3600} h ago";
        return $"{s / 86400} d ago";
    }
}
