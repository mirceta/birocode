using System.Text;
using System.Text.Json.Nodes;
using ClaudeWeb.Services.Arch;
using ClaudeWeb.Services.Autopilot;
using ClaudeWeb.Services.Chat;
using ClaudeWeb.Services.Logging;
using ClaudeWeb.Services.Repositories;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;

namespace ClaudeWeb.Controllers;

/// <summary>
/// The Arch tab's API (openspec: add-arch-agent, D9) plus the MCP endpoint the
/// arch session calls (D7). Reads are session-auth only; actions (arm, send,
/// scope) are operator-gated like every autopilot action, because the arch loop
/// runs on the autopilot engine. The MCP route is exempt from the password
/// middleware and instead checks the per-process bearer token the harness
/// itself wrote into the run's <c>--mcp-config</c>.
/// </summary>
[ApiController]
[Route("api/arch")]
public class ArchController : ControllerBase
{
    private readonly ArchAgentService _arch;
    private readonly ArchMcpServer _mcp;
    private readonly LoopConfigStore _loops;
    private readonly AutopilotGate _gate;
    private readonly AutopilotConfigStore _config;
    private readonly AutopilotService _engine;
    private readonly AutopilotAuditLog _audit;
    private readonly RunSessionService _runs;
    private readonly SessionService _sessions;
    private readonly RepositoryRegistry _repos;
    private readonly Services.Events.CollectorService _collector;
    private readonly FleetClient _fleet;
    private readonly GoalUnderstanding _goalUnderstanding;
    private readonly Logger _logger;

    public ArchController(
        ArchAgentService arch, ArchMcpServer mcp, LoopConfigStore loops, AutopilotGate gate,
        AutopilotConfigStore config, AutopilotService engine, AutopilotAuditLog audit,
        RunSessionService runs, SessionService sessions, RepositoryRegistry repos,
        Services.Events.CollectorService collector, FleetClient fleet, GoalUnderstanding goalUnderstanding, Logger logger)
    {
        _collector = collector;
        _fleet = fleet;
        _goalUnderstanding = goalUnderstanding;
        _arch = arch;
        _mcp = mcp;
        _loops = loops;
        _gate = gate;
        _config = config;
        _engine = engine;
        _audit = audit;
        _runs = runs;
        _sessions = sessions;
        _repos = repos;
        _logger = logger;
    }

    private IActionResult? GateClosed() =>
        _gate.Enabled ? null
            : StatusCode(StatusCodes.Status403Forbidden,
                new { error = "Autopilot is disabled by the operator.", gate = "operator-off" });

    // ---- state ---------------------------------------------------------------

    /// <summary><c>conv</c> (openspec arch-conversations) names the arch conversation;
    /// omitted = the default (<c>@arch</c>). Same for messages, tool-calls, send, stream,
    /// stop-turn and loop below.</summary>
    [HttpGet("")]
    public IActionResult State([FromQuery] string? conv = null)
    {
        _logger.CountRequest();
        if (UnknownConversation(conv, out var key) is { } missing) return missing;
        return Ok(BuildState(key));
    }

    // The conversation key for `conv`: the default when omitted, 404 when it names a
    // conversation this harness does not have.
    private IActionResult? UnknownConversation(string? conv, out string key)
    {
        key = ArchAgentService.KeyOrDefault(conv);
        if (string.IsNullOrWhiteSpace(conv) || _arch.HasConversation(key)) return null;
        return NotFound(new { error = $"no arch conversation \"{conv}\"" });
    }

    private static object ConversationView(ArchStateStore.Conversation c) =>
        new { id = c.Id, name = c.Name, isDefault = c.IsDefault, createdAt = c.CreatedAt, sessionId = c.SessionId, lastActiveAt = c.LastActiveAt, archived = c.Archived, archivedAt = c.ArchivedAt };

    // ---- conversations (openspec arch-conversations) --------------------------------------

    [HttpGet("conversations")]
    public IActionResult Conversations()
    {
        _logger.CountRequest();
        // Auto-archive finished goals older than the configured age (fix/remove-goal-conversation-cap):
        // cheap, idempotent, piggy-backed on the dashboard's existing poll so it runs without a
        // dedicated worker. Archiving only hides a finished goal; its record and transcript stay.
        _arch.AutoArchiveSweep();
        var loops = _loops.All().Where(l => ArchAgentService.IsArchKey(l.RepoId)).ToDictionary(l => l.RepoId, StringComparer.Ordinal);
        return Ok(new
        {
            conversations = _arch.Conversations().Select(c => new
            {
                id = c.Id, name = c.Name, isDefault = c.IsDefault, createdAt = c.CreatedAt, sessionId = c.SessionId,
                // The Arch tab's list (openspec arch-tab-conversation-list): last turn, filed away or not.
                lastActiveAt = c.LastActiveAt, archived = c.Archived, archivedAt = c.ArchivedAt,
                loop = loops.TryGetValue(c.Id, out var l) ? new { kind = l.Kind, active = l.Active, status = l.Status } : null,
                running = _runs.Get(c.Id)?.Status == "running",
                // The goal it runs (openspec arch-goal-conversations) and whether that makes it busy.
                goal = _arch.GoalOf(c.Id) is { } g ? _arch.GoalView(g) : null,
                busy = _arch.IsBusy(c.Id),
            }),
        });
    }

    // ---- goal conversations (openspec arch-goal-conversations) ------------------------------

    [HttpGet("goals")]
    public IActionResult Goals()
    {
        _logger.CountRequest();
        return Ok(new { goals = _arch.GoalViews() });
    }

    /// <summary><c>Steps</c> and <c>ContinuesGoalId</c>: the step plan (openspec goal-step-plan)
    /// — an ordered list of { title, done, kind } (or a string of lines), and the ended goal
    /// this one continues.
    /// <c>StartedBy</c> (openspec arch-goal-templates): a goal template's "Start now" names the arch as its starter ("arch");
    /// anything else is the Operator.</summary>
    public sealed record GoalRequest(string? Goal, List<string>? Repos, List<string>? Tasks, int? MaxIterations, string? Mode = null, JsonNode? Steps = null, string? ContinuesGoalId = null, string? StartedBy = null);

    /// <summary>The Operator starts a goal conversation from the Arch tab: a new conversation
    /// owning the repos/tasks, its goal loop armed. Same outcome words as the arch tool.</summary>
    [HttpPost("goals")]
    public IActionResult StartGoal([FromBody] GoalRequest? req)
    {
        _logger.CountRequest();
        if (GateClosed() is { } closed) return closed;
        var steps = ArchGoalPlans.ParseSteps(req?.Steps, DateTimeOffset.UtcNow.ToUnixTimeMilliseconds());
        var by = string.Equals(req?.StartedBy, LoopConfigStore.ArmedByArch, StringComparison.Ordinal) ? LoopConfigStore.ArmedByArch : LoopConfigStore.ArmedByOperator;
        var o = _arch.StartGoal(req?.Goal, req?.Repos, req?.Tasks, req?.MaxIterations, by, null, req?.Mode, steps, req?.ContinuesGoalId, out _);
        return o.Ok ? Ok(new { ok = true, status = o.Status, detail = o.Detail, goal = o.Data })
            : BadRequest(new { error = o.Detail, status = o.Status });
    }

    // ---- the step plan (openspec goal-step-plan): the Operator's side of mark_step / edit_goal_plan ----

    /// <summary>A goal conversation's own transcript as the arch's read_goal_transcript tool returns
    /// it (fleet task 0cfc51de): <c>reference</c> = a goal id (or unique prefix) or an arch
    /// conversation id; paged with <c>tail</c> and <c>before</c>. Same outcome words as the tool.</summary>
    [HttpGet("goals/{reference}/transcript")]
    public IActionResult GoalTranscript(string reference, [FromQuery] int? tail = null, [FromQuery] int? before = null)
    {
        _logger.CountRequest();
        var o = _arch.ReadGoalTranscript(reference, tail, before, "api");
        var body = new { ok = o.Ok, status = o.Status, detail = o.Detail, data = o.Data };
        return o.Ok ? Ok(body) : o.Status == "not-found" ? NotFound(body) : BadRequest(body);
    }

    public sealed record MarkStepRequest(string? State, string? Note = null, JsonNode? Evidence = null, int? Counter = null);

    /// <summary>The Operator marks a step from the Subagents tab's plan panel (no owner rule: they own everything).</summary>
    [HttpPost("goals/{id}/steps/{step}")]
    public IActionResult MarkStep(string id, string step, [FromBody] MarkStepRequest? req)
    {
        _logger.CountRequest();
        var o = _arch.MarkStep(id, step, req?.State, req?.Note, ArchGoalPlans.ParseEvidence(req?.Evidence), req?.Counter, LoopConfigStore.ArmedByOperator, null);
        return o.Ok ? Ok(new { ok = true, status = o.Status, detail = o.Detail, goal = o.Data }) : BadRequest(new { error = o.Detail, status = o.Status });
    }

    public sealed record EditPlanRequest(string? Action, string? Step = null, string? Title = null, string? Done = null, string? Kind = null, int? To = null, JsonNode? Steps = null);

    [HttpPost("goals/{id}/plan")]
    public IActionResult EditPlan(string id, [FromBody] EditPlanRequest? req)
    {
        _logger.CountRequest();
        var steps = ArchGoalPlans.ParseSteps(req?.Steps, DateTimeOffset.UtcNow.ToUnixTimeMilliseconds());
        var o = _arch.EditGoalPlan(id, req?.Action, req?.Step, req?.Title, req?.Done, req?.Kind, req?.To, steps, LoopConfigStore.ArmedByOperator, null);
        return o.Ok ? Ok(new { ok = true, status = o.Status, detail = o.Detail, goal = o.Data }) : BadRequest(new { error = o.Detail, status = o.Status });
    }

    /// <summary>The Operator's answer to a blocked step: un-blocks it; a held goal's loop resumes
    /// with the answer as its turn, a busy goal gets it queued.</summary>
    [HttpPost("goals/{id}/answer")]
    public IActionResult AnswerGoal(string id, [FromBody] GoalMessageRequest? req)
    {
        _logger.CountRequest();
        if (GateClosed() is { } closed) return closed;
        var o = _arch.AnswerGoal(id, req?.Text);
        return o.Ok ? Ok(new { ok = true, status = o.Status, detail = o.Detail, goal = o.Data }) : BadRequest(new { error = o.Detail, status = o.Status });
    }

    public sealed record ContinueGoalRequest(int? MaxIterations = null);

    /// <summary>Continue an ended goal as a new one with its plan carried over (done steps stay done).</summary>
    [HttpPost("goals/{id}/continue")]
    public IActionResult ContinueGoal(string id, [FromBody] ContinueGoalRequest? req)
    {
        _logger.CountRequest();
        if (GateClosed() is { } closed) return closed;
        var o = _arch.ContinueGoal(id, req?.MaxIterations, LoopConfigStore.ArmedByOperator);
        return o.Ok ? Ok(new { ok = true, status = o.Status, detail = o.Detail, goal = o.Data }) : BadRequest(new { error = o.Detail, status = o.Status });
    }

    public sealed record ResumeGoalRequest(string? Message = null, int? MaxIterations = null, bool CancelRunningTurn = false);

    /// <summary>Resume a goal IN PLACE (fleet task 7c727af1): the same goal and conversation run again, plan kept,
    /// turns continuing; an optional Operator message goes with the next turn. 409 with the reason when it cannot
    /// (busy turn without cancelRunningTurn, its agents owned by another goal, gate closed, running-goal limit).</summary>
    [HttpPost("goals/{id}/resume")]
    public IActionResult ResumeGoal(string id, [FromBody] ResumeGoalRequest? req)
    {
        _logger.CountRequest();
        var o = _arch.ResumeGoal(id, req?.Message, req?.MaxIterations, req?.CancelRunningTurn == true, LoopConfigStore.ArmedByOperator);
        if (o.Ok) return Ok(new { ok = true, status = o.Status, detail = o.Detail, goal = o.Data });
        return o.Status == "error" && o.Detail.StartsWith("no arch goal", StringComparison.Ordinal)
            ? NotFound(new { error = o.Detail, status = o.Status })
            : Conflict(new { error = o.Detail, status = o.Status, goal = o.Data });
    }

    /// <summary>Cancel a goal conversation's running turn (a stuck one: it is force-closed after a grace); the goal
    /// is stopped and resumable.</summary>
    [HttpPost("goals/{id}/cancel-turn")]
    public IActionResult CancelGoalTurn(string id)
    {
        _logger.CountRequest();
        var o = _arch.CancelGoalTurn(id, LoopConfigStore.ArmedByOperator);
        return o.Ok ? Ok(new { ok = true, status = o.Status, detail = o.Detail, goal = o.Data }) : Conflict(new { error = o.Detail, status = o.Status });
    }

    [HttpPost("goals/{id}/stop")]
    public IActionResult StopGoal(string id)
    {
        _logger.CountRequest();
        var o = _arch.StopGoal(id, LoopConfigStore.ArmedByOperator);
        return o.Ok ? Ok(new { ok = true, status = o.Status, detail = o.Detail, goal = o.Data }) : NotFound(new { error = o.Detail, status = o.Status });
    }

    public sealed record GoalMessageRequest(string? Text);

    /// <summary>A message for a busy goal conversation: queued, read on its next wake.</summary>
    [HttpPost("goals/{id}/message")]
    public IActionResult MessageGoal(string id, [FromBody] GoalMessageRequest? req)
    {
        _logger.CountRequest();
        var o = _arch.QueueGoalMessage(id, req?.Text);
        return o.Ok ? Ok(new { ok = true, status = o.Status, detail = o.Detail, goal = o.Data }) : BadRequest(new { error = o.Detail, status = o.Status });
    }

    // Archive / unarchive / export / purge a goal (fix/remove-goal-conversation-cap). Archive
    // only hides a FINISHED goal from the default list; the record and transcript are kept. Purge
    // drops the record and ALWAYS exports first, so nothing is lost. The Operator does these from
    // the Subagents tab.

    /// <summary>Archive a finished goal (hide it; keep everything). Refuses a running goal.</summary>
    [HttpPost("goals/{id}/archive")]
    public IActionResult ArchiveGoal(string id)
    {
        _logger.CountRequest();
        var o = _arch.ArchiveGoal(id);
        return o.Ok ? Ok(new { ok = true, status = o.Status, detail = o.Detail, goal = o.Data }) : BadRequest(new { error = o.Detail, status = o.Status });
    }

    /// <summary>Unarchive a goal (back into the default list).</summary>
    [HttpPost("goals/{id}/unarchive")]
    public IActionResult UnarchiveGoal(string id)
    {
        _logger.CountRequest();
        var o = _arch.UnarchiveGoal(id);
        return o.Ok ? Ok(new { ok = true, status = o.Status, detail = o.Detail, goal = o.Data }) : BadRequest(new { error = o.Detail, status = o.Status });
    }

    /// <summary>Export a goal's record JSON + transcript to the hub file system (no purge).</summary>
    [HttpPost("goals/{id}/export")]
    public IActionResult ExportGoal(string id)
    {
        _logger.CountRequest();
        var (ok, paths, err) = _arch.ExportGoal(id);
        return ok ? Ok(new { ok = true, paths }) : BadRequest(new { error = err });
    }

    /// <summary>Purge a goal's record — an explicit Operator action. Exports first; refuses a running goal.</summary>
    [HttpPost("goals/{id}/purge")]
    public IActionResult PurgeGoal(string id)
    {
        _logger.CountRequest();
        if (GateClosed() is { } closed) return closed;
        var o = _arch.PurgeGoal(id);
        return o.Ok ? Ok(new { ok = true, status = o.Status, detail = o.Detail, data = o.Data }) : BadRequest(new { error = o.Detail, status = o.Status });
    }

    public sealed record GoalLimitsRequest(int? MaxRunningGoals, int? GoalAutoArchiveDays);

    /// <summary>Settings: the running-goal cap and the auto-archive age (fix/remove-goal-conversation-cap).</summary>
    [HttpPost("goal-limits")]
    public IActionResult SetGoalLimits([FromBody] GoalLimitsRequest? req)
    {
        _logger.CountRequest();
        if (req?.MaxRunningGoals is { } cap) _arch.SetMaxRunningGoals(cap);
        if (req?.GoalAutoArchiveDays is { } days) _arch.SetGoalAutoArchiveDays(days);
        return Ok(new { maxRunningGoals = _arch.MaxRunningGoals, goalAutoArchiveDays = _arch.GoalAutoArchiveDays });
    }

    // Per-goal Understanding app (fleet task 93b481e6): the goal-conversation twin of the
    // repo-agent "Ask for understanding". Start-or-join a build, read its status, and serve
    // the authored SPA. The build runs an ephemeral subagent over this goal's transcript and
    // is owned server-side (its own cancellation token), so a dashboard refresh never cancels it.

    /// <summary>Start (or join) the build of this goal's Understanding app.</summary>
    [HttpPost("goals/{id}/understanding")]
    public IActionResult AskGoalUnderstanding(string id)
    {
        _logger.CountRequest();
        if (GateClosed() is { } closed) return closed;
        var job = _goalUnderstanding.StartOrJoin(id);
        return job == null ? NotFound(new { error = $"No goal '{id}'." }) : Ok(GoalUnderstandingBody(id, job));
    }

    /// <summary>The status of this goal's most recent Understanding build.</summary>
    [HttpGet("goals/{id}/understanding/status")]
    public IActionResult GoalUnderstandingStatus(string id)
    {
        _logger.CountRequest();
        var job = _goalUnderstanding.Get(id);
        var (built, builtAt) = GoalUnderstanding.BuiltState(id);
        if (job == null) return Ok(new { goalId = id, status = (string?)null, built, builtAt });
        return Ok(GoalUnderstandingBody(id, job));
    }

    /// <summary>Serve the goal's Understanding app (no-store, relative URLs, explicit empty
    /// state / 404 — no fallback), under /api/arch/goals/{id}/understanding/app/{**rest}.</summary>
    [HttpGet("goals/{id}/understanding/app/{**rest}")]
    public Task ServeGoalUnderstanding(string id, string? rest) => _goalUnderstanding.Serve(HttpContext, id, rest);

    private static object GoalUnderstandingBody(string goalId, ClaudeWeb.Services.Understanding.UnderstandingJob job)
    {
        var (built, builtAt) = GoalUnderstanding.BuiltState(goalId);
        return new
        {
            goalId,
            status = job.Status.ToString().ToLowerInvariant(),
            error = job.Error,
            summary = job.Summary,
            startedAt = job.StartedAt.ToUnixTimeMilliseconds(),
            finishedAt = job.FinishedAt?.ToUnixTimeMilliseconds(),
            built,
            builtAt,
        };
    }


    public sealed record ConversationRequest(string? Name);

    [HttpPost("conversations")]
    public IActionResult CreateConversation([FromBody] ConversationRequest? req)
    {
        _logger.CountRequest();
        try
        {
            var c = _arch.CreateConversation(req?.Name);
            return Ok(new { conversation = ConversationView(c) });
        }
        catch (InvalidOperationException ex)
        {
            return BadRequest(new { error = ex.Message });
        }
    }

    [HttpPatch("conversations/{id}")]
    public IActionResult RenameConversation(string id, [FromBody] ConversationRequest? req)
    {
        _logger.CountRequest();
        if (!ArchAgentService.IsArchKey(id) || !_arch.HasConversation(id)) return NotFound(new { error = $"no arch conversation \"{id}\"" });
        if (req is null || string.IsNullOrWhiteSpace(req.Name)) return BadRequest(new { error = "name is required" });
        var c = _arch.RenameConversation(id, req.Name);
        return c is null ? NotFound(new { error = $"no arch conversation \"{id}\"" }) : Ok(new { conversation = ConversationView(c) });
    }

    /// <summary>Archive a plain arch conversation (hide it from the Arch tab's default list; keep everything).</summary>
    [HttpPost("conversations/{id}/archive")]
    public IActionResult ArchiveConversation(string id) => ArchiveConversationResult(_arch.SetConversationArchived(id, true));

    /// <summary>Unarchive an arch conversation (back into the list).</summary>
    [HttpPost("conversations/{id}/unarchive")]
    public IActionResult UnarchiveConversation(string id) => ArchiveConversationResult(_arch.SetConversationArchived(id, false));

    private IActionResult ArchiveConversationResult(ArchAgentService.ToolOutcome o)
    {
        _logger.CountRequest();
        if (o.Ok) return Ok(new { ok = true, status = o.Status, detail = o.Detail, conversation = ConversationView((ArchStateStore.Conversation)o.Data!) });
        return o.Status == "not-found" ? NotFound(new { error = o.Detail, status = o.Status }) : BadRequest(new { error = o.Detail, status = o.Status });
    }

    [HttpDelete("conversations/{id}")]
    public IActionResult DeleteConversation(string id)
    {
        _logger.CountRequest();
        if (string.Equals(id, ArchAgentService.ReservedId, StringComparison.Ordinal))
            return BadRequest(new { error = "the default arch conversation cannot be removed" });
        if (!ArchAgentService.IsArchKey(id) || !_arch.HasConversation(id)) return NotFound(new { error = $"no arch conversation \"{id}\"" });
        return Ok(new { removed = _arch.DeleteConversation(id) });
    }

    private object BuildState(string? conv = null)
    {
        var key = ArchAgentService.KeyOrDefault(conv);
        // Segment timings: the Arch tab polls this every few seconds, so anything
        // slow here is felt as "the tab takes forever to load" — name the culprit.
        var sw = System.Diagnostics.Stopwatch.StartNew();
        long T() => sw.ElapsedMilliseconds;
        var loop = _loops.Get(key);
        var engine = _engine.States().FirstOrDefault(s => s.RepoId == key);
        var run = _runs.Get(key);
        var managed = _arch.ManagedRepoIds();
        var home = _arch.HomePath;
        var t0 = T();
        var agents = _arch.ListAgents(refreshPeers: false, nonBlocking: true);
        var tAgents = T() - t0;
        t0 = T();
        var fleet = BuildFleet();
        var tFleet = T() - t0;
        t0 = T();
        var commits = _arch.RecentHomeCommits().Select(c => new { sha = c.Sha, subject = c.Subject, at = c.At }).ToList();
        var tHome = T() - t0;
        t0 = T();
        var sid = _arch.ResolveArchSessionId(key);
        var tSid = T() - t0;
        if (T() > 1000)
            _logger.Info($"[ARCH] state took {T()} ms (agents {tAgents}, fleet {tFleet}, home commits {tHome}, session {tSid}; home={_arch.HomePath})");
        var conversation = _arch.GetConversation(key);
        return new
        {
            gateOpen = _gate.Enabled,
            // When the local agent views were last computed off the request path and how long
            // that pass took (openspec hub-perf-arch-state-snapshot).
            agentsAt = _arch.CurrentAgentSnapshot.At,
            agentsTookMs = _arch.CurrentAgentSnapshot.TookMs,
            killSwitch = _config.Get().Enabled,
            model = _arch.Model,   // the model every arch turn is spawned with (openspec arch-model-fable)
            conversation = conversation is null ? null : ConversationView(conversation),
            conversations = _arch.Conversations().Select(ConversationView).ToList(),
            loop = loop is null ? null : new
            {
                kind = loop.Kind, mode = loop.Mode, active = loop.Active, status = loop.Status,
                iterationsDone = loop.IterationsDone, maxIterations = loop.MaxIterations,
                lastSentAt = loop.LastSentAt, armedAt = loop.ArmedAt, stopReason = loop.StopReason,
                stopDetail = loop.StopDetail, pendingPrompt = _gate.Enabled ? loop.PendingPrompt : null,
                sessionId = loop.SessionId,
            },
            engine = engine is null ? null : new { decision = engine.Decision, reason = engine.Reason, label = engine.Label, at = engine.UpdatedAt },
            managedRepoIds = managed,
            managedFleet = _arch.ManagedFleet(),
            repos = _repos.GetAll().Select(r => new { id = r.Id, name = r.Name, handle = r.Handle, exists = r.Exists, isSelf = r.IsSelf }),
            agents = agents.Select(a => new
            {
                handle = a.Label(_arch.SelfLabel), machine = a.Machine, sourceId = a.SourceId, key = a.Key, repoId = a.RepoId, name = a.Name, remoteUrl = a.RemoteUrl, branch = a.Branch,
                defaultBranch = a.DefaultBranch, dirty = a.Dirty, availability = a.Availability, lastActor = a.LastActor,
                claimedReason = a.ClaimedReason, pinned = a.Pinned, adopted = a.BranchAdopted,
                runningSince = a.RunningSince, tabId = a.TabId, exists = a.Exists, isLocal = a.IsLocal,
                managedThere = a.IsLocal || a.ManagedThere, sendable = a.Sendable, blocked = a.Blocked?.Reason,
            }),
            claimWindowMinutes = _arch.ClaimWindowMinutes,
            fleet,
            home = new
            {
                path = home, exists = _arch.HomeExists,
                commits,
            },
            session = new
            {
                sessionId = sid,
                // Where the arch conversation lives on disk (openspec arch-context-prompt):
                // lets the Arch tab hand a repo agent a copyable pointer it can read
                // without credentials.
                transcriptPath = sid is { Length: > 0 }
                    ? System.IO.Path.Combine(SessionService.ProjectsDirectoryFor(_arch.HomePath), sid + ".jsonl")
                    : null,
                run = run is null ? null : new { status = run.Status, lastSeq = run.LastSeq, sessionId = run.SessionId },
            },
            watermark = _arch.WatermarkOf(key),
            drivenQuietSeconds = _arch.DrivenQuietSeconds,
            // The running-goal cap + auto-archive age (fix/remove-goal-conversation-cap), for Settings.
            maxRunningGoals = _arch.MaxRunningGoals,
            goalAutoArchiveDays = _arch.GoalAutoArchiveDays,
            disallowedTools = ArchAgentService.DisallowedTools,
            // Goal conversations (openspec arch-goal-conversations): this conversation's goal
            // and busy state, and every goal.
            goal = _arch.GoalOf(key) is { } goal ? _arch.GoalView(goal) : null,
            busy = _arch.IsBusy(key),
            goals = _arch.GoalViews(),
        };
    }

    /// <summary>The fleet as this harness sees it (openspec add-fleet-arch-agent):
    /// its own label and receiving-side opt-in, and every subscribed remote source
    /// with the collector's status, the operator's allow-sends consent, and the
    /// peer describe (posture + repos) so the scope picker can offer them.</summary>
    private object BuildFleet()
    {
        var sources = _collector.ListSources().Where(s => s.Kind == "remote").Select(s =>
        {
            var peer = _fleet.SnapshotNonBlocking(s.Id); // the UI never waits on a peer
            return new
            {
                id = s.Id, label = s.Label, address = s.Address, active = s.Active, status = s.Status, alive = s.Alive,
                allowSends = s.AllowSends,
                // The collector's backoff on a dead source (openspec hub-perf-arch-state-snapshot).
                failStreak = s.FailStreak, nextRetryAt = s.NextRetryAtMs == 0 ? (long?)null : s.NextRetryAtMs,
                peer = new
                {
                    status = peer.Status, detail = peer.Detail, at = peer.At,
                    protocol = peer.Info?.Protocol, version = peer.Info?.Version, machine = peer.Info?.Machine,
                    acceptsSends = peer.Info?.AcceptsSends ?? false, gateOpen = peer.Info?.GateOpen ?? false,
                    acceptsUpgrades = peer.Info?.AcceptsUpgrades ?? false,
                    acceptsProvisioning = peer.Info?.AcceptsProvisioning ?? false,
                    behind = peer.Reachable && peer.Info?.Version is { } pv && pv != ArchAgentService.BuildVersion,
                },
                repos = peer.Repos.Select(r => new
                {
                    repoId = r.RepoId, name = r.Name, key = Services.Arch.ArchStateStore.FleetKey(s.Id, r.RepoId), remoteUrl = r.RemoteUrl,
                    branch = r.Branch, availability = r.Managed == true ? r.Availability : ArchAgentService.Unmanaged, exists = r.Exists, isSelf = r.IsSelf,
                    // The peer's OWN arch scope (D8): null = a build that predates scope reporting.
                    managed = r.Managed,
                }),
                managedThere = peer.Repos.Count(r => r.Managed == true),
            };
        }).ToList();
        return new
        {
            selfLabel = _arch.SelfLabel,
            acceptSends = _arch.AcceptFleetSends,
            acceptUpgrades = _arch.AcceptFleetUpgrades,
            acceptProvisioning = _arch.AcceptFleetProvisioning,
            upgradeJob = _arch.PeerUpgradeStatus(null),
            version = ArchAgentService.BuildVersion,
            protocol = Services.Arch.FleetClient.Protocol,
            sources,
        };
    }

    public sealed record FleetRequest(bool? AcceptSends, bool? AcceptUpgrades, bool? AcceptProvisioning = null);

    /// <summary>Receiving-side opt-in: let fleet arch agents on other harnesses send
    /// tasks to this harness's repo agents. Operator-gated like every arch action.</summary>
    [HttpPost("fleet")]
    public IActionResult Fleet([FromBody] FleetRequest? req)
    {
        _logger.CountRequest();
        if (GateClosed() is { } closed) return closed;
        if (req?.AcceptSends is not bool && req?.AcceptUpgrades is not bool && req?.AcceptProvisioning is not bool)
            return BadRequest(new { error = "acceptSends, acceptUpgrades or acceptProvisioning (true|false) is required" });
        if (req.AcceptSends is bool accept) _arch.SetAcceptFleetSends(accept);
        if (req.AcceptUpgrades is bool up) _arch.SetAcceptFleetUpgrades(up);
        if (req.AcceptProvisioning is bool prov) _arch.SetAcceptFleetProvisioning(prov);
        return Ok(BuildState());
    }

    public sealed record OccupancyRequest(string? SourceId, string? RepoId, bool? Occupied, string? Note);

    /// <summary>The Operator's manual occupancy of a repo agent (openspec manual-agent-occupancy):
    /// occupied / free, or null = automatic (the branch rule). Not fenced by the autopilot gate —
    /// it records the Operator's judgement and only ever narrows what the arch may do. Answers
    /// the fleet status so the Status tab re-renders from it.</summary>
    [HttpPost("fleet/occupancy")]
    public IActionResult FleetOccupancy([FromBody] OccupancyRequest? req)
    {
        _logger.CountRequest();
        if (string.IsNullOrWhiteSpace(req?.RepoId)) return BadRequest(new { error = "repoId is required" });
        _arch.SetOccupancy(req.SourceId, req.RepoId.Trim(), req.Occupied, req.Note);
        return Ok(_arch.FleetStatus());
    }

    public sealed record CheckedRequest(string? RepoId, string? SourceId);

    /// <summary>The Operator marks a finished agent as checked (openspec status-agents-attention): the
    /// dedicated acknowledgement that clears the "!" — not fenced by the autopilot gate (it records
    /// the Operator's attention and changes nothing the arch does). Answers the fleet status.</summary>
    [HttpPost("fleet/checked")]
    public IActionResult FleetChecked([FromBody] CheckedRequest? req)
    {
        _logger.CountRequest();
        if (string.IsNullOrWhiteSpace(req?.RepoId)) return BadRequest(new { error = "repoId is required" });
        var o = _arch.MarkAgentChecked(req.SourceId, req.RepoId.Trim());
        if (!o.Ok) return StatusCode(StatusCodes.Status502BadGateway, new { error = o.Detail, status = o.Status });
        return Ok(new { ok = true, status = o.Status, detail = o.Detail, fleet = _arch.FleetStatus() });
    }

    public sealed record HandoverRequest(string? RepoId, string? Branch, string? Action, string? SourceId);

    /// <summary>Branch hand-over (openspec arch-branch-handover): the Operator hands a repo's
    /// current branch to the arch (`adopt`), takes it back (`revoke`), or pins the repo as
    /// theirs (`pin` / `unpin`) — from the dock or the Management App agent card. A
    /// `sourceId` targets a repo on a peer through the fleet client.</summary>
    [HttpPost("handover")]
    public IActionResult HandOver([FromBody] HandoverRequest? req)
    {
        _logger.CountRequest();
        if (string.IsNullOrWhiteSpace(req?.RepoId)) return BadRequest(new { error = "repoId is required" });
        var action = (req.Action ?? "adopt").Trim().ToLowerInvariant();
        Services.Arch.ArchAgentService.ToolOutcome o;
        if (!string.IsNullOrWhiteSpace(req.SourceId) && req.SourceId != Services.Events.CollectorService.SelfId)
        {
            var src = _collector.ListSources().FirstOrDefault(s => s.Id == req.SourceId);
            if (src is null) return NotFound(new { error = "unknown source" });
            if (action is not ("adopt" or "revoke")) return BadRequest(new { error = "only adopt | revoke reach a peer" });
            o = _fleet.HandOver(src.Id, req.RepoId, req.Branch, _arch.SelfLabel, adopt: action == "adopt");
        }
        else
        {
            o = action switch
            {
                "adopt" => _arch.HandOver(req.RepoId, req.Branch, adopt: true, by: "operator"),
                "revoke" => _arch.HandOver(req.RepoId, req.Branch, adopt: false, by: "operator"),
                "pin" => _arch.PinRepo(req.RepoId, true, "operator"),
                "unpin" => _arch.PinRepo(req.RepoId, false, "operator"),
                _ => new Services.Arch.ArchAgentService.ToolOutcome(false, "error", "action must be adopt | revoke | pin | unpin"),
            };
        }
        return Ok(new { ok = o.Ok, status = o.Status, detail = o.Detail, data = o.Data, posture = _arch.ClaimPosture(req.RepoId) });
    }

    /// <summary>One local repo's claim posture for the dock control: availability, why,
    /// branch, adopted / pinned, the activity window.</summary>
    [HttpGet("claim")]
    public IActionResult Claim([FromQuery] string? repoId)
    {
        _logger.CountRequest();
        if (string.IsNullOrWhiteSpace(repoId)) return BadRequest(new { error = "repoId is required" });
        return Ok(_arch.ClaimPosture(repoId));
    }

    public sealed record ClaimWindowRequest(int? Minutes);

    /// <summary>The claimed rule's activity window, operator-set (0 = default 2 h).</summary>
    [HttpPost("claim-window")]
    public IActionResult ClaimWindow([FromBody] ClaimWindowRequest? req)
    {
        _logger.CountRequest();
        if (req?.Minutes is not int m || m < 0) return BadRequest(new { error = "minutes (>= 0) is required" });
        _arch.SetClaimWindowMinutes(m);
        return Ok(new { claimWindowMinutes = _arch.ClaimWindowMinutes });
    }

    public sealed record ModelRequest(string? Model);

    /// <summary>The model every arch turn runs on (openspec arch-model-fable), set from
    /// the Arch tab's model picker — the arch's counterpart of <c>POST /api/repos/{id}/provider</c>.
    /// Blank resets to the default; a non-Claude model is refused.</summary>
    [HttpPost("model")]
    public IActionResult Model([FromBody] ModelRequest? req)
    {
        _logger.CountRequest();
        if (!_arch.SetModel(req?.Model))
            return BadRequest(new { error = $"\"{req?.Model}\" is not a Claude model; the arch agent runs on Claude only.", model = _arch.Model });
        return Ok(new { model = _arch.Model });
    }

    /// <summary>Fleet status (openspec fleet-status-tab): every repo agent on every
    /// machine with branch / on-default / running / last actor / arch scope — the
    /// Management App's Status tab. Never waits on a peer (cached describes).</summary>
    /// <summary>This machine's overview as the fleet sees it (openspec fleet-overview-honest):
    /// the strip's Machine tile reads this — the same record the describe carries.</summary>
    [HttpGet("overview")]
    public IActionResult Overview()
    {
        _logger.CountRequest();
        return Ok(_arch.SelfOverview());
    }

    // ---- repo-agent requests (openspec repo-agent-requests) -----------------------------------

    /// <summary>The Agent to agent tab (Management; was "Repo Agent Requests"): every request this hub holds (its own agents' and the
    /// ones pulled from managed peers), each peer's pull status, the how-to. Pulls peers first
    /// when the last pull is older than 10 s. Readable with the gate closed.</summary>
    [HttpGet("requests")]
    public IActionResult Requests([FromQuery] bool refresh = true)
    {
        _logger.CountRequest();
        if (refresh) { try { _arch.SyncAgentRequests(ArchAgentService.RequestSyncOnRead); } catch (Exception ex) { _logger.Error($"[REQUESTS] pull failed: {ex.Message}"); } }
        return Ok(_arch.AgentRequestsView());
    }

    /// <summary>What waits for the Operator, for the approve card in an agent's chat (openspec
    /// send-as-written): pending requests, and approved send-as-written ones still on their way. One
    /// cheap read for every chat on a page — no peer is pulled for it.</summary>
    [HttpGet("requests/open")]
    public IActionResult OpenRequests()
    {
        _logger.CountRequest();
        return Ok(_arch.OpenAgentRequestsView());
    }

    public sealed record AutoSendBody(bool? Enabled = null, int? MaxPerHour = null);

    /// <summary>The approval switch (openspec send-as-written): on = briefs between agents in scope go
    /// without the Operator's approval, within the cap. Gated like every arch action.</summary>
    [HttpPost("requests/auto-send")]
    public IActionResult SetAutoSend([FromBody] AutoSendBody? body)
    {
        _logger.CountRequest();
        if (body?.Enabled is null && body?.MaxPerHour is null) return BadRequest(new { error = "enabled (true|false) or maxPerHour is required" });
        if (body.Enabled == true && GateClosed() is { } closed) return closed;
        var o = _arch.SetAutoSend(body.Enabled, body.MaxPerHour, "operator");
        if (!o.Ok) return StatusCode(StatusCodes.Status503ServiceUnavailable, new { error = o.Detail });
        return Ok(new { ok = true, status = o.Status, detail = o.Detail, autoSend = o.Data });
    }

    /// <summary>The message log (openspec send-as-written): every message that went between agents
    /// through this hub. Read-only; built from what the hub already records.</summary>
    [HttpGet("traffic")]
    public IActionResult Traffic([FromQuery] int limit = 400)
    {
        _logger.CountRequest();
        return Ok(_arch.TrafficView(limit));
    }

    /// <summary>The preflight (openspec a2a-preflight): per machine, the checks along the way a brief travels
    /// and a verdict — open / partly / blocked. <c>refresh</c> dials every peer now. Readable with the gate closed.</summary>
    [HttpGet("requests/preflight")]
    public IActionResult Preflight([FromQuery] bool refresh = true)
    {
        _logger.CountRequest();
        return Ok(_arch.PreflightView(refresh));
    }

    public sealed record PingBody(string? SourceId, string? RepoId);

    /// <summary>One real round trip: a one-line task to an agent (local or on a peer), its reply watched. Gated: it starts a turn.</summary>
    [HttpPost("requests/preflight/ping")]
    public IActionResult PreflightPing([FromBody] PingBody? body)
    {
        _logger.CountRequest();
        if (GateClosed() is { } closed) return closed;
        var o = _arch.PreflightPing(body?.SourceId, body?.RepoId);
        return o.Ok ? Ok(new { ok = true, status = o.Status, detail = o.Detail, ping = o.Data }) : BadRequest(new { error = o.Detail, status = o.Status, ping = o.Data });
    }

    [HttpGet("requests/preflight/ping/{nonce}")]
    public IActionResult PreflightPingStatus(string nonce)
    {
        _logger.CountRequest();
        var v = _arch.PreflightPingStatus(nonce);
        return v is null ? NotFound(new { error = $"no ping {nonce}" }) : Ok(v);
    }

    /// <summary>The audit trail (openspec a2a-audit-trail): every request this hub holds, step by step —
    /// recorded, decided, sent, answered, passed back — with who did each step and via what way (the MCP
    /// tool, a click, the switch, a local dock turn, the fleet route to a machine). Readable with the gate closed.</summary>
    [HttpGet("requests/audit")]
    public IActionResult RequestsAudit([FromQuery] int limit = 200)
    {
        _logger.CountRequest();
        return Ok(_arch.AuditView(limit));
    }

    /// <summary>One request's audit trail.</summary>
    [HttpGet("requests/{id}/trail")]
    public IActionResult RequestTrail(string id)
    {
        _logger.CountRequest();
        var v = _arch.RequestTrailView(id);
        return v is null ? NotFound(new { error = $"no request {id}" }) : Ok(v);
    }

    /// <summary>Approve: the request is posted into the Operator-facing arch conversation (now, or on
    /// the next engine tick when the arch is mid-turn). Gated like a send — it starts an arch turn.</summary>
    public sealed record ApproveRequestBody(bool? Drive = null, int? MaxIterations = null, string? Mode = null);

    [HttpPost("requests/{id}/approve")]
    public IActionResult ApproveRequest(string id, [FromBody] ApproveRequestBody? body = null)
    {
        _logger.CountRequest();
        if (GateClosed() is { } closed) return closed;
        // drive (openspec repo-agent-requests-goal-drive): open a goal conversation for the request instead of one message.
        // mode "send" (openspec send-as-written): deliver the brief to the named agent word for word, no arch turn.
        var o = string.Equals(body?.Mode, "send", StringComparison.OrdinalIgnoreCase)
            ? _arch.ApproveSendAsWritten(id)
            : _arch.ApproveAgentRequest(id, body?.Drive == true, body?.MaxIterations);
        if (!o.Ok) return o.Status == "unavailable" ? StatusCode(StatusCodes.Status503ServiceUnavailable, new { error = o.Detail }) : BadRequest(new { error = o.Detail });
        return Ok(new { ok = true, status = o.Status, detail = o.Detail, request = o.Data });
    }

    public sealed record DeliverRequestBody(bool? Override = null);

    /// <summary>Deliver now (openspec send-as-written): the Operator confirms the delivery of an approved brief
    /// again — the same pinned text. <c>override</c> = deliver although he is working in the target.</summary>
    [HttpPost("requests/{id}/deliver")]
    public IActionResult DeliverRequest(string id, [FromBody] DeliverRequestBody? body = null)
    {
        _logger.CountRequest();
        if (GateClosed() is { } closed) return closed;
        var o = _arch.ReconfirmBriefDelivery(id, body?.Override == true);
        if (!o.Ok) return o.Status == "unavailable" ? StatusCode(StatusCodes.Status503ServiceUnavailable, new { error = o.Detail }) : BadRequest(new { error = o.Detail });
        return Ok(new { ok = true, status = o.Status, detail = o.Detail, request = o.Data });
    }

    /// <summary>Cancel the delivery of an approved brief that has not been delivered.</summary>
    [HttpPost("requests/{id}/cancel")]
    public IActionResult CancelRequestDelivery(string id)
    {
        _logger.CountRequest();
        var o = _arch.CancelBriefDelivery(id);
        if (!o.Ok) return o.Status == "unavailable" ? StatusCode(StatusCodes.Status503ServiceUnavailable, new { error = o.Detail }) : BadRequest(new { error = o.Detail });
        return Ok(new { ok = true, status = o.Status, detail = o.Detail, request = o.Data });
    }

    /// <summary>Dismiss: closed for good; the arch never sees it.</summary>
    [HttpPost("requests/{id}/dismiss")]
    public IActionResult DismissRequest(string id)
    {
        _logger.CountRequest();
        var o = _arch.DismissAgentRequest(id);
        if (!o.Ok) return o.Status == "unavailable" ? StatusCode(StatusCodes.Status503ServiceUnavailable, new { error = o.Detail }) : BadRequest(new { error = o.Detail });
        return Ok(new { ok = true, status = o.Status, detail = o.Detail, request = o.Data });
    }

    [HttpGet("fleet/status")]
    public IActionResult FleetStatus()
    {
        _logger.CountRequest();
        return Ok(_arch.FleetStatus());
    }

    /// <summary>The fleet's network topology as the arch sees it (openspec fleet-proxy):
    /// machines, the addresses they dial / report, and proxy roles — for the Fleet topology tab.</summary>
    [HttpGet("fleet/topology")]
    public IActionResult FleetTopology()
    {
        _logger.CountRequest();
        return Ok(_arch.FleetTopology());
    }

    /// <summary>On-demand scoreboard for one fleet machine (openspec fleet-status-panels):
    /// self when <c>sourceId</c> is omitted/self, else a peer relayed over the fleet client.
    /// NOT part of the periodic fleet poll — the Scoreboard tab calls this only when opened
    /// (and on its Refresh button); answers are cached a few minutes.</summary>
    /// <summary>Repo-agent subagents across the fleet (openspec repo-agent-subagents): the summary of
    /// every agent that has subagents (no network), or one machine's / repo's list with the selected
    /// subagent's last messages (a peer is read through its peer API).</summary>
    [HttpGet("fleet/goal-conversations")]
    public IActionResult FleetSubagents([FromQuery] string? sourceId = null, [FromQuery] string? repoId = null, [FromQuery] string? id = null, [FromQuery] int tail = 6)
    {
        _logger.CountRequest();
        if (sourceId is null && repoId is null && id is null) return Ok(_arch.FleetSubagentSummary());
        var o = _arch.FleetSubagents(sourceId, repoId, id, tail);
        return Ok(new { ok = o.Ok, status = o.Status, detail = o.Detail, data = o.Data });
    }

    [HttpGet("fleet/scoreboard")]
    public IActionResult FleetScoreboard([FromQuery] string? sourceId, [FromQuery] string? window)
    {
        _logger.CountRequest();
        return Ok(_arch.FleetScoreboard(sourceId, window));
    }

    public sealed record FleetProvisionRequest(string? SourceId, string? Machine, string? Url, string? Name, string? ParentFolder, string? DefaultBranch);

    /// <summary>Provision a repo agent from the dashboard (openspec provision-repo-agent): the
    /// Status tab's per-machine "New repo agent…" form, or curl. The same code path as the arch
    /// tool minus the armed-loop rule — the Operator is the actor. <c>sourceId</c> (or
    /// <c>machine</c>) names the target; omitted / "self" = this harness, which is also what
    /// <c>POST /api/fleet/provision-repo</c> means on EVERY harness.</summary>
    [HttpPost("fleet/provision")]
    [HttpPost("/api/fleet/provision-repo")]
    public IActionResult FleetProvision([FromBody] FleetProvisionRequest? req)
    {
        _logger.CountRequest();
        if (GateClosed() is { } closed) return closed;
        string? machine = null;
        if (!string.IsNullOrWhiteSpace(req?.SourceId) && req.SourceId != Services.Events.CollectorService.SelfId)
        {
            var src = _collector.ListSources().FirstOrDefault(s => s.Id == req.SourceId);
            if (src is null) return NotFound(new { ok = false, status = "error", detail = "unknown source", data = (object?)null });
            machine = src.Label;
        }
        else if (!string.IsNullOrWhiteSpace(req?.Machine)) machine = req.Machine;
        var o = _arch.ProvisionRepoAgent(machine, req?.Url, req?.Name, req?.ParentFolder, req?.DefaultBranch, requireArmed: false);
        return Ok(new { ok = o.Ok, status = o.Status, detail = o.Detail, data = o.Data });
    }

    public sealed record FleetUpgradeRequest(string? SourceId, string? Ref);

    /// <summary>Operator-triggered peer upgrade from the Fleet card (openspec
    /// arch-peer-upgrades): same posture as the arch tool minus the armed-loop rule.</summary>
    [HttpPost("fleet/upgrade")]
    public IActionResult FleetUpgrade([FromBody] FleetUpgradeRequest? req)
    {
        _logger.CountRequest();
        if (GateClosed() is { } closed) return closed;
        var src = _collector.ListSources().FirstOrDefault(s => s.Id == req?.SourceId);
        if (src is null) return NotFound(new { error = "unknown source" });
        var o = _arch.UpgradePeer(src.Label, req?.Ref, requireArmed: false);
        return Ok(new { ok = o.Ok, status = o.Status, detail = o.Detail, data = o.Data });
    }

    // ---- conversation ------------------------------------------------------------

    /// <summary>The arch conversation transcript, annotated with each user
    /// message's actor (human | wake). <c>tail=N</c> (openspec arch-chat-window) returns
    /// only the last N messages plus <c>total</c>, so a page that renders the recent
    /// window — like a repo-agent dock — polls a small payload however long the thread
    /// is and can say exactly how many older messages "Show earlier" stands for.</summary>
    [HttpGet("messages")]
    public IActionResult Messages([FromQuery] string? sessionId = null, [FromQuery] string? conv = null, [FromQuery] int? tail = null)
    {
        _logger.CountRequest();
        if (UnknownConversation(conv, out var key) is { } missing) return missing;
        var sid = string.IsNullOrWhiteSpace(sessionId) ? _arch.ResolveArchSessionId(key) : sessionId;
        if (sid is null) return Ok(new { sessionId = (string?)null, messages = Array.Empty<object>(), total = 0 });
        var messages = _sessions.GetMessages(_arch.HomePath, sid);
        var annotated = MessageActors.Annotate(messages, _audit.Recent(5000), key, ArchAgentService.ActorHuman);
        // The tool calls of every finished turn ride with the assistant message that answered it
        // (openspec arch-chat-tool-calls-history) — the live steps used to vanish at reload.
        var withCalls = ArchTranscriptViews.AttachToolCalls(annotated, _sessions.GetToolCallHistory(_arch.HomePath, sid));
        var (items, total) = TranscriptWindow.Tail(withCalls, tail);
        return Ok(new { sessionId = sid, messages = items, total });
    }

    /// <summary>The Arch tab's History lane (openspec: add-arch-tool-history):
    /// every tool call of the arch conversation at full fidelity — the complete
    /// arguments, the result text (clipped past a budget, and said so), both
    /// timestamps, the elapsed time — grouped under the user turn that caused it,
    /// with that turn's actor (human | wake) restored from the audit exactly like
    /// the transcript's. Reconstructed from the session transcript on disk, so it
    /// is complete after a reload; the page overlays the running turn live. A
    /// harness tool (<c>mcp__arch__x</c>) is reported as server <c>arch</c> with
    /// its short name; anything else as <c>builtin</c>.</summary>
    /// <summary><c>limit</c> (openspec arch-chat-tool-calls-history): the most recent N calls —
    /// the default <see cref="ArchTranscriptViews.DefaultHistoryLimit"/> keeps a long conversation
    /// from freezing the lane; <c>0</c> (or the lane's "load all") is the whole history. The
    /// reply carries <c>total</c> and <c>truncated</c> so the lane can say what it left out.</summary>
    [HttpGet("tool-calls")]
    public IActionResult ToolCalls([FromQuery] string? sessionId = null, [FromQuery] string? conv = null, [FromQuery] int? limit = null)
    {
        _logger.CountRequest();
        if (UnknownConversation(conv, out var key) is { } missing) return missing;
        var sid = string.IsNullOrWhiteSpace(sessionId) ? _arch.ResolveArchSessionId(key) : sessionId;
        if (sid is null) return Ok(new { sessionId = (string?)null, calls = Array.Empty<object>(), turns = Array.Empty<object>(), total = 0, truncated = false, limit = limit ?? ArchTranscriptViews.DefaultHistoryLimit });
        return Ok(ArchTranscriptViews.ToolCallsPayload(sid, _sessions.GetToolCallHistory(_arch.HomePath, sid), limit,
            "mcp__arch__", "arch", _audit.Recent(5000), key, ArchAgentService.ActorHuman));
    }

    public sealed record SendRequest(string? Text);

    [HttpPost("send")]
    public IActionResult Send([FromBody] SendRequest? req, [FromQuery] string? conv = null)
    {
        _logger.CountRequest();
        if (GateClosed() is { } closed) return closed;
        if (UnknownConversation(conv, out var key) is { } missing) return missing;
        if (req is null || string.IsNullOrWhiteSpace(req.Text)) return BadRequest(new { error = "text is required" });
        var (ok, error, session) = _arch.SendToArch(key, req.Text);
        if (!ok) return StatusCode(StatusCodes.Status409Conflict, new { error });
        return Ok(new { sent = true, lastSeq = session!.LastSeq });
    }

    /// <summary>Reattach to the arch run's event stream (same contract as
    /// <c>GET /api/chat/stream</c>): replay after <paramref name="after"/>, then live.</summary>
    [HttpGet("stream")]
    public async Task Stream([FromQuery] int after = 0, [FromQuery] string? conv = null)
    {
        _logger.CountRequest();
        var session = _runs.Get(ArchAgentService.KeyOrDefault(conv));
        if (session is null)
        {
            Response.StatusCode = StatusCodes.Status404NotFound;
            await Response.WriteAsJsonAsync(new { error = "No arch run yet." });
            return;
        }
        Response.StatusCode = StatusCodes.Status200OK;
        Response.ContentType = "text/event-stream";
        Response.Headers.CacheControl = "no-cache";
        Response.Headers.Connection = "keep-alive";
        try
        {
            await foreach (var json in session.StreamAsync(after, HttpContext.RequestAborted))
            {
                var bytes = Encoding.UTF8.GetBytes($"data: {json}\n\n");
                await Response.Body.WriteAsync(bytes, HttpContext.RequestAborted);
                await Response.Body.FlushAsync(HttpContext.RequestAborted);
            }
        }
        catch (OperationCanceledException)
        {
            // Client detached; the arch turn keeps running.
        }
    }

    /// <summary>Stops the arch agent's CURRENT turn (kills its CLI). Distinct from
    /// disarm: this is the chat Stop button for the arch conversation.</summary>
    [HttpPost("stop-turn")]
    public IActionResult StopTurn([FromQuery] string? conv = null)
    {
        _logger.CountRequest();
        var session = _runs.Get(ArchAgentService.KeyOrDefault(conv));
        if (session is null || session.Status != "running")
            return NotFound(new { error = "No running arch turn." });
        session.RequestStop();
        return Ok(new { stopped = true });
    }

    // ---- scope + loop ---------------------------------------------------------------

    /// <summary><c>fleet</c> = managed agents on subscribed harnesses as keys
    /// <c>sourceId/repoId</c>; omitted = leave the fleet scope as it is (older
    /// callers), empty list = clear it.</summary>
    public sealed record ScopeRequest(List<string>? RepoIds, List<string>? Fleet);

    [HttpPost("scope")]
    public IActionResult Scope([FromBody] ScopeRequest? req)
    {
        _logger.CountRequest();
        if (GateClosed() is { } closed) return closed;
        _arch.SetScope(req?.RepoIds ?? new List<string>(), req?.Fleet);
        return Ok(BuildState());
    }

    /// <summary>The arch agent's one on/off (openspec arch-arm-control): GET = armed?, what holds it,
    /// what ended it last and why, and what would block arming; POST { armed } = the switch —
    /// true arms the standing wake loop (on its conversation, "Standing loop" when there is none),
    /// false stops every running arch loop.</summary>
    [HttpGet("armed")]
    public IActionResult ArmedState()
    {
        _logger.CountRequest();
        return Ok(_arch.ArmStatus());
    }

    public sealed record ArmedRequest(bool Armed);

    [HttpPost("armed")]
    public IActionResult SetArmed([FromBody] ArmedRequest? req)
    {
        _logger.CountRequest();
        if (req is null) return BadRequest(new { error = "armed: true | false" });
        try { return Ok(_arch.SetArmed(req.Armed)); }
        catch (InvalidOperationException ex) { return BadRequest(new { error = ex.Message, state = _arch.ArmStatus() }); }
    }

    public sealed record LoopRequest(string? Action, string? Mode, int? MaxIterations, int? QuietSeconds = null);

    /// <summary><c>action</c> = arm | disarm | stop | mode. Arm bootstraps the home,
    /// pins the conversation and resets the watermark (no replay); disarm is the
    /// kill switch for the arch agent — no further sends, running repo turns finish.</summary>
    [HttpPost("loop")]
    public IActionResult Loop([FromBody] LoopRequest? req, [FromQuery] string? conv = null)
    {
        _logger.CountRequest();
        if (GateClosed() is { } closed) return closed;
        if (UnknownConversation(conv, out var key) is { } missing) return missing;
        switch ((req?.Action ?? "").ToLowerInvariant())
        {
            case "arm":
            case "start":
                // Local repos or agents on subscribed harnesses — either makes a scope (fleet D3).
                if (_arch.ManagedRepoIds().Count + _arch.ManagedFleet().Count == 0)
                    return BadRequest(new { error = "pick at least one managed repo (on this or another machine) before arming" });
                try { _arch.Arm(key, req?.Mode, req?.MaxIterations); }
                catch (InvalidOperationException ex) { return BadRequest(new { error = ex.Message }); }
                break;
            case "disarm":
            case "stop":
                _arch.Disarm(key);
                break;
            case "quiet":
                // The driven loops' quiet floor (openspec arch-driven-loops): how long a
                // repeat waits for a wake before the arch agent is nudged anyway.
                if (req?.QuietSeconds is not { } qs || qs < 30)
                    return BadRequest(new { error = "quietSeconds must be at least 30" });
                _arch.SetDrivenQuietSeconds(qs);
                break;
            case "mode":
                if (string.IsNullOrWhiteSpace(req?.Mode))
                    return BadRequest(new { error = "the mode action needs a mode (suggest | drive)" });
                if (_loops.SetMode(key, req.Mode) is null)
                    return NotFound(new { error = "the arch loop has never been armed" });
                break;
            default:
                return BadRequest(new { error = $"unknown action \"{req?.Action}\"" });
        }
        return Ok(BuildState(key));
    }

    // ---- tools lane ---------------------------------------------------------------------

    /// <summary>The Arch tab's Tools lane (openspec: add-arch-agent, D7/D9): the
    /// catalogue the arch session sees on <c>tools/list</c> — the same objects the
    /// MCP server serves, so the lane can never drift from the real surface — plus
    /// per-tool usage read back from the action audit (kind <c>arch</c>, outcome
    /// <c>arch-tool</c>, phase = tool name) and the built-in tools the session is
    /// denied. Nothing here is configurable: the set is fixed by the harness.
    /// Every conversation is offered the same catalogue.</summary>
    [HttpGet("tools")]
    public IActionResult Tools([FromQuery] string? conv = null)
    {
        _logger.CountRequest();
        var key = ArchAgentService.KeyOrDefault(conv);
        var calls = _audit.Recent(5000)
            .Where(e => e.Kind == ArchAgentService.AuditKind && e.Outcome == ArchAgentService.AuditOutcomeTool)
            .ToList(); // newest first
        var tools = ArchMcpServer.ToolsList().Select(t =>
        {
            var name = t?["name"]?.GetValue<string>() ?? "";
            var mine = calls.Where(e => e.Phase == name).ToList();
            var last = mine.FirstOrDefault();
            return new
            {
                name,
                callName = $"mcp__arch__{name}",
                description = t?["description"]?.GetValue<string>() ?? "",
                inputSchema = t?["inputSchema"],
                calls = mine.Count,
                lastAt = last?.At,
                lastOutcome = last?.AnsweredMessage,
                lastRepo = last is null || ArchAgentService.IsArchKey(last.RepoId) ? null : last.RepoName,
            };
        }).ToList();
        return Ok(new
        {
            server = new
            {
                name = "arch",
                transport = "http",
                url = "/api/arch/mcp",
                protocolVersion = ArchMcpServer.ProtocolVersion,
                tokenSet = !string.IsNullOrEmpty(_arch.McpToken),
            },
            conversation = key,
            policy = "full",
            tools,
            withheldTools = Array.Empty<string>(),
            catalogueCount = ArchMcpServer.ToolsList().Count,
            disallowedTools = ArchAgentService.DisallowedTools,
            totalCalls = calls.Count,
            managedCount = _arch.ManagedRepoIds().Count + _arch.ManagedFleet().Count,
            home = new { path = _arch.HomePath, exists = _arch.HomeExists },
        });
    }

    /// <summary>Readiness of the arch tool surface, in the shape of the repo
    /// dock's Birokrat preflight: pass/fail rows plus <c>ready</c>. Checks the
    /// live objects, not a saved config — there is none.</summary>
    [HttpGet("tools/preflight")]
    public IActionResult ToolsPreflight()
    {
        _logger.CountRequest();
        var checks = new List<PreflightCheck>();
        void Add(string id, bool ok, string detail, bool skipped = false) =>
            checks.Add(new PreflightCheck(id, ok, skipped, detail));

        // 1. The MCP server answers tools/list with the full catalogue (in-process,
        //    same handler the HTTP route calls).
        int listed = 0;
        try
        {
            var reply = _mcp.Handle(new JsonObject { ["jsonrpc"] = "2.0", ["id"] = 1, ["method"] = "tools/list" });
            listed = (reply.Body?["result"]?["tools"] as JsonArray)?.Count ?? 0;
        }
        catch { listed = 0; }
        var expected = ArchMcpServer.ToolsList().Count;
        Add("mcp", listed == expected && listed > 0, $"{listed}/{expected} tools at POST /api/arch/mcp");

        // 2. The per-process bearer token the run's --mcp-config carries validates.
        var token = _arch.McpToken;
        Add("token", !string.IsNullOrEmpty(token) && _arch.ValidateMcpToken(token),
            string.IsNullOrEmpty(token) ? "no token" : $"per-process bearer, {token.Length} hex chars, minted at startup");

        // 3. Home repo (memory tools write there). Missing before the first arm is
        //    not a fault — arming creates it — so it is reported as skipped.
        var homeExists = _arch.HomeExists;
        Add("home", homeExists, homeExists ? _arch.HomePath : $"{_arch.HomePath} — created on first arm", skipped: !homeExists);

        // 4. At least one managed repo, or list_agents/send_task have nothing to act on.
        var managedLocal = _arch.ManagedRepoIds().Count;
        var managedFleet = _arch.ManagedFleet().Count;
        var managed = managedLocal + managedFleet;
        Add("scope", managed > 0, managed > 0
            ? $"{managedLocal} managed repo(s) here{(managedFleet > 0 ? $" + {managedFleet} on other machines" : "")}"
            : "no managed repos — pick some in the scope picker");

        // 5. The autopilot gate and kill switch, which every arch action is behind.
        var gate = _gate.Enabled;
        var kill = _config.Get().Enabled;
        Add("gate", gate && kill, !gate ? "operator gate closed (host GUI)" : !kill ? "autopilot kill switch off" : "gate open, kill switch on");

        // 6. Fleet (openspec add-fleet-arch-agent): one row per subscribed harness
        //    that is in scope — its peer API must answer for sends to work. A
        //    subscribed harness NOT in scope is informational (skipped).
        var inScope = _arch.ManagedFleet().Select(k => Services.Arch.ArchStateStore.ParseFleetKey(k)!.Value.SourceId).ToHashSet(StringComparer.Ordinal);
        foreach (var s in _collector.ListSources().Where(s => s.Kind == "remote"))
        {
            var peer = _fleet.Snapshot(s.Id);
            var used = inScope.Contains(s.Id);
            var ok = peer.Reachable && (!used || s.AllowSends);
            var detail = peer.Reachable
                ? $"{s.Label}: peer API ok (build {peer.Info?.Version}, accepts sends: {(peer.Info?.AcceptsSends == true ? "yes" : "no")}){(s.AllowSends ? ", sends allowed" : ", sends not allowed here")}"
                : $"{s.Label}: {peer.Status}{(peer.Detail is null ? "" : " — " + peer.Detail)}";
            Add("fleet:" + s.Id, ok, detail, skipped: !used && !ok);
        }

        var ready = checks.All(c => c.Ok || c.Skipped);
        return Ok(new { ready, checks = checks.Select(c => new { id = c.Id, ok = c.Ok, skipped = c.Skipped, detail = c.Detail }) });
    }

    private sealed record PreflightCheck(string Id, bool Ok, bool Skipped, string Detail);

    // ---- MCP ----------------------------------------------------------------------------

    /// <summary>Streamable-HTTP MCP endpoint for the arch session. Exempt from
    /// the password middleware; the bearer token is the credential.</summary>
    [HttpPost("mcp")]
    public async Task<IActionResult> Mcp([FromQuery] string? conv = null)
    {
        if (!Authorized()) return Unauthorized(new { error = "bad or missing arch MCP token" });
        JsonNode? body;
        try
        {
            using var reader = new StreamReader(Request.Body, Encoding.UTF8);
            var text = await reader.ReadToEndAsync();
            body = string.IsNullOrWhiteSpace(text) ? null : JsonNode.Parse(text);
        }
        catch (Exception ex)
        {
            return BadRequest(new { jsonrpc = "2.0", id = (object?)null, error = new { code = -32700, message = $"parse error: {ex.Message}" } });
        }
        // The calling conversation (the ?conv= the harness wrote into the run's MCP URL):
        // the goal-plan tools key their owner rule on it (openspec goal-step-plan).
        var reply = _mcp.Handle(body, ArchAgentService.KeyOrDefault(conv));
        Response.Headers["Mcp-Session-Id"] = "arch";
        if (reply.Body is null) return StatusCode(reply.Status);
        return new ContentResult { StatusCode = reply.Status, ContentType = "application/json", Content = reply.Body.ToJsonString() };
    }

    [HttpGet("mcp")]
    public IActionResult McpGet() => StatusCode(StatusCodes.Status405MethodNotAllowed);

    [HttpDelete("mcp")]
    public IActionResult McpDelete() => Authorized() ? Ok() : Unauthorized();

    private bool Authorized()
    {
        var auth = Request.Headers.Authorization.FirstOrDefault() ?? "";
        const string prefix = "Bearer ";
        return auth.StartsWith(prefix, StringComparison.OrdinalIgnoreCase) && _arch.ValidateMcpToken(auth[prefix.Length..].Trim());
    }
}
