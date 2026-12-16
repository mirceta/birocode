using ClaudeWeb.Services.Arch;
using ClaudeWeb.Services.Logging;
using Xunit;

namespace ClaudeWeb.Tests;

/// <summary>Archiving plain arch conversations (openspec arch-tab-conversation-list): the Arch
/// tab lists conversations on the left; a finished one is filed away, never deleted, and a new
/// turn brings it back. The default conversation never archives.</summary>
public sealed class ArchConversationArchiveTests : IDisposable
{
    private readonly string _dir = Path.Combine(Path.GetTempPath(), "cwtest-convarchive-" + Guid.NewGuid().ToString("N"));
    private readonly Logger _log = new();

    public ArchConversationArchiveTests() => Directory.CreateDirectory(_dir);
    public void Dispose() { try { Directory.Delete(_dir, true); } catch { } }

    [Fact]
    public void Archive_hides_nothing_but_sets_the_flag_and_unarchive_reverses_it_and_both_persist()
    {
        var s = new ArchStateStore(_log, _dir);
        var c = s.AddConversation("release notes");
        Assert.False(c.Archived);
        Assert.Null(c.ArchivedAt);

        var a = s.SetConversationArchived(c.Id, true, 1000);
        Assert.True(a!.Archived);
        Assert.Equal(1000, a.ArchivedAt);
        // The record stays: archived conversations are still listed (the tab filters them).
        Assert.Contains(s.Conversations, x => x.Id == c.Id && x.Archived);
        Assert.True(new ArchStateStore(_log, _dir).GetConversation(c.Id)!.Archived);   // persisted

        var u = s.SetConversationArchived(c.Id, false, 2000);
        Assert.False(u!.Archived);
        Assert.Null(u.ArchivedAt);
        Assert.False(new ArchStateStore(_log, _dir).GetConversation(c.Id)!.Archived);
    }

    [Fact]
    public void The_default_conversation_and_unknown_ids_never_archive()
    {
        var s = new ArchStateStore(_log, _dir);
        Assert.Null(s.SetConversationArchived(ArchStateStore.DefaultConversationId, true, 1));
        Assert.Null(s.SetConversationArchived("@arch:nope0000", true, 1));
        Assert.False(s.GetConversation(ArchStateStore.DefaultConversationId)!.Archived);
    }

    [Fact]
    public void A_turn_stamps_the_activity_and_brings_an_archived_conversation_back()
    {
        var s = new ArchStateStore(_log, _dir);
        var c = s.AddConversation("old thread");
        Assert.Equal(0, c.LastActiveAt);
        s.SetConversationArchived(c.Id, true, 1000);

        s.TouchConversation(c.Id, 5000);

        var after = new ArchStateStore(_log, _dir).GetConversation(c.Id)!;
        Assert.Equal(5000, after.LastActiveAt);
        Assert.False(after.Archived);
        Assert.Null(after.ArchivedAt);
    }

    [Fact]
    public void A_state_file_from_before_this_change_loads_with_nothing_archived()
    {
        var s = new ArchStateStore(_log, _dir);
        s.AddConversation("plain");
        // Reload: missing fields read as their defaults (not archived, never active).
        var again = new ArchStateStore(_log, _dir);
        Assert.All(again.Conversations, x => { Assert.False(x.Archived); Assert.Equal(0, x.LastActiveAt); });
    }
}
