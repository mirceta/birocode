using System.Text.Json;
using System.Text.Json.Nodes;
using ClaudeWeb.Services.Arch;
using ClaudeWeb.Services.Logging;
using ClaudeWeb.Services.Visualizations;
using Xunit;

namespace ClaudeWeb.Tests;

/// <summary>openspec arch-viz-paged-read-patch (fleet task d01668dc): a stored page is readable in
/// slices that fit a tool result, one part of it can be changed without resending it, the version
/// a change replaces is kept, and a tool result is no longer inflated by \uXXXX escapes.</summary>
public sealed class VisualizationEditTests : IDisposable
{
    private readonly string _dir = Path.Combine(Path.GetTempPath(), "cwtest-vizedit-" + Guid.NewGuid().ToString("N"));
    private readonly Logger _logger = new();

    public VisualizationEditTests() => Directory.CreateDirectory(_dir);
    public void Dispose() { try { Directory.Delete(_dir, recursive: true); } catch { /* best effort */ } }

    private const string Page = """
        <style>#node-a { color: red } /* <div id="in-style"> */</style>
        <!-- <section id="in-comment">old</section> -->
        <h1 id="top">Fleet</h1>
        <section class="lane" id="node-a">
          <div class="head"><h2>alpha</h2></div>
          <section class="inner"><p>nested section</p></section>
          <p class="desc">Alpha does things.</p>
          <img id="pic" src="x.png">
        </section>
        <section class="lane" id="node-b"><p class="desc">Beta does things.</p><br/></section>
        <script id="data">const s = '<section id="in-script">';</script>
        """;

    // ---- slices -------------------------------------------------------------------------------

    [Fact]
    public void A_small_page_is_one_slice_and_a_large_one_pages_to_the_end_without_loss()
    {
        var small = VisualizationEdit.Page("<p>hi</p>", null, null);
        Assert.Equal((0, 9, (int?)null), (small.Offset, small.Length, small.NextOffset));

        var big = string.Concat(Enumerable.Range(0, 9000).Select(i => $"<p>row {i} — čšž “quoted”</p>\n"));
        Assert.True(big.Length > 3 * VisualizationEdit.PageChars);
        var parts = new List<string>(); int? at = 0; var calls = 0;
        while (at is { } o)
        {
            var s = VisualizationEdit.Page(big, o, null);
            Assert.True(s.Length <= VisualizationEdit.PageChars);
            parts.Add(s.Text); at = s.NextOffset; calls++;
            Assert.True(calls < 100);
        }
        Assert.Equal(big, string.Concat(parts));                     // every character, once, in order
    }

    [Fact]
    public void A_slice_is_clamped_and_never_splits_a_surrogate_pair()
    {
        var text = "ab😀cd";                                          // the emoji is two UTF-16 units at 2..3
        Assert.Equal("ab", VisualizationEdit.Page(text, 0, 3).Text);  // would end inside the pair → stops before it
        Assert.Equal("😀cd", VisualizationEdit.Page(text, 3, 10).Text); // would start inside the pair → steps back
        Assert.Equal("", VisualizationEdit.Page(text, 999, 10).Text);
        Assert.Equal(VisualizationEdit.MaxPageChars, VisualizationEdit.Page(new string('x', 100_000), 0, 5_000_000).Length);
        var inside = VisualizationEdit.Page("0123456789", 0, 100, floor: 2, ceiling: 6);   // an element's range
        Assert.Equal(("2345", (int?)null), (inside.Text, inside.NextOffset));
    }

    // ---- elements -----------------------------------------------------------------------------

    [Fact]
    public void The_outline_lists_real_elements_with_their_outer_range()
    {
        var outline = VisualizationEdit.Outline(Page);
        Assert.Equal(new[] { "top", "node-a", "pic", "node-b", "data" }, outline.Select(e => e.Id));   // not in-style / in-comment / in-script
        string Outer(string id) { var e = outline.Single(x => x.Id == id); return Page.Substring(e.Offset, e.Length); }
        Assert.Equal("<h1 id=\"top\">Fleet</h1>", Outer("top"));
        Assert.StartsWith("<section class=\"lane\" id=\"node-a\">", Outer("node-a"));
        Assert.EndsWith("<img id=\"pic\" src=\"x.png\">\n</section>", Outer("node-a"));    // past the nested </section>
        Assert.Contains("nested section", Outer("node-a"));
        Assert.DoesNotContain("node-b", Outer("node-a"));
        Assert.Equal("<img id=\"pic\" src=\"x.png\">", Outer("pic"));                       // a void element
        Assert.Equal("<section class=\"lane\" id=\"node-b\"><p class=\"desc\">Beta does things.</p><br/></section>", Outer("node-b"));
        Assert.StartsWith("<script id=\"data\">", Outer("data"));
        Assert.EndsWith("</script>", Outer("data"));
        Assert.Empty(VisualizationEdit.Find(Page, "NODE-A"));                              // ids are case-sensitive
        Assert.Empty(VisualizationEdit.Outline("<div id=\"open\"><p>never closed"));       // unclosed → left out
    }

    // ---- patches ------------------------------------------------------------------------------

    [Fact]
    public void Replacing_a_text_needs_exactly_one_match_and_leaves_the_rest_byte_for_byte()
    {
        var r = VisualizationEdit.ReplaceText(Page, "Alpha does things.", "Alpha is here.", all: false);
        Assert.True(r.Ok);
        Assert.Equal(Page.Replace("Alpha does things.", "Alpha is here."), r.Content);
        Assert.Equal(Page.IndexOf("Alpha does things.", StringComparison.Ordinal), r.At);

        var many = VisualizationEdit.ReplaceText(Page, "does things.", "x", all: false);
        Assert.False(many.Ok);
        Assert.Contains("occurs 2 times", many.Error);
        Assert.Equal(Page, many.Content);                                                   // nothing changed
        var all = VisualizationEdit.ReplaceText(Page, "does things.", "rests.", all: true);
        Assert.True(all.Ok);
        Assert.Equal(2, all.Replaced);
        Assert.DoesNotContain("does things.", all.Content);

        var none = VisualizationEdit.ReplaceText(Page, "alpha does things.", "x", all: false);   // wrong case
        Assert.False(none.Ok);
        Assert.Contains("not in the page", none.Error);
        Assert.False(VisualizationEdit.ReplaceText(Page, "", "x", false).Ok);
        Assert.False(VisualizationEdit.ReplaceText(Page, "Fleet", "Fleet", false).Ok);
        Assert.Equal(Page.Replace("<br/>", ""), VisualizationEdit.ReplaceText(Page, "<br/>", "", false).Content);   // empty replace deletes
    }

    [Fact]
    public void Replacing_an_element_swaps_its_outer_html_only()
    {
        var html = "<section class=\"lane\" id=\"node-b\"><repo-agent handle=\"m/x\"></repo-agent></section>";
        var r = VisualizationEdit.ReplaceElement(Page, "node-b", html);
        Assert.True(r.Ok);
        var e = VisualizationEdit.Find(Page, "node-b").Single();
        Assert.Equal(Page[..e.Offset] + html + Page[(e.Offset + e.Length)..], r.Content);
        Assert.Equal(Page[..e.Offset], r.Content[..e.Offset]);                              // before: untouched
        Assert.EndsWith(Page[(e.Offset + e.Length)..], r.Content);                          // after: untouched

        Assert.Contains("no element with id=\"nope\"", VisualizationEdit.ReplaceElement(Page, "nope", "<p/>").Error);
        Assert.Contains("no element with id=\"in-script\"", VisualizationEdit.ReplaceElement(Page, "in-script", "<p/>").Error);
        var twice = "<p id=\"d\">1</p><p id=\"d\">2</p>";
        var dup = VisualizationEdit.ReplaceElement(twice, "d", "<p/>");
        Assert.False(dup.Ok);
        Assert.Contains("2 elements", dup.Error);
        Assert.Equal(twice, dup.Content);
        Assert.Equal("<p id=\"k\">keep</p>", VisualizationEdit.ReplaceElement("<p id=\"k\">keep</p><i id=\"gone\">x</i>", "gone", "").Content);
        Assert.Contains("Alpha is here", VisualizationEdit.Around(Page.Replace("Alpha does things.", "Alpha is here."), Page.IndexOf("Alpha does", StringComparison.Ordinal), 14));
    }

    // ---- history ------------------------------------------------------------------------------

    [Fact]
    public void A_changed_or_deleted_page_keeps_the_version_it_replaced()
    {
        var store = new VisualizationStore(_logger, _dir, seed: false);
        var v1 = store.Add("Fleet", "<p>one</p>", 1000);
        Assert.Empty(store.Versions(v1.Id));
        var v2 = store.Update(v1.Id, null, "<p>two</p>", 2000)!;
        var kept = Assert.Single(store.Versions(v1.Id));
        Assert.Equal((v1.UpdatedAt, 10, "Fleet"), (kept.UpdatedAt, kept.Size, kept.Title));
        Assert.Equal("<p>one</p>", store.VersionContent(v1.Id, v1.UpdatedAt));

        store.Update(v1.Id, "Fleet renamed", null, 3000);                                   // a rename is not a content change
        store.Update(v1.Id, null, "<p>two</p>", 3500);                                      // nor is the same content
        Assert.Single(store.Versions(v1.Id));

        Assert.True(store.Remove(v1.Id));                                                   // a delete keeps the last content
        var after = new VisualizationStore(_logger, _dir, seed: false).Versions(v1.Id);     // …across a restart
        Assert.Equal(2, after.Count);
        Assert.Equal("<p>two</p>", store.VersionContent(v1.Id, after[0].UpdatedAt));
        Assert.True(File.Exists(Path.Combine(_dir, "visualizations.history", v1.Id, v1.UpdatedAt + ".html")));   // a plain file the Operator can open
        Assert.True(v2.UpdatedAt > v1.UpdatedAt);

        Assert.Empty(store.Versions("../etc"));                                             // an id is letters and digits only
        Assert.Null(store.VersionContent("..", 1));
    }

    [Fact]
    public void Only_the_newest_versions_are_kept()
    {
        var store = new VisualizationStore(_logger, _dir, seed: false);
        var v = store.Add("Busy", "<p>0</p>", 1);
        for (var i = 1; i <= VisualizationStore.MaxVersionsKept + 5; i++) store.Update(v.Id, null, $"<p>{i}</p>", 10 * i);
        var versions = store.Versions(v.Id);
        Assert.Equal(VisualizationStore.MaxVersionsKept, versions.Count);
        Assert.Equal($"<p>{VisualizationStore.MaxVersionsKept + 4}</p>", store.VersionContent(v.Id, versions[0].UpdatedAt));   // newest first
    }

    // ---- the arch's tools ---------------------------------------------------------------------

    [Fact]
    public void A_tool_result_is_not_inflated_by_unicode_escapes()
    {
        var content = "<p class=\"desc\">Bironext — čšž “x” &amp; <b>y</b></p>";
        var relaxed = JsonSerializer.Serialize(new { content }, ArchMcpServer.ResultJson);
        var strict = JsonSerializer.Serialize(new { content });
        Assert.DoesNotContain("\\u0022", relaxed);
        Assert.DoesNotContain("\\u003C", relaxed);
        Assert.Contains("<p class=\\\"desc\\\">Bironext — čšž", relaxed);
        Assert.True(relaxed.Length < strict.Length * 0.75, $"{relaxed.Length} vs {strict.Length}");
        Assert.Equal(content, JsonNode.Parse(relaxed)!["content"]!.GetValue<string>());     // still the same text
    }

    [Fact]
    public void Catalogue_and_role_prompt_teach_the_paged_read_and_the_patch()
    {
        var tools = ArchMcpServer.ToolsList().OfType<JsonObject>().ToList();
        JsonObject T(string n) => tools.Single(t => (string?)t["name"] == n);
        var readProps = (JsonObject)T("read_visualization")["inputSchema"]!["properties"]!;
        foreach (var p in new[] { "id", "title", "offset", "length", "element" }) Assert.True(readProps.ContainsKey(p), p);
        Assert.Contains("nextOffset", (string)T("read_visualization")["description"]!);
        var patch = T("patch_visualization");
        var patchProps = (JsonObject)patch["inputSchema"]!["properties"]!;
        foreach (var p in new[] { "id", "find", "replace", "element", "html", "all", "ifUpdatedAt" }) Assert.True(patchProps.ContainsKey(p), p);
        Assert.Contains("id", ((JsonArray)patch["inputSchema"]!["required"]!).Select(n => (string?)n));
        Assert.Contains("exactly once", (string)patch["description"]!);
        Assert.Contains("version", ((JsonObject)T("restore_visualization")["inputSchema"]!["properties"]!).Select(p => p.Key));

        var role = ArchAgentService.RolePrompt();
        foreach (var s in new[] { "patch_visualization", "restore_visualization", "nextOffset", "element=\"<id>\"", "complete: true" }) Assert.Contains(s, role);
        Assert.Contains("v29", ArchAgentService.RoleVersionMarker);
    }
}
