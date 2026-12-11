using ClaudeWeb.Services.Arch;
using ClaudeWeb.Services.Autopilot;
using ClaudeWeb.Services.Chat;
using ClaudeWeb.Services.Logging;
using Xunit;

namespace ClaudeWeb.Tests;

/// <summary>
/// fleet task 7c727af1 (openspec resume-goal-in-place): a goal that ended — stopped, error, capped, done — reopens IN
/// PLACE: the same goal id in the same conversation, its plan (states, evidence) untouched, no second conversation;
/// the goal loop re-arms on that conversation with the turn count continuing (a used-up cap gets more turns); an
/// Operator message is queued for the next turn; a run's start time makes a stuck turn recognisable, and a cancelled
/// run that never ended can be closed as stopped.
/// </summary>
public sealed class ResumeGoalInPlaceTests : IDisposable
{
    private readonly string _dir = Path.Combine(Path.GetTempPath(), "cwtest-resume-" + Guid.NewGuid().ToString("N"));
    public ResumeGoalInPlaceTests() => Directory.CreateDirectory(_dir);
    public void Dispose() { try { Directory.Delete(_dir, recursive: true); } catch { /* best effort */ } }

    private static IReadOnlyList<ArchGoalPlans.Step> Plan() => new[]
    {
        ArchGoalPlans.Step.New("Send brief A", "A's closing line", "send") with { State = "done", Note = "A answered OK" },
        ArchGoalPlans.Step.New("Wait for B", "B's PR", "wait") with { State = "active" },
        ArchGoalPlans.Step.New("Verify", "tests green", "verify"),
    };

    /// <summary>A goal conversation that ran some turns and ended as <paramref name="how"/> (with the loop status the engine leaves).</summary>
    private (ArchStateStore Store, LoopConfigStore Loops, string Conv, string GoalId) Ended(string how, string loopStatus, int turns, int cap)
    {
        var store = new ArchStateStore(new Logger(), Path.Combine(_dir, "arch"));
        var loops = new LoopConfigStore(new Logger(), Path.Combine(_dir, "loops"));
        var conv = store.AddConversation("goal: ship it").Id;
        var g = store.StartGoal(conv, "ship it", new[] { "r1" }, new[] { "t1" }, "operator", 10, Plan(), false, null);
        loops.StartGoal(conv, "ship it (arch goal " + g.Id + ")", cap, LoopConfigStore.ModeDrive, null, null, "operator");
        for (var i = 0; i < turns; i++) loops.RecordSend(conv, 100 + i);
        loops.Resolve(conv, loopStatus, how, $"ended as {how}");
        store.EndGoal(conv, how, $"ended as {how}", 200);
        return (store, loops, conv, g.Id);
    }

    [Theory]
    [InlineData(ArchGoals.Stopped, "stopped")]
    [InlineData(ArchGoals.Error, "error")]
    [InlineData(ArchGoals.Done, "done")]
    public void An_ended_goal_reopens_in_place_with_its_plan_and_turn_count(string how, string loopStatus)
    {
        var (store, loops, conv, id) = Ended(how, loopStatus, turns: 4, cap: 20);
        var convsBefore = store.Conversations.Count;

        var g = store.ReopenGoal(conv, 300)!;
        var l = loops.ReopenGoal(conv, null, "operator")!;

        Assert.Equal(id, g.Id);                                   // same goal
        Assert.Equal(conv, g.ConversationId);                     // same conversation
        Assert.True(g.Running);
        Assert.Null(g.EndedAt);
        Assert.Null(g.Outcome);
        Assert.Equal(1, g.Resumes);
        Assert.Equal(300, g.ResumedAt);
        Assert.Equal(new[] { "done", "active", "pending" }, g.Steps.Select(s => s.State));   // plan untouched
        Assert.Equal("A answered OK", g.Steps[0].Note);
        Assert.Equal(conv, store.OwnerOfRepo("r1"));              // it drives its agents and tasks again
        Assert.Equal(conv, store.OwnerOfTask("t1"));
        Assert.Equal(convsBefore, store.Conversations.Count);   // no second conversation
        Assert.True(l.Active);
        Assert.Equal(4, l.IterationsDone);                        // the turn count continues
        Assert.Equal(20, l.MaxIterations);
        Assert.Equal("looping", l.Status);
        Assert.Null(l.StopReason);
    }

    [Fact]
    public void A_capped_goal_gets_ten_more_turns_or_the_cap_the_caller_names()
    {
        var (store, loops, conv, _) = Ended(ArchGoals.Capped, "capped", turns: 20, cap: 20);
        store.ReopenGoal(conv, 300);
        var l = loops.ReopenGoal(conv, null, "operator")!;
        Assert.Equal(20, l.IterationsDone);
        Assert.Equal(20 + LoopConfigStore.ResumeExtraTurns, l.MaxIterations);

        var (store2, loops2, conv2, _) = Ended(ArchGoals.Capped, "capped", turns: 20, cap: 20);
        store2.ReopenGoal(conv2, 300);
        Assert.Equal(45, loops2.ReopenGoal(conv2, 45, "operator")!.MaxIterations);
        var (store3, loops3, conv3, _) = Ended(ArchGoals.Capped, "capped", turns: 20, cap: 20);
        store3.ReopenGoal(conv3, 300);
        Assert.Equal(21, loops3.ReopenGoal(conv3, 5, "operator")!.MaxIterations);   // never below one more turn
    }

    [Fact]
    public void The_operators_message_is_queued_on_the_reopened_goal_for_its_next_turn()
    {
        var (store, _, conv, _) = Ended(ArchGoals.Stopped, "stopped", turns: 2, cap: 20);
        Assert.Null(store.QueueGoalMessage(conv, "too early: the goal is stopped", 250));   // an ended goal takes no queue
        store.ReopenGoal(conv, 300);
        var g = store.QueueGoalMessage(conv, "the login is renewed — go on from step 2", 301)!;
        Assert.Single(g.Queue);
        Assert.Equal("the login is renewed — go on from step 2", store.DrainGoalQueue(conv).Single().Text);   // the next send carries it
    }

    [Fact]
    public void A_running_goal_is_not_reopened_and_a_second_resume_counts_twice()
    {
        var (store, _, conv, _) = Ended(ArchGoals.Stopped, "stopped", turns: 1, cap: 20);
        Assert.NotNull(store.ReopenGoal(conv, 300));
        Assert.Null(store.ReopenGoal(conv, 301));                 // already running
        store.EndGoal(conv, ArchGoals.Stopped, "again", 400);
        Assert.Equal(2, store.ReopenGoal(conv, 500)!.Resumes);
        Assert.Equal(2, new ArchStateStore(new Logger(), Path.Combine(_dir, "arch")).GoalOf(conv)!.Resumes);   // persisted
    }

    [Fact]
    public void An_archived_goal_comes_back_to_the_list_when_resumed()
    {
        var (store, _, conv, id) = Ended(ArchGoals.Done, "done", turns: 3, cap: 20);
        store.ArchiveGoal(id, 250);
        Assert.True(store.GoalOf(conv)!.Archived);
        Assert.False(store.ReopenGoal(conv, 300)!.Archived);
    }

    [Fact]
    public void A_run_knows_when_it_started_and_a_stopped_run_that_never_ended_can_be_closed_as_stopped()
    {
        var before = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
        var run = new RunSession("@arch:aaaa0001");
        Assert.InRange(run.StartedAt, before, DateTimeOffset.UtcNow.ToUnixTimeMilliseconds());
        Assert.Equal("running", run.Status);
        run.RequestStop();                 // the hung CLI never reports back…
        Assert.Equal("running", run.Status);
        run.Complete();                    // …so the cancel closes the slot itself
        Assert.Equal("stopped", run.Status);
    }

    [Fact]
    public void The_arch_has_the_tool_and_is_told_to_resume_in_place_only_on_the_operators_ask()
    {
        var names = ArchMcpServer.ToolsList().Select(t => t!["name"]!.GetValue<string>()).ToList();
        Assert.Contains("resume_arch_goal", names);
        var role = ArchAgentService.RolePrompt();
        Assert.Contains("resume_arch_goal(id, message?)", role);
        Assert.Contains("RESUME IN PLACE", role);
        Assert.Contains("Only on the Operator's ask", role);
    }
}
