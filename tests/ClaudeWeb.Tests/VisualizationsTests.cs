using System.Text.Json.Nodes;
using ClaudeWeb.Services.Arch;
using ClaudeWeb.Services.Logging;
using ClaudeWeb.Services.Visualizations;
using Xunit;

namespace ClaudeWeb.Tests;

/// <summary>Visualizations (openspec visualizations-tab, fleet task 91029ef0): the store's CRUD +
/// reload + seed-once rule, the served page's composition and CSP (the embed runtime and style
/// injected exactly once, fragments wrapped), the embed counts, and the arch tool catalogue +
/// role prompt. Temp-dir backed — no harness, no CLI.</summary>
public sealed class VisualizationsTests : IDisposable
{
    private readonly string _dir = Path.Combine(Path.GetTempPath(), "cwtest-viz-" + Guid.NewGuid().ToString("N"));
    private readonly Logger _logger = new();

    public VisualizationsTests() => Directory.CreateDirectory(_dir);

    public void Dispose()
    {
        try { Directory.Delete(_dir, recursive: true); } catch { /* best effort */ }
    }

    private static long Now() => DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();

    // ---- store ------------------------------------------------------------------------------

    [Fact]
    public void First_run_seeds_the_demo_once_and_a_deleted_demo_stays_deleted()
    {
        var store = new VisualizationStore(_logger, _dir);
        var all = store.All();
        Assert.Single(all);
        Assert.Equal(VisualizationSeeds.DemoTitle, all[0].Title);
        Assert.Contains("<repo-agent handle=\"DESKTOP-POAPPP3/web-flow-autodev#2\">", all[0].Content);
        Assert.Contains("<board-card card=\"f743bdac\">", all[0].Content);
        Assert.True(File.Exists(Path.Combine(_dir, "visualizations.json")));

        Assert.True(store.Remove(all[0].Id));
        var again = new VisualizationStore(_logger, _dir);   // the file exists (empty list) → no re-seed
        Assert.Empty(again.All());
    }

    [Fact]
    public void Crud_round_trips_through_reload()
    {
        var store = new VisualizationStore(_logger, _dir, seed: false);
        Assert.Empty(store.All());
        var a = store.Add("  Fleet picture  ", "<h1>hi</h1>", 1000);
        Assert.Equal("Fleet picture", a.Title);
        Assert.Equal("<h1>hi</h1>", a.Content);
        Assert.Equal(1000, a.CreatedAt);

        var b = store.Update(a.Id, null, "<h1>changed</h1>", 1000)!;
        Assert.Equal("Fleet picture", b.Title);                 // title untouched when null
        Assert.Equal("<h1>changed</h1>", b.Content);
        Assert.True(b.UpdatedAt > a.UpdatedAt);                  // monotonic even with the same clock
        Assert.Null(store.Update("nope", "x", null, 2000));

        var c = store.Update(a.Id, "Renamed", null, 3000)!;
        Assert.Equal("Renamed", c.Title);
        Assert.Equal("<h1>changed</h1>", c.Content);             // content untouched when null

        var reloaded = new VisualizationStore(_logger, _dir, seed: false);
        var r = Assert.Single(reloaded.All());
        Assert.Equal(c, r);
        Assert.Same(r, reloaded.ByTitle("renamed"));             // exact title, case-insensitive
        Assert.True(reloaded.Remove(r.Id));
        Assert.False(reloaded.Remove(r.Id));
        Assert.Empty(new VisualizationStore(_logger, _dir, seed: false).All());
    }

    [Fact]
    public void Empty_or_blank_title_becomes_Untitled_and_all_is_newest_first()
    {
        var store = new VisualizationStore(_logger, _dir, seed: false);
        var a = store.Add("", "a", 1);
        var b = store.Add(null, "b", 2);
        Assert.Equal("Untitled", a.Title);
        Assert.Equal("Untitled", b.Title);
        Assert.Null(store.ByTitle("Untitled"));                 // ambiguous → null
        Assert.Equal(new[] { b.Id, a.Id }, store.All().Select(v => v.Id).ToArray());
    }

    [Fact]
    public void An_unreadable_file_is_never_overwritten()
    {
        File.WriteAllText(Path.Combine(_dir, "visualizations.json"), "{ not json");
        var store = new VisualizationStore(_logger, _dir);
        Assert.True(store.Unreadable);
        Assert.Empty(store.All());
        Assert.Throws<InvalidOperationException>(() => store.Add("x", "y", Now()));
        Assert.Equal("{ not json", File.ReadAllText(Path.Combine(_dir, "visualizations.json")));
    }

    // ---- page -------------------------------------------------------------------------------

    [Fact]
    public void A_full_document_gets_the_runtime_before_head_close_exactly_once()
    {
        var page = VisualizationPage.Compose("<!doctype html><html><head><title>t</title></head><body><repo-agent handle=\"a/b\"></repo-agent></body></html>");
        Assert.Equal(1, CountOf(page, "<script data-viz-embed>"));
        Assert.Equal(1, CountOf(page, "<style data-viz-embed>"));
        Assert.True(page.IndexOf("<script data-viz-embed>", StringComparison.Ordinal) < page.IndexOf("</head>", StringComparison.Ordinal));
        Assert.Contains("<repo-agent handle=\"a/b\"></repo-agent>", page);   // the authored markup is untouched
        Assert.Equal(1, CountOf(page, "<!doctype html>"));                   // not wrapped again
    }

    [Fact]
    public void A_document_without_head_gets_the_runtime_before_body_close()
    {
        var page = VisualizationPage.Compose("<html><body><p>x</p></body></html>");
        Assert.Equal(1, CountOf(page, "<script data-viz-embed>"));
        Assert.True(page.IndexOf("<script data-viz-embed>", StringComparison.Ordinal) < page.IndexOf("</body>", StringComparison.Ordinal));
    }

    [Fact]
    public void A_fragment_is_wrapped_in_a_minimal_document()
    {
        var page = VisualizationPage.Compose("<h2>Lane</h2><repo-agent handle=\"M/r\"></repo-agent>");
        Assert.StartsWith("<!doctype html>", page);
        Assert.Contains("<meta charset=\"utf-8\">", page);
        Assert.Equal(1, CountOf(page, "<script data-viz-embed>"));
        Assert.Contains("<h2>Lane</h2><repo-agent handle=\"M/r\"></repo-agent>", page);
        Assert.Contains("</body>", page);
    }

    [Fact]
    public void The_runtime_speaks_only_the_three_documented_messages_and_the_csp_forbids_network()
    {
        var js = VisualizationPage.EmbedScript;
        Assert.Contains("'viz:resolve'", js);
        Assert.Contains("'viz:state'", js);
        Assert.Contains("'viz:open-agent'", js);
        Assert.Contains("'viz:open-card'", js);
        Assert.Contains("ev.source !== top", js);                 // only the parent's answers are honoured
        Assert.DoesNotContain("fetch(", js);
        Assert.DoesNotContain("XMLHttpRequest", js);
        Assert.Contains("unknown agent", js);                     // the dead state is spelled out
        Assert.Contains("dblclick", js);

        var csp = VisualizationPage.Csp;
        Assert.Contains("default-src 'none'", csp);
        Assert.Contains("connect-src 'none'", csp);
        Assert.Contains("frame-ancestors 'self'", csp);
        Assert.DoesNotContain("http", csp);                       // no external origin whitelisted
        Assert.Contains("script-src 'unsafe-inline'", csp);       // inline only: no src= scripts can load
    }

    [Fact]
    public void Embed_counts_follow_the_tags()
    {
        var (agents, cards) = VisualizationPage.CountEmbeds("<repo-agent handle=\"a\"></repo-agent> <REPO-AGENT handle=\"b\"/> <board-card card=\"x\"></board-card>");
        Assert.Equal(2, agents);
        Assert.Equal(1, cards);
        Assert.Equal((0, 0), VisualizationPage.CountEmbeds(null));
    }

    // ---- local-app badges (openspec viz-local-app-badges) -----------------------------------

    [Fact]
    public void App_embed_count_follows_agent_buttons_that_name_an_app()
    {
        var content = "<repo-agent handle=\"a\" app=\"admin\"></repo-agent> <REPO-AGENT app='Robo fleet' handle=\"b\"/> "
            + "<repo-agent handle=\"c\"></repo-agent> <repo-agent handle=\"d\" app=\"\"></repo-agent> <p app=\"x\">not a button</p>";
        Assert.Equal(2, VisualizationPage.CountAppEmbeds(content));
        Assert.Equal(4, VisualizationPage.CountEmbeds(content).Agents);   // an app button is still an agent button
        Assert.Equal(0, VisualizationPage.CountAppEmbeds(null));
        Assert.Equal(0, VisualizationPage.CountAppEmbeds(VisualizationSeeds.DemoContent));
    }

    [Fact]
    public void The_runtime_carries_the_app_on_the_open_and_marks_a_missing_one()
    {
        var js = VisualizationPage.EmbedScript;
        Assert.Contains("getAttribute('app')", js);
        Assert.Contains("type: 'viz:open-agent', handle: row.handle, app: app || null", js);   // the open names the app
        Assert.Contains("'missing'", js);                                 // listed apps, this one absent
        Assert.Contains("'unlisted'", js);                                // the machine does not report apps
        Assert.Contains("'app'] });", js);                                // a changed app attribute repaints
        Assert.Contains("openAgent: function(h, app)", js);
        Assert.Contains(".viz-app[data-app-state=missing]", VisualizationPage.EmbedStyle);
        var role = ArchAgentService.RolePrompt();
        Assert.Contains("app=\"admin\"", role);
        Assert.Contains("vizEmbed.openAgent(handle, app)", role);
    }

    [Fact]
    public void The_seed_demo_composes_and_declares_nine_agents_and_three_cards()
    {
        var (agents, cards) = VisualizationPage.CountEmbeds(VisualizationSeeds.DemoContent);
        Assert.Equal(9, agents);
        Assert.Equal(3, cards);
        var page = VisualizationPage.Compose(VisualizationSeeds.DemoContent);
        Assert.Equal(1, CountOf(page, "<script data-viz-embed>"));
        foreach (var machine in new[] { "DESKTOP-POAPPP3", "laptop_pisarna", "fotrsqlbirokrat" }) Assert.Contains($"<h2>{machine}</h2>", page);
        Assert.Contains("orchestrates", page);
        Assert.Contains("runs the VM install tests", page);
    }

    // ---- vendored libraries (D9) ------------------------------------------------------------

    [Fact]
    public void Cytoscape_is_inlined_only_into_a_page_that_mentions_it_and_before_the_authors_script()
    {
        var plain = VisualizationPage.Compose("<h2>no graph</h2><script>1</script>");
        Assert.DoesNotContain("data-viz-lib=\"cytoscape\"", plain);
        Assert.Empty(VisualizationPage.LibrariesOf("<h2>no graph</h2>"));

        var content = "<div id=\"g\"></div><script>const cy = cytoscape({ container: document.getElementById('g') });</script>";
        Assert.Equal(new[] { "cytoscape" }, VisualizationPage.LibrariesOf(content));
        var page = VisualizationPage.Compose(content);
        Assert.Equal(1, CountOf(page, "data-viz-lib=\"cytoscape\""));
        Assert.Contains($"data-viz-lib-version=\"{VisualizationPage.CytoscapeVersion}\"", page);
        Assert.Contains("The Cytoscape Consortium", page);                                   // the vendored file, verbatim
        Assert.True(page.IndexOf("data-viz-lib=\"cytoscape\"", StringComparison.Ordinal) < page.IndexOf("const cy = cytoscape(", StringComparison.Ordinal), "the library must precede the author's script");
        Assert.True(page.IndexOf("data-viz-lib=\"cytoscape\"", StringComparison.Ordinal) < page.IndexOf("<script data-viz-embed>", StringComparison.Ordinal), "the library precedes the embed runtime");
        Assert.True(page.Length > 400_000, "the whole library is inlined");
        Assert.DoesNotContain("</script></script>", page);                                   // no stray terminator inside the inlined source
        Assert.Equal((0, 0), VisualizationPage.CountEmbeds(content));
        // A prose mention alone is enough to opt in (cheap and predictable), case-insensitively.
        Assert.True(VisualizationPage.UsesCytoscape("<p>Drawn with CYTOSCAPE</p>"));
        Assert.False(VisualizationPage.UsesCytoscape("<p>cytoscapes</p>"));
    }

    [Fact]
    public void The_runtime_offers_the_page_side_helper_for_scripted_graphs()
    {
        var js = VisualizationPage.EmbedScript;
        foreach (var api in new[] { "watch:", "watchCards:", "agents:", "cards:", "agent:", "onState:", "openAgent:", "openCard:" }) Assert.Contains(api, js);
        Assert.Contains("window.vizEmbed", js);
        var role = ArchAgentService.RolePrompt();
        Assert.Contains("cytoscape", role);
        Assert.Contains("vizEmbed.watch", role);
        Assert.Contains("vizEmbed.onState", role);
        Assert.Contains("vizEmbed.openAgent", role);
    }

    // ---- arch catalogue + role prompt -------------------------------------------------------

    [Fact]
    public void Arch_catalogue_and_role_prompt_name_the_visualization_tools_and_the_embed()
    {
        var tools = ArchMcpServer.ToolsList().OfType<JsonObject>().ToList();
        foreach (var name in new[] { "list_visualizations", "read_visualization", "write_visualization", "delete_visualization" })
            Assert.NotNull(tools.Single(t => (string?)t["name"] == name)["inputSchema"]);
        var write = tools.Single(t => (string?)t["name"] == "write_visualization");
        var props = (JsonObject)write["inputSchema"]!["properties"]!;
        Assert.True(props.ContainsKey("id"));
        Assert.True(props.ContainsKey("title"));
        Assert.True(props.ContainsKey("content"));
        Assert.Contains("<repo-agent handle=", (string)write["description"]!);
        var del = tools.Single(t => (string?)t["name"] == "delete_visualization");
        Assert.Contains("id", ((JsonArray)del["inputSchema"]!["required"]!).Select(n => (string?)n));

        var role = ArchAgentService.RolePrompt();
        Assert.Contains("## Visualizations", role);
        foreach (var name in new[] { "list_visualizations", "read_visualization", "write_visualization", "delete_visualization" }) Assert.Contains(name, role);
        Assert.Contains("<repo-agent handle=\"MACHINE/repo#n\"></repo-agent>", role);
        Assert.Contains("<board-card card=", role);
        Assert.Contains("double-click", role);
        Assert.Contains(ArchAgentService.RoleVersionMarker, role);
        Assert.Contains("v29", ArchAgentService.RoleVersionMarker);   // v28: read in parts + patch + restore; v27: app on an agent button (openspec viz-local-app-badges)
    }

    private static int CountOf(string haystack, string needle)
    {
        var n = 0;
        for (var i = haystack.IndexOf(needle, StringComparison.Ordinal); i >= 0; i = haystack.IndexOf(needle, i + needle.Length, StringComparison.Ordinal)) n++;
        return n;
    }
}
