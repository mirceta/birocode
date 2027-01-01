using ClaudeWeb.Services.Logging;
using ClaudeWeb.Services.Notes;
using Xunit;

namespace ClaudeWeb.Tests;

/// <summary>
/// openspec unsent-prompts: an idea carries what it needs to be run and the record of every time it was
/// handed to an agent; both survive an edit and a reload from disk, and a caller that does not know the
/// "needs" field leaves it as it is.
/// </summary>
public sealed class UnsentPromptsTests : IDisposable
{
    private readonly string _dir = Path.Combine(Path.GetTempPath(), "cwtest-unsent-" + Guid.NewGuid().ToString("N"));
    private readonly Logger _logger = new();

    public UnsentPromptsTests() => Directory.CreateDirectory(_dir);
    public void Dispose() { try { Directory.Delete(_dir, recursive: true); } catch { /* best effort */ } }

    [Fact]
    public void Needs_are_kept_edited_and_left_alone_by_a_caller_that_does_not_send_them()
    {
        var notes = new NotesService(_logger, _dir);
        var n = notes.Add("do the thing", null, 0, false, 1, "a prg agent on a machine with SQL Server")!;
        Assert.Equal("a prg agent on a machine with SQL Server", n.Needs);

        var same = notes.Update(n.Id, "do the thing, better", null, 2, false, 2)!;          // needs: null = unchanged
        Assert.Equal("a prg agent on a machine with SQL Server", same.Needs);
        var changed = notes.Update(n.Id, "do the thing, better", null, 2, false, 3, "any prg agent")!;
        Assert.Equal("any prg agent", changed.Needs);
        var cleared = notes.Update(n.Id, "do the thing, better", null, 2, false, 4, "")!;       // "" clears
        Assert.Null(cleared.Needs);
    }

    [Fact]
    public void A_send_is_recorded_survives_a_reload_and_can_be_taken_back()
    {
        var notes = new NotesService(_logger, _dir);
        var n = notes.Add("ship it", null, 0, false, 1, "prg")!;
        Assert.Null(notes.RecordSend("no-such-id", "x", null, null, "send", null, 2));

        var sent = notes.RecordSend(n.Id, "prg @ spacex", "src1", "repo1", "send", "New feature branch first", 5)!;
        Assert.Single(sent.Sends!);
        notes.RecordSend(n.Id, "prg @ razvoj2016", "src2", "repo2", "stash", null, 9);

        var again = new NotesService(_logger, _dir).List(includeConsumed: true).Single(x => x.Id == n.Id);
        Assert.Equal(2, again.Sends!.Count);
        Assert.Equal("prg @ spacex", again.Sends[0].Target);
        Assert.Equal("send", again.Sends[0].Mode);
        Assert.Equal("New feature branch first", again.Sends[0].Wrap);
        Assert.Equal("stash", again.Sends[1].Mode);
        Assert.Equal("prg", again.Needs);

        var edited = notes.Update(n.Id, "ship it now", null, 0, false, 10)!;                  // an edit keeps the history
        Assert.Equal(2, edited.Sends!.Count);
        Assert.Null(notes.ClearSends(n.Id, 11)!.Sends);
    }

    [Fact]
    public void Only_the_last_sends_are_kept()
    {
        var notes = new NotesService(_logger, _dir);
        var n = notes.Add("again and again", null, 0, false, 1)!;
        for (var i = 0; i < NotesService.MaxSendsKept + 7; i++) notes.RecordSend(n.Id, "agent " + i, null, null, "send", null, 10 + i);
        var kept = notes.List(true).Single(x => x.Id == n.Id).Sends!;
        Assert.Equal(NotesService.MaxSendsKept, kept.Count);
        Assert.Equal("agent " + (NotesService.MaxSendsKept + 6), kept[^1].Target);
    }
}
