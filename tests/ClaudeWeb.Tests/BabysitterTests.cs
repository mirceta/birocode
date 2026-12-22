using ClaudeWeb.Services.Babysitter;
using ClaudeWeb.Services.Logging;
using Xunit;
using R = ClaudeWeb.Services.Babysitter.BabysitterRules;

namespace ClaudeWeb.Tests;

/// <summary>
/// openspec babysitter-report — the pure rules that sort one agent into a state, and the sweep:
/// local rows, one answer per fleet machine, "asleep since", what is new since the last pass,
/// the switch and interval, and persistence. The sweep only ever reads its source.
/// </summary>
public sealed class BabysitterTests : IDisposable
{
    private const long Min = 60_000L;
    private const long Now = 1_800_000_000_000L;
    private readonly string _dir = Path.Combine(Path.GetTempPath(), "cwtest-baby-" + Guid.NewGuid().ToString("N"));
    private readonly Logger _logger = new();

    public BabysitterTests() { Directory.CreateDirectory(_dir); }
    public void Dispose() { try { Directory.Delete(_dir, recursive: true); } catch { /* best effort */ } }

    private static LoopFacts Loop(string status, bool active, string kind = "goal", string mode = "drive", int done = 3, int max = 10,
        string? detail = null, long lastSent = 0, bool pending = false) =>
        new(kind, mode, status, active, done, max, null, detail, lastSent, pending, "operator");
    private static Turn Agent(string text, long ago) => new("agent", text, Now - ago);
    private static Turn User(string text, long ago) => new("user", text, Now - ago);
    private static AgentFacts Facts(bool busy = false, LoopFacts? loop = null, params Turn[] turns) => new("r1", "repo", busy, loop, turns);

    // ---- rules ---------------------------------------------------------------------------------

    [Fact]
    public void A_running_turn_is_working_whatever_the_loop_says()
    {
        var v = R.Judge(Facts(busy: true, loop: Loop("escalate", false), Agent("x", 90 * Min)), Now);
        Assert.Equal(R.Working, v.State);
        Assert.Null(v.Since);
    }

    [Fact]
    public void An_escalated_loop_is_a_question_carrying_the_agents_words()
    {
        var v = R.Judge(Facts(loop: Loop("escalate", false, detail: "may I delete the group?"), turns: Agent("NEEDS_HUMAN: may I delete the group?", 40 * Min)), Now);
        Assert.Equal(R.Question, v.State);
        Assert.Contains("may I delete the group?", v.Note);
        Assert.Equal(Now - 40 * Min, v.Since);
    }

    [Theory]
    [InlineData("error", "error")]
    [InlineData("capped", "capped")]
    public void A_stopped_loop_maps_to_its_state(string status, string expected)
    {
        var v = R.Judge(Facts(loop: Loop(status, false, done: 10), turns: Agent("half done", 15 * Min)), Now);
        Assert.Equal(expected, v.State);
        Assert.True(R.NeedsAttention(v.State));
    }

    [Fact]
    public void An_active_loop_between_turns_is_working_then_stuck_after_ten_minutes()
    {
        var fresh = R.Judge(Facts(loop: Loop("looping", true, lastSent: Now - 2 * Min), turns: Agent("step 2", 3 * Min)), Now);
        Assert.Equal(R.Working, fresh.State);
        // The deploy case: the loop still says looping, nothing runs, the last send is old.
        var cut = R.Judge(Facts(loop: Loop("looping", true, lastSent: Now - 34 * Min), turns: Agent("step 2", 50 * Min)), Now);
        Assert.Equal(R.Stuck, cut.State);
        Assert.Equal(Now - 34 * Min, cut.Since);
    }

    [Fact]
    public void A_suggest_mode_loop_with_a_pending_prompt_waits_for_the_operator()
    {
        var v = R.Judge(Facts(loop: Loop("looping", true, mode: "suggest", pending: true), turns: Agent("done with step", 30 * Min)), Now);
        Assert.Equal(R.WaitingSend, v.State);
    }

    [Fact]
    public void A_suggestion_kind_loop_does_not_drive_so_the_conversation_decides()
    {
        var v = R.Judge(Facts(loop: Loop("looping", true, kind: "suggestion"), turns: Agent("All done, PR opened.", 45 * Min)), Now);
        Assert.Equal(R.Finished, v.State);
    }

    [Fact]
    public void A_plain_turn_that_ended_is_finished_and_asleep_since_its_last_words()
    {
        var v = R.Judge(Facts(turns: new[] { User("do it", 120 * Min), Agent("Done. Shall I also update the docs?", 70 * Min) }), Now);
        Assert.Equal(R.Finished, v.State);
        Assert.Equal(Now - 70 * Min, v.Since);
        Assert.Contains("question", v.Note);
        Assert.False(R.NeedsAttention(v.State));
        Assert.True(R.IsAsleep(v.State));
    }

    [Fact]
    public void A_prompt_with_no_reply_and_no_run_is_stuck()
    {
        Assert.Equal(R.Working, R.Judge(Facts(turns: User("go", 2 * Min)), Now).State);
        Assert.Equal(R.Stuck, R.Judge(Facts(turns: new[] { Agent("ok", 80 * Min), User("go on", 60 * Min) }), Now).State);
    }

    [Fact]
    public void Old_or_empty_conversations_are_idle_and_not_asleep()
    {
        Assert.Equal(R.Idle, R.Judge(Facts(), Now).State);
        var old = R.Judge(Facts(turns: Agent("done", 30 * 60 * Min)), Now);
        Assert.Equal(R.Idle, old.State);
        Assert.Null(old.Since);
        Assert.False(R.IsAsleep(old.State));
    }

    [Fact]
    public void A_stopped_loop_is_ignored_once_the_conversation_moved_on()
    {
        // The loop escalated two hours ago; the Operator answered by hand and the agent replied.
        var v = R.Judge(Facts(loop: Loop("escalate", false, detail: "ok?", lastSent: Now - 120 * Min),
            turns: new[] { Agent("NEEDS_HUMAN: ok?", 118 * Min), User("yes, go on", 40 * Min), Agent("Done.", 30 * Min) }), Now);
        Assert.Equal(R.Finished, v.State);
        Assert.Contains("moved on", string.Join(" ", v.Why).Replace("conversation decides", "moved on"));
        // The newest prompt may lie outside the tail the sweep keeps: the fact carries its time.
        var longReply = R.Judge(new AgentFacts("r1", "repo", false, Loop("escalate", false, lastSent: Now - 120 * Min),
            new[] { Agent("part 1", 20 * Min), Agent("part 2", 10 * Min) }, null, LastPromptAt: Now - 40 * Min), Now);
        Assert.Equal(R.Finished, longReply.State);
        // A stop nobody touched for over a week is idle history.
        var ancient = R.Judge(Facts(loop: Loop("error", false, lastSent: Now - 20 * 1440 * Min)), Now);
        Assert.Equal(R.Idle, ancient.State);
        // The loop's own send is not "somebody else's prompt".
        var still = R.Judge(Facts(loop: Loop("escalate", false, detail: "ok?", lastSent: Now - 120 * Min),
            turns: new[] { User("the loop's prompt", 120 * Min), Agent("NEEDS_HUMAN: ok?", 118 * Min) }), Now);
        Assert.Equal(R.Question, still.State);
    }

    [Fact]
    public void Every_verdict_explains_itself()
    {
        var v = R.Judge(Facts(loop: Loop("capped", false, done: 10), turns: Agent("x", 5 * Min)), Now);
        Assert.True(v.Why.Count >= 2);
        Assert.Contains("capped", string.Join(" ", v.Why));
    }

    // ---- the sweep -----------------------------------------------------------------------------

    private sealed class FakeSource : IBabysitterSource
    {
        public List<AgentFacts> Local = new();
        public List<PeerAnswer> Remote = new();
        public int LocalReads, PeerReads;
        public string SelfLabel => "hub";
        public IReadOnlyList<AgentFacts> LocalFacts() { LocalReads++; return Local; }
        public IReadOnlyList<PeerAnswer> Peers() { PeerReads++; return Remote; }
    }

    [Fact]
    public void A_pass_reports_local_agents_and_every_fleet_machine()
    {
        long now = Now;
        var src = new FakeSource();
        src.Local.Add(new AgentFacts("a", "alpha", true, null, Array.Empty<Turn>()));
        src.Local.Add(new AgentFacts("b", "beta", false, Loop("error", false), new[] { Agent("boom", 20 * Min) }));
        src.Remote.Add(new PeerAnswer("s1", "fvm1", "ok", null, new[]
        {
            new Row("its-own-name", "self", "c", "gamma", R.Capped, "unfinished", Now - 5 * Min, Now - 5 * Min, null, new[] { "w" }, Array.Empty<Turn>()),
        }));
        src.Remote.Add(new PeerAnswer("s2", "fvm2", "dark", "connection refused", Array.Empty<Row>()));
        var svc = new BabysitterService(src, _logger, _dir, () => now);

        var rep = svc.RunPass("operator");

        Assert.Equal(4, rep.Rows.Count);
        Assert.Equal(R.Working, rep.Rows.Single(r => r.RepoId == "a").State);
        Assert.Equal(R.Error, rep.Rows.Single(r => r.RepoId == "b").State);
        var gamma = rep.Rows.Single(r => r.RepoId == "c");
        Assert.Equal("fvm1", gamma.Machine);   // the hub names the machine
        Assert.Equal("s1", gamma.SourceId);
        var dark = rep.Rows.Single(r => r.State == R.Dark);
        Assert.Equal("fvm2", dark.Machine);
        Assert.Equal(now, dark.Since);         // no activity time known → first seen
        Assert.Equal(3, rep.Machines.Count);
        Assert.Equal(1, src.PeerReads);        // one read of the fleet per pass
    }

    [Fact]
    public void A_state_change_is_new_once_and_asleep_since_survives_a_restart()
    {
        long now = Now;
        var src = new FakeSource();
        src.Local.Add(new AgentFacts("a", "alpha", true, null, Array.Empty<Turn>()));
        var svc = new BabysitterService(src, _logger, _dir, () => now);
        Assert.False(svc.RunPass("timer").Rows[0].IsNew);

        now += 5 * Min;
        src.Local[0] = new AgentFacts("a", "alpha", false, Loop("escalate", false, detail: "ok?"), Array.Empty<Turn>());
        var changed = svc.RunPass("timer").Rows[0];
        Assert.True(changed.IsNew);
        Assert.Equal(now, changed.Since);
        var firstSeen = now;

        now += 5 * Min;
        var again = new BabysitterService(src, _logger, _dir, () => now).RunPass("timer").Rows[0];   // a restarted harness
        Assert.False(again.IsNew);
        Assert.Equal(firstSeen, again.Since);
    }

    [Fact]
    public void The_switch_and_interval_gate_the_timer_and_persist()
    {
        long now = Now;
        var src = new FakeSource();
        var svc = new BabysitterService(src, _logger, _dir, () => now);
        Assert.True(svc.Due());                // never ran
        svc.RunPass("timer");
        Assert.False(svc.Due());
        now += 5 * Min;
        Assert.True(svc.Due());
        svc.Update(enabled: false, everyMinutes: 999);
        Assert.False(svc.Due());
        var reloaded = new BabysitterService(src, _logger, _dir, () => now);
        Assert.False(reloaded.Current.Enabled);
        Assert.Equal(60, reloaded.Current.EveryMinutes);   // clamped 1–60
        Assert.NotNull(reloaded.LastReport);
    }

    [Fact]
    public void The_archs_view_carries_no_conversation_text()
    {
        long now = Now;
        var src = new FakeSource();
        src.Local.Add(new AgentFacts("a", "alpha", false, null, new[] { Agent("SECRET-WORDS in the transcript", 30 * Min) }));
        var svc = new BabysitterService(src, _logger, _dir, () => now);
        svc.RunPass("timer");
        var json = System.Text.Json.JsonSerializer.Serialize(svc.ArchView());
        Assert.Contains("alpha", json);
        Assert.Contains("finished", json);
        Assert.DoesNotContain("SECRET-WORDS", json);
    }
    // ---- history (openspec babysitter-history) ---------------------------------------------------

    private static ClaudeWeb.Services.Analytics.ActivityLog.Event Ev(long minAgo, string type, string agent) => new(Now - minAgo * Min, type, agent, "s");

    [Fact]
    public void History_pairs_runs_per_agent_and_clips_them_to_the_window()
    {
        var events = new[]
        {
            Ev(600, "start", @"C:\repos\alpha"), Ev(540, "finish", @"C:\repos\alpha"),     // before the window
            Ev(130, "start", @"C:\repos\alpha"), Ev(100, "finish", @"C:\repos\Alpha\"),   // straddles its start; path case and slash differ
            Ev(50, "start", @"C:\repos\beta"), Ev(20, "finish", @"C:\repos\beta"),
            Ev(10, "start", @"C:\repos\alpha"),                                           // still running
            Ev(5, "start", @"C:\repos\gamma"),                                            // cut: no finish, not running
        };
        var from = Now - 120 * Min;
        var spans = BabysitterHistory.Spans(events, from, Now, Now, key => key == BabysitterHistory.PathKey(@"c:\repos\alpha"));

        var alpha = spans[BabysitterHistory.PathKey(@"C:\repos\alpha")];
        Assert.Equal(2, alpha.Count);
        Assert.Equal(new[] { from, Now - 100 * Min }, alpha[0]);           // clipped at the window's start
        Assert.Equal(new[] { Now - 10 * Min, Now }, alpha[1]);             // open run counts while the agent is busy
        Assert.Equal(new[] { Now - 50 * Min, Now - 20 * Min }, spans[BabysitterHistory.PathKey(@"C:\repos\beta")].Single());
        Assert.False(spans.ContainsKey(BabysitterHistory.PathKey(@"C:\repos\gamma")));   // a cut run is not guessed
    }

    [Fact]
    public void History_window_defaults_to_a_day_and_is_capped()
    {
        Assert.Equal((Now - BabysitterHistory.DefaultWindowMs, Now), BabysitterHistory.Window(null, null, Now));
        Assert.Equal((Now - 60 * Min, Now), BabysitterHistory.Window(Now - 60 * Min, Now + 999 * Min, Now));       // never the future
        var (f, t) = BabysitterHistory.Window(1, Now, Now);
        Assert.Equal(BabysitterHistory.MaxWindowMs, t - f);
        Assert.Equal((Now - BabysitterHistory.DefaultWindowMs, Now), BabysitterHistory.Window(Now + 5, Now, Now)); // inverted → default
    }
}
