using ClaudeWeb.Services.Arch;
using ClaudeWeb.Services.Chat;
using ClaudeWeb.Services.Logging;
using Xunit;

namespace ClaudeWeb.Tests;

/// <summary>
/// fleet task 221de90e (openspec honest-delivery). The live session of a local repo agent is the one the dock shows and
/// the CLI will resume — never a stale main pointer whose transcript is gone (the web-flow-autodev#2 case: pointer
/// 5acfe5fd seeded on 18 Oct, transcript cleaned, the dock on 81439bee); such a pointer is repaired. A send is proven
/// delivered by the message's position in that session's transcript; an agent with only unusable conversations gets
/// a distinct problem, not "ok, 0 messages"; one that never had a conversation is told apart from both.
/// </summary>
public sealed class HonestDeliveryTests : IDisposable
{
    private readonly string _dir = Path.Combine(Path.GetTempPath(), "cwtest-delivery-" + Guid.NewGuid().ToString("N"));
    public void Dispose() { try { Directory.Delete(_dir, recursive: true); } catch { /* best effort */ } }

    private const string Stale = "5acfe5fd-4390-448d-a7aa-7612c3b397b8";
    private const string Dock = "81439bee-953f-46fd-a190-bd443da55291";
    private static readonly HashSet<string> OnDisk = new() { Dock };
    private static bool Usable(string s) => OnDisk.Contains(s);
    private static bool NotForeign(string _) => false;

    [Fact]
    public void A_stale_pointer_loses_to_the_dock_conversation_and_is_flagged_for_repair()
    {
        var r = ArchDelivery.Resolve(Stale, new string?[] { Dock }, null, Usable, NotForeign);
        Assert.Equal(Dock, r.SessionId);
        Assert.Equal(ArchDelivery.SourceDock, r.Source);
        Assert.True(r.PointerStale);
        Assert.Null(r.Problem);
        Assert.Equal(new[] { Dock, Stale }, r.Considered);
    }

    [Fact]
    public void Only_unusable_conversations_is_a_problem_naming_every_id_considered_not_a_new_conversation()
    {
        var r = ArchDelivery.Resolve(Stale, new string?[] { "dead-tab-session" }, null, Usable, NotForeign);
        Assert.Null(r.SessionId);
        Assert.NotNull(r.Problem);
        Assert.Contains("5acfe5fd", r.Problem);
        Assert.Contains("dead-tab", r.Problem);
        // …while an agent that never had a conversation is simply new (a send may start one).
        var fresh = ArchDelivery.Resolve(null, Array.Empty<string?>(), null, Usable, NotForeign);
        Assert.Null(fresh.SessionId);
        Assert.Null(fresh.Problem);
        Assert.Equal(ArchDelivery.SourceNew, fresh.Source);
    }

    [Fact]
    public void A_usable_pointer_is_used_when_no_dock_tab_holds_a_conversation_and_a_subagent_session_never_counts()
    {
        Assert.Equal(Dock, ArchDelivery.Resolve(Dock, Array.Empty<string?>(), null, Usable, NotForeign).SessionId);
        var sub = ArchDelivery.Resolve(null, new string?[] { "sub-1", Dock }, null, s => true, s => s == "sub-1");
        Assert.Equal(Dock, sub.SessionId);   // the subagent's conversation shown in a tab is skipped
    }

    [Fact]
    public void The_main_pointer_is_repaired_only_when_its_conversation_can_no_longer_be_resumed()
    {
        var main = new MainConversationStore(new Logger(), _dir);
        main.Set("repo", Stale, "seeded from the main dock tab");
        Assert.True(main.RepairIfUnusable("repo", Dock, Usable));
        Assert.Equal(Dock, main.Get("repo"));
        Assert.StartsWith("repaired", main.GetEntry("repo")!.SetBy);
        Assert.Equal(Dock, new MainConversationStore(new Logger(), _dir).Get("repo"));   // persisted
        // a usable pointer is never moved (only "make main" does), and a dead live session never replaces anything
        main.Set("repo2", Dock, "operator");
        Assert.False(main.RepairIfUnusable("repo2", "other", s => true));
        Assert.False(main.RepairIfUnusable("repo", "dead", Usable));
    }

    [Fact]
    public void Delivery_proof_is_the_position_of_the_last_user_message_carrying_the_text()
    {
        var text = "Task from the arch (goal eb821d31): upload the three installer files to the hub store as prg/install-atlas/files/…";
        var needle = ArchDelivery.Needle(text);
        Assert.True(needle.Length <= 60);
        var messages = new List<ChatMessage>
        {
            new("user", "an older task"),
            new("assistant", "done. " + text),                 // an assistant echo is no proof
            new("user", "Task from the arch (goal eb821d31): upload the three\n installer files to the hub store as prg/install-atlas/files/… and reply"),
            new("assistant", "working on it"),
        };
        Assert.Equal(2, ArchDelivery.ProofIndex(messages, needle));
        Assert.Equal(-1, ArchDelivery.ProofIndex(messages.Take(2).ToList(), needle));   // not (yet) in the session
        Assert.Equal(-1, ArchDelivery.ProofIndex(messages, ""));
    }

    [Fact]
    public void Send_attempts_are_kept_per_conversation_capped_and_persisted()
    {
        var store = new ArchStateStore(new Logger(), Path.Combine(_dir, "arch"));
        var conv = store.AddConversation("goal: x").Id;
        store.RecordSendAttempt(conv, new ArchStateStore.SendAttempt(1, "send_task", "web-flow-autodev", ArchAgentService.Undelivered, Stale, null, "The source conversation is missing"));
        store.RecordSendAttempt(conv, new ArchStateStore.SendAttempt(2, "send_task", "web-flow-autodev", "sent", Dock, 42, null));
        for (var i = 0; i < ArchStateStore.MaxSendAttempts; i++) store.RecordSendAttempt(conv, new ArchStateStore.SendAttempt(10 + i, "send_task", "a", "busy", null, null, "busy"));
        var back = new ArchStateStore(new Logger(), Path.Combine(_dir, "arch")).SendAttemptsOf(conv);
        Assert.Equal(ArchStateStore.MaxSendAttempts, back.Count);
        Assert.Equal(10, back[0].At);                      // the oldest dropped
        Assert.Empty(store.SendAttemptsOf(ArchStateStore.DefaultConversationId));   // per conversation
    }

    [Fact]
    public void The_arch_is_told_only_sent_is_delivered()
    {
        var role = ArchAgentService.RolePrompt();
        Assert.Contains("Only `sent` is delivered", role);
        Assert.Contains("never tell the Operator or mark a step as sent on", role);
        var send = ArchMcpServer.ToolsList().First(t => t!["name"]!.GetValue<string>() == "send_task")!["description"]!.GetValue<string>();
        Assert.Contains("ONLY sent means delivered", send);
    }
}
