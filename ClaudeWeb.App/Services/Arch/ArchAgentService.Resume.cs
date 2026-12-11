using ClaudeWeb.Services.Autopilot;
using ClaudeWeb.Services.Chat;

namespace ClaudeWeb.Services.Arch;

/// <summary>
/// Resume a goal IN PLACE (fleet task 7c727af1, openspec resume-goal-in-place). Before this, picking up a stopped,
/// errored or capped goal meant a NEW goal in a NEW conversation (a continuation). Now the same goal id runs again in
/// the same conversation — same session, its step plan (states, evidence) untouched, the iteration count continuing —
/// with an optional Operator message delivered with the next loop turn. A turn that never ends (a hung CLI, e.g. a
/// lapsed login) can be cancelled cleanly first; the goal is then resumable.
/// </summary>
public partial class ArchAgentService
{
    /// <summary>How long a cancelled turn may take to finish on its own before its run slot is force-closed.</summary>
    public static TimeSpan CancelGrace = TimeSpan.FromSeconds(8);

    /// <summary>The conversation's turn that is running right now, or null.</summary>
    private RunSession? TurnOf(string convId) => _runs.Get(convId) is { Status: "running" } r ? r : null;

    /// <summary>
    /// Cancel the running turn of a goal conversation: the Operator's stop (the CLI process tree is killed); if the run
    /// has not finished within <see cref="CancelGrace"/>, its slot is closed anyway as "stopped" so nothing stays busy
    /// forever. A running goal is then ended as stopped (its loop stops; no summary is posted — the Operator is about
    /// to resume it) and is resumable.
    /// </summary>
    public ToolOutcome CancelGoalTurn(string? goalId, string by)
    {
        var goal = _state.FindGoal(goalId?.Trim());
        if (goal is null) return new ToolOutcome(false, "error", $"no arch goal \"{goalId}\"; list_arch_goals shows the ids");
        var conv = goal.ConversationId;
        var run = TurnOf(conv);
        if (run is null) return new ToolOutcome(false, "no-turn", $"goal {goal.Id} has no turn running");
        var ran = Elapsed(run.StartedAt, Now());
        run.RequestStop();
        var until = DateTime.UtcNow + CancelGrace;
        while (run.Status == "running" && DateTime.UtcNow < until) Thread.Sleep(200);
        var forced = run.Status == "running";
        if (forced) run.Complete();   // the stop was requested, so it finalises as "stopped"
        if (goal.Running)
        {
            _loops.Stop(conv, by);
            _state.EndGoal(conv, ArchGoals.Stopped, $"turn cancelled by {by} after {ran}", Now());
        }
        AuditTool("cancel_goal_turn", null, $"goal {goal.Id}: turn of {ran} cancelled by {by}{(forced ? " (forced: the run did not end within the grace)" : "")}");
        _logger.Info($"[ARCH] goal {goal.Id}: running turn ({ran}) cancelled by {by}{(forced ? " — forced" : "")}; resumable");
        return new ToolOutcome(true, "cancelled",
            $"goal {goal.Id}: the turn that had been running for {ran} was cancelled{(forced ? " (it did not end on its own within " + CancelGrace.TotalSeconds + " s, so its slot was closed)" : "")}; the goal is stopped and resumable",
            GoalView(_state.GoalOf(conv)!));
    }

    /// <summary>
    /// Resume a goal in place. Ended (stopped / error / capped / done) or running-but-not-looping (held, or a loop that
    /// died): the SAME goal reopens and its loop re-arms on the SAME conversation. A running goal whose turn is still
    /// going is refused as busy unless <paramref name="cancelRunningTurn"/> — then the turn is cancelled first. A
    /// running, looping goal just gets the message queued. <paramref name="maxIterations"/> raises the cap; a used-up
    /// cap gets <see cref="LoopConfigStore.ResumeExtraTurns"/> more by default. The message is queued on the goal and
    /// carried by the next loop turn.
    /// </summary>
    public ToolOutcome ResumeGoal(string? goalId, string? message, int? maxIterations, bool cancelRunningTurn, string by)
    {
        var goal = _state.FindGoal(goalId?.Trim());
        if (goal is null) return new ToolOutcome(false, "error", $"no arch goal \"{goalId}\"; list_arch_goals shows the ids");
        var conv = goal.ConversationId;
        var text = string.IsNullOrWhiteSpace(message) ? null : message.Trim();

        if (TurnOf(conv) is { } run)
        {
            if (!cancelRunningTurn)
                return new ToolOutcome(false, "busy",
                    $"goal {goal.Id} has a turn running for {Elapsed(run.StartedAt, Now())}; if it is stuck, resume with cancelRunningTurn to cancel that turn and resume",
                    GoalView(goal));
            var c = CancelGoalTurn(goal.Id, by);
            if (!c.Ok && c.Status != "no-turn") return c;
            goal = _state.FindGoal(goal.Id)!;
        }

        var loop = _loops.Get(conv);
        if (goal.Running && loop is { Active: true })
        {
            if (text is null) return new ToolOutcome(true, "running", $"goal {goal.Id} is running; nothing to resume", GoalView(goal));
            var q = _state.QueueGoalMessage(conv, text, Now());
            return new ToolOutcome(true, "queued", $"goal {goal.Id} is running; the message is queued for its next turn ({q?.Queue.Count ?? 1} waiting)", GoalView(q ?? goal));
        }

        if (!_gate.Enabled) return new ToolOutcome(false, "gate-closed", $"the autopilot gate on {SelfLabel} is closed by the operator (host GUI); no goal can run");
        // Its agents and tasks must still be free: another goal may have taken them meanwhile.
        foreach (var key in goal.Repos)
            if (_state.OwnerOfRepo(key) is { } owner && owner != conv)
                return new ToolOutcome(false, "owned", $"{LabelOfKey(key)} is driven by goal {_state.GoalOf(owner)?.Id} ({NameOf(owner)}) now; stop that goal first — nothing was resumed");
        foreach (var id in goal.Tasks)
            if (_state.OwnerOfTask(id) is { } owner && owner != conv)
                return new ToolOutcome(false, "owned", $"task {id[..Math.Min(8, id.Length)]} is driven by goal {_state.GoalOf(owner)?.Id} ({NameOf(owner)}) now; stop that goal first — nothing was resumed");
        var runCap = _state.MaxRunningGoals;
        if (!goal.Running && runCap > 0 && _state.RunningGoalCount() >= runCap)
            return new ToolOutcome(false, "capped", $"{runCap} goals are already running — the limit on RUNNING goals (Management → Settings); nothing was resumed");

        var wasState = goal.State;
        var reopened = goal.Running ? goal : _state.ReopenGoal(conv, Now());
        if (reopened is null) return new ToolOutcome(false, "error", $"goal {goal.Id} could not be reopened");
        var armed = _loops.ReopenGoal(conv, maxIterations, by);
        if (armed is null)
        {
            // The conversation's loop entry is gone (or was replaced): arm a fresh goal loop for the SAME goal.
            var labels = reopened.Repos.Select(LabelOfKey).ToList();
            var taskLabels = reopened.Tasks.Select(id => _graph.Find(id) is { } n ? $"\"{n.Title}\" ({id[..Math.Min(8, id.Length)]})" : id).ToList();
            armed = _loops.StartGoal(conv, ArchGoals.LoopGoalText(reopened.Text, reopened.Id, labels, taskLabels), Math.Clamp(maxIterations ?? DefaultGoalCap, 1, 100), LoopConfigStore.ModeDrive, null, null, by);
        }
        if (text is not null) reopened = _state.QueueGoalMessage(conv, text, Now()) ?? reopened;
        var (done, total) = ArchGoalPlans.Progress(reopened.Steps);
        AuditTool("resume_arch_goal", null, $"goal {goal.Id} resumed in place by {by} (was {wasState}); turns {armed.IterationsDone}/{armed.MaxIterations}{(text is null ? "" : ", with a message")}");
        _feed.Publish("arch.goal", source: new { repoId = conv, repoName = NameOf(conv) },
            data: new { goalId = goal.Id, state = ArchGoals.Running, resumed = true, was = wasState, by });
        _logger.Info($"[ARCH] goal {goal.Id} resumed in place by {by} in {conv} (was {wasState}); turns {armed.IterationsDone}/{armed.MaxIterations}; plan {done}/{total}{(text is null ? "" : "; message queued")}");
        return new ToolOutcome(true, "resumed",
            $"goal {goal.Id} (was {wasState}) runs again in the SAME conversation \"{NameOf(conv)}\" ({conv}); plan kept ({done}/{total} done); turns continue at {armed.IterationsDone} of {armed.MaxIterations}{(text is null ? "" : "; your message goes with its next turn")}.",
            GoalView(_state.GoalOf(conv)!));
    }

    /// <summary>The arch tool <c>resume_arch_goal</c>: only on the Operator's ask.</summary>
    public ToolOutcome ToolResumeArchGoal(string? id, string? message, int? maxIterations, bool? cancelRunningTurn) =>
        ResumeGoal(id, message, maxIterations, cancelRunningTurn == true, LoopConfigStore.ArmedByArch);
}
