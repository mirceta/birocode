using System.Text.Json;
using ClaudeWeb.Services.Logging;
using ClaudeWeb.Services.Agents;

namespace ClaudeWeb.Services.Autopilot;

/// <summary>
/// THE per-agent loop registry (openspec: unify-loop-types, revision 2): every
/// autopilot mode — 💡 <b>suggestion</b>, 📋 <b>recipe</b>, 🎯 <b>goal</b> — is one
/// <see cref="ILoop"/>-kinded loop instance stored here, keyed by repoId. ONE
/// dictionary slot per agent makes exclusive arming STRUCTURAL: arming any kind
/// replaces whatever was armed (no coordinator needed). Every instance also carries
/// the common MODE axis — suggest (the decided next prompt only pre-fills the
/// agent's composer via <c>PendingPrompt</c>) or drive (the engine sends it, capped
/// and audited). A recipe loop resends ONE fixed stored prompt; a goal loop stores
/// prompts composed ONCE at arm time (work + verification); a suggestion instance
/// stores no prompt (its next prompt comes from the classifier per turn). Every
/// driven send is a DETERMINISTIC COMPOSITION of operator-inspectable parts
/// (openspec: loop-agent-briefing): the fixed briefing frame below + the
/// <see cref="BriefingRulesStore"/> rules at a recorded revision + the stored text
/// — previewable before arming and reconstructable per send, so prompt inspection
/// stays honest. Legacy suggestion arming (autopilot.json
/// ArmedRepoIds + global AutoAdvance) is drained into instances once at startup.
///
/// Stored at <c>%APPDATA%\ClaudeWeb\loops.json</c> with the same atomic temp+rename
/// write and never-reseed-on-unreadable load guard as <see cref="AutopilotConfigStore"/>.
/// The durable fields (kind/prompt/goal/sentinel/cap/active/phase) and the live
/// counters (iterationsDone/status/lastSentAt) live together so a restart resumes an
/// in-flight loop where it left off. All sends are still fenced by
/// <see cref="AutopilotGate"/> and the global kill switch — this store only holds the
/// per-loop intent.
/// </summary>
public class LoopConfigStore
{
    private static readonly JsonSerializerOptions JsonOpts = new() { WriteIndented = true };
    public const string DefaultSentinel = "LOOP_DONE";
    public const int DefaultMaxIterations = 10;
    public const string KindSuggestion = "suggestion";
    public const string KindRecipe = "recipe";
    public const string KindGoal = "goal";
    public const string KindQueue = "queue";
    /// <summary>The arch agent's loop kind (openspec: add-arch-agent, D2): its ONE
    /// instance is keyed to the reserved id <c>@arch</c>, not a repo; the engine
    /// wakes the arch session from the collector feed instead of a transcript.</summary>
    public const string KindArch = "arch";
    // The common mode axis (revision 2, D9): what happens to a proposed next
    // prompt. "drive" = the engine sends it; "suggest" = it becomes the pending
    // prompt pre-filling the agent's composer for the human to send.
    public const string ModeSuggest = "suggest";
    public const string ModeDrive = "drive";
    public const string PhaseWork = "work";
    public const string PhaseVerify = "verify";
    /// <summary>Queue kind (openspec: queue-based-loop, D4): a step landed and its
    /// verification turn has not been sent yet. Distinct from <see cref="PhaseVerify"/>
    /// (the verification prompt itself has landed, its reply decides).</summary>
    public const string PhaseVerifyOwed = "verify-owed";
    /// <summary>The goal loop's verified-done token (docs/loop-driven-agent-convention.md):
    /// only meaningful in a verification turn's reply.</summary>
    public const string VerifiedToken = "GOAL_VERIFIED";
    /// <summary>The queue loop's step-verification token (openspec: queue-based-loop, D4) —
    /// deliberately NOT <see cref="VerifiedToken"/>, so a queue driving goal-contract
    /// agents can't cross-trigger. Only meaningful in a verification turn's reply.</summary>
    public const string StepVerifiedToken = "STEP_VERIFIED";
    /// <summary>Bound on the queue kind's sent-history (openspec: queue-loop-visibility,
    /// D3): oldest entries drop beyond this; the full trail stays in the audit log.</summary>
    public const int QueueSentTextsCap = 20;

    // The goal-loop composition templates (openspec: unify-loop-types, design D2).
    // {0} is the user's goal text. Composed ONCE at arm time and stored on the loop;
    // exposed (via the gated detail endpoint) so the dock can preview the exact
    // composition before arming. Wording is a draft to be tuned from real runs.
    public const string GoalWorkTemplate =
        "Work toward this goal until it is genuinely achieved:\n{0}\n\n"
        + "When the whole goal is genuinely achieved, end your reply with LOOP_DONE as the final line. "
        + "If you are blocked on a decision only the human can make, end your reply with "
        + "NEEDS_HUMAN: <your question> and stop.";
    public const string GoalVerifyTemplate =
        "You declared the goal done. The goal was:\n{0}\n\n"
        + "Critically verify it against the ACTUAL state of the repository — run the build, "
        + "the tests, the app as appropriate; do not trust your memory of the work. "
        + "If the goal is genuinely achieved, end your reply with GOAL_VERIFIED as the final line. "
        + "If it is not, list exactly what is missing and continue working toward the goal. "
        + "If you are blocked on a decision only the human can make, end your reply with "
        + "NEEDS_HUMAN: <your question> and stop.";

    public static string ComposeGoalWorkPrompt(string goal) => string.Format(GoalWorkTemplate, goal);
    public static string ComposeGoalVerifyPrompt(string goal) => string.Format(GoalVerifyTemplate, goal);

    // The queue kind's between-step verification template (openspec: queue-based-loop,
    // D4). {0} is the landed step's text (LastStepText). Unlike the goal templates this
    // is composed at SEND time — a live queue has no arm-time step list — but the
    // composition stays deterministic from two operator-visible texts: this stored
    // template (gated-inspectable) and the stash item shown above the composer.
    // Wording is a draft to be tuned from real runs, like the goal templates.
    public const string QueueVerifyTemplate =
        "Review your previous turn against the request below. The request was:\n{0}\n\n"
        + "Was it genuinely accomplished — actually done, not just discussed, partially done, "
        + "or answered with a question? If yes, end your reply with STEP_VERIFIED as the final line. "
        + "If not — including if you asked a question or hit a blocker — state the open question "
        + "or blocker plainly and do NOT write STEP_VERIFIED.";

    public static string ComposeQueueVerifyPrompt(string stepText) => string.Format(QueueVerifyTemplate, stepText);

    // ----- The situational briefing (openspec: loop-agent-briefing, D2/D2a) -----
    // Composed at SEND time by the engine around every driven WORK send; verify
    // sends get only the honesty note (no act-pressure, no rules — structurally: the
    // note is one const with no rules slot). The FRAME here is deliberately
    // compiled-in: the NEEDS_HUMAN/sentinel lines teach the exact final-line markers
    // the engine parses, so they must never drift under a UI edit. The bullet RULES
    // between intro and escalation line come from BriefingRulesStore
    // (operator-editable, revisioned). The goal/recipe templates above deliberately
    // KEEP their own marker sentences: suggest-mode pends deliver stored text raw
    // (and a mid-run mode flip must not strand an untaught agent), so stored prompts
    // stay self-sufficient and a drive send repeats the marker line — the same
    // instruction twice, harmless.
    public const string BriefingHeader = "[Autopilot loop briefing]";
    public const string BriefingIntro =
        "This prompt was sent by an automated loop. It was not typed live by a human, "
        + "and nobody is reading your reply in real time — a reply that only asks or "
        + "plans goes nowhere.";
    public const string BriefingEscalationLine =
        "- Only if a decision genuinely requires the human — irreversible, destructive, "
        + "or a preference only they can give — stop and end your reply with the final "
        + "line: NEEDS_HUMAN: <one short question>";
    // The non-blocking counterpart to the escalation line (docs/
    // loop-driven-agent-convention.md, "Non-blocking flags"): compiled-in like the
    // marker lines above because the engine parses FLAG: lines (FlagsStore), so
    // the taught spelling must never drift under a UI edit.
    public const string BriefingFlagLine =
        "- If anything this turn was a complaint, a workaround, or an ambiguity you "
        + "resolved by guessing, also record each as its own line starting with: "
        + "FLAG: <one short sentence> — it never stops the loop; the harness collects "
        + "these for the human to review later.";
    public const string BriefingContractQueueItem =
        "Below is one item from a stored queue; a separate verification turn follows "
        + "automatically, so print no completion marker.";
    // {0} is the loop's configured sentinel (recipes may override the default).
    public const string BriefingContractSentinelTemplate =
        "When the whole job below is genuinely complete — not before — end your reply "
        + "with the exact final line: {0}";
    public const string BriefingSeparator = "--- The prompt follows. ---";
    // The composer's footer-clauses delimiter (openspec expose-goal-loop-denylist):
    // MUST match client/src/components/chat/footerClauses.js FOOTER_DELIMITER so an
    // agent sees one spelling whether the clauses rode a composer send or a loop send.
    public const string FooterClausesDelimiter = "--- standing instructions ---";
    public const string BriefingVerifyNote =
        BriefingHeader + "\n"
        + "This verification prompt was sent by an automated loop; nobody is reading "
        + "in real time. Judge honestly — a false confirmation silently corrupts the "
        + "run, while an honest refusal merely stops the loop for a human to look at.";

    /// <summary>The draft-v1 rules <see cref="BriefingRulesStore"/> seeds on first
    /// run (design D2a) — editable thereafter; this list is never re-applied.</summary>
    public static readonly IReadOnlyList<string> SeedBriefingRules = new[]
    {
        "Do the work in this turn. Do not stop at a plan, a list of options, or a "
        + "clarifying question.",
        "Answer your own questions and follow your own advice when you are confident. "
        + "Choose sensible defaults for open details and state briefly which you chose.",
    };

    /// <summary>The send-time composition (D2): the fixed frame around the enabled
    /// rules, then the stored text. <paramref name="phase"/> is the send's own phase
    /// (the proposal's EnterPhase) — verify sends get the honesty note only.
    /// <paramref name="flagLineEnabled"/> is the FLAG: channel switch (FlagsStore):
    /// off drops the teaching line, so an agent is never taught a marker the
    /// harness has stopped collecting. The line's WORDING stays compiled-in either
    /// way — the switch only includes or omits it.</summary>
    public static string ComposeBriefedPrompt(
        string kind, string? phase, string? sentinel, string storedText,
        IReadOnlyList<string> enabledRules, bool flagLineEnabled = true,
        IReadOnlyList<string>? footerClauses = null)
    {
        // Verification sends never carry footer clauses (openspec
        // expose-goal-loop-denylist): the judge must not inherit work-posture
        // instructions — the same reason the briefing rules stay out of this branch.
        if (phase == PhaseVerify)
            return BriefingVerifyNote + "\n\n" + storedText;
        var lines = new List<string> { BriefingHeader, BriefingIntro };
        lines.AddRange(enabledRules.Select(r => "- " + r));
        lines.Add(BriefingEscalationLine);
        if (flagLineEnabled) lines.Add(BriefingFlagLine);
        lines.Add(kind == KindQueue
            ? BriefingContractQueueItem
            : string.Format(BriefingContractSentinelTemplate,
                string.IsNullOrWhiteSpace(sentinel) ? DefaultSentinel : sentinel));
        lines.Add(BriefingSeparator);
        var composed = string.Join("\n", lines) + "\n\n" + storedText;
        // Opted-in work sends append the active footer clauses AFTER the stored
        // prompt — the composer's footer position and delimiter, so the agent sees
        // the identical shape either way.
        if (footerClauses is { Count: > 0 })
            composed += "\n\n" + FooterClausesDelimiter + "\n" + string.Join("\n\n", footerClauses);
        return composed;
    }

    private readonly Logger _logger;
    private readonly string _path;
    private readonly object _gate = new();
    private Data _data = new();

    /// <summary>Where the loop records live on disk, for the debug bundle
    /// (openspec: add-loop-debug-handoff) — so a pasted bundle tells an agent on
    /// the host exactly which file holds the durable loop state.</summary>
    public string FilePath => _path;

    // Loop transitions on the harness feed (openspec arch-loop-tools): armed, fired,
    // escalated, capped, done, error, stopped — so the arch agent's wake-up sees a
    // managed repo's loop move the way it sees its turns. Optional: tests build the
    // store without a feed, and nothing here depends on a subscriber.
    private readonly Events.HarnessEventFeed? _feed;

    public LoopConfigStore(Logger logger, string? dirOverride = null, Events.HarnessEventFeed? feed = null)
    {
        _logger = logger;
        _feed = feed;
        // AppPaths (not %APPDATA% directly) so an isolated CLAUDEWEB_DATADIR
        // instance keeps its own loops instead of sharing the operator's live
        // ones. dirOverride is test-only (same pattern as LocalAppDiscoveryCache).
        var dir = dirOverride ?? AppPaths.DataDir;
        Directory.CreateDirectory(dir);
        _path = Path.Combine(dir, "loops.json");
        Load();
    }

    // On-disk shape. A loop is "active" only while Status == "looping"; every stop
    // outcome clears Active so the engine no longer ticks it.
    private sealed class Entry
    {
        // "suggestion" | "recipe" | "goal" (openspec: unify-loop-types, revision 2 —
        // EVERY autopilot mode is a loop instance in this one slot). Additive:
        // pre-kind loops.json entries deserialize with null and normalize to recipe
        // on read, so legacy loops behave exactly as before.
        public string? Kind { get; set; }
        // "suggest" | "drive" (null loads as drive — the legacy loops all drove).
        public string? Mode { get; set; }
        public string Prompt { get; set; } = "";
        // Goal-kind only: the user's stated goal, the stored verification prompt
        // (Prompt holds the stored WORK prompt), and the phase ("work" | "verify").
        public string? Goal { get; set; }
        public string? VerifyPrompt { get; set; }
        public string? Phase { get; set; }
        // Suggest-mode: the next prompt the loop proposes, waiting for the human to
        // send it from the composer. Cleared on send, resolve, and new proposals.
        public string? PendingPrompt { get; set; }
        public string Sentinel { get; set; } = DefaultSentinel;
        public int MaxIterations { get; set; } = DefaultMaxIterations;
        public bool Active { get; set; }
        public int IterationsDone { get; set; }
        public string Status { get; set; } = "stopped"; // looping | done | escalate | capped |that fired (sentinel | needs-human | cap | error | user)| stopped
        public long LastSentAt { get; set; }
        // Why the loop stopped, written by Resolve (additive fields — old loops.json
        // files load with both null). Reason is the machine string naming the condition
        // that fired (sentinel | needs-human | cap | error | user); Detail
        // is the human-readable specifics (the NEEDS_HUMAN question, the matched deny
        // word, "cap 10/10").
        public string? StopReason { get; set; }
        public string? StopDetail { get; set; }
        // The recipe this loop was armed from, if any (additive; display only —
        // the loop keeps its own copy of prompt/sentinel/cap, so a later recipe
        // edit never mutates a running loop).
        public string? RecipeId { get; set; }
        public string? RecipeName { get; set; }
        // When this instance was armed (unix ms). A new arming = a new generation:
        // the engine clears its per-repo dedup guards when this changes, so a
        // freshly armed loop acts on the agent's CURRENT trailing message even if
        // a previous instance already acted on that same message.
        public long ArmedAt { get; set; }
        // Who armed this instance (openspec arch-loop-tools): null/"operator" = the
        // Operator through the UI; "arch" = the arch agent's start_loop; "arch@<machine>"
        // = a fleet arch through the peer API. Display + audit only — the loop itself
        // runs the same whoever armed it, and the Operator edits/stops it as usual.
        public string? ArmedBy { get; set; }
        // Driven kinds: the session id of the ONE conversation this loop drives
        // (openspec: fix-loop-conversation-identity). Seeded at arm time, advanced
        // to each builder-lane run's forked session id on completion. Null on old
        // loops.json entries and suggestion instances (additive).
        public string? SessionId { get; set; }
        // Queue kind only (openspec: queue-based-loop — all additive nullable, so
        // legacy loops.json entries load unchanged): the dock tab whose live stash
        // IS the queue (D2 — no snapshot, no cursor); whether between-step
        // verification is on (null loads as true, the default posture); the last
        // unloaded step's text, stamped when its send lands so a restart mid-step
        // still verifies the right thing; and how many stash items landed this arm
        // (IterationsDone keeps counting ALL sends, verification turns included).
        public string? QueueTabId { get; set; }
        public bool? VerifyEnabled { get; set; }
        public string? LastStepText { get; set; }
        public int? QueueSent { get; set; }
        // Per-arm opt-in to append the chat footer clauses to work-phase driven
        // sends (openspec: expose-goal-loop-denylist). Null/false = off, today's
        // behavior; the clauses themselves are read live at send time from
        // FooterClausesService, never copied here. Additive nullable.
        public bool? IncludeFooterClauses { get; set; }
        // Queue kind, sent-history (openspec: queue-loop-visibility, D3): the texts of
        // the steps that actually landed this arm, newest last, bounded at
        // QueueSentTextsCap (drop-oldest). Prompt-bearing — disclosed only via the
        // gated detail/debug surfaces, never the ungated projection. Additive: null on
        // old entries loads as empty; a new arm creates a fresh Entry, so the history
        // resets structurally.
        public List<string>? QueueSentTexts { get; set; }
        // Parallel to QueueSentTexts (openspec: loop-agent-briefing, D3): the
        // briefing rules revision each landed step was composed with — 0 for a
        // suggest-mode (human-sent, unbriefed) step. Additive: null on old entries
        // loads as empty and projections pad missing indexes with 0.
        public List<int>? QueueSentRevs { get; set; }
    }

    private sealed class Data
    {
        public Dictionary<string, Entry> Loops { get; set; } = new();
    }

    /// <summary>One loop's state, as the API and engine see it. <c>Kind</c> and
    /// <c>Mode</c> are always normalized; <c>Goal</c>/<c>VerifyPrompt</c>/<c>Phase</c>
    /// are null except for goal loops (whose <c>Prompt</c> is the stored work prompt).
    /// <c>MaxIterations</c> of 0 means uncapped (suggestion instances default to it —
    /// the cap only bounds drive-mode sends).</summary>
    public sealed record LoopState(
        string RepoId, string Kind, string Mode, string Prompt, string Sentinel, int MaxIterations,
        bool Active, int IterationsDone, string Status, long LastSentAt,
        string? StopReason, string? StopDetail, string? RecipeId, string? RecipeName,
        string? Goal, string? VerifyPrompt, string? Phase, string? PendingPrompt, long ArmedAt,
        string? SessionId,
        string? QueueTabId, bool VerifyEnabled, string? LastStepText, int QueueSent,
        IReadOnlyList<string> QueueSentTexts, IReadOnlyList<int> QueueSentRevs,
        // Per-arm footer-clauses opt-in (expose-goal-loop-denylist): false = off.
        bool IncludeFooterClauses = false,
        // Who armed it (openspec arch-loop-tools): "operator" | "arch" | "arch@<machine>".
        string ArmedBy = ArmedByOperator);

    public const string ArmedByOperator = "operator";
    public const string ArmedByArch = "arch";
    /// <summary>The repo agent itself, through arm_my_loop (openspec repo-agent-harness-tools).</summary>
    public const string ArmedByAgent = "agent";
    /// <summary>Armed by a recurring task's scheduled occurrence (openspec recurring-tasks).</summary>
    public const string ArmedByRecurring = "recurring";
    /// <summary>"recurring" locally, "recurring@&lt;machine&gt;" when a fleet hub's schedule armed it.</summary>
    public static bool IsRecurring(string? armedBy) =>
        armedBy is not null && (armedBy == ArmedByRecurring || armedBy.StartsWith(ArmedByRecurring + "@", StringComparison.Ordinal));

    /// <summary>Publish a loop transition on the harness feed (openspec arch-loop-tools).
    /// The source carries the repo id the way turn events do, so the arch wake filter
    /// keys it against the managed set; the data is status words only (no prompt text).</summary>
    private void Publish(string type, string repoId, Entry e, string? reason = null, string? detail = null)
    {
        _feed?.Publish(type, new { repoId, repoName = repoId }, new
        {
            kind = e.Kind ?? KindRecipe, mode = e.Mode ?? ModeDrive, status = e.Status, iterationsDone = e.IterationsDone,
            maxIterations = e.MaxIterations, armedBy = e.ArmedBy ?? ArmedByOperator, reason, detail,
        });
    }

    /// <summary>The feed event type of a terminal status (Resolve): done | escalate |
    /// capped | error | stopped → loop.done | loop.escalated | loop.capped | loop.error | loop.stopped.</summary>
    public static string EventTypeFor(string status) => status switch
    {
        "escalate" => "loop.escalated",
        "done" or "capped" or "error" or "stopped" => "loop." + status,
        _ => "loop.resolved",
    };

    public IReadOnlyList<LoopState> All()
    {
        lock (_gate)
            return _data.Loops
                .Select(kv => ToState(kv.Key, kv.Value))
                .OrderBy(s => s.RepoId, StringComparer.OrdinalIgnoreCase)
                .ToList();
    }

    public LoopState? Get(string repoId)
    {
        lock (_gate)
            return _data.Loops.TryGetValue(repoId, out var e) ? ToState(repoId, e) : null;
    }

    /// <summary>Arms (or re-arms) a RECIPE loop: resets counters and sets it running.
    /// When armed from a recipe, the recipe's id/name are stamped on for display.
    /// Replaces this agent's one loop slot — XOR by construction (revision 2, D8).</summary>
    public LoopState Start(string repoId, string prompt, string? sentinel, int? maxIterations,
        string? recipeId = null, string? recipeName = null, string? mode = null, string? sessionId = null,
        bool? includeFooterClauses = null, string? armedBy = null)
    {
        Entry e;
        lock (_gate)
        {
            LogDisplaced(repoId, KindRecipe);
            e = new Entry
            {
                Kind = KindRecipe,
                Mode = CleanMode(mode),
                Prompt = prompt,
                IncludeFooterClauses = includeFooterClauses == true ? true : null,
                Sentinel = string.IsNullOrWhiteSpace(sentinel) ? DefaultSentinel : sentinel.Trim(),
                MaxIterations = Math.Clamp(maxIterations ?? DefaultMaxIterations, 1, 100),
                Active = true,
                ArmedAt = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds(),
                ArmedBy = CleanArmedBy(armedBy),
                IterationsDone = 0,
                Status = "looping",
                LastSentAt = 0,
                RecipeId = recipeId,
                RecipeName = recipeName,
                SessionId = Clean(sessionId),
            };
            _data.Loops[repoId] = e;
            Save();
            _logger.Info($"[LOOP] armed recipe loop {repoId} ({e.Mode}, cap {e.MaxIterations}, sentinel \"{e.Sentinel}\", pinned {e.SessionId ?? "<none yet>"}, by {e.ArmedBy})");
        }
        Publish("loop.armed", repoId, e);
        return ToState(repoId, e);
    }

    private static string? CleanArmedBy(string? by) => string.IsNullOrWhiteSpace(by) ? null : by.Trim();

    /// <summary>Arms (or re-arms) a GOAL loop (openspec: unify-loop-types): composes the
    /// work + verification prompts from the templates ONCE, stores them verbatim, and
    /// starts in the work phase. The engine only ever sends the stored text.</summary>
    public LoopState StartGoal(string repoId, string goal, int? maxIterations, string? mode = null,
        string? sessionId = null, bool? includeFooterClauses = null, string? armedBy = null)
    {
        Entry e;
        lock (_gate)
        {
            LogDisplaced(repoId, KindGoal);
            e = new Entry
            {
                ArmedBy = CleanArmedBy(armedBy),
                Kind = KindGoal,
                Mode = CleanMode(mode),
                Goal = goal,
                IncludeFooterClauses = includeFooterClauses == true ? true : null,
                Prompt = ComposeGoalWorkPrompt(goal),
                VerifyPrompt = ComposeGoalVerifyPrompt(goal),
                Phase = PhaseWork,
                Sentinel = DefaultSentinel,
                MaxIterations = Math.Clamp(maxIterations ?? DefaultMaxIterations, 1, 100),
                Active = true,
                ArmedAt = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds(),
                IterationsDone = 0,
                Status = "looping",
                LastSentAt = 0,
                SessionId = Clean(sessionId),
            };
            _data.Loops[repoId] = e;
            Save();
            _logger.Info($"[LOOP] armed goal loop {repoId} ({e.Mode}, cap {e.MaxIterations}, pinned {e.SessionId ?? "<none yet>"}, by {e.ArmedBy ?? ArmedByOperator})");
        }
        Publish("loop.armed", repoId, e);
        return ToState(repoId, e);
    }

    /// <summary>Arms (or re-arms) a 🗒️ QUEUE loop (openspec: queue-based-loop, D2/D8):
    /// binds the agent's one loop slot to a dock tab whose LIVE stash is the queue —
    /// no step list is copied here, the engine reads the stash head at each tick.
    /// Between-step verification defaults ON (D4); the caller (controller) guards
    /// against arming over an empty stash. Mirrors <see cref="StartGoal"/>: counters
    /// reset, ArmedAt stamped, session pinned.</summary>
    public LoopState StartQueue(string repoId, string tabId, bool? verifyEnabled,
        int? maxIterations, string? mode = null, string? sessionId = null,
        bool? includeFooterClauses = null, string? armedBy = null)
    {
        Entry e;
        lock (_gate)
        {
            LogDisplaced(repoId, KindQueue);
            e = new Entry
            {
                ArmedBy = CleanArmedBy(armedBy),
                Kind = KindQueue,
                Mode = CleanMode(mode),
                QueueTabId = tabId,
                VerifyEnabled = verifyEnabled ?? true,
                QueueSent = 0,
                IncludeFooterClauses = includeFooterClauses == true ? true : null,
                Phase = PhaseWork,
                Sentinel = DefaultSentinel,
                MaxIterations = Math.Clamp(maxIterations ?? DefaultMaxIterations, 1, 100),
                Active = true,
                ArmedAt = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds(),
                IterationsDone = 0,
                Status = "looping",
                LastSentAt = 0,
                SessionId = Clean(sessionId),
            };
            _data.Loops[repoId] = e;
            Save();
            _logger.Info($"[LOOP] armed queue loop {repoId} on tab {tabId} ({e.Mode}, verify {(e.VerifyEnabled == true ? "on" : "off")}, cap {e.MaxIterations}, pinned {e.SessionId ?? "<none yet>"}, by {e.ArmedBy ?? ArmedByOperator})");
        }
        Publish("loop.armed", repoId, e);
        return ToState(repoId, e);
    }

    /// <summary>Engine, queue kind (openspec: queue-based-loop): a stash item's send
    /// LANDED — stamp its text (so a restart mid-step verifies the right thing), count
    /// it, and owe a verification turn (or go straight back to work when verification
    /// is opted out).</summary>
    public LoopState? RecordQueueStep(string repoId, string stepText, int briefingRev = 0)
    {
        lock (_gate)
        {
            if (!_data.Loops.TryGetValue(repoId, out var e)) return null;
            e.LastStepText = stepText;
            e.QueueSent = (e.QueueSent ?? 0) + 1;
            (e.QueueSentTexts ??= new()).Add(stepText);
            // Keep the revs list index-aligned even on entries that predate it:
            // pad to the texts' length with 0 ("not briefed / unknown") first.
            e.QueueSentRevs ??= new();
            while (e.QueueSentRevs.Count < e.QueueSentTexts.Count - 1) e.QueueSentRevs.Add(0);
            e.QueueSentRevs.Add(briefingRev);
            while (e.QueueSentTexts.Count > QueueSentTextsCap) e.QueueSentTexts.RemoveAt(0);
            while (e.QueueSentRevs.Count > e.QueueSentTexts.Count) e.QueueSentRevs.RemoveAt(0);
            e.Phase = e.VerifyEnabled != false ? PhaseVerifyOwed : PhaseWork;
            Save();
            return ToState(repoId, e);
        }
    }

    /// <summary>Arms (or re-arms) the SUGGESTION loop (revision 2 — suggestion is a
    /// loop instance like the others). Uncapped by default: the cap only bounds
    /// drive-mode sends.</summary>
    public LoopState StartSuggestion(string repoId, string? mode = null, string? armedBy = null)
    {
        Entry e;
        lock (_gate)
        {
            LogDisplaced(repoId, KindSuggestion);
            e = new Entry
            {
                ArmedBy = CleanArmedBy(armedBy),
                Kind = KindSuggestion,
                Mode = CleanMode(mode, defaultMode: ModeSuggest),
                Prompt = "",
                Sentinel = DefaultSentinel,
                MaxIterations = 0, // uncapped
                Active = true,
                ArmedAt = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds(),
                IterationsDone = 0,
                Status = "looping",
                LastSentAt = 0,
            };
            _data.Loops[repoId] = e;
            Save();
            _logger.Info($"[LOOP] armed suggestion loop {repoId} ({e.Mode}, by {e.ArmedBy ?? ArmedByOperator})");
        }
        Publish("loop.armed", repoId, e);
        return ToState(repoId, e);
    }

    /// <summary>Arms (or re-arms) the ARCH loop (openspec: add-arch-agent, D8): the
    /// same record shape as every kind — mode, cap, pin, counters — under the
    /// reserved key. Drive by default; UNCAPPED by default (openspec arch-standing-loop:
    /// the arch agent is a standing coordinator, a cap is the Operator's opt-in).</summary>
    public LoopState StartArch(string key, string? mode, int? maxIterations, string? sessionId)
    {
        lock (_gate)
        {
            LogDisplaced(key, KindArch);
            var e = new Entry
            {
                Kind = KindArch,
                Mode = CleanMode(mode, defaultMode: ModeDrive),
                Prompt = "",
                Sentinel = "",
                MaxIterations = maxIterations is { } m ? Math.Clamp(m, 0, 100) : 0,
                Active = true,
                ArmedAt = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds(),
                IterationsDone = 0,
                Status = "looping",
                LastSentAt = 0,
                SessionId = Clean(sessionId),
            };
            _data.Loops[key] = e;
            Save();
            _logger.Info($"[LOOP] armed arch loop ({e.Mode}, cap {e.MaxIterations}, pin {e.SessionId ?? "<none>"})");
            return ToState(key, e);
        }
    }

    /// <summary>Flips a live instance's suggest/drive mode WITHOUT resetting its
    /// counters, kind, prompts, or phase (revision 2, D9).</summary>
    public LoopState? SetMode(string repoId, string mode)
    {
        lock (_gate)
        {
            if (!_data.Loops.TryGetValue(repoId, out var e)) return null;
            e.Mode = CleanMode(mode, defaultMode: e.Mode ?? ModeDrive);
            Save();
            _logger.Info($"[LOOP] {repoId} mode -> {e.Mode}");
            return ToState(repoId, e);
        }
    }

    /// <summary>Engine: records a suggest-mode proposal as the instance's pending
    /// prompt (idempotent — saves only on change).</summary>
    public LoopState? SetPending(string repoId, string? prompt)
    {
        lock (_gate)
        {
            if (!_data.Loops.TryGetValue(repoId, out var e)) return null;
            if (e.PendingPrompt == prompt) return ToState(repoId, e);
            e.PendingPrompt = prompt;
            Save();
            return ToState(repoId, e);
        }
    }

    /// <summary>Pins (or advances) the ONE conversation a driven loop follows
    /// (openspec: fix-loop-conversation-identity): the engine's read and resume
    /// target. Called at first resolve (null-pin fallback) and on every
    /// builder-lane run completion — the fork's new session id replaces the old.
    /// Idempotent: saves only on change.</summary>
    public LoopState? SetSessionId(string repoId, string? sessionId)
    {
        lock (_gate)
        {
            if (!_data.Loops.TryGetValue(repoId, out var e)) return null;
            var clean = Clean(sessionId);
            if (e.SessionId == clean) return ToState(repoId, e);
            _logger.Info($"[LOOP] {repoId} pin {e.SessionId ?? "<none>"} -> {clean ?? "<none>"}");
            e.SessionId = clean;
            Save();
            return ToState(repoId, e);
        }
    }

    /// <summary>Engine: flips a goal loop's phase ("work" | "verify"). No-op for
    /// unknown repos; other kinds never call this.</summary>
    public LoopState? SetPhase(string repoId, string phase)
    {
        lock (_gate)
        {
            if (!_data.Loops.TryGetValue(repoId, out var e)) return null;
            e.Phase = phase;
            Save();
            return ToState(repoId, e);
        }
    }

    // Caller holds _gate. The slot replacement IS the XOR: note a displaced active
    // instance in the log (the record itself is replaced, matching "resolved as
    // user-stopped" semantics — the new instance owns the slot).
    private void LogDisplaced(string repoId, string newKind)
    {
        if (_data.Loops.TryGetValue(repoId, out var prev) && prev.Active && prev.Kind != newKind)
            _logger.Info($"[LOOP] {repoId}: active {prev.Kind ?? KindRecipe} loop displaced by arming the {newKind} loop");
    }

    private static string? Clean(string? s) => string.IsNullOrWhiteSpace(s) ? null : s.Trim();

    private static string CleanMode(string? mode, string defaultMode = ModeDrive) =>
        string.Equals(mode, ModeSuggest, StringComparison.OrdinalIgnoreCase) ? ModeSuggest
        : string.Equals(mode, ModeDrive, StringComparison.OrdinalIgnoreCase) ? ModeDrive
        : defaultMode;

    /// <summary>Edits a loop's fields without resetting its counter (used to tweak a
    /// running loop, e.g. raise the cap). No-op if the loop doesn't exist.</summary>
    public LoopState? Update(string repoId, string? prompt, string? sentinel, int? maxIterations)
    {
        lock (_gate)
        {
            if (!_data.Loops.TryGetValue(repoId, out var e)) return null;
            if (prompt != null) e.Prompt = prompt;
            if (!string.IsNullOrWhiteSpace(sentinel)) e.Sentinel = sentinel.Trim();
            if (maxIterations is int cap) e.MaxIterations = Math.Clamp(cap, e.Kind == KindArch ? 0 : 1, 100);
            Save();
            return ToState(repoId, e);
        }
    }

    /// <summary>Stops a loop by the user's hand (the Stop button) — or, with <paramref name="by"/>,
    /// by the arch agent's stop_loop (openspec arch-loop-tools): same clear, named actor.</summary>
    public LoopState? Stop(string repoId, string? by = null) =>
        by is null ? Resolve(repoId, "stopped", "user", "stopped by the user") : Resolve(repoId, "stopped", by, $"stopped by {by}");

    /// <summary>Re-activates the ARCH instance in place after it stopped as <c>escalate</c>
    /// or <c>capped</c> (openspec arch-standing-loop): the Operator's message in the arch
    /// chat is the resume. Same mode and cap, a fresh arming generation (the engine's
    /// pre-arm freshness gate then ignores the old reply), iteration budget restarted.
    /// A loop the Operator stopped, or that errored, is NOT resumed — null.</summary>
    public LoopState? ResumeArch(string key)
    {
        lock (_gate)
        {
            if (!_data.Loops.TryGetValue(key, out var e) || e.Kind != KindArch || e.Active) return null;
            if (e.Status is not ("escalate" or "capped")) return null;
            e.Active = true;
            e.Status = "looping";
            e.StopReason = null;
            e.StopDetail = null;
            e.PendingPrompt = null;
            e.ArmedAt = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
            e.IterationsDone = 0;
            e.LastSentAt = 0;
            Save();
            _logger.Info($"[LOOP] arch loop resumed by the operator ({e.Mode}, cap {e.MaxIterations})");
            return ToState(key, e);
        }
    }

    /// <summary>Re-activates a GOAL instance on an arch goal conversation in place after it
    /// stopped as <c>escalate</c> (NEEDS_HUMAN — openspec goal-step-plan): the Operator's
    /// answer is the resume. Same goal, prompts, mode and cap; a fresh arming generation (the
    /// pre-arm freshness gate then ignores the question reply), the iteration budget restarted,
    /// phase back to work. A loop that was stopped, capped or errored is NOT resumed — null.</summary>
    public LoopState? ResumeGoal(string key)
    {
        Entry e;
        lock (_gate)
        {
            if (!_data.Loops.TryGetValue(key, out e!) || e.Kind != KindGoal || e.Active) return null;
            if (e.Status != "escalate") return null;
            e.Active = true;
            e.Status = "looping";
            e.StopReason = null;
            e.StopDetail = null;
            e.PendingPrompt = null;
            e.Phase = PhaseWork;
            e.ArmedAt = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
            e.IterationsDone = 0;
            e.LastSentAt = 0;
            Save();
            _logger.Info($"[LOOP] {key}: goal loop resumed by the operator's answer ({e.Mode}, cap {e.MaxIterations})");
        }
        Publish("loop.armed", key, e);
        return ToState(key, e);
    }

    /// <summary>Extra turns a resumed goal gets when it had used up its cap and the caller named none.</summary>
    public const int ResumeExtraTurns = 10;

    /// <summary>
    /// Re-arms an arch goal conversation's GOAL loop in place, whatever ended it — stopped, error, capped, escalate,
    /// done (fleet task 7c727af1, openspec resume-goal-in-place). Same entry: goal, prompts, mode, pinned session and
    /// the iteration count are KEPT (the count continues). A fresh arming generation (the engine's pre-arm freshness
    /// gate ignores the old reply), phase back to work, stop reason cleared. The cap: <paramref name="maxIterations"/>
    /// when given (at least one turn past what is done), else unchanged — or, when it was used up, done + <see
    /// cref="ResumeExtraTurns"/>. Null when the key has no goal loop entry (the caller arms a fresh one).
    /// </summary>
    public LoopState? ReopenGoal(string key, int? maxIterations, string? by)
    {
        Entry e;
        lock (_gate)
        {
            if (!_data.Loops.TryGetValue(key, out e!) || e.Kind != KindGoal) return null;
            var done = e.IterationsDone;
            var cap = e.MaxIterations;
            if (maxIterations is { } want) cap = Math.Clamp(want, done + 1, done + 100);
            else if (done >= cap) cap = done + ResumeExtraTurns;
            e.MaxIterations = cap;
            e.Active = true;
            e.Status = "looping";
            e.StopReason = null;
            e.StopDetail = null;
            e.PendingPrompt = null;
            e.Phase = PhaseWork;
            e.ArmedAt = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
            e.LastSentAt = 0;
            if (CleanArmedBy(by) is { } who) e.ArmedBy = who;
            Save();
            _logger.Info($"[LOOP] {key}: goal loop re-armed in place by {by ?? "the operator"} ({e.Mode}, {done} turn(s) done, cap {cap})");
        }
        Publish("loop.armed", key, e);
        return ToState(key, e);
    }

    /// <summary>Re-activates a stopped QUEUE instance in place (openspec:
    /// advance-queue-loop, D3): same record — the sent-history and per-arm settings
    /// (verify, cap, binding) survive — but a FRESH activation: new
    /// ArmedAt generation (the engine clears its dedup guards on the change),
    /// iteration budget restarted, stop reason cleared, and phase reset to work
    /// (D4 — a dead drive's verify-owed never carries a verification obligation
    /// into the resumed drive). Eligibility (inactive + queue kind + bound tab
    /// alive + stash non-empty) is the CONTROLLER's check; this is the mutation.</summary>
    public LoopState? Resume(string repoId)
    {
        lock (_gate)
        {
            if (!_data.Loops.TryGetValue(repoId, out var e) || e.Kind != KindQueue || e.Active)
                return null;
            e.Active = true;
            e.Status = "looping";
            e.StopReason = null;
            e.StopDetail = null;
            e.PendingPrompt = null;
            e.Phase = PhaseWork;
            e.LastStepText = null;
            e.ArmedAt = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
            e.IterationsDone = 0;
            e.LastSentAt = 0;
            Save();
            _logger.Info($"[LOOP] {repoId}: queue loop resumed on tab {e.QueueTabId} ({e.QueueSent ?? 0} sent so far this instance)");
            return ToState(repoId, e);
        }
    }

    /// <summary>Engine: terminal/stop outcome (done | escalate | capped | error | stopped),
    /// plus WHY it stopped (reason = the condition that fired, detail = its specifics).
    /// Clears Active so the loop no longer ticks; keeps the counter for the UI.</summary>
    public LoopState? Resolve(string repoId, string status, string? reason = null, string? detail = null)
    {
        Entry e;
        lock (_gate)
        {
            if (!_data.Loops.TryGetValue(repoId, out e!)) return null;
            e.Active = false;
            e.Status = status;
            e.StopReason = reason;
            e.StopDetail = detail;
            e.PendingPrompt = null;
            Save();
            _logger.Info($"[LOOP] {repoId} -> {status} after {e.IterationsDone} iteration(s)"
                + (reason is null ? "" : $" ({reason}{(string.IsNullOrEmpty(detail) ? "" : $": {detail}")})"));
        }
        Publish(EventTypeFor(status), repoId, e, reason, detail);
        return ToState(repoId, e);
    }

    // ---- borrowing the slot (openspec recurring-tasks) ----------------------------------
    // A recurring run needs the agent's ONE loop slot, but an inactive slot still holds the
    // Operator's last loop parameters (the dock panel rehydrates from them). The run
    // snapshots that record before arming and puts it back when its own loop has resolved.

    /// <summary>The agent's INACTIVE loop record as JSON; null when there is none or it is active.</summary>
    public string? SnapshotInactive(string repoId)
    {
        lock (_gate)
            return _data.Loops.TryGetValue(repoId, out var e) && !e.Active ? JsonSerializer.Serialize(e, JsonOpts) : null;
    }

    /// <summary>Puts a snapshot back ("" = the slot was empty → the record is removed), but ONLY
    /// while the slot still holds the recurring run's own resolved loop (same arming
    /// generation, inactive, armed by recurring) — never over anything armed since.</summary>
    public bool RestoreSnapshot(string repoId, string snapshot, long recurringArmedAt)
    {
        lock (_gate)
        {
            if (!_data.Loops.TryGetValue(repoId, out var cur)) return false;
            if (cur.Active || cur.ArmedAt != recurringArmedAt || cur.ArmedBy != ArmedByRecurring) return false;
            if (string.IsNullOrEmpty(snapshot)) _data.Loops.Remove(repoId);
            else
            {
                Entry? prev;
                try { prev = JsonSerializer.Deserialize<Entry>(snapshot, JsonOpts); } catch { prev = null; }
                if (prev is null) return false;
                prev.Active = false;
                _data.Loops[repoId] = prev;
            }
            Save();
            _logger.Info($"[LOOP] {repoId}: the recurring run handed the loop slot back ({(string.IsNullOrEmpty(snapshot) ? "it was empty" : "previous record restored")})");
            return true;
        }
    }

    /// <summary>Engine: record one resend — bumps the iteration counter and timestamp.</summary>
    public LoopState? RecordSend(string repoId, long at)
    {
        Entry e;
        lock (_gate)
        {
            if (!_data.Loops.TryGetValue(repoId, out e!)) return null;
            e.IterationsDone++;
            e.LastSentAt = at;
            e.Status = "looping";
            e.StopReason = null;
            e.StopDetail = null;
            e.PendingPrompt = null;
            Save();
        }
        Publish("loop.fired", repoId, e);
        return ToState(repoId, e);
    }

    private static LoopState ToState(string repoId, Entry e) =>
        new(repoId,
            e.Kind == KindGoal ? KindGoal
                : e.Kind == KindSuggestion ? KindSuggestion
                : e.Kind == KindQueue ? KindQueue
                : e.Kind == KindArch ? KindArch
                : KindRecipe,
            e.Mode == ModeSuggest ? ModeSuggest : ModeDrive,
            e.Prompt, e.Sentinel,
            e.MaxIterations, e.Active, e.IterationsDone, e.Status, e.LastSentAt,
            e.StopReason, e.StopDetail, e.RecipeId, e.RecipeName,
            e.Goal, e.VerifyPrompt, e.Phase, e.PendingPrompt, e.ArmedAt,
            e.SessionId,
            e.QueueTabId, e.VerifyEnabled != false, e.LastStepText, e.QueueSent ?? 0,
            e.QueueSentTexts?.ToList() ?? (IReadOnlyList<string>)Array.Empty<string>(),
            e.QueueSentRevs?.ToList() ?? (IReadOnlyList<int>)Array.Empty<int>(),
            e.IncludeFooterClauses == true,
            string.IsNullOrWhiteSpace(e.ArmedBy) ? ArmedByOperator : e.ArmedBy);

    private const string LegacyGoalSeparator = "~sub~";

    private void Load()
    {
        try
        {
            if (!File.Exists(_path)) return;
            var data = JsonSerializer.Deserialize<Data>(File.ReadAllText(_path));
            if (data is null) return;
            data.Loops ??= new();
            _data = data;
            // Goal-conversation loops were keyed <repo>~sub~<id> before the rename; re-key them so
            // a goal conversation running across the upgrade keeps its loop.
            var legacy = _data.Loops.Keys.Where(k => k.Contains(LegacyGoalSeparator, StringComparison.Ordinal)).ToList();
            foreach (var k in legacy)
            {
                var nk = k.Replace(LegacyGoalSeparator, RepoSubagentKeys.Separator, StringComparison.Ordinal);
                if (!_data.Loops.ContainsKey(nk)) _data.Loops[nk] = _data.Loops[k];
                _data.Loops.Remove(k);
            }
            if (legacy.Count > 0) { Save(); _logger.Info($"[LOOP] re-keyed {legacy.Count} goal-conversation loop(s) from {LegacyGoalSeparator}"); }
        }
        catch (Exception ex)
        {
            _logger.Error($"[LOOP] Failed to load {_path} (using defaults, file untouched): {ex.Message}");
        }
    }

    // Caller holds _gate. Atomic temp+rename — a kill mid-write can't truncate it.
    private void Save()
    {
        try
        {
            var tmp = _path + ".tmp";
            File.WriteAllText(tmp, JsonSerializer.Serialize(_data, JsonOpts));
            File.Move(tmp, _path, overwrite: true);
        }
        catch (Exception ex)
        {
            _logger.Error($"[LOOP] Failed to save {_path}: {ex.Message}");
        }
    }
}
