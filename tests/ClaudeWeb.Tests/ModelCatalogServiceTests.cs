using ClaudeWeb.Services.Logging;
using ClaudeWeb.Services.Settings;
using Xunit;

namespace ClaudeWeb.Tests;

/// <summary>openspec editable-model-list (fleet task bf916630): the persisted model catalogue —
/// the seed (the Claude 5.5 family + Fable 5.2 beside what shipped, default unchanged), shape
/// validation, provider derivation, the default kept inside the list, persistence across a
/// reload, and a corrupt file leaving the seed in memory without being overwritten.</summary>
public class ModelCatalogServiceTests : IDisposable
{
    private readonly string _dir = Path.Combine(Path.GetTempPath(), "cwtest-models-" + Guid.NewGuid().ToString("N"));
    public ModelCatalogServiceTests() => Directory.CreateDirectory(_dir);
    public void Dispose() { try { Directory.Delete(_dir, recursive: true); } catch { /* best effort */ } }

    private ModelCatalogService Svc() => new(new Logger(), _dir);
    private static ModelCatalogService.Entry E(string id, string? label = null, string? provider = null, string? notes = null) => new(id, label ?? "", provider ?? "", notes);

    [Fact]
    public void Seeded_with_the_claude_5_family_and_fable_5_2_default_unchanged()
    {
        var c = Svc().Current;
        var ids = c.Models.Select(m => m.Id).ToList();
        foreach (var id in new[] { "claude-fable-5-2", "claude-fable-5-1", "claude-opus-5-5", "claude-sonnet-5-5", "claude-haiku-5-5", "claude-opus-4-8", "gpt-6-astra" })
            Assert.Contains(id, ids);
        Assert.Equal("claude-fable-5-1", c.DefaultId);           // the brief: add 5.2, do NOT move the default
        Assert.Equal("claude-fable-5-2", ids[0]);                 // newest first in the dropdown
        Assert.Equal(0, c.UpdatedAt);                             // "seed" — never saved yet
        Assert.Equal(ids.Count, ids.Distinct().Count());
        Assert.False(File.Exists(Path.Combine(_dir, ModelCatalogService.FileName)));   // reading does not write
    }

    [Fact]
    public void Save_cleans_derives_the_provider_and_persists()
    {
        var svc = Svc();
        var (c, err) = svc.Replace(new[] { E("  claude-fable-5-2 ", " Fable 5.2 "), E("gpt-7", null, null, "  try it  "), E("mystery-9", "Mystery", "weird") }, "claude-fable-5-2", 1000);
        Assert.Null(err);
        Assert.Equal(new[] { "claude-fable-5-2", "gpt-7", "mystery-9" }, c!.Models.Select(m => m.Id));
        Assert.Equal("Fable 5.2", c.Models[0].Label);
        Assert.Equal("claude", c.Models[0].Provider);
        Assert.Equal("gpt-7", c.Models[1].Label);                 // blank label = the id
        Assert.Equal("codex", c.Models[1].Provider);
        Assert.Equal("try it", c.Models[1].Notes);
        Assert.Equal("other", c.Models[2].Provider);              // unknown family, unknown provider word
        Assert.Equal("claude-fable-5-2", c.DefaultId);
        Assert.Equal(1000, c.UpdatedAt);
        var again = Svc().Current;                                // a new instance reads the file
        Assert.Equal(c.Models, again.Models);
        Assert.Equal("claude-fable-5-2", again.DefaultId);
    }

    [Theory]
    [InlineData("two words", "not a model id")]
    [InlineData("", "needs an id")]
    [InlineData("smart—dash", "not a model id")]
    public void A_bad_id_is_refused_and_nothing_is_written(string id, string says)
    {
        var svc = Svc();
        var (c, err) = svc.Replace(new[] { E("claude-fable-5-1"), E(id) }, null, 1);
        Assert.Null(c);
        Assert.Contains(says, err);
        Assert.False(File.Exists(Path.Combine(_dir, ModelCatalogService.FileName)));
        Assert.Equal("claude-fable-5-1", svc.Current.DefaultId);  // still the seed
    }

    [Fact]
    public void Duplicates_empty_lists_and_too_many_are_refused()
    {
        Assert.Contains("twice", ModelCatalogService.Normalize(new[] { E("a-1"), E("a-1") }, null, 1).Error);
        Assert.Contains("empty", ModelCatalogService.Normalize(Array.Empty<ModelCatalogService.Entry>(), null, 1).Error);
        Assert.Contains("at most", ModelCatalogService.Normalize(Enumerable.Range(0, 61).Select(i => E($"m-{i}")), null, 1).Error);
    }

    [Fact]
    public void The_default_always_sits_inside_the_list()
    {
        // A removed / unknown default falls back to the first Claude model, then the first model.
        var (c, _) = ModelCatalogService.Normalize(new[] { E("gpt-6-astra"), E("claude-opus-5-5"), E("claude-fable-5-2") }, "claude-gone", 1);
        Assert.Equal("claude-opus-5-5", c!.DefaultId);
        var (c2, _) = ModelCatalogService.Normalize(new[] { E("gpt-6-astra"), E("gpt-7") }, "", 1);
        Assert.Equal("gpt-6-astra", c2!.DefaultId);
        var (c3, _) = ModelCatalogService.Normalize(new[] { E("claude-fable-5-1"), E("claude-fable-5-2") }, "claude-fable-5-2", 1);
        Assert.Equal("claude-fable-5-2", c3!.DefaultId);
    }

    [Fact]
    public void A_corrupt_file_leaves_the_seed_in_memory_and_the_file_untouched()
    {
        var path = Path.Combine(_dir, ModelCatalogService.FileName);
        File.WriteAllText(path, "{ not json");
        var c = Svc().Current;
        Assert.Equal("claude-fable-5-1", c.DefaultId);
        Assert.Contains(c.Models, m => m.Id == "claude-fable-5-2");
        Assert.Equal("{ not json", File.ReadAllText(path));
    }
}
