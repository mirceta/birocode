using ClaudeWeb.Services.Logging;
using ClaudeWeb.Services.Settings;
using Xunit;
using P = ClaudeWeb.Services.Settings.ViewPresetsService.Preset;
using Pane = ClaudeWeb.Services.Settings.ViewPresetsService.PresetPane;

namespace ClaudeWeb.Tests;

/// <summary>
/// fleet task d6e499cd — the hub copy of the Management dashboard's layout presets: a save
/// round-trips through disk (another browser reads the same list), malformed entries are
/// dropped, fractions stay aligned with the panes and sum to 1, and the count is capped.
/// </summary>
public sealed class ViewPresetsTests : IDisposable
{
    private readonly string _dir = Path.Combine(Path.GetTempPath(), "cwtest-vp-" + Guid.NewGuid().ToString("N"));
    private readonly Logger _logger = new();

    public void Dispose() { try { Directory.Delete(_dir, recursive: true); } catch { /* best effort */ } }

    private static P Make(string id, string name, params (string tab, double f)[] panes) =>
        new(id, name, false, panes.Select(p => new Pane(p.tab)).ToList(), panes.Select(p => p.f).ToList(), 1, 2);

    [Fact]
    public void Never_saved_reads_as_an_empty_list()
    {
        var s = new ViewPresetsService(_logger, _dir).Get();
        Assert.Empty(s.Presets);
        Assert.Equal(0, s.SavedAt);
    }

    [Fact]
    public void Save_persists_and_a_fresh_service_reads_the_same_presets()
    {
        var a = new ViewPresetsService(_logger, _dir);
        a.Save(new[]
        {
            Make("p1", "Status | Kanban | Subagents", ("status", 0.2), ("kanban", 0.3), ("subagents", 0.5)),
            new P("p2", "Chat", true, new List<Pane> { new("subagents", "conv-1") }, new List<double> { 1 }, 3, 4),
        }, 99);
        var back = new ViewPresetsService(_logger, _dir).Get();
        Assert.Equal(99, back.SavedAt);
        Assert.Equal(new[] { "p1", "p2" }, back.Presets.Select(p => p.Id));
        Assert.Equal(new[] { "status", "kanban", "subagents" }, back.Presets[0].Panes.Select(p => p.Tab));
        Assert.Equal(new[] { 0.2, 0.3, 0.5 }, back.Presets[0].Fractions);
        Assert.Equal("conv-1", back.Presets[1].Panes[0].Sel);
        Assert.True(back.Presets[1].Auto);
    }

    [Fact]
    public void Malformed_presets_and_panes_are_dropped_and_fractions_renormalised()
    {
        var list = ViewPresetsService.Normalize(new P?[]
        {
            null,
            Make("bad id!", "x", ("status", 1)),
            Make("ok", "  ", ("status", 2), ("BAD TAB", 1), ("status", 1), ("kanban", 0)),
            Make("ok", "duplicate id", ("memory", 1)),
            Make("empty", "no panes"),
        });
        var p = Assert.Single(list);
        Assert.Equal(new[] { "status", "kanban" }, p.Panes.Select(x => x.Tab));
        Assert.Equal("status | kanban", p.Name);               // blank name -> the tab keys
        Assert.Equal(new[] { 0.5, 0.5 }, p.Fractions);         // a zero fraction gets an equal share
    }

    [Fact]
    public void At_most_nine_presets_are_kept()
    {
        var many = Enumerable.Range(0, 12).Select(i => (P?)Make("p" + i, "n" + i, ("status", 1)));
        Assert.Equal(ViewPresetsService.MaxPresets, ViewPresetsService.Normalize(many).Count);
    }

    // ---- the hub as the only store (fleet task 0ae3e593) ------------------------------------------

    [Fact]
    public void Per_operation_calls_never_overwrite_another_browsers_change()
    {
        var hub = new ViewPresetsService(_logger, _dir);
        Assert.Null(hub.Create(Make("a", "Cockpit", ("arch", 1)), 10).Error);
        Assert.Null(hub.Create(Make("b", "Writing", ("memory", 1)), 11).Error);
        // browser 1 renames a, browser 2 (which never saw the rename) deletes b: both land
        Assert.Null(hub.Update("a", Make("a", "Goal conversation cockpit", ("arch", 0.4), ("subagents", 0.6)), 12).Error);
        Assert.Null(hub.Delete("b", 13).Error);
        var back = new ViewPresetsService(_logger, _dir).Get();        // another browser / a reload
        var only = Assert.Single(back.Presets);
        Assert.Equal("Goal conversation cockpit", only.Name);
        Assert.Equal(new[] { "arch", "subagents" }, only.Panes.Select(p => p.Tab));
        Assert.Equal(1, only.Created);                                 // the creation time is the first one, not the update's
        Assert.Equal("a preset with id a already exists", hub.Create(Make("a", "dup", ("arch", 1)), 14).Error);
        Assert.StartsWith("no preset", hub.Update("zz", Make("zz", "x", ("arch", 1)), 15).Error);
    }

    [Fact]
    public void The_default_preset_survives_a_reload_and_is_cleared_when_its_preset_is_deleted()
    {
        var hub = new ViewPresetsService(_logger, _dir);
        hub.Create(Make("a", "A", ("arch", 1)), 1);
        hub.Create(Make("b", "B", ("memory", 1)), 2);
        Assert.Null(hub.SetDefault("b", 3).Error);
        Assert.Equal("b", new ViewPresetsService(_logger, _dir).Get().DefaultId);
        Assert.Equal(new[] { "b", "a" }, hub.Reorder(new[] { "b" }, 4).Snapshot.Presets.Select(p => p.Id));
        Assert.Null(hub.Delete("b", 5).Snapshot.DefaultId);
        Assert.NotNull(hub.SetDefault("nope", 6).Error);
        Assert.Null(hub.SetDefault(null, 7).Snapshot.DefaultId);
    }

    [Fact]
    public void Migration_uploads_a_browser_list_only_to_an_empty_hub_and_the_explicit_add_never_overwrites()
    {
        var hub = new ViewPresetsService(_logger, _dir);
        var first = hub.Import(new P?[] { Make("x1", "From browser 1", ("arch", 1)), Make("x2", "Second", ("kanban", 1)) }, onlyIfEmpty: true, 1);
        Assert.Null(first.Error);
        Assert.Equal(2, first.Added);
        // browser 2's automatic migration: the hub is no longer empty — nothing changes, it is told so
        var second = hub.Import(new P?[] { Make("y1", "From browser 2", ("memory", 1)), Make("x1", "browser 2's x1", ("status", 1)) }, onlyIfEmpty: true, 2);
        Assert.NotNull(second.Error);
        Assert.Equal(2, second.Skipped);
        Assert.Equal(2, hub.Get().Presets.Count);
        // the Operator then says "add them": the new one is appended, the shared id keeps the hub's version
        var add = hub.Import(new P?[] { Make("y1", "From browser 2", ("memory", 1)), Make("x1", "browser 2's x1", ("status", 1)) }, onlyIfEmpty: false, 3);
        Assert.Equal((1, 1), (add.Added, add.Skipped));
        Assert.Equal(new[] { "From browser 1", "Second", "From browser 2" }, hub.Get().Presets.Select(p => p.Name));
    }
}
