using System.Text.Json;
using ClaudeWeb.Services.Logging;

namespace ClaudeWeb.Services.Agents;

/// <summary>
/// Repo-agent → arch requests (openspec repo-agent-requests): the PERSISTED record of every
/// request a repo agent sent UP to its managing arch, kept per harness under the data dir
/// (<c>%APPDATA%\ClaudeWeb\agent-requests.json</c>) so it survives a restart. Two kinds of row
/// live here: a request an agent on THIS machine recorded (<see cref="AgentRequest.SourceId"/>
/// null — the local origin), and a copy the hub pulled from a managed peer (SourceId = the
/// collector source), because the fleet channel runs hub→peer only. A request is
/// <c>pending</c> until the Operator decides: <c>approved</c> (then delivered into the arch
/// conversation, <see cref="AgentRequest.DeliveredAt"/>) or <c>dismissed</c> (never reaches the
/// arch). Recording a request NEVER starts an arch turn — the store is inert data; the engine
/// tick delivers approved rows when the arch's slot is free. Thread-safe under one lock; the
/// file is rewritten on every change (a few KB).
/// </summary>
public sealed class AgentRequestStore
{
    public const string FileName = "agent-requests.json";
    public const string Pending = "pending";
    public const string Approved = "approved";
    public const string Dismissed = "dismissed";
    public const int MaxTextChars = 4000;
    public const int MaxTitleChars = 120;
    /// <summary>An agent may hold this many pending requests at once.</summary>
    public const int MaxPendingPerAgent = 20;
    /// <summary>Decided rows beyond this count are dropped, oldest first (pending rows are never dropped).</summary>
    public const int MaxDecidedKept = 500;

    /// <param name="Id">Minted where the request was recorded; a pulled copy keeps it, so a decision names the same row on both harnesses.</param>
    /// <param name="SourceId">null = recorded on this harness; else the collector source it was pulled from.</param>
    /// <param name="Machine">The label of the machine the agent runs on.</param>
    /// <param name="Agent">The agent's handle on its machine (prg#1).</param>
    /// <param name="DecidedBy">The machine whose Operator decided (label), when decided.</param>
    /// <param name="DeliveredAt">When the approved request was posted into the arch conversation (hub side).</param>
    /// <param name="DecisionSynced">Hub side, pulled rows: the decision was pushed back to the agent's harness.</param>
    /// <param name="Mode">How an approved request reached the arch (openspec repo-agent-requests-goal-drive): <c>message</c> = one message into the Operator-facing conversation; <c>goal</c> = a goal conversation drives it to completion.</param>
    /// <param name="GoalId">The arch goal that drives it, mode goal.</param>
    public sealed record AgentRequest(
        string Id, string? SourceId, string Machine, string RepoId, string Agent, string? Title, string Text,
        long CreatedAt, string Status, long? DecidedAt = null, string? DecidedBy = null, long? DeliveredAt = null,
        bool DecisionSynced = false, string? ConversationId = null, string? Mode = null, string? GoalId = null,
        // The structured fields (openspec repo-agent-arch-picture), all optional beside the free text:
        // the question for peers, the task for a fitting peer, what to send back when none fits, what the asker does meanwhile.
        string? Probe = null, string? IfFits = null, string? IfNone = null, string? Meanwhile = null,
        // A task for a NAMED agent (openspec send-as-written): who should do it, the exact text for it, and the
        // group the tasks of one request_arch call share. Text == Brief on such a row.
        string? To = null, string? Brief = null, string? GroupId = null,
        // Pinned when the Operator approves it as "send as written": the resolved target and the branch it was on.
        string? TargetSourceId = null, string? TargetRepoId = null, string? TargetLabel = null, string? TargetBranch = null,
        // Delivery of a send-as-written row, beside the (final) decision: waiting | delivered | reconfirm | failed | cancelled.
        string? Delivery = null, string? DeliveryDetail = null, long? DeliveryAt = null, long? ConfirmedAt = null,
        // The receiving agent's reply, and its way back to the asker: waiting | delivered | failed.
        string? Answer = null, long? AnswerAt = null, string? AnswerRelay = null, string? AnswerRelayDetail = null, long? AnswerRelayAt = null,
        // Hub side, for a row pulled from a peer: the progress last pushed to the asker's machine.
        string? PushedSig = null,
        // The asking agent was told that the brief is not through (which delivery state it was told about), and may withdraw.
        string? NoticeFor = null, long? NoticeAt = null, long? WithdrawnAt = null,
        // Why the approval switch did not let this task through by itself (it then waits for the Operator).
        string? AutoNote = null)
    {
        /// <summary>What the asker's machine should know beyond the decision.</summary>
        public Progress ProgressView => new(Mode, Delivery, DeliveryDetail, TargetLabel, Answer, AnswerAt);
        public string ProgressSig => Mode != ModeSend ? "" : $"{Delivery}|{DeliveryDetail}|{TargetLabel}|{AnswerAt}";
        /// <summary>A request that names a recipient and the exact text for it.</summary>
        public bool IsTask => !string.IsNullOrWhiteSpace(To) && !string.IsNullOrWhiteSpace(Brief);
        /// <summary>Approved by the switch, not by the Operator.</summary>
        public bool IsAuto => DecidedBy is { } by && by.StartsWith(AutoPrefix, StringComparison.Ordinal);
    }

    /// <summary>The progress of a send-as-written request, as the hub pushes it to the asker's machine.</summary>
    public sealed record Progress(string? Mode, string? Delivery, string? DeliveryDetail, string? TargetLabel, string? Answer, long? AnswerAt);

    /// <summary>The approval switch (openspec send-as-written): off = the Operator approves every
    /// brief; on = briefs between agents in scope go by themselves, up to <see cref="MaxPerHour"/>
    /// per asking agent per hour.</summary>
    public sealed record AutoSend(bool Enabled = false, int MaxPerHour = DefaultAutoPerHour, long? ChangedAt = null, string? ChangedBy = null);
    public const int DefaultAutoPerHour = 6;
    public const string AutoPrefix = "auto@";
    public const long AutoWindowMs = 3_600_000;

    /// <summary>Why a pending task may NOT be sent without approval, or null when it may. Pure:
    /// the cap per asking agent per hour, and no return leg of an automatic brief within the hour.
    /// Scope is the caller's check (it needs the arch's managed set).</summary>
    public static string? AutoRefusal(AgentRequest row, string targetSourceId, string targetRepoId, IEnumerable<AgentRequest> all, long now, int maxPerHour)
    {
        static string Src(string? s) => string.IsNullOrWhiteSpace(s) ? "self" : s;
        var recent = all.Where(r => r.IsAuto && r.Mode == ModeSend && now - (r.DecidedAt ?? 0) < AutoWindowMs).ToList();
        var mine = recent.Count(r => Src(r.SourceId) == Src(row.SourceId) && r.RepoId == row.RepoId);
        if (mine >= maxPerHour) return $"the cap was reached: {mine} brief(s) from this agent went without approval in the last hour (cap {maxPerHour})";
        var back = recent.FirstOrDefault(r => Src(r.SourceId) == Src(targetSourceId) && r.RepoId == targetRepoId
            && Src(r.TargetSourceId) == Src(row.SourceId) && r.TargetRepoId == row.RepoId);
        if (back is not null) return $"it answers an automatic brief from {back.Machine}/{back.Agent} (request {back.Id}) sent within the last hour; two agents replying to each other need you";
        return null;
    }

    public const string RelayWaiting = "waiting";
    public const string RelayDelivered = "delivered";
    public const string RelayFailed = "failed";
    public const int MaxAnswerChars = 4000;

    /// <summary>The optional structured fields of a request; each capped at <see cref="MaxFieldChars"/>.</summary>
    public sealed record Fields(string? Probe = null, string? IfFits = null, string? IfNone = null, string? Meanwhile = null)
    {
        public bool Any => !string.IsNullOrWhiteSpace(Probe) || !string.IsNullOrWhiteSpace(IfFits) || !string.IsNullOrWhiteSpace(IfNone) || !string.IsNullOrWhiteSpace(Meanwhile);
        public Fields Trimmed() => new(Clip(Probe), Clip(IfFits), Clip(IfNone), Clip(Meanwhile));
        private static string? Clip(string? s) { var t = s?.Trim(); return string.IsNullOrEmpty(t) ? null : t.Length > MaxFieldChars ? t[..MaxFieldChars] : t; }
    }
    public const int MaxFieldChars = 2000;

    public const string ModeMessage = "message";
    public const string ModeGoal = "goal";
    /// <summary>Delivered word for word to the named agent, no arch turn (openspec send-as-written).</summary>
    public const string ModeSend = "send";
    public const string DeliveryWaiting = "waiting";
    public const string DeliveryDelivered = "delivered";
    public const string DeliveryReconfirm = "reconfirm";
    public const string DeliveryFailed = "failed";
    public const string DeliveryCancelled = "cancelled";
    public const int MaxBriefChars = 3000;
    public const int MaxTasksPerRequest = 5;

    // ---- the audit trail (openspec a2a-audit-trail) -------------------------------------------
    // Every change to a row is also one appended event, so the Agent to agent tab can show what
    // happened to a request step by step — not only where it stands now. Pure data: the route
    // ("via what way") is read off the row by RequestTrail, which knows the hub's label.

    /// <param name="What">recorded | approved | dismissed | confirmed-again | sending | delivery:&lt;state&gt; | answered | relay:&lt;state&gt; | asker-told | posted-to-arch | pushed</param>
    /// <param name="By">Who did it, when the event knows: the asker, the Operator's machine, the switch, the target.</param>
    public sealed record TrailEvent(long At, string RequestId, string What, string? Detail = null, string? By = null);
    public const string TrailRecorded = "recorded";
    public const string TrailApproved = "approved";
    public const string TrailDismissed = "dismissed";
    public const string TrailConfirmedAgain = "confirmed-again";
    public const string TrailSending = "sending";
    public const string TrailDeliveryPrefix = "delivery:";
    public const string TrailAnswered = "answered";
    public const string TrailRelayPrefix = "relay:";
    public const string TrailAskerTold = "asker-told";
    public const string TrailPostedToArch = "posted-to-arch";
    public const string TrailPushed = "pushed";
    public const string TrailWithdrawn = "withdrawn by the asker";
    public const string TrailViaPulled = "pulled";
    public const int MaxTrailKept = 5000;
    private List<TrailEvent> _trail = new();

    /// <summary>The events of one request, oldest first.</summary>
    public IReadOnlyList<TrailEvent> TrailOf(string? id)
    {
        if (string.IsNullOrWhiteSpace(id)) return Array.Empty<TrailEvent>();
        lock (_gate) return _trail.Where(e => e.RequestId == id).OrderBy(e => e.At).ToList();
    }

    /// <summary>The whole trail, newest first.</summary>
    public IReadOnlyList<TrailEvent> Trail(int limit = 2000)
    {
        lock (_gate) return _trail.OrderByDescending(e => e.At).Take(Math.Clamp(limit, 1, MaxTrailKept)).ToList();
    }

    /// <summary>Put <paramref name="after"/> at <paramref name="i"/> and note what changed. Every write of a row goes through here.</summary>
    private void Set(int i, AgentRequest after, string? by = null)
    {
        var before = _rows[i];
        _rows[i] = after;
        Note(before, after, by);
    }

    private void Add(AgentRequest row, string? via = null)
    {
        _rows.Add(row);
        Note(null, row, null, via);
    }

    private void Note(AgentRequest? before, AgentRequest after, string? by = null, string? via = null)
    {
        var at = _now();
        void E(string what, string? detail = null, string? who = null) => _trail.Add(new TrailEvent(at, after.Id, what, detail, who ?? by));
        if (before is null) { E(TrailRecorded, via, $"{after.Machine}/{after.Agent}"); Cap(); return; }
        if (before.Status != after.Status)
        {
            var how = after.WithdrawnAt is not null && before.WithdrawnAt is null ? TrailWithdrawn
                : after.Mode == ModeSend ? "send as written" : after.Mode == ModeGoal ? "drive as a goal" : after.Status == Approved ? "into the arch chat" : null;
            E(after.Status == Approved ? TrailApproved : TrailDismissed, how, after.DecidedBy);
        }
        if (before.ConfirmedAt is not null && before.ConfirmedAt != after.ConfirmedAt) E(TrailConfirmedAgain, after.DeliveryDetail);
        if (before.Delivery != after.Delivery || before.DeliveryDetail != after.DeliveryDetail)
        {
            if (after.DeliveryDetail is { } d && d.StartsWith(InFlightDetailPrefix, StringComparison.Ordinal)) E(TrailSending, $"to {after.TargetLabel}");
            else if (after.Delivery is not null) E(TrailDeliveryPrefix + after.Delivery, after.DeliveryDetail);
        }
        if (before.Answer is null && after.Answer is not null) E(TrailAnswered, $"{after.Answer.Length} chars", after.TargetLabel);
        if ((before.AnswerRelay != after.AnswerRelay || before.AnswerRelayDetail != after.AnswerRelayDetail) && after.AnswerRelay is not null)
            E(TrailRelayPrefix + after.AnswerRelay, after.AnswerRelayDetail);
        if (before.NoticeFor != after.NoticeFor && after.NoticeFor is not null) E(TrailAskerTold, $"told that the brief is: {after.NoticeFor}");
        if (before.DeliveredAt is null && after.DeliveredAt is not null) E(TrailPostedToArch, after.Mode);
        if (after.SourceId is not null && after.DecisionSynced && (before.DecisionSynced != after.DecisionSynced || before.PushedSig != after.PushedSig))
            E(TrailPushed, $"to {after.Machine}");
        Cap();
    }

    private void Cap()
    {
        if (_trail.Count > MaxTrailKept) _trail.RemoveRange(0, _trail.Count - MaxTrailKept);
    }

    private sealed record Persisted(List<AgentRequest> Requests, AutoSend? Auto = null, List<TrailEvent>? Trail = null);
    private AutoSend _auto = new();

    public AutoSend Auto { get { lock (_gate) return _auto; } }

    public AutoSend SetAuto(bool? enabled, int? maxPerHour, string by)
    {
        lock (_gate)
        {
            _auto = new AutoSend(enabled ?? _auto.Enabled, Math.Clamp(maxPerHour ?? _auto.MaxPerHour, 1, 60), _now(), by);
            Save();
            return _auto;
        }
    }

    /// <summary>The asking agent takes its own request back: a pending one is closed, an approved
    /// brief that has not been delivered will not be. A delivered brief cannot be taken back, and
    /// a request the arch already has is the arch's.</summary>
    public (AgentRequest? Row, string? Error) Withdraw(string repoId, string? id, string by)
    {
        lock (_gate)
        {
            var i = _rows.FindIndex(r => r.Id == id && r.SourceId is null && r.RepoId == repoId);
            if (i < 0) return (null, $"no request {id} of yours on this harness");
            var r = _rows[i];
            var now = _now();
            if (r.WithdrawnAt is not null) return (r, null);
            if (r.Status == Pending)
                Set(i, r with { Status = Dismissed, DecidedAt = now, DecidedBy = by, DecisionSynced = true, WithdrawnAt = now, AutoNote = null }, by);
            else if (r.Status == Approved && r.Mode == ModeSend && r.Delivery != DeliveryDelivered && r.Delivery != DeliveryCancelled)
                Set(i, r with { Delivery = DeliveryCancelled, DeliveryDetail = $"withdrawn by {by}; not sent", DeliveryAt = now, WithdrawnAt = now }, by);
            else if (r.Status == Approved && r.Mode == ModeSend && r.Delivery == DeliveryDelivered) return (null, $"request {id} was already delivered to {r.TargetLabel}; it cannot be taken back");
            else if (r.Status == Approved && r.Mode != ModeSend) return (null, $"request {id} is already with the arch; tell the arch if it is no longer needed");
            else return (null, $"request {id} is already closed ({(r.Delivery ?? r.Status)})");
            Save();
            return (_rows[i], null);
        }
    }

    /// <summary>Approved briefs that are not through and whose asker has not been told about this state yet.</summary>
    /// <summary>The re-confirm detail a brief carries WHILE its send is in flight (set before the send, replaced
    /// by the real outcome after it). Only a harness that stopped in between leaves it standing.</summary>
    public const string InFlightDetailPrefix = "the harness stopped while sending";
    /// <summary>How long an in-flight placeholder may stand before it is believed (a send to a peer can take seconds).</summary>
    public const long InFlightGraceMs = 60_000;

    public IReadOnlyList<AgentRequest> BriefsToReport(long now, long waitingAfterMs)
    {
        // An in-flight placeholder younger than the grace is a send still running, not a stopped harness (the real run
        // of 2026-12-27 told an asker "may or may not have arrived" about a brief that was delivered a second later).
        static bool InFlight(AgentRequest r, long now) => r.Delivery == DeliveryReconfirm && r.DeliveryDetail is { } d
            && d.StartsWith(InFlightDetailPrefix, StringComparison.Ordinal) && now - (r.DeliveryAt ?? 0) < InFlightGraceMs;
        lock (_gate) return _rows.Where(r => r.Status == Approved && r.Mode == ModeSend && r.WithdrawnAt is null
            && (r.Delivery is DeliveryFailed or DeliveryReconfirm || (r.Delivery == DeliveryWaiting && now - (r.ConfirmedAt ?? r.DecidedAt ?? now) > waitingAfterMs))
            && r.NoticeFor != r.Delivery && !InFlight(r, now)).OrderBy(r => r.DeliveryAt).ToList();
    }

    /// <summary>Close failed / re-confirm deliveries nobody acted on for <paramref name="lifeMs"/>. Returns how many.</summary>
    public int ExpireUndelivered(long lifeMs)
    {
        lock (_gate)
        {
            var now = _now(); var n = 0;
            for (var i = 0; i < _rows.Count; i++)
            {
                var r = _rows[i];
                if (r.Status != Approved || r.Mode != ModeSend || r.Delivery is not (DeliveryFailed or DeliveryReconfirm)) continue;
                if (now - (r.DeliveryAt ?? r.DecidedAt ?? now) <= lifeMs) continue;
                Set(i, r with { Delivery = DeliveryCancelled, DeliveryDetail = $"expired: not delivered and nobody acted for {lifeMs / 3_600_000} hours; not sent (was: {r.DeliveryDetail})", DeliveryAt = now });
                n++;
            }
            if (n > 0) Save();
            return n;
        }
    }

    /// <summary>Pending tasks, oldest first: what the approval switch looks at.</summary>
    public IReadOnlyList<AgentRequest> PendingTasks()
    {
        lock (_gate) return _rows.Where(r => r.Status == Pending && r.IsTask).OrderBy(r => r.CreatedAt).ToList();
    }

    private static readonly JsonSerializerOptions JsonOpts = new() { WriteIndented = true };

    private readonly Logger _logger;
    private readonly string _path;
    private readonly Func<long> _now;
    private readonly object _gate = new();
    private List<AgentRequest> _rows = new();

    /// <param name="dataDir">overrides the data dir (tests)</param>
    public AgentRequestStore(Logger logger, string? dataDir = null, Func<long>? now = null)
    {
        _logger = logger;
        _now = now ?? (() => DateTimeOffset.UtcNow.ToUnixTimeMilliseconds());
        _path = Path.Combine(dataDir ?? AppPaths.DataDir, FileName);
        Load();
    }

    public string FilePath => _path;

    // ---- reads ---------------------------------------------------------------------------------

    public IReadOnlyList<AgentRequest> All()
    {
        lock (_gate) return _rows.OrderByDescending(r => r.CreatedAt).ToList();
    }

    public AgentRequest? Get(string? id)
    {
        if (string.IsNullOrWhiteSpace(id)) return null;
        lock (_gate) return _rows.FirstOrDefault(r => r.Id == id);
    }

    /// <summary>The rows recorded on this harness (what a hub pulls), newest first.</summary>
    public IReadOnlyList<AgentRequest> Local()
    {
        lock (_gate) return _rows.Where(r => r.SourceId is null).OrderByDescending(r => r.CreatedAt).ToList();
    }

    /// <summary>Approved rows not yet delivered into the arch conversation, oldest first.</summary>
    public IReadOnlyList<AgentRequest> ApprovedUndelivered()
    {
        // A send-as-written row goes to its named agent, never into the arch chat (openspec send-as-written).
        lock (_gate) return _rows.Where(r => r.Status == Approved && r.DeliveredAt is null && r.Mode != ModeSend).OrderBy(r => r.DecidedAt ?? r.CreatedAt).ToList();
    }

    /// <summary>Approved send-as-written rows still waiting for their target, oldest first.</summary>
    public IReadOnlyList<AgentRequest> BriefsWaiting()
    {
        lock (_gate) return _rows.Where(r => r.Status == Approved && r.Mode == ModeSend && r.Delivery == DeliveryWaiting).OrderBy(r => r.DeliveryAt ?? r.DecidedAt ?? r.CreatedAt).ToList();
    }

    /// <summary>Apply a change to one row (the delivery state of a send-as-written request). Null when the row is gone.</summary>
    public AgentRequest? Change(string id, Func<AgentRequest, AgentRequest> change)
    {
        lock (_gate)
        {
            var i = _rows.FindIndex(r => r.Id == id);
            if (i < 0) return null;
            Set(i, change(_rows[i]));
            Save();
            return _rows[i];
        }
    }

    /// <summary>Pulled rows whose decision has not reached the agent's harness yet.</summary>
    public IReadOnlyList<AgentRequest> DecisionsToPush()
    {
        // Also when a send-as-written row's progress changed since the last push (openspec send-as-written).
        lock (_gate) return _rows.Where(r => r.SourceId is not null && r.Status != Pending && (!r.DecisionSynced || (r.PushedSig ?? "") != r.ProgressSig)).ToList();
    }

    public int PendingCount(string? repoId = null)
    {
        lock (_gate) return _rows.Count(r => r.Status == Pending && r.SourceId is null && (repoId is null || r.RepoId == repoId));
    }

    // ---- the agent's write ---------------------------------------------------------------------

    /// <summary>Record a request from an agent on this harness. Returns the row, or the refusal.
    /// An identical pending text from the same agent is answered with the existing row
    /// (<c>duplicate</c>) rather than a second one.</summary>
    public (AgentRequest? Row, string Status, string? Error) Record(string repoId, string agent, string machine, string? title, string? text, Fields? fields = null,
        string? to = null, string? brief = null, string? groupId = null)
    {
        var f = (fields ?? new Fields()).Trimmed();
        if (string.IsNullOrWhiteSpace(repoId)) return (null, "error", "repoId is required");
        var body = (text ?? "").Trim();
        if (body.Length == 0) return (null, "error", "text is required: what you are asking the arch for, in words");
        if (body.Length > MaxTextChars) return (null, "error", $"text is too long ({body.Length} chars; at most {MaxTextChars}) — put the detail in a file and ask for a look at it");
        var head = string.IsNullOrWhiteSpace(title) ? null : title.Trim();
        if (head is { Length: > MaxTitleChars }) head = head[..MaxTitleChars];
        lock (_gate)
        {
            var mine = _rows.Where(r => r.SourceId is null && r.RepoId == repoId && r.Status == Pending).ToList();
            // The same text for another recipient is another task (a fan-out of one brief), not a duplicate.
            var recipient = string.IsNullOrWhiteSpace(to) ? null : to.Trim();
            var same = mine.FirstOrDefault(r => string.Equals(r.Text, body, StringComparison.Ordinal) && string.Equals(r.To, recipient, StringComparison.OrdinalIgnoreCase));
            if (same is not null) return (same, "duplicate", null);
            if (mine.Count >= MaxPendingPerAgent)
                return (null, "too-many", $"you already have {mine.Count} pending requests; wait for the Operator to decide on them");
            var row = new AgentRequest(Guid.NewGuid().ToString("N")[..16], null, machine, repoId, agent, head, body, _now(), Pending,
                Probe: f.Probe, IfFits: f.IfFits, IfNone: f.IfNone, Meanwhile: f.Meanwhile,
                To: string.IsNullOrWhiteSpace(to) ? null : to.Trim(), Brief: string.IsNullOrWhiteSpace(brief) ? null : brief.Trim(), GroupId: groupId);
            Add(row);
            Save();
            _logger.Info($"[REQUESTS] {agent}@{machine} recorded request {row.Id} ({body.Length} chars) — pending the Operator");
            return (row, "recorded", null);
        }
    }

    // ---- the Operator's decisions --------------------------------------------------------------

    /// <summary>Approve or dismiss a pending row. A row already decided the same way is a no-op
    /// success; decided the other way is refused — a decision is final.</summary>
    public (AgentRequest? Row, string? Error) Decide(string? id, string status, string decidedBy, long? decidedAt = null, string? conversationId = null, string? mode = null)
    {
        if (status != Approved && status != Dismissed) return (null, $"status must be {Approved} or {Dismissed}");
        lock (_gate)
        {
            var i = _rows.FindIndex(r => r.Id == id);
            if (i < 0) return (null, $"no request {id}");
            var row = _rows[i];
            if (row.Status == status) return (row, null);
            if (row.Status != Pending) return (null, $"request {id} was already {row.Status}");
            var decided = row with
            {
                Status = status, DecidedAt = decidedAt ?? _now(), DecidedBy = decidedBy,
                // A local row decided here needs no sync; a pulled row's decision travels back.
                DecisionSynced = row.SourceId is null, ConversationId = conversationId ?? row.ConversationId,
                Mode = mode ?? row.Mode,   // fixed with the decision, so the arch-chat delivery never picks up a send-as-written row
            };
            Set(i, decided, decidedBy);
            Trim();
            Save();
            _logger.Info($"[REQUESTS] {decided.Agent}@{decided.Machine} request {id} {status} by {decidedBy}");
            return (decided, null);
        }
    }

    /// <summary>The approved request reached the arch: as a message (default) or as a goal
    /// conversation (<paramref name="mode"/> goal with its <paramref name="goalId"/> and conversation).</summary>
    public AgentRequest? MarkDelivered(string id, long? at = null, string? mode = null, string? goalId = null, string? conversationId = null)
    {
        lock (_gate)
        {
            var i = _rows.FindIndex(r => r.Id == id);
            if (i < 0) return null;
            Set(i, _rows[i] with { DeliveredAt = at ?? _now(), Mode = mode ?? _rows[i].Mode ?? ModeMessage, GoalId = goalId ?? _rows[i].GoalId, ConversationId = conversationId ?? _rows[i].ConversationId });
            Save();
            return _rows[i];
        }
    }

    public void MarkDecisionSynced(string id)
    {
        lock (_gate)
        {
            var i = _rows.FindIndex(r => r.Id == id);
            if (i < 0 || (_rows[i].DecisionSynced && (_rows[i].PushedSig ?? "") == _rows[i].ProgressSig)) return;
            Set(i, _rows[i] with { DecisionSynced = true, PushedSig = _rows[i].ProgressSig });
            Save();
        }
    }

    // ---- the hub's merge of a peer's rows ------------------------------------------------------

    /// <summary>Fold rows pulled from a peer into this store. A new id is inserted as pulled
    /// (SourceId / Machine from the peer). An existing row keeps a decision made here; a row
    /// still pending here takes the peer's decision if the peer has one (its own Operator
    /// decided). Returns how many rows were added or changed.</summary>
    public int MergePulled(string sourceId, string machine, IEnumerable<AgentRequest> pulled)
    {
        var changed = 0;
        lock (_gate)
        {
            foreach (var p in pulled)
            {
                if (string.IsNullOrWhiteSpace(p.Id)) continue;
                var i = _rows.FindIndex(r => r.Id == p.Id);
                if (i < 0)
                {
                    Add(p with { SourceId = sourceId, Machine = machine, DeliveredAt = null, DecisionSynced = p.Status != Pending }, TrailViaPulled);
                    changed++;
                    continue;
                }
                var mine = _rows[i];
                if (mine.SourceId is null) continue;                       // a local row never takes a peer's view of it
                if (mine.Status == Pending && p.Status != Pending)
                {
                    Set(i, mine with { Status = p.Status, DecidedAt = p.DecidedAt, DecidedBy = p.DecidedBy ?? machine, DecisionSynced = true, WithdrawnAt = p.WithdrawnAt }, p.DecidedBy ?? machine);
                    changed++;
                }
                // The asking agent withdrew a brief this hub approved but has not delivered: it must not go out.
                else if (p.WithdrawnAt is not null && mine.WithdrawnAt is null && mine.Status == Approved && mine.Mode == ModeSend
                         && mine.Delivery is not (DeliveryDelivered or DeliveryCancelled))
                {
                    Set(i, mine with { Delivery = DeliveryCancelled, DeliveryDetail = $"withdrawn by {mine.Machine}/{mine.Agent}; not sent", DeliveryAt = _now(), WithdrawnAt = p.WithdrawnAt }, $"{mine.Machine}/{mine.Agent}");
                    changed++;
                }
            }
            if (changed > 0) { Trim(); Save(); }
        }
        return changed;
    }

    /// <summary>Apply a decision a hub pushed for a row recorded here (the peer side).</summary>
    public (AgentRequest? Row, string? Error) ApplyPushedDecision(string? id, string? status, string decidedBy, long? decidedAt, Progress? progress = null)
    {
        var row = Get(id);
        if (row is null) return (null, $"no request {id} on this harness");
        if (row.SourceId is not null) return (null, $"request {id} was not recorded on this harness");
        AgentRequest? decided = row;
        if (row.Status == Pending)
        {
            (decided, var err) = Decide(id, status ?? "", decidedBy, decidedAt, mode: progress?.Mode);
            if (decided is null) return (null, err);
        }
        else if (progress is null) return (null, $"request {id} is already {row.Status}");
        else if (row.Status != status) return (null, $"request {id} is already {row.Status}");
        if (progress is null) return (decided, null);
        // The hub's later news about the same decision: where the brief is, and the answer.
        var after = Change(row.Id, r => r with
        {
            Mode = progress.Mode ?? r.Mode, Delivery = progress.Delivery ?? r.Delivery, DeliveryDetail = progress.DeliveryDetail ?? r.DeliveryDetail,
            TargetLabel = progress.TargetLabel ?? r.TargetLabel,
            Answer = progress.Answer is { Length: > MaxAnswerChars } a ? a[..MaxAnswerChars] : progress.Answer ?? r.Answer, AnswerAt = progress.AnswerAt ?? r.AnswerAt,
        });
        return (after ?? decided, null);
    }

    /// <summary>Delivered briefs whose receiver has not answered yet, oldest delivery first.</summary>
    public IReadOnlyList<AgentRequest> BriefsAwaitingAnswer(long notBefore)
    {
        lock (_gate) return _rows.Where(r => r.Status == Approved && r.Mode == ModeSend && r.Delivery == DeliveryDelivered && r.Answer is null && (r.DeliveryAt ?? 0) >= notBefore).OrderBy(r => r.DeliveryAt).ToList();
    }

    /// <summary>Answers still to be passed to the asker.</summary>
    public IReadOnlyList<AgentRequest> AnswersToRelay()
    {
        lock (_gate) return _rows.Where(r => r.Mode == ModeSend && r.Answer is not null && r.AnswerRelay == RelayWaiting).OrderBy(r => r.AnswerRelayAt ?? r.AnswerAt).ToList();
    }

    // ---- persistence ---------------------------------------------------------------------------

    private void Trim()
    {
        // A brief still on its way is not history yet (openspec send-as-written).
        var decided = _rows.Where(r => r.Status != Pending && !(r.Mode == ModeSend && r.Delivery is DeliveryWaiting or DeliveryReconfirm)).OrderByDescending(r => r.DecidedAt ?? r.CreatedAt).Skip(MaxDecidedKept).ToList();
        foreach (var d in decided) _rows.Remove(d);
    }

    private void Load()
    {
        try
        {
            if (!File.Exists(_path)) return;
            var p = JsonSerializer.Deserialize<Persisted>(File.ReadAllText(_path), JsonOpts);
            _rows = p?.Requests?.Where(r => r is { Id.Length: > 0 }).ToList() ?? new List<AgentRequest>();
            _auto = p?.Auto ?? new AutoSend();
            _trail = p?.Trail?.Where(e => e is { RequestId.Length: > 0, What.Length: > 0 }).ToList() ?? new List<TrailEvent>();
        }
        catch (Exception ex)
        {
            _logger.Error($"[REQUESTS] could not read {_path}: {ex.Message} — starting empty");
            _rows = new List<AgentRequest>();
        }
    }

    private void Save()
    {
        try
        {
            Directory.CreateDirectory(Path.GetDirectoryName(_path)!);
            var tmp = _path + ".tmp";
            File.WriteAllText(tmp, JsonSerializer.Serialize(new Persisted(_rows, _auto, _trail), JsonOpts));
            File.Move(tmp, _path, overwrite: true);
        }
        catch (Exception ex) { _logger.Error($"[REQUESTS] could not write {_path}: {ex.Message}"); }
    }
}
