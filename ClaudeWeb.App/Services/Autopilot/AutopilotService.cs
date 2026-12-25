using System.Collections.Concurrent;
using ClaudeWeb.Services.Arch;
using ClaudeWeb.Services.Chat;
using ClaudeWeb.Services.Dock;
using ClaudeWeb.Services.Logging;
using ClaudeWeb.Services.Prompts;
using ClaudeWeb.Services.Repositories;
using Microsoft.Extensions.Hosting;

namespace ClaudeWeb.Services.Autopilot;

/// <summary>
/// The engine (plans/loop-autopilot-engine.md; openspec: unify-loop-types revision 2).
/// A hosted <see cref="BackgroundService"/> that, every ~10s, looks at each agent
/// (repo) with an ACTIVE loop instance that is idle, reads its last assistant
/// message, and asks the instance's <see cref="ILoop"/> implementation (💡
/// suggestion / 📋 recipe / 🎯 goal / 🗒️ queue) for exactly one decision — hold, stop, or
/// propose-a-prompt. The engine owns only MECHANICS, applied uniformly to every
/// kind: idle detection, per-message dedup, the cap check before any drive-mode
/// send, sending, pending-prompt recording, intercept/log/audit records.
///
/// A proposed prompt dispatches on the instance's MODE: <b>drive</b> sends it
/// (resuming the agent's session through the same <see cref="CliRunnerService"/>
/// path the chat UI uses, capped and audited); <b>suggest</b> records it as the
/// instance's pending prompt for the human to send from the composer — the loop
/// advances only when the agent's reply changes.
///
/// The gate (threshold + kill switch + operator gate) lives in
/// <see cref="AutopilotConfigStore"/>/<see cref="AutopilotGate"/> and is applied
/// before any send: ambiguity or risk → escalate/hold, never auto-send.
///
/// It reads the last message from the on-disk transcript (the same source as
/// discovery); when a drive send's reply is missing there — the CLI can stream
/// a reply without ever persisting it — it falls back to the reply text the run
/// buffer witnessed (openspec: fix-loop-verify-stale-reply).
/// </summary>
public class AutopilotService : BackgroundService
{
    private static readonly TimeSpan Interval = TimeSpan.FromSeconds(10);
    private const int MaxLog = 50;
    private const int MaxIntercepts = 50;
    // The looped-agent escalation marker (docs/loop-driven-agent-convention.md): a
    // driven agent ends its reply with "NEEDS_HUMAN: <question>" when blocked on a
    // decision only the human can make. Deterministic string match, like the sentinel.
    public const string NeedsHumanMarker = "NEEDS_HUMAN:";

    private readonly RepositoryRegistry _repos;
    private readonly SessionService _sessions;
    private readonly RunSessionService _runs;
    private readonly CliRunnerService _cli;
    private readonly AutopilotConfigStore _config;
    private readonly LoopConfigStore _loops;
    private readonly AutopilotGate _operatorGate;
    private readonly PromptClassifier _brain;
    private readonly CliPromptClassifier _cliBrain;
    private readonly AutopilotDiscoveryService _discovery;
    private readonly PromptsService _prompts;
    private readonly AutopilotAuditLog _audit;
    private readonly DockRegistry _dock;
    private readonly BriefingRulesStore _briefing;
    private readonly FooterClausesService _footerClauses;
    private readonly FlagsStore _flags;
    private readonly Logger _logger;

    private readonly ConcurrentDictionary<string, AgentState> _states = new();
    // The assistant-message snippet each drive send was decided against. DEBUG
    // EVIDENCE ONLY since fix-loop-verify-stale-reply: reply freshness is temporal
    // (LastSentAt vs the reply's timestamp), never textual — snippet equality both
    // deadlocks on identical re-replies and mistakes ANY moved text (a synthetic
    // repair line, another writer) for the reply to our send.
    private readonly ConcurrentDictionary<string, string> _lastDriveSent = new();
    // The last RAW prompt sent per key (openspec arch-driven-loops): the arch policy
    // paces a repeat of it by wakes. In-memory only — after a restart the first
    // repeat goes out at once, which is the harmless direction.
    private readonly ConcurrentDictionary<string, string> _lastDrivenPrompt = new();
    // DRIVE no-reply escape (fix-loop-noreply-stall; reworked by
    // fix-loop-verify-stale-reply): a run can complete without a reply landing
    // anywhere — an empty completion (seen live 2026-07-27), or a streamed reply
    // the CLI never persisted AND a restart dropped the run buffer. _driveNoReply
    // marks "run finished, no fresh reply" for one grace tick (covers transcript
    // flush); on the next tick the kind decides again with NO reply text (it
    // re-proposes its phase's prompt — stale text is never judged).
    // _driveNoReplyMisses counts consecutive reply-less runs so a pathological
    // agent stops (error/no-reply) instead of burning turns.
    private readonly ConcurrentDictionary<string, byte> _driveNoReply = new();
    private readonly ConcurrentDictionary<string, int> _driveNoReplyMisses = new();
    private const int MaxNoReplyRetries = 2;
    // Per-repo guard for SUGGEST mode: the snippet a pending proposal was recorded
    // against. Until the agent's reply changes, the instance is not re-decided —
    // this is what "the loop advances when the reply changes" means, and it keeps a
    // goal loop's phase from oscillating while its verification prompt sits unsent.
    private readonly ConcurrentDictionary<string, string> _suggestWait = new();
    // Queue kind, SUGGEST mode (openspec: queue-based-loop, D2): the stash item a
    // pending queue proposal was read from. Consume-on-land for a pend means "when
    // the pend's wait breaks" — the human sent it from the composer and the agent's
    // reply moved — so the ref rides here until that tick. In-memory like the
    // guards: a restart or re-arm forgets it and the item simply stays in the
    // stash (lossless, re-proposed from the head).
    private readonly ConcurrentDictionary<string, (StashRef Ref, string StepText)> _pendingConsume = new();
    // The ArmedAt stamp last seen per repo — a change means a re-arm, which
    // resets both guards above (see Tick).
    private readonly ConcurrentDictionary<string, long> _armGen = new();
    // The reply timestamp whose FLAG: lines were last lifted per repo, so a reply
    // that gets re-seen across ticks (e.g. while a suggest-mode loop waits) is
    // mined for flags exactly once. Keyed by timestamp, not arm generation: a
    // re-arm over the same trailing reply must not re-record its flags.
    private readonly ConcurrentDictionary<string, DateTime> _lastFlagMined = new();
    private readonly object _logGate = new();
    private readonly LinkedList<LogEntry> _log = new();
    // The live "Intercepted" feed: one entry per NEW agent message the engine grabs
    // and processes. Newest-first, capped. Dedup by repo+snippet so the same idle
    // message isn't re-intercepted every tick.
    private readonly object _interceptGate = new();
    private readonly LinkedList<InterceptEvent> _intercepts = new();
    private readonly ConcurrentDictionary<string, string> _lastIntercepted = new();

    // Kind name -> semantics implementation (revision 2, D7). Resolved once from DI.
    private readonly IReadOnlyDictionary<string, ILoop> _kinds;
    // The arch agent (openspec: add-arch-agent): its wake source + the arch turn's tools.
    private readonly ArchAgentService _arch;
    private readonly Agents.RepoSubagentService? _subagents;   // repo-agent subagents (openspec repo-agent-subagents)
    private readonly MainConversationStore? _main;               // the repo agent's main conversation (openspec repo-agent-subagents)

    public AutopilotService(
        RepositoryRegistry repos, SessionService sessions, RunSessionService runs,
        CliRunnerService cli, AutopilotConfigStore config, LoopConfigStore loops,
        AutopilotGate operatorGate, PromptClassifier brain, CliPromptClassifier cliBrain,
        AutopilotDiscoveryService discovery,
        PromptsService prompts, AutopilotAuditLog audit, DockRegistry dock,
        BriefingRulesStore briefing, FlagsStore flags, FooterClausesService footerClauses,
        ArchAgentService arch, IEnumerable<ILoop> kinds, Logger logger, Agents.RepoSubagentService? subagents = null, MainConversationStore? main = null)
    {
        _subagents = subagents;
        _main = main;
        _repos = repos;
        _sessions = sessions;
        _runs = runs;
        _cli = cli;
        _config = config;
        _loops = loops;
        _briefing = briefing;
        _flags = flags;
        _footerClauses = footerClauses;
        _operatorGate = operatorGate;
        _brain = brain;
        _cliBrain = cliBrain;
        _discovery = discovery;
        _prompts = prompts;
        _audit = audit;
        _dock = dock;
        _logger = logger;
        _kinds = kinds.ToDictionary(k => k.Kind);
        _arch = arch;

        DrainLegacyArming();
    }

    /// <summary>Legacy autopilot.json ArmedRepoIds are DROPPED, not migrated
    /// (openspec: fix-loop-arm-freshness): a loop is armed only by an explicit user
    /// action, never by startup — the old drain silently resurrected armed
    /// suggestion loops the user never asked for this session. Clears the legacy
    /// list once, logging what was dropped.</summary>
    private void DrainLegacyArming()
    {
        var cfg = _config.Get();
        if (cfg.ArmedRepoIds.Count == 0) return;
        _logger.Info($"[LOOP] dropping legacy armed repos without arming (loops are off by default): {string.Join(", ", cfg.ArmedRepoIds)}");
        _config.ClearLegacyArming();
    }

    // The brain's label space is the user's EDITABLE custom prompts, enriched by a
    // mining pass over history. Mining scans every transcript, so only its RESULT is
    // cached (refreshed every few minutes); the label space itself is rebuilt from the
    // CURRENT custom-prompt list on every call (cheap), so an edit on the Routine-prompts
    // tab takes effect on the very next tick instead of waiting out the cache.
    private static readonly TimeSpan DiscoveryRefresh = TimeSpan.FromMinutes(5);
    private readonly object _routineGate = new();
    private AutopilotDiscoveryService.DiscoveryResult _mined =
        new(0, 0, Array.Empty<AutopilotDiscoveryService.RoutinePrompt>());
    private DateTimeOffset _minedAt = DateTimeOffset.MinValue;
    private bool _miningInFlight; // guarded by _routineGate

    /// <summary>The brain's current label space — the user's custom prompts, enriched by
    /// the (cached) mining pass. Cheap; safe to call every tick and from the API.</summary>
    public IReadOnlyList<PromptClassifier.Routine> Routines() => Routines(DateTimeOffset.UtcNow);

    private IReadOnlyList<PromptClassifier.Routine> Routines(DateTimeOffset now)
    {
        // Mining scans every transcript (~50s warm / ~2min cold) — it must never run
        // on the tick path or block an API caller (openspec fix-startup-handle-race):
        // return the cached result immediately and refresh via a single-flight
        // background task. Until the first pass lands, the label space is the user's
        // custom prompts alone.
        AutopilotDiscoveryService.DiscoveryResult mined;
        var startRefresh = false;
        lock (_routineGate)
        {
            mined = _mined;
            if (now - _minedAt >= DiscoveryRefresh && !_miningInFlight)
                _miningInFlight = startRefresh = true;
        }

        if (startRefresh)
        {
            _ = Task.Run(() =>
            {
                var sw = System.Diagnostics.Stopwatch.StartNew();
                try
                {
                    _logger.Info("[AUTOPILOT] mining transcripts in background...");
                    var fresh = _discovery.Discover();
                    lock (_routineGate) { _mined = fresh; _minedAt = DateTimeOffset.UtcNow; }
                    _logger.Info($"[AUTOPILOT] mining done in {sw.Elapsed.TotalSeconds:0}s " +
                        $"({fresh.Routines.Count} routine prompts from {fresh.SessionsScanned} sessions)");
                }
                catch (Exception ex)
                {
                    // Keep the previous cache; the stale _minedAt retries next call.
                    _logger.Error($"[AUTOPILOT] discovery refresh failed (keeping previous): {ex.Message}");
                }
                finally
                {
                    lock (_routineGate) _miningInFlight = false;
                }
            });
        }

        return PromptClassifier.BuildRoutines(_prompts.List(), mined);
    }

    /// <param name="Decision">off | running | idle | suggestion | escalate | paused | sent.</param>
    public sealed record AgentState(
        string RepoId, string RepoName, bool Armed, string Decision,
        string? Label, double Confidence, string Reason, string LastMessage, long UpdatedAt);

    public sealed record LogEntry(long At, string RepoName, string Outcome, string? Label, double Confidence);

    public IReadOnlyList<AgentState> States() =>
        _states.Values.OrderBy(s => s.RepoName, StringComparer.OrdinalIgnoreCase).ToList();

    public IReadOnlyList<LogEntry> Log()
    {
        lock (_logGate) return _log.ToList();
    }

    /// <summary>One intercepted agent message as it moves through the engine.
    /// Mutable so the auto-send path can flip <see cref="Phase"/> to "done" when
    /// the resumed run actually finishes (a real, multi-second in-flight window).
    /// <para><b>Phase</b>: processing | done. <b>Outcome</b> (null while processing):
    /// suggested | escalated | sent.</para></summary>
    public sealed class InterceptEvent
    {
        public required string Id { get; init; }
        public required long At { get; init; }
        public required string RepoId { get; init; }
        public required string RepoName { get; init; }
        public required string Snippet { get; init; }
        public string Phase { get; set; } = "processing";
        public string? Outcome { get; set; }
        public string? Label { get; set; }
        public double Confidence { get; set; }
        public long? DoneAt { get; set; }
    }

    public IReadOnlyList<InterceptEvent> Intercepts()
    {
        lock (_interceptGate) return _intercepts.ToList();
    }

    /// <summary>A point-in-time dump of the engine's per-repo IN-MEMORY evidence for
    /// the loop debug bundle (openspec: add-loop-debug-handoff) — the state that
    /// explains "why didn't it tick" and lives nowhere on disk: the busy flag, the
    /// current decision + hold reason, and the dedup guards that hold a loop until
    /// the agent's reply changes.</summary>
    public sealed record EngineDebug(
        bool Busy, double TickSeconds, AgentState? State,
        string? LastDriveSentSnippet, string? SuggestWaitSnippet,
        long? ArmGenerationSeen, string? LastInterceptedSnippet,
        IReadOnlyList<InterceptEvent> Intercepts, IReadOnlyList<LogEntry> Log);

    public EngineDebug DebugSnapshot(string repoId, string? repoName)
    {
        List<InterceptEvent> intercepts;
        lock (_interceptGate)
            intercepts = _intercepts.Where(i => i.RepoId == repoId).Take(10).ToList();
        List<LogEntry> log;
        lock (_logGate)
            log = _log.Where(l => l.RepoName == repoName).Take(10).ToList();
        return new EngineDebug(
            _runs.IsBusy(repoId),
            Interval.TotalSeconds,
            _states.TryGetValue(repoId, out var s) ? s : null,
            _lastDriveSent.TryGetValue(repoId, out var d) ? d : null,
            _suggestWait.TryGetValue(repoId, out var w) ? w : null,
            _armGen.TryGetValue(repoId, out var g) ? g : null,
            _lastIntercepted.TryGetValue(repoId, out var li) ? li : null,
            intercepts, log);
    }

    public override Task StartAsync(CancellationToken cancellationToken)
    {
        _runs.RunCompleted += OnRunCompleted;
        return base.StartAsync(cancellationToken);
    }

    public override Task StopAsync(CancellationToken cancellationToken)
    {
        _runs.RunCompleted -= OnRunCompleted;
        return base.StopAsync(cancellationToken);
    }

    /// <summary>The pin's lineage tracker (fix-loop-conversation-identity, D3):
    /// every <c>--resume</c> FORKS a new session id, so when a builder-lane run for
    /// a repo with an active DRIVEN loop completes with a captured session id, the
    /// loop's pin advances to that fork. Unconditional on who started the run:
    /// there is one builder conversation per repo and both legitimate writers move
    /// it — the loop's own sends AND the human (a suggest-mode pending prompt is
    /// sent by the human from the composer). Understanding jobs never claim the
    /// builder lane, so background work can't move the pin. A run that dies before
    /// its session event carries null and leaves the pin unmoved.</summary>
    private void OnRunCompleted(RunSessionService.RunCompletedEvent e)
    {
        if (e.Lane != "builder" || string.IsNullOrWhiteSpace(e.SessionId)) return;
        if (_loops.Get(e.RepoId) is not { Active: true } loop
            || loop.Kind == LoopConfigStore.KindSuggestion) return;
        _loops.SetSessionId(e.RepoId, e.SessionId);
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        // ConfigureAwait(false) throughout: a hosted service must never depend on
        // the ambient synchronization context — a captured WinForms context once
        // froze this engine at its first await (openspec fix-startup-handle-race).
        // First tick after a short delay so startup isn't competing with the build.
        try { await Task.Delay(TimeSpan.FromSeconds(3), stoppingToken).ConfigureAwait(false); } catch { return; }

        while (!stoppingToken.IsCancellationRequested)
        {
            try { Tick(); }
            catch (Exception ex) { _logger.Error($"[AUTOPILOT] engine tick failed: {ex.Message}"); }

            try { await Task.Delay(Interval, stoppingToken).ConfigureAwait(false); }
            catch (OperationCanceledException) { break; }
        }
    }

    private void Tick()
    {
        // Operator gate off (the default) → the engine is idle, just like the
        // endpoints return 403 (plans/loop-autopilot-safety.md). No classifying,
        // no transcript reads — autopilot does nothing until the host opts in.
        if (!_operatorGate.Enabled)
        {
            if (!_states.IsEmpty) _states.Clear();
            return;
        }

        var cfg = _config.Get();
        var nowOffset = DateTimeOffset.UtcNow;
        var now = nowOffset.ToUnixTimeMilliseconds();

        // The label space the suggestion kind may pick from — the user's editable
        // custom prompts (enriched by the cached mining pass), not a built-in list.
        var routines = Routines(nowOffset);

        foreach (var repo in _repos.GetAll())
            TickRepo(repo, cfg, routines, now);

        // The arch instances (openspec: add-arch-agent, D2; arch-conversations): one
        // per arch conversation that has a loop slot, keyed to the conversation id,
        // ticked through the SAME mechanics with the shared home repo as cwd.
        // Goal conversations (openspec arch-goal-conversations): a goal whose loop stopped is
        // reconciled first, and a finished goal's summary reaches the Operator-facing
        // conversation once its slot is free.
        try { _arch.ReconcileGoals(); }
        catch (Exception ex) { _logger.Error($"[ARCH] goal routing tick failed: {ex.Message}"); }
        // The Operator-facing conversation takes no wake loop (openspec arch-default-no-wakes):
        // one left behind by an older build is retired before the instances tick.
        try { _arch.RetireDefaultWakeLoop(); }
        catch (Exception ex) { _logger.Error($"[ARCH] could not retire the default wake loop: {ex.Message}"); }
        // Every arch conversation keeps its OWN session (openspec
        // fix-arch-conversation-session-isolation): two conversations found on one session
        // are split before anything ticks — the Arch chat keeps it, the other starts fresh.
        try { _arch.RepairSharedSessions(); }
        catch (Exception ex) { _logger.Error($"[ARCH] shared-session repair failed: {ex.Message}"); }
        foreach (var conv in _arch.ConversationLoops())
            TickRepo(_arch.HomeInfoFor(conv.RepoId), cfg, routines, now);
        // Repo-agent subagents (openspec repo-agent-subagents): a goal loop per subagent, keyed
        // <repoId>~goal~<id>, ticked through the SAME mechanics with the parent's checkout as cwd; a
        // finished subagent's summary reaches its parent's conversation when the checkout is free.
        if (_subagents is not null)
        {
            try { _subagents.Reconcile(); }
            catch (Exception ex) { _logger.Error($"[GOAL CONVERSATION] reconcile failed: {ex.Message}"); }
            foreach (var sl in _subagents.ActiveLoops())
                TickRepo(_subagents.InfoFor(sl.RepoId), cfg, routines, now);
            try { _subagents.DeliverSummaries(); }
            catch (Exception ex) { _logger.Error($"[GOAL CONVERSATION] summary delivery failed: {ex.Message}"); }
        }
        try { _arch.DeliverGoalSummaries(); }
        catch (Exception ex) { _logger.Error($"[ARCH] goal summary delivery failed: {ex.Message}"); }
        // Repo-agent requests (openspec repo-agent-requests): pull managed peers' requests now and
        // then, push decisions back, and post approved ones into the Operator-facing conversation
        // when its slot is free — one per tick, like a goal summary.
        try { _arch.SyncAgentRequests(ArchAgentService.RequestSyncOnTick); }
        catch (Exception ex) { _logger.Error($"[ARCH] agent request sync failed: {ex.Message}"); }
        try { _arch.DeliverAgentRequests(); }
        catch (Exception ex) { _logger.Error($"[ARCH] agent request delivery failed: {ex.Message}"); }
        // Briefs approved as "send as written" that wait for a busy target (openspec send-as-written): one per tick.
        try { _arch.DeliverAgentBriefs(); }
        catch (Exception ex) { _logger.Error($"[ARCH] agent brief delivery failed: {ex.Message}"); }
    }

    private void TickRepo(RepositoryRegistry.RepositoryInfo repo, AutopilotConfigStore.Snapshot cfg, IReadOnlyList<PromptClassifier.Routine> routines, long now)
    {
            var loop = _loops.Get(repo.Id);

            // A missing repo folder RESOLVES an armed loop instead of silently
            // skipping it forever (fix-suggestion-loop-inert, D2): Resolve clears
            // Active, so this fires exactly once and the dock shows a terminal
            // error instead of an eternally-"looping" zombie. Repos without an
            // active loop are still just skipped.
            if (!repo.Exists)
            {
                if (loop is { Active: true })
                {
                    _loops.Resolve(repo.Id, "error", "repo-missing",
                        $"repo folder no longer exists: {repo.Path}");
                    _logger.Error($"[LOOP] {repo.Name}: repo folder missing ({repo.Path}) — resolving armed {loop.Kind} loop as error");
                }
                return;
            }

            // No active instance → nothing to do; surface the terminal state if any.
            if (loop is not { Active: true })
            {
                Set(repo.Id, new AgentState(repo.Id, repo.Name, false, "off", null, 0,
                    loop is null ? "" : $"loop {loop.Status}", "", now));
                return;
            }

            var isSuggestionKind = loop.Kind == LoopConfigStore.KindSuggestion;

            // Kill switch off → every armed instance is paused (reverts to manual).
            if (!cfg.Enabled)
            {
                Set(repo.Id, new AgentState(repo.Id, repo.Name, isSuggestionKind, "paused",
                    null, 0, "kill switch is off", "", now));
                return;
            }

            // A running agent isn't idle — wait for its turn to finish.
            if (_runs.IsBusy(repo.Id))
            {
                Keep(repo.Id, "running", repo, isSuggestionKind, now);
                return;
            }
            // One writer in a checkout (openspec repo-agent-subagents): the parent's OWN loops wait while a
            // writer subagent's turn runs, exactly like its chat and the arch's sends (the review found
            // this path unguarded). Concurrent writers and read-only helpers never block it.
            if (!Agents.RepoSubagentKeys.IsKey(repo.Id) && _subagents?.WriterRunning(repo.Id) is { } writer)
            {
                Set(repo.Id, new AgentState(repo.Id, repo.Name, isSuggestionKind, "idle", null, 0,
                    $"waiting: goal conversation {writer.Id} \"{writer.Name}\" is writing in the checkout", "", now));
                return;
            }

            var run = _runs.Get(repo.Id);
            // Conversation identity (openspec: fix-loop-conversation-identity, D4):
            // driven kinds read from and resume the loop's PINNED session only —
            // the repo's transcript folder is shared by every conversation and every
            // --resume fork, so "newest file" is an unrelated-writer race. The
            // suggestion kind keeps the newest-file read by design (it reacts to
            // whatever the repo's current trailing message is; it drives nothing).
            string? sessionId;
            string? lastAssistant;
            DateTime? lastAssistantAt;
            if (isSuggestionKind)
            {
                // The suggestion kind reacts to the repo agent's MAIN conversation (openspec repo-agent-subagents):
                // the folder also holds subagents, side tabs and old forks, and "the newest file" could be any
                // of them. Without the pointer (an older store) the newest-file read stays as it was.
                var main = _main?.Get(repo.Id);
                if (main is not null) { sessionId = main; (lastAssistant, lastAssistantAt) = LastAssistantMessageIn(repo.Path, main); }
                else if (_main is not null) { sessionId = null; lastAssistant = null; lastAssistantAt = null; }
                else (sessionId, lastAssistant, lastAssistantAt) = LastAssistantMessage(repo.Path);
            }
            else if (Agents.RepoSubagentKeys.IsKey(repo.Id))
            {
                // A SUBAGENT (openspec repo-agent-subagents) shares its parent's checkout and transcript folder:
                // it resumes ITS OWN session only (pin, else its record) — never the newest file, which is the
                // parent's or a sibling's conversation. None = its first turn starts a fresh CLI session.
                sessionId = _subagents?.ResolveSessionId(repo.Id);
                if (sessionId is null) { lastAssistant = null; lastAssistantAt = null; }
                else (lastAssistant, lastAssistantAt) = LastAssistantMessageIn(repo.Path, sessionId);
            }
            else if (!ArchAgentService.ResolvesSessionFromNewestTranscript(repo.Id))
            {
                // An ARCH conversation (openspec fix-arch-conversation-session-isolation):
                // EVERY arch conversation runs in the one arch home, so "the newest transcript
                // in the folder" is simply whichever arch conversation spoke last — resolving
                // or pinning from it fused a freshly armed conversation (the policeman) with
                // the Operator's Arch chat. An arch conversation resumes ITS OWN session only
                // (its loop pin, else the session the harness recorded for it); with none it
                // starts a fresh CLI session, exactly like a new sibling conversation's first
                // Operator turn.
                sessionId = _arch.ResolveArchSessionId(repo.Id);
                if (sessionId is null) { lastAssistant = null; lastAssistantAt = null; }
                else (lastAssistant, lastAssistantAt) = LastAssistantMessageIn(repo.Path, sessionId);
            }
            else
            {
                sessionId = loop.SessionId;
                if (sessionId is null)
                {
                    // Null pin (pre-pin loops.json, or no transcript at arm time): the repo agent's MAIN
                    // conversation (openspec repo-agent-subagents), locked in once — never "the newest file".
                    sessionId = _main is not null ? _main.Get(repo.Id) : LastAssistantMessage(repo.Path).SessionId;
                    if (sessionId != null) _loops.SetSessionId(repo.Id, sessionId);
                }
                if (sessionId is null) { lastAssistant = null; lastAssistantAt = null; }
                else (lastAssistant, lastAssistantAt) = LastAssistantMessageIn(repo.Path, sessionId);
            }

            // Reply freshness is TEMPORAL (openspec: fix-loop-verify-stale-reply):
            // once a drive loop has sent this arming, the trailing transcript
            // message counts as the reply to that send only if it is NEWER than
            // the send. When the transcript has no fresh reply, fall back to the
            // reply the run buffer WITNESSED streaming (the CLI can complete a
            // run, bill it, stream the reply — and never persist it; seen live
            // 2026-07-31, escalating a queue verification against the previous
            // step's stale reply). Only when neither source is fresh is the reply
            // treated as missing — never judged, only retried or resolved no-reply.
            var replyMissing = false;
            if (!isSuggestionKind && loop.Mode == LoopConfigStore.ModeDrive
                && loop.LastSentAt > 0 && loop.LastSentAt >= loop.ArmedAt)
            {
                var sentUtc = DateTimeOffset.FromUnixTimeMilliseconds(loop.LastSentAt).UtcDateTime;
                if (lastAssistantAt is not { } replyAt || replyAt <= sentUtc)
                {
                    if (run is { } r && r.Status != "running"
                        && r.ReplyTextAtUtc is { } witnessedAt && witnessedAt > sentUtc
                        && !string.IsNullOrWhiteSpace(r.ReplyText))
                    {
                        lastAssistant = r.ReplyText;
                        lastAssistantAt = witnessedAt;
                        _logger.Info($"[LOOP] {repo.Name}: transcript has no reply newer than the last send — judging the run's streamed reply");
                    }
                    else
                    {
                        replyMissing = true;
                    }
                }
            }
            var snippet = Snippet(lastAssistant ?? "");

            // A NEW arm generation clears the per-repo dedup guards: a freshly
            // armed instance must act on the agent's CURRENT trailing message even
            // if a previous instance already acted on that very message.
            if (!_armGen.TryGetValue(repo.Id, out var gen) || gen != loop.ArmedAt)
            {
                _armGen[repo.Id] = loop.ArmedAt;
                _lastDriveSent.TryRemove(repo.Id, out _);
                _lastDrivenPrompt.TryRemove(repo.Id, out _); // a re-arm's first send is never a "repeat" (openspec arch-driven-loops)
                _suggestWait.TryRemove(repo.Id, out _);
                _driveNoReply.TryRemove(repo.Id, out _);
                _driveNoReplyMisses.TryRemove(repo.Id, out _);
                // A stale pend must never consume into the NEW arming's queue —
                // the un-sent item is still in the stash, so nothing is lost.
                _pendingConsume.TryRemove(repo.Id, out _);
            }

            // Driven kinds need a session to resume into; wait for the agent to speak.
            // Any loop on an arch conversation may start the conversation itself (a fresh
            // home, or a goal conversation opened a moment ago, has no transcript yet —
            // openspec arch-goal-conversations): the send runs with no session and pins the
            // one the CLI creates. So may a recurring task's run (openspec recurring-tasks): a
            // schedule has to work on an agent nobody has spoken to yet — found on the first real
            // run, where the armed loop sat forever waiting for a conversation to resume.
            if (!isSuggestionKind && loop.Kind != LoopConfigStore.KindArch && !ArchAgentService.IsArchKey(repo.Id) && !Agents.RepoSubagentKeys.IsKey(repo.Id)
                && !LoopConfigStore.IsRecurring(loop.ArmedBy) && string.IsNullOrWhiteSpace(sessionId)) return;

            if (isSuggestionKind && string.IsNullOrWhiteSpace(lastAssistant))
            {
                Set(repo.Id, new AgentState(repo.Id, repo.Name, true, "idle", null, 0,
                    "no recent agent message", "", now));
                return;
            }

            // Drive no-reply handling: our last send has no fresh reply in either
            // source. While the run is in flight, just wait. Once it has finished:
            // one grace tick (covers transcript flush), then let the kind decide
            // again WITH NO REPLY TEXT — it re-proposes its phase's prompt, and
            // every resend still bumps the iteration counter, so the cap bounds
            // retries too. After MaxNoReplyRetries consecutive reply-less runs,
            // stop the loop instead. Stale trailing text is never judged.
            if (loop.Mode == LoopConfigStore.ModeDrive && replyMissing
                && run?.Status != "stopped")
            {
                // An operator-stopped run skips the retry dance entirely: the
                // ladder resolves it stopped · by-operator below (advance-queue-loop,
                // D1) — resending the prompt the human just killed would fight them.
                if (run is null || run.Status == "running") return;
                if (_driveNoReply.TryAdd(repo.Id, 0))
                {
                    Set(repo.Id, new AgentState(repo.Id, repo.Name, isSuggestionKind, "idle",
                        null, 0, $"run {run.Status} with no new reply — retrying", snippet, now));
                    return;
                }
                _driveNoReply.TryRemove(repo.Id, out _);
                var misses = _driveNoReplyMisses.AddOrUpdate(repo.Id, 1, (_, n) => n + 1);
                if (misses > MaxNoReplyRetries)
                {
                    _loops.Resolve(repo.Id, "error", "no-reply",
                        $"agent produced no reply in {misses} consecutive runs");
                    _logger.Error($"[LOOP] {repo.Name}: no reply in {misses} consecutive runs — stopping");
                    AfterArchDrivenResolved(repo, loop);
                    Append(new LogEntry(now, repo.Name, "escalated", "no reply from agent", 0));
                    return;
                }
                _logger.Info($"[LOOP] {repo.Name}: run {run.Status} produced no new reply — deciding again without one (retry {misses}/{MaxNoReplyRetries})");
            }
            else if (loop.Mode == LoopConfigStore.ModeDrive)
            {
                // A fresh reply arrived (or nothing was sent yet); episode over.
                _driveNoReply.TryRemove(repo.Id, out _);
                _driveNoReplyMisses.TryRemove(repo.Id, out _);
            }
            // Suggest dedup: a pending proposal is already recorded against this
            // message — the loop advances when the agent's reply changes (D9).
            if (loop.Mode == LoopConfigStore.ModeSuggest
                && _suggestWait.TryGetValue(repo.Id, out var sw) && sw == snippet) return;

            // Queue kind, suggest mode (openspec: queue-based-loop, D2): reaching
            // here past the guard means the pend's wait broke — the human sent it
            // from the composer and the agent's reply moved. That IS the pend
            // being consumed: the item leaves the stash and the step is stamped
            // (entering verify-owed) BEFORE deciding on the new reply.
            if (loop.Mode == LoopConfigStore.ModeSuggest
                && _pendingConsume.TryRemove(repo.Id, out var pc))
            {
                _dock.RemoveStash(pc.Ref.TabId, pc.Ref.ItemId);
                loop = _loops.RecordQueueStep(repo.Id, pc.StepText) ?? loop;
                _logger.Info($"[LOOP] {repo.Name}: queue step consumed on reply (suggest mode)");
            }

            // The CLI brain runs OFF the tick path (fix-suggestion-loop-inert,
            // D5): the first tick that sees a new trailing message starts one
            // background classification and holds; a later tick consumes the
            // cached verdict. Placed BEFORE the interception block so the
            // intercept entry is created on the tick that actually decides.
            PromptClassifier.Verdict? cliVerdict = null;
            if (isSuggestionKind && cfg.Brain == AutopilotConfigStore.BrainCli
                && !string.IsNullOrWhiteSpace(lastAssistant))
            {
                var (v, inFlight) = _cliBrain.TryGetOrStart(
                    repo.Id, lastAssistant!, snippet, cfg.Threshold, routines, cfg.BrainModel);
                if (inFlight)
                {
                    Set(repo.Id, new AgentState(repo.Id, repo.Name, true, "idle",
                        null, 0, "classifying with the CLI brain…", snippet, now));
                    return;
                }
                cliVerdict = v;
            }

            // Interception feed (suggestion kind only, as before): one entry the
            // first time we see this trailing message for the repo.
            InterceptEvent? intercept = null;
            if (isSuggestionKind
                && (!_lastIntercepted.TryGetValue(repo.Id, out var li) || li != snippet))
            {
                _lastIntercepted[repo.Id] = snippet;
                intercept = BeginIntercept(repo, snippet, now);
            }

            // The kind's SEMANTICS — one decision (revision 2, D7).
            if (!_kinds.TryGetValue(loop.Kind, out var impl))
            {
                _logger.Error($"[LOOP] {repo.Name}: no implementation for kind \"{loop.Kind}\"");
                return;
            }
            // Pre-arm freshness gate (openspec: fix-loop-arm-freshness): for DRIVEN
            // kinds, a trailing reply older than this arming is the human's previous
            // conversation, not a response to the loop — deciding on it fired the
            // sentinel/NEEDS_HUMAN ladder against stale history (iteration
            // 0 escalates). Decide as if the agent had not spoken yet, so the first
            // act is sending the stored prompt. A missing timestamp keeps the old
            // behavior; the suggestion kind acts on the current message by design.
            var preArm = !isSuggestionKind && lastAssistantAt is { } atUtc
                && atUtc < DateTimeOffset.FromUnixTimeMilliseconds(loop.ArmedAt).UtcDateTime;
            // Null LastAssistant uniformly means "the agent has not answered yet"
            // (openspec: fix-loop-verify-stale-reply): pre-arm history and a
            // send whose reply never landed both decide as if unanswered — the
            // kind (re)proposes its phase's prompt and judges nothing.
            var noReply = preArm || replyMissing;
            // Non-blocking FLAG: capture (docs/loop-driven-agent-convention.md):
            // lift the fresh reply's "FLAG: <sentence>" lines into the ledger
            // BEFORE the kind judges it, so a reply that also stops the loop
            // (sentinel, NEEDS_HUMAN) still gets its flags kept. Never
            // feeds the decision ladder; pre-arm history is never mined (those
            // flags belong to the human's previous conversation, if anything).
            // The channel switch (FlagsStore.Enabled) fences capture and the
            // briefing's teaching line together — off means off end to end.
            if (_flags.Enabled
                && !isSuggestionKind && !noReply && !string.IsNullOrWhiteSpace(lastAssistant)
                && lastAssistantAt is { } minedAt
                && (!_lastFlagMined.TryGetValue(repo.Id, out var mined) || mined != minedAt))
            {
                _lastFlagMined[repo.Id] = minedAt;
                var flagLines = FlagsStore.ExtractFlagLines(lastAssistant!);
                if (flagLines.Count > 0)
                {
                    var kept = _flags.Record(repo.Id, repo.Name, loop.Kind, loop.IterationsDone, flagLines);
                    _logger.Info($"[FLAGS] {repo.Name}: {flagLines.Count} FLAG line(s) in the reply, {kept} new");
                }
            }
            var decision = impl.Decide(new LoopContext(
                loop,
                noReply ? null : lastAssistant,
                !preArm && run?.Status == "error",
                !preArm && run?.Status == "stopped",
                cfg.Threshold, routines, cliVerdict,
                // Queue kind (openspec: queue-based-loop, D2): the bound tab's LIVE
                // stash, read this tick — null when the tab no longer exists (the
                // kind resolves error). Other kinds never look.
                loop.Kind == LoopConfigStore.KindQueue
                    ? _dock.GetStash(loop.QueueTabId ?? "")
                    : null));

            // Driven kinds on the arch agent (openspec arch-driven-loops): the arch rules
            // sit on top of the kind's decision — a question holds instead of stopping,
            // and a repeat of the last sent prompt waits for a managed repo turn (a wake).
            // A repeat waits for a wake OR the quiet floor, whichever comes first, so a dark
            // peer can never park the loop; the first send of an arm always goes (the
            // instance record decides, never process memory).
            if (ArchAgentService.IsArchKey(repo.Id) && loop.Kind != LoopConfigStore.KindArch)
                decision = ArchDrivenPolicy.Apply(decision, loop,
                    _lastDrivenPrompt.TryGetValue(repo.Id, out var lastPrompt) ? lastPrompt : null,
                    now, _arch.DrivenQuietFloor,
                    // A goal conversation polls only (openspec arch-goal-conversations): it
                    // never takes a wake, so its repeats go out on the quiet floor alone.
                    () => _arch.HasWake(repo.Id));

            Execute(repo, loop, decision, sessionId, snippet, intercept, now);
    }

    /// <summary>The shared MECHANICS for a kind's decision (revision 2, D7/D9).</summary>
    private void Execute(
        RepositoryRegistry.RepositoryInfo repo, LoopConfigStore.LoopState loop,
        LoopDecision decision, string? sessionId, string snippet,
        InterceptEvent? intercept, long now)
    {
        var isSuggestionKind = loop.Kind == LoopConfigStore.KindSuggestion;
        var prev = _states.TryGetValue(repo.Id, out var p) ? p : null;

        switch (decision)
        {
            case LoopDecision.Stop stop:
                // Error stops repeat while the run stays errored — resolve once.
                if (loop.Status != stop.Status)
                {
                    _loops.Resolve(repo.Id, stop.Status, stop.Reason, stop.Detail);
                    _logger.Info($"[LOOP] {repo.Name} {loop.Kind} -> {stop.Status} ({stop.Reason}: {stop.Detail})");
                    AfterArchDrivenResolved(repo, loop);
                }
                if (intercept != null)
                    FinishIntercept(intercept, "escalated", null, 0, now);
                return;

            case LoopDecision.Hold hold:
            {
                var state = hold.Escalate ? "escalate" : "idle";
                Set(repo.Id, new AgentState(repo.Id, repo.Name, isSuggestionKind, state,
                    hold.Label, hold.Confidence, hold.Reason, snippet, now));
                if (hold.Escalate && (prev is null || prev.Decision != state || prev.Label != hold.Label))
                    Append(new LogEntry(now, repo.Name, "escalated", hold.Label, hold.Confidence));
                if (intercept != null)
                    FinishIntercept(intercept, "escalated", hold.Label, hold.Confidence, now);
                return;
            }

            case LoopDecision.Propose propose:
                if (loop.Mode == LoopConfigStore.ModeSuggest)
                {
                    // Suggest: record the pending prompt (pre-fills the composer);
                    // nothing is sent, the counter does not advance, and we hold
                    // until the agent's reply changes.
                    _loops.SetPending(repo.Id, propose.Prompt);
                    // Arch kind: the pend IS the wake landing — commit the watermark (openspec: add-arch-agent).
                    if (ArchAgentService.IsArchKey(repo.Id)) _arch.CommitWake(repo.Id, sessionId);
                    if (propose.EnterPhase != null) _loops.SetPhase(repo.Id, propose.EnterPhase);
                    // Queue kind: remember which stash item this pend was read
                    // from — consumed only when the wait breaks (see Tick), never
                    // at decide time (D2).
                    if (propose.ConsumeStash is { } pendRef)
                        _pendingConsume[repo.Id] = (pendRef, propose.Prompt);
                    _suggestWait[repo.Id] = snippet;
                    Set(repo.Id, new AgentState(repo.Id, repo.Name, isSuggestionKind, "suggestion",
                        propose.Prompt, propose.Confidence, "pending — pre-filled for you to send", snippet, now));
                    if (prev is null || prev.Decision != "suggestion" || prev.Label != propose.Prompt)
                        Append(new LogEntry(now, repo.Name, "suggested", Snippet(propose.Prompt), propose.Confidence));
                    if (intercept != null)
                        FinishIntercept(intercept, "suggested", propose.Prompt, propose.Confidence, now);
                    return;
                }

                // Drive: the cap gates every send, including a goal loop's
                // verification send (0 = uncapped, the suggestion default).
                if (loop.MaxIterations > 0 && loop.IterationsDone >= loop.MaxIterations)
                {
                    var detail = $"cap {loop.IterationsDone}/{loop.MaxIterations} reached"
                        + (propose.EnterPhase == LoopConfigStore.PhaseVerify ? " before verification" : "");
                    _loops.Resolve(repo.Id, "capped", "cap", detail);
                    AfterArchDrivenResolved(repo, loop);
                    if (intercept != null) FinishIntercept(intercept, "escalated", null, 0, now);
                    return;
                }
                // A recurring task's run may start the agent's conversation (see TickRepo; openspec recurring-tasks).
                if (string.IsNullOrWhiteSpace(sessionId) && !ArchAgentService.IsArchKey(repo.Id) && !Agents.RepoSubagentKeys.IsKey(repo.Id) && !LoopConfigStore.IsRecurring(loop.ArmedBy)) return;
                // The situational briefing (openspec: loop-agent-briefing, D1/D2):
                // composed HERE, at the one drive choke point, so every driven kind
                // is covered and the suggest branch above stays structurally raw.
                // propose.Prompt remains the RAW stored text everywhere below —
                // consume refs, RecordQueueStep, audit, state snippets — only the
                // text handed to the CLI is the composition. The suggestion kind's
                // auto-sends are routine prompts, not loop-driven work; they stay
                // unbriefed.
                string? briefed = null;
                var briefingRev = 0;
                if (loop.Kind != LoopConfigStore.KindSuggestion && loop.Kind != LoopConfigStore.KindArch)
                {
                    var (rev, rules) = _briefing.EnabledTexts();
                    briefingRev = rev;
                    // Per-arm footer-clauses opt-in (openspec: expose-goal-loop-denylist):
                    // active clauses read LIVE at send time (composer semantics — a
                    // mid-loop toggle affects the next send). ComposeBriefedPrompt owns
                    // the phase rule: verification sends never carry them.
                    IReadOnlyList<string>? clauses = null;
                    if (loop.IncludeFooterClauses)
                        clauses = _footerClauses.List()
                            .Where(c => c.Active).Select(c => c.Text).ToList();
                    briefed = LoopConfigStore.ComposeBriefedPrompt(
                        loop.Kind, propose.EnterPhase, loop.Sentinel, propose.Prompt, rules,
                        _flags.Enabled, clauses);
                }
                // Audit attribution (openspec: queue-loop-prompt-transparency, D4):
                // the send's phase — the verification turn is the only non-work send.
                var sendPhase = loop.Kind == LoopConfigStore.KindSuggestion
                    ? ""
                    : (propose.EnterPhase == LoopConfigStore.PhaseVerify
                        ? LoopConfigStore.PhaseVerify : LoopConfigStore.PhaseWork);
                // A goal conversation's send (openspec arch-goal-conversations) carries the
                // Operator messages queued while it was busy ahead of the loop prompt. The
                // decoration drains the queue, so it is composed only when the slot is free.
                if (ArchAgentService.IsArchKey(repo.Id) && loop.Kind != LoopConfigStore.KindArch)
                {
                    if (_runs.Get(repo.Id)?.Status == "running") return;
                    // The phase picks the plan block (openspec goal-step-plan): work = the plan
                    // with the marking rules, verify = the plan to verify against.
                    briefed = _arch.DecorateDrivenPrompt(repo.Id, briefed ?? propose.Prompt, sendPhase);
                }
                // A subagent (openspec repo-agent-subagents): a WRITER waits for the parent's checkout
                // and for sibling writers; its send carries the queued messages and the step plan.
                if (Agents.RepoSubagentKeys.IsKey(repo.Id) && _subagents is not null)
                {
                    if (_runs.Get(repo.Id)?.Status == "running") return;
                    if (_subagents.WriterBlock(repo.Id) is { } wait)
                    {
                        Set(repo.Id, new AgentState(repo.Id, repo.Name, false, "idle", null, 0, $"waiting: {wait}", snippet, now));
                        return;
                    }
                    briefed = _subagents.DecoratePrompt(repo.Id, briefed ?? propose.Prompt, sendPhase);
                }
                if (SendPrompt(repo, sessionId, loop, propose.Prompt, briefed, briefingRev,
                        sendPhase, propose.Confidence, snippet, intercept, now))
                {
                    if (ArchAgentService.IsArchKey(repo.Id)) _arch.CommitWake(repo.Id, sessionId);
                    // Consume-on-land (queue kind, D2/D3): the head item leaves the
                    // stash only now that its send actually fired, and the step is
                    // stamped — RecordQueueStep sets the phase itself (verify-owed,
                    // or straight back to work when verification is opted out), so
                    // the proposal's EnterPhase is superseded for this case.
                    if (propose.ConsumeStash is { } sref)
                    {
                        _dock.RemoveStash(sref.TabId, sref.ItemId);
                        _loops.RecordQueueStep(repo.Id, propose.Prompt, briefingRev);
                    }
                    // Flip the phase only after the send actually fired — a failed
                    // slot claim leaves the loop as-is so the next tick retries.
                    else if (propose.EnterPhase != null) _loops.SetPhase(repo.Id, propose.EnterPhase);
                    Set(repo.Id, new AgentState(repo.Id, repo.Name, isSuggestionKind, "sent",
                        Snippet(propose.Prompt), propose.Confidence,
                        isSuggestionKind ? $"auto-sent \"{propose.Prompt}\"" : $"{loop.Kind} loop sent",
                        snippet, now));
                    if (isSuggestionKind)
                        Append(new LogEntry(now, repo.Name, "sent", propose.Prompt, propose.Confidence));
                }
                else if (intercept != null)
                {
                    FinishIntercept(intercept, "suggested", propose.Prompt, propose.Confidence, now);
                }
                return;
        }
    }

    /// <summary>A driven loop on the arch agent ended (openspec arch-driven-loops): give
    /// the slot back to the standing wake loop if the Operator had one armed.</summary>
    private void AfterArchDrivenResolved(RepositoryRegistry.RepositoryInfo repo, LoopConfigStore.LoopState loop)
    {
        // A subagent's loop ended (openspec repo-agent-subagents): held on NEEDS_HUMAN, or over with a summary.
        if (Agents.RepoSubagentKeys.IsKey(repo.Id))
        {
            _lastDrivenPrompt.TryRemove(repo.Id, out _);
            try { _subagents?.OnResolved(repo.Id, _loops.Get(repo.Id) ?? loop); }
            catch (Exception ex) { _logger.Error($"[GOAL CONVERSATION] could not close {repo.Id}: {ex.Message}"); }
            return;
        }
        if (!ArchAgentService.IsArchKey(repo.Id) || loop.Kind == LoopConfigStore.KindArch) return;
        _lastDrivenPrompt.TryRemove(repo.Id, out _);
        // A goal conversation's loop ended: release what it owned, summary to the Operator —
        // unless it is HELD on NEEDS_HUMAN (openspec goal-step-plan): then the goal waits for
        // the Operator's answer, which resumes the same loop, so nothing is restored over it.
        var held = false;
        try { held = _arch.OnDrivenResolved(repo.Id, _loops.Get(repo.Id) ?? loop); }
        catch (Exception ex) { _logger.Error($"[ARCH] could not close the goal: {ex.Message}"); }
        if (held) return;
        try { _arch.RestoreStandingLoopIfNeeded(repo.Id); }
        catch (Exception ex) { _logger.Error($"[LOOP] could not restore the arch standing loop: {ex.Message}"); }
    }

    /// <summary>
    /// The ONE send path (revision 2): sends a decided prompt to the agent, resuming
    /// its session through the same detached-run path the chat UI uses. Returns false
    /// without sending if the run slot is already claimed (the next tick retries).
    /// Every send bumps the instance's iteration counter and is audited — outcome
    /// "sent" for the suggestion kind (matching the old auto-advance rows), "loop"
    /// for the driven kinds — so unattended sends stay durably recorded. A suggestion
    /// intercept stays "processing" (spinner) for the whole resumed run and flips to
    /// "sent" only when the run completes.
    /// </summary>
    private bool SendPrompt(
        RepositoryRegistry.RepositoryInfo repo, string? sessionId,
        LoopConfigStore.LoopState loop, string prompt, string? briefedPrompt, int briefingRev,
        string phase, double confidence, string snippet,
        InterceptEvent? intercept, long now)
    {
        // Atomically claim the builder slot. If a turn is already running for this
        // repo (started by the user or a prior tick), don't pile on.
        if (!_runs.TryBeginRun(repo.Id, "builder", out var session)) return false;
        session.ResumedFrom = sessionId;

        _lastDriveSent[repo.Id] = snippet;
        var state = _loops.RecordSend(repo.Id, now);
        var iter = state?.IterationsDone ?? loop.IterationsDone + 1;
        var isSuggestionKind = loop.Kind == LoopConfigStore.KindSuggestion;
        var path = repo.Path;
        // What the CLI receives vs what the records carry (openspec:
        // loop-agent-briefing D3, amended by queue-loop-prompt-transparency):
        // the agent gets the briefed composition. Truncated LIST projections
        // (audit slices, sent-history, state snippets) keep the RAW stored text
        // plus the briefed flag + rules revision; the durable audit entry also
        // stamps the loop kind, the send's phase, and — when it differs from the
        // raw text — the exact composed SentText, so "what was sent" is readable,
        // not just reconstructable. The chat's synthetic user bubble (below) now
        // carries the exact sent text.
        var sendText = briefedPrompt ?? prompt;
        var briefed = briefedPrompt != null;

        _audit.Record(new AutopilotAuditLog.Entry(
            now, repo.Id, repo.Name, prompt, confidence, snippet,
            isSuggestionKind ? "sent" : "loop", briefed, briefingRev,
            loop.Kind, phase, briefed ? sendText : null));
        _logger.Info(isSuggestionKind
            ? $"[AUTOPILOT] auto-sent \"{prompt}\" to \"{repo.Name}\" (conf {confidence:0.00})"
            : $"[LOOP] resent to \"{repo.Name}\" (iteration {iter}{(loop.MaxIterations > 0 ? $"/{loop.MaxIterations}" : "")})");

        if (intercept != null) { intercept.Label = prompt; intercept.Confidence = confidence; }

        // Arch kind (openspec: add-arch-agent, D6): the turn runs in the home repo
        // with the harness's MCP tools and the structural tool denials; its user
        // bubble is the wake prompt, tagged as harness-originated.
        var isArch = loop.Kind == LoopConfigStore.KindArch;
        // Any kind driving the arch agent runs in its home with its tools (openspec
        // arch-driven-loops); only the wake kind's bubble is tagged as a wake.
        var isArchHome = ArchAgentService.IsArchKey(repo.Id);
        // A subagent (openspec repo-agent-subagents): the parent's checkout, the repo's engine and model (from
        // the synthetic info), read-only for a helper, the harness MCP server with the subagent's identity.
        var isSubagent = Agents.RepoSubagentKeys.IsKey(repo.Id) && _subagents is not null;
        _lastDrivenPrompt[repo.Id] = prompt;
        _ = Task.Run(async () =>
        {
            try
            {
                // A loop send bypasses the composer, so no client ever draws the
                // prompt bubble. Publish the prompt into the run's seq buffer
                // ahead of the CLI's events: attached clients render it live and
                // late attachers get it in the ?after=N replay (openspec
                // fix-loop-prompt-render). The text is the EXACT composition the
                // CLI receives (openspec: queue-loop-prompt-transparency, D1) —
                // the chat is the verbatim record of the conversation, and this
                // keeps the live bubble byte-identical to the transcript reload.
                await session.EmitAsync(new { type = "user", text = sendText, actor = isArch ? ArchAgentService.ActorWake : "loop" });
                await _cli.RunAsync(
                    sendText, sessionId, workingDirectory: path,
                    // The arch's pinned model (openspec arch-model-fable); a repo agent's
                    // model comes from its registry entry inside the runner.
                    model: isArchHome ? _arch.Model : isSubagent ? repo.Model : null,
                    emit: session.EmitAsync, ct: session.Cts.Token,
                    repoId: repo.Id, repoName: repo.Name,
                    readOnly: isSubagent && _subagents!.IsReadOnly(repo.Id),
                    mcpConfigJson: isArchHome ? _arch.BuildMcpConfigJson(repo.Id) : isSubagent ? _subagents!.McpConfigJson(repo.Id) : null,
                    disallowedTools: isArchHome ? ArchAgentService.DisallowedTools : null,
                    // The repo's engine (openspec codex-real-run): a loop on a codex
                    // repo runs codex turns; management homes stay claude.
                    provider: isArchHome ? null : repo.Provider,
                    // The arch's memory on every arch turn, wake and goal turns included (openspec arch-memory-store).
                    appendSystemPrompt: isArchHome ? _arch.MemoryPromptFor(repo.Id, sendText) : null);
            }
            catch (Exception ex)
            {
                _logger.Error($"[LOOP] {loop.Kind} send run for \"{repo.Name}\" crashed: {ex.Message}");
            }
            finally
            {
                session.Complete();
                if (isArchHome) _arch.NoteArchSession(repo.Id, session.SessionId);
                if (isSubagent) _subagents!.NoteSession(repo.Id, session.SessionId);
                if (intercept != null)
                    FinishIntercept(intercept, "sent", prompt, confidence,
                        DateTimeOffset.UtcNow.ToUnixTimeMilliseconds());
            }
        });
        return true;
    }

    private InterceptEvent BeginIntercept(RepositoryRegistry.RepositoryInfo repo, string snippet, long now)
    {
        var ev = new InterceptEvent
        {
            Id = Guid.NewGuid().ToString("n"),
            At = now, RepoId = repo.Id, RepoName = repo.Name, Snippet = snippet,
        };
        lock (_interceptGate)
        {
            _intercepts.AddFirst(ev);
            while (_intercepts.Count > MaxIntercepts) _intercepts.RemoveLast();
        }
        return ev;
    }

    private void FinishIntercept(InterceptEvent ev, string outcome, string? label, double confidence, long doneAt)
    {
        lock (_interceptGate)
        {
            ev.Phase = "done";
            ev.Outcome = outcome;
            ev.Label = label;
            ev.Confidence = confidence;
            ev.DoneAt = doneAt;
        }
    }

    private void Set(string repoId, AgentState state) => _states[repoId] = state;

    // Preserve the last suggestion fields while flipping only the decision (e.g. running).
    private void Keep(string repoId, string decision, RepositoryRegistry.RepositoryInfo repo, bool armed, long now)
    {
        if (_states.TryGetValue(repoId, out var prev))
            _states[repoId] = prev with { Decision = decision, UpdatedAt = now };
        else
            _states[repoId] = new AgentState(repoId, repo.Name, armed, decision, null, 0, "", "", now);
    }

    private void Append(LogEntry entry)
    {
        lock (_logGate)
        {
            _log.AddFirst(entry);
            while (_log.Count > MaxLog) _log.RemoveLast();
        }
    }

    // Newest transcript's session id + its last assistant message (with its UTC
    // timestamp, for the pre-arm freshness gate in Tick), read directly (light:
    // one file read, no metadata parse of every session like ListSessions does).
    // The session id is what an auto-send resumes.
    private (string? SessionId, string? Text, DateTime? AtUtc) LastAssistantMessage(string repoPath)
    {
        try
        {
            var sessionId = _sessions.ListSessions(repoPath).FirstOrDefault()?.Id;
            if (sessionId is null) return (null, null, null);
            var (text, at) = LastAssistantMessageIn(repoPath, sessionId);
            return (sessionId, text, at);
        }
        catch (Exception ex)
        {
            _logger.Error($"[AUTOPILOT] read last message for {repoPath} failed: {ex.Message}");
            return (null, null, null);
        }
    }

    // The pinned read (fix-loop-conversation-identity, D4): the last assistant
    // message of ONE named session — a fixed file, immune to whatever else writes
    // to the repo's shared transcript folder. A missing/empty session reads as
    // "the agent has not spoken yet", which sends the stored prompt into the pin.
    // Synthetic lines (the CLI's "No response requested." resume repair) are not
    // agent replies and are skipped (openspec: fix-loop-verify-stale-reply) — a
    // repair carries a CURRENT timestamp, so without this it would pass the
    // temporal freshness gate and be judged as a verification verdict.
    private (string? Text, DateTime? AtUtc) LastAssistantMessageIn(string repoPath, string sessionId)
    {
        try
        {
            var last = _sessions.GetMessages(repoPath, sessionId)
                .LastOrDefault(m => m.Role == "assistant" && !m.Synthetic);
            return (last?.Text, last?.Timestamp?.ToUniversalTime());
        }
        catch (Exception ex)
        {
            _logger.Error($"[AUTOPILOT] read session {sessionId} for {repoPath} failed: {ex.Message}");
            return (null, null);
        }
    }

    public static string Snippet(string text)
    {
        var s = text.Replace('\n', ' ').Replace('\r', ' ').Trim();
        return s.Length > 180 ? s[..180] + "…" : s;
    }
}
