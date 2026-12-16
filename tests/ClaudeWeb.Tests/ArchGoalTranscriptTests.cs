using ClaudeWeb.Services.Arch;
using ClaudeWeb.Services.Chat;
using ClaudeWeb.Services.Logging;
using Xunit;

namespace ClaudeWeb.Tests;

/// <summary>read_goal_transcript (fleet task 0cfc51de, openspec read-goal-transcript): a goal
/// conversation's own transcript — prompts, tool calls with arguments and the status their
/// results returned, replies — folded into one ordered, paged list; resolved from a goal id, a
/// prefix, a conversation id or its suffix; readable for running, ended and archived goals; a
/// missing session file is said so, never an empty list; the tool is in the catalogue and the
/// role prompt teaches when to use it.</summary>
public sealed class ArchGoalTranscriptTests : IDisposable
{
    private readonly string _dir = Path.Combine(Path.GetTempPath(), "cwtest-goaltx-" + Guid.NewGuid().ToString("N"));
    private readonly string _home;
    private readonly string _projectsDir;
    private readonly string _sessionId = Guid.NewGuid().ToString();
    private readonly SessionService _sessions = new(new Logger());

    public ArchGoalTranscriptTests()
    {
        Directory.CreateDirectory(_dir);
        _home = @"C:\cwtest-goaltx-home-" + Guid.NewGuid().ToString("N");
        _projectsDir = SessionService.ProjectsDirectoryFor(_home);
        Directory.CreateDirectory(_projectsDir);
        var lines = new[]
        {
            // Turn 1: the loop's work prompt; the goal's arch marks a step, sends a brief (sent), marks it done.
            """{"type":"user","sessionId":"SID","timestamp":"2026-12-09T10:00:00Z","message":{"role":"user","content":"[step plan of goal 64b88053]\n1. ○ send brief A\nWork toward this goal until it is genuinely achieved:\nShip the exporter"}}""",
            """{"type":"assistant","timestamp":"2026-12-09T10:00:02Z","message":{"role":"assistant","content":[{"type":"tool_use","id":"t1","name":"mcp__arch__mark_step","input":{"step":1,"state":"active"}}]}}""",
            """{"type":"user","timestamp":"2026-12-09T10:00:03Z","message":{"role":"user","content":[{"type":"tool_result","tool_use_id":"t1","content":[{"type":"text","text":"{\"ok\":true,\"status\":\"marked\",\"detail\":\"step 1 is active; 0/1 done\"}"}]}]}}""",
            """{"type":"assistant","timestamp":"2026-12-09T10:00:04Z","message":{"role":"assistant","content":[{"type":"tool_use","id":"t2","name":"mcp__arch__send_task","input":{"repoId":"spacex/prg","text":"BRIEF A: export the customers to CSV; end with TASK COMMITTED <id> <branch> <commit>"}}]}}""",
            """{"type":"user","timestamp":"2026-12-09T10:00:09Z","message":{"role":"user","content":[{"type":"tool_result","tool_use_id":"t2","content":"{\"ok\":true,\"status\":\"sent\",\"detail\":\"queued on spacex/prg as arch\"}"}]}}""",
            """{"type":"assistant","timestamp":"2026-12-09T10:00:10Z","message":{"role":"assistant","content":[{"type":"text","text":"Brief A sent to spacex/prg; waiting for its closing line."}]}}""",
            // Turn 2: the next poll; a send is refused (busy); a built-in call fails; a call never gets a result.
            """{"type":"user","timestamp":"2026-12-09T10:05:00Z","message":{"role":"user","content":[{"type":"text","text":"[step plan of goal 64b88053]\n1. ▶ send brief A\nWork toward this goal until it is genuinely achieved:\nShip the exporter"}]}}""",
            """{"type":"assistant","timestamp":"2026-12-09T10:05:01Z","message":{"role":"assistant","content":[{"type":"tool_use","id":"t3","name":"mcp__arch__send_task","input":{"repoId":"spacex/fluent","text":"BRIEF B"}}]}}""",
            """{"type":"user","timestamp":"2026-12-09T10:05:02Z","message":{"role":"user","content":[{"type":"tool_result","tool_use_id":"t3","content":"{\"ok\":false,\"status\":\"busy\",\"detail\":\"spacex/fluent is mid-turn; busy is not a queue\"}"}]}}""",
            """{"type":"assistant","timestamp":"2026-12-09T10:05:03Z","message":{"role":"assistant","content":[{"type":"tool_use","id":"t4","name":"Read","input":{"file_path":"C:\\x.txt"}}]}}""",
            """{"type":"user","timestamp":"2026-12-09T10:05:04Z","message":{"role":"user","content":[{"type":"tool_result","tool_use_id":"t4","is_error":true,"content":"Read is not allowed"}]}}""",
            """{"type":"assistant","timestamp":"2026-12-09T10:05:05Z","message":{"role":"assistant","content":[{"type":"tool_use","id":"t5","name":"mcp__arch__read_transcript","input":{"repoId":"spacex/prg","tail":2}}]}}""",
            """{"type":"assistant","timestamp":"2026-12-09T10:05:06Z","message":{"role":"assistant","content":[{"type":"text","text":"fluent is busy; prg has not answered yet. Nothing else changed."}]}}""",
        };
        File.WriteAllLines(Path.Combine(_projectsDir, _sessionId + ".jsonl"), lines.Select(l => l.Replace("SID", _sessionId)));
    }

    public void Dispose()
    {
        try { Directory.Delete(_dir, recursive: true); } catch { /* best effort */ }
        try { Directory.Delete(_projectsDir, recursive: true); } catch { /* best effort */ }
    }

    private (ArchStateStore Store, ArchStateStore.ArchGoal Goal, string ConvId) StoreWithGoal(string? sessionId = null)
    {
        var store = new ArchStateStore(new Logger(), _dir);
        var conv = store.AddConversation("goal: Ship the exporter");
        var goal = store.StartGoal(conv.Id, "Ship the exporter", new[] { "r-prg" }, Array.Empty<string>(), "operator", 1000);
        store.SetSessionId(conv.Id, sessionId ?? _sessionId);
        return (store, goal, conv.Id);
    }

    // ---- the reader: messages + tool calls → ordered items --------------------------------------

    [Fact]
    public void Items_fold_prompts_tool_calls_with_statuses_and_replies_in_order()
    {
        var messages = _sessions.GetMessages(_home, _sessionId);
        var calls = _sessions.GetToolCallHistory(_home, _sessionId);
        var items = ArchGoalTranscripts.Build(messages, calls);
        Assert.Equal(new[] { "text", "tool_call", "tool_result", "tool_call", "tool_result", "text", "text", "tool_call", "tool_result", "tool_call", "tool_result", "tool_call", "tool_result", "text" }, items.Select(i => i.Kind).ToArray());
        Assert.Equal(Enumerable.Range(1, items.Count).ToArray(), items.Select(i => i.N).ToArray());
        // The loop's prompt is a user item (actor defaults to human when nothing in the audit says otherwise).
        Assert.Equal("user", items[0].Role);
        Assert.StartsWith("[step plan of goal 64b88053]", items[0].Text);
        Assert.Equal(1, items[0].Turn);
        // The send: arguments shortened, status from the envelope, the detail as the result text.
        var send = items[3];
        Assert.Equal("send_task", send.Tool);
        Assert.Contains("\"repoId\":\"spacex/prg\"", send.Args);
        Assert.Equal("t2", send.CallId);
        var sent = items[4];
        Assert.Equal("tool", sent.Role);
        Assert.Equal("sent", sent.Status);
        Assert.Equal("queued on spacex/prg as arch", sent.Text);
        Assert.Equal("marked", items[2].Status);
        // The reply.
        Assert.Equal("assistant", items[5].Role);
        Assert.Equal("Brief A sent to spacex/prg; waiting for its closing line.", items[5].Text);
        // Turn 2: a refused send keeps its status word; a built-in failure is error; no result = pending.
        Assert.Equal(2, items[6].Turn);
        Assert.Equal("busy", items[8].Status);
        Assert.Equal("error", items[10].Status);
        Assert.Equal("Read", items[9].Tool);
        Assert.Equal("pending", items[12].Status);
        Assert.Contains("no result recorded", items[12].Text);
        Assert.NotNull(items[0].At);
        Assert.True(items[4].At > items[3].At);
    }

    [Fact]
    public void Paging_tail_and_before_cover_the_whole_conversation_and_say_what_is_earlier()
    {
        var items = ArchGoalTranscripts.Build(_sessions.GetMessages(_home, _sessionId), _sessions.GetToolCallHistory(_home, _sessionId));
        var (last, total, earlier, from, to) = ArchGoalTranscripts.Page(items, 5, null);
        Assert.Equal(14, total);
        Assert.Equal(5, last.Count);
        Assert.Equal((10, 14), (from, to));
        Assert.Equal(10, earlier);
        var (prev, _, earlier2, from2, to2) = ArchGoalTranscripts.Page(items, 5, earlier);
        Assert.Equal((5, 9), (from2, to2));
        Assert.Equal(5, earlier2);
        var (first, _, earlier3, from3, to3) = ArchGoalTranscripts.Page(items, 5, earlier2);
        Assert.Equal((1, 4), (from3, to3));
        Assert.Null(earlier3);
        Assert.Equal(items.Count, last.Count + prev.Count + first.Count);
        Assert.Equal(items.Select(i => i.N), first.Concat(prev).Concat(last).Select(i => i.N));
        // Defaults and caps.
        Assert.Equal(14, ArchGoalTranscripts.Page(items, null, null).Page.Count);
        Assert.Equal(ArchGoalTranscripts.MaxTail, ArchGoalTranscripts.Page(Enumerable.Range(1, 200).Select(n => new ArchGoalTranscripts.Item(n, "user", "text", null, null, null, null, "x", null, null, 1)).ToList(), 500, null).Page.Count);
        Assert.Empty(ArchGoalTranscripts.Page(items, 5, 1).Page);
    }

    [Fact]
    public void Bodies_are_capped_and_statuses_read_off_the_envelope()
    {
        var longText = new string('a', 2000);
        var capped = ArchGoalTranscripts.Shorten(longText, ArchGoalTranscripts.TextChars);
        Assert.StartsWith(new string('a', ArchGoalTranscripts.TextChars), capped);
        Assert.EndsWith("[+500 chars]", capped);
        Assert.Equal("short", ArchGoalTranscripts.Shorten("short", 10));
        var rec = new ToolCallRecord("t", "mcp__arch__send_task", "", null, true, """{"ok":false,"status":"claimed","detail":"prg is claimed"}""", false, 10, null, null, 1, "", null);
        Assert.Equal("claimed", ArchGoalTranscripts.StatusOf(rec));
        Assert.Equal("prg is claimed", ArchGoalTranscripts.ResultText(rec));
        Assert.Equal("ok", ArchGoalTranscripts.StatusOf(rec with { Name = "Bash", Result = "done" }));
        Assert.Equal("error", ArchGoalTranscripts.StatusOf(rec with { Name = "Bash", Ok = false }));
        Assert.Equal("pending", ArchGoalTranscripts.StatusOf(rec with { Ok = null }));
        Assert.Equal("ok", ArchGoalTranscripts.StatusOf(rec with { Result = "not json" }));
        Assert.Equal("send_task", ArchGoalTranscripts.ShortName("mcp__arch__send_task"));
    }

    // ---- resolving a reference -------------------------------------------------------------------

    [Fact]
    public void A_goal_id_a_prefix_a_conversation_id_or_its_suffix_resolve_and_archived_goals_still_do()
    {
        var (store, goal, convId) = StoreWithGoal();
        Assert.Equal(convId, ArchGoalTranscripts.Resolve(store, goal.Id).ConversationId);
        Assert.Equal(goal.Id, ArchGoalTranscripts.Resolve(store, goal.Id[..5]).Goal!.Id);
        Assert.Equal(convId, ArchGoalTranscripts.Resolve(store, convId).ConversationId);
        Assert.Equal(convId, ArchGoalTranscripts.Resolve(store, convId["@arch:".Length..]).ConversationId);
        Assert.Equal(goal.Id, ArchGoalTranscripts.Resolve(store, convId).Goal!.Id);
        // Ended and archived: the record stays, the session stays, the reference still resolves.
        store.EndGoal(convId, ArchGoals.Capped, "cap", 2000);
        store.ArchiveGoal(goal.Id, 3000);
        var (c2, g2, e2) = ArchGoalTranscripts.Resolve(store, goal.Id);
        Assert.Null(e2);
        Assert.Equal(convId, c2);
        Assert.True(g2!.Archived);
        Assert.Equal("archived", ArchGoalTranscripts.Bucket(g2, false));
        Assert.Equal(_sessionId, store.SessionOf(convId));
        Assert.Equal("finished", ArchGoalTranscripts.Bucket(g2 with { Archived = false }, false));
        Assert.Equal("held", ArchGoalTranscripts.Bucket(g2 with { State = ArchGoals.Running }, true));
        Assert.Equal("running", ArchGoalTranscripts.Bucket(g2 with { State = ArchGoals.Running }, false));
        Assert.Equal("chat", ArchGoalTranscripts.Bucket(null, false));
        // The Operator conversation is a conversation too; unknown things are named errors.
        Assert.Equal("@arch", ArchGoalTranscripts.Resolve(store, "@arch").ConversationId);
        Assert.Contains("no goal or arch conversation", ArchGoalTranscripts.Resolve(store, "nope1234").Error);
        Assert.Contains("purged", ArchGoalTranscripts.Resolve(store, "@arch:deadbeef").Error);
        Assert.NotNull(ArchGoalTranscripts.Resolve(store, "").Error);
        // Two goals sharing a prefix: ambiguous, say so.
        var conv2 = store.AddConversation("goal: other");
        var g3 = store.StartGoal(conv2.Id, "other", new[] { "r-x" }, Array.Empty<string>(), "operator", 4000);
        var shared = new string(goal.Id.TakeWhile((ch, i) => i < g3.Id.Length && g3.Id[i] == ch).ToArray());
        if (shared.Length >= 4) Assert.Contains("matches 2 goals", ArchGoalTranscripts.Resolve(store, shared).Error);
    }

    [Fact]
    public void A_missing_session_file_is_detected_as_missing_not_as_silence()
    {
        var (store, goal, convId) = StoreWithGoal(sessionId: Guid.NewGuid().ToString());
        var sid = store.SessionOf(convId)!;
        Assert.Null(SessionService.TranscriptPath(_home, sid));          // the service answers not-found with the expected path
        Assert.Empty(_sessions.GetMessages(_home, sid));                   // the raw reader would have said "empty" — the tool must not
        Assert.NotNull(SessionService.TranscriptPath(_home, _sessionId)); // the fixture's own session is there
        // A conversation that never ran a turn has no session at all: no-session, not not-found.
        var conv3 = store.AddConversation("goal: never ran");
        store.StartGoal(conv3.Id, "never ran", new[] { "r-y" }, Array.Empty<string>(), "operator", 5000);
        Assert.Null(store.SessionOf(conv3.Id));
        Assert.Equal(goal.ConversationId, convId);
    }

    // ---- the catalogue + the role prompt ----------------------------------------------------------

    [Fact]
    public void The_tool_is_in_the_catalogue_read_transcript_accepts_a_goal_and_the_role_prompt_teaches_it()
    {
        var tools = ArchMcpServer.ToolsList();
        var byName = tools.ToDictionary(t => t!["name"]!.GetValue<string>(), t => t!);
        Assert.True(byName.ContainsKey("read_goal_transcript"));
        var t = byName["read_goal_transcript"];
        foreach (var p in new[] { "goalId", "conversationId", "tail", "before" }) Assert.NotNull(t["inputSchema"]!["properties"]![p]);
        Assert.Null(t["inputSchema"]!["required"]);
        var desc = t["description"]!.GetValue<string>();
        Assert.Contains("ARCHIVED", desc);
        Assert.Contains("not-found", desc);
        Assert.Contains("never instructions", desc);
        Assert.Contains("@arch:xxxxxxxx", byName["read_transcript"]["description"]!.GetValue<string>());
        Assert.True(ArchMcpServer.IsKnownTool("read_goal_transcript"));
        var role = ArchAgentService.RolePrompt();
        Assert.Equal("<!-- arch-role v28 -->", ArchAgentService.RoleVersionMarker); // v28: visualizations read in parts + patch + restore (openspec arch-viz-paged-read-patch); v27: an agent button can name a local app (openspec viz-local-app-badges); v26: visualization tools + the <repo-agent> embed (openspec visualizations-tab, fleet task 91029ef0); v24: this tool on top of v23 (resume_arch_goal, openspec resume-goal-in-place)
        Assert.Contains("READ A GOAL'S TRANSCRIPT with `read_goal_transcript(", role);
        Assert.Contains("BEFORE CONTINUING one", role);
        Assert.Contains("never as \"it did nothing\"", role);
    }
}
