using System.Text.Json;
using System.Text.Json.Nodes;
using ClaudeWeb.Controllers;
using ClaudeWeb.Services.Arch;
using ClaudeWeb.Services.Autopilot;
using ClaudeWeb.Services.Ideas;
using ClaudeWeb.Services.Logging;
using ClaudeWeb.Services.Notes;
using ClaudeWeb.Services.TaskGraph;
using ClaudeWeb.Services.Tasks;
using Xunit;

namespace ClaudeWeb.Tests;

/// <summary>Elaborate ideas (openspec elaborate-ideas, fleet task 928ddeef): the store's
/// CRUD + reload, promotion seeding from an idea, the "elaborated" join on the Tasks
/// agent's list_ideas, the markdown rendering the arch reads, and the arch tool catalogue.
/// Temp-dir backed — no harness, no CLI.</summary>
public sealed class ElaborateIdeasTests : IDisposable
{
    private readonly string _dir = Path.Combine(Path.GetTempPath(), "cwtest-elaborate-" + Guid.NewGuid().ToString("N"));
    private readonly Logger _logger = new();
    private readonly NotesService _notes;
    private readonly ElaborateIdeaStore _store;

    public ElaborateIdeasTests()
    {
        Directory.CreateDirectory(_dir);
        _notes = new NotesService(_logger, _dir);
        _store = new ElaborateIdeaStore(_logger, _dir);
    }

    public void Dispose()
    {
        try { Directory.Delete(_dir, recursive: true); } catch { /* best effort */ }
    }

    private static long Now() => DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();

    // ---- store ------------------------------------------------------------------------------

    [Fact]
    public void Create_from_scratch_has_default_title_empty_doc_and_scene()
    {
        var e = _store.Add(null, null, 0, null, Now());
        Assert.Equal("Untitled", e.Title);
        Assert.Null(e.OriginIdeaId);
        Assert.Equal("doc", (string?)e.Doc!["type"]);
        Assert.Equal(0, ((JsonArray)e.Scene!["shapes"]!).Count);
        Assert.Single(_store.All());
    }

    [Fact]
    public void Promotion_seeds_title_and_doc_from_the_idea_and_leaves_the_idea_untouched()
    {
        var idea = _notes.Add("Expose the form as a web page\nso the phone can fill it", "prg", 3, true, Now())!;
        var before = _notes.List().Single(n => n.Id == idea.Id);

        var e = _store.Add(ElaborateIdeaStore.TitleFromText(idea.Text), idea.Id, idea.Number, ElaborateIdeaStore.DocFromText(idea.Text), Now());

        Assert.Equal("Expose the form as a web page", e.Title);
        Assert.Equal(idea.Id, e.OriginIdeaId);
        Assert.Equal(idea.Number, e.OriginIdeaNumber);
        var paragraphs = (JsonArray)e.Doc!["content"]!;
        Assert.Equal(2, paragraphs.Count);
        Assert.Equal("Expose the form as a web page", (string?)paragraphs[0]!["content"]![0]!["text"]);
        Assert.Equal("so the phone can fill it", (string?)paragraphs[1]!["content"]![0]!["text"]);

        var after = _notes.List().Single(n => n.Id == idea.Id);
        Assert.Equal(before, after);                 // every field identical: not consumed, not edited
        Assert.Same(e, _store.ByIdea(idea.Id));      // the join finds it
    }

    [Fact]
    public void Title_from_text_clips_long_first_lines()
    {
        var text = new string('x', 120);
        var title = ElaborateIdeaStore.TitleFromText(text);
        Assert.True(title.Length <= 80);
        Assert.EndsWith("…", title);
        Assert.Equal("Untitled", ElaborateIdeaStore.TitleFromText("   \n  "));
    }

    [Fact]
    public void Partial_update_keeps_the_other_parts_and_advances_updatedAt()
    {
        var e = _store.Add("A", null, 0, null, 1000);
        var scene = JsonNode.Parse("""{"v":1,"shapes":[{"id":"s1","type":"rect","x":1,"y":2,"w":3,"h":4}]}""");
        var u1 = _store.Update(e.Id, null, null, scene, 2000)!;
        Assert.Equal("A", u1.Title);
        Assert.Equal(1, ((JsonArray)u1.Scene!["shapes"]!).Count);
        Assert.Equal(2000, u1.UpdatedAt);

        var u2 = _store.Update(e.Id, "B", null, null, 1500)!;   // a clock that went backwards still advances
        Assert.Equal("B", u2.Title);
        Assert.Equal(1, ((JsonArray)u2.Scene!["shapes"]!).Count);
        Assert.True(u2.UpdatedAt > u1.UpdatedAt);
        Assert.Null(_store.Update("nope", "x", null, null, Now()));
    }

    [Fact]
    public void Everything_survives_a_reload_and_delete_drops_the_join()
    {
        var idea = _notes.Add("an idea", null, 0, false, Now())!;
        var e = _store.Add("T", idea.Id, idea.Number, ElaborateIdeaStore.DocFromText("an idea"), Now());
        _store.Update(e.Id, null, null, JsonNode.Parse("""{"v":1,"shapes":[{"id":"a","type":"text","x":1,"y":1,"text":"hello"}]}"""), Now());

        var reloaded = new ElaborateIdeaStore(_logger, _dir);
        var r = reloaded.Get(e.Id)!;
        Assert.Equal("T", r.Title);
        Assert.Equal(idea.Id, r.OriginIdeaId);
        Assert.Equal("hello", (string?)r.Scene!["shapes"]![0]!["text"]);
        Assert.Equal("an idea", (string?)r.Doc!["content"]![0]!["content"]![0]!["text"]);
        Assert.NotNull(reloaded.ByIdea(idea.Id));

        Assert.True(reloaded.Remove(e.Id));
        Assert.Null(reloaded.ByIdea(idea.Id));
        Assert.False(reloaded.Remove(e.Id));
        Assert.NotNull(_notes.List().SingleOrDefault(n => n.Id == idea.Id));   // the idea is still there
    }

    [Fact]
    public void An_unreadable_store_is_never_overwritten()
    {
        var path = Path.Combine(_dir, "elaborate-ideas.json");
        File.WriteAllText(path, "{ not json");
        var s = new ElaborateIdeaStore(_logger, _dir);
        s.Add("x", null, 0, null, Now());
        Assert.Equal("{ not json", File.ReadAllText(path));
    }

    // ---- markdown rendering (the arch-readable form) --------------------------------------

    [Fact]
    public void Markdown_renders_headings_marks_lists_links_and_code()
    {
        var doc = JsonNode.Parse("""
        {"type":"doc","content":[
          {"type":"heading","attrs":{"level":2},"content":[{"type":"text","text":"Plan"}]},
          {"type":"paragraph","content":[
            {"type":"text","text":"Make it "},
            {"type":"text","marks":[{"type":"bold"}],"text":"fast"},
            {"type":"text","text":" and "},
            {"type":"text","marks":[{"type":"italic"}],"text":"small"},
            {"type":"text","text":", see "},
            {"type":"text","marks":[{"type":"link","attrs":{"href":"https://example.org"}}],"text":"docs"},
            {"type":"text","text":" and "},
            {"type":"text","marks":[{"type":"code"}],"text":"swap.ps1"}
          ]},
          {"type":"bulletList","content":[
            {"type":"listItem","content":[{"type":"paragraph","content":[{"type":"text","text":"one"}]}]},
            {"type":"listItem","content":[{"type":"paragraph","content":[{"type":"text","text":"two"}]},
              {"type":"bulletList","content":[{"type":"listItem","content":[{"type":"paragraph","content":[{"type":"text","text":"nested"}]}]}]}]}
          ]},
          {"type":"orderedList","attrs":{"start":1},"content":[
            {"type":"listItem","content":[{"type":"paragraph","content":[{"type":"text","text":"first"}]}]},
            {"type":"listItem","content":[{"type":"paragraph","content":[{"type":"text","text":"second"}]}]}
          ]},
          {"type":"codeBlock","attrs":{"language":"js"},"content":[{"type":"text","text":"let a = 1;\nlet b = 2;"}]},
          {"type":"blockquote","content":[{"type":"paragraph","content":[{"type":"text","text":"quoted"}]}]},
          {"type":"image","attrs":{"src":"data:image/png;base64,AAAA","alt":"shot"}},
          {"type":"horizontalRule"}
        ]}
        """);
        var md = ElaborateMarkdown.Render(doc);
        Assert.Contains("## Plan\n", md);
        Assert.Contains("Make it **fast** and *small*, see [docs](https://example.org) and `swap.ps1`", md);
        Assert.Contains("- one\n- two\n  - nested\n", md);
        Assert.Contains("1. first\n2. second\n", md);
        Assert.Contains("```js\nlet a = 1;\nlet b = 2;\n```", md);
        Assert.Contains("> quoted", md);
        Assert.Contains("[image]", md);
        Assert.DoesNotContain("base64", md);
        Assert.Contains("---", md);

        var excerpt = ElaborateMarkdown.Excerpt(md, 40);
        Assert.StartsWith("Plan Make it fast and small", excerpt);
        Assert.True(excerpt.Length <= 40);
        Assert.Equal("", ElaborateMarkdown.Render(null));
    }

    [Fact]
    public void Scene_summary_counts_shapes_and_collects_labels()
    {
        var scene = JsonNode.Parse("""
        {"v":1,"shapes":[
          {"id":"1","type":"rect"},{"id":"2","type":"rect"},{"id":"3","type":"arrow"},
          {"id":"4","type":"text","text":" Harness "},{"id":"5","type":"text","text":"Phone"}]}
        """);
        var (n, byType, labels) = ElaborateMarkdown.SceneSummary(scene);
        Assert.Equal(5, n);
        Assert.Equal(2, byType["rect"]);
        Assert.Equal(new[] { "Harness", "Phone" }, labels);
        var text = ElaborateMarkdown.SceneText(scene);
        Assert.Contains("5 shape(s)", text);
        Assert.Contains("\"Harness\"", text);
        Assert.Equal("Whiteboard: empty.", ElaborateMarkdown.SceneText(ElaborateIdeaStore.EmptyScene()));
    }

    [Fact]
    public void RenderAll_leads_with_the_title_and_origin_handle()
    {
        var idea = _notes.Add("the idea", null, 0, false, Now())!;
        var e = _store.Add("My title", idea.Id, idea.Number, ElaborateIdeaStore.DocFromText("the idea"), Now());
        var all = ElaborateController.RenderAll(e);
        Assert.StartsWith($"# My title (from idea #{idea.Number})\n\nthe idea\n", all);
        Assert.EndsWith("Whiteboard: empty.\n", all);
    }

    // ---- the elaborated link on list_ideas + the arch catalogue ---------------------------

    [Fact]
    public void Tasks_agent_list_ideas_exposes_the_elaborated_link()
    {
        var graph = new TaskGraphService(_logger, _dir, _notes);
        var audit = new AutopilotAuditLog(_logger, _dir);
        var tools = new TasksToolbox(_notes, graph, audit, _logger, _store);
        var idea = _notes.Add("plain", null, 0, false, Now())!;
        var other = _notes.Add("elaborated", null, 0, false, Now())!;
        var e = _store.Add("E", other.Id, other.Number, null, Now());

        var json = JsonSerializer.SerializeToNode(tools.ListIdeas().Data)!.AsArray();
        var plain = json.Single(i => (string?)i!["id"] == idea.Id)!;
        var elab = json.Single(i => (string?)i!["id"] == other.Id)!;
        Assert.Null(plain["elaboratedId"]?.GetValue<string>());
        Assert.Equal(e.Id, (string?)elab["elaboratedId"]);
        Assert.Equal("E", (string?)elab["elaboratedTitle"]);
        // The Tasks agent's catalogue is still exactly the eight tools (its own test pins the list).
        Assert.Equal(8, TasksMcpServer.ToolNames.Length);
    }

    [Fact]
    public void Arch_catalogue_and_role_prompt_name_the_elaborate_tools()
    {
        var tools = ArchMcpServer.ToolsList().OfType<JsonObject>().ToList();
        var list = tools.Single(t => (string?)t["name"] == "list_elaborate_ideas");
        var read = tools.Single(t => (string?)t["name"] == "read_elaborate_idea");
        Assert.NotNull(list["inputSchema"]);
        var props = (JsonObject)read["inputSchema"]!["properties"]!;
        Assert.True(props.ContainsKey("id"));
        Assert.True(props.ContainsKey("idea"));
        Assert.Contains("markdown", (string)read["description"]!);

        var role = ArchAgentService.RolePrompt();
        Assert.Contains("list_elaborate_ideas", role);
        Assert.Contains("read_elaborate_idea", role);
        Assert.Contains("elaboratedId", role);
    }
}
