using ClaudeWeb.Services.Ideas;

namespace ClaudeWeb.Services.Arch;

/// <summary>The arch's read-only window onto elaborate ideas (openspec elaborate-ideas, D7):
/// the index and one idea's document rendered to markdown plus a whiteboard summary. The
/// arch never writes them — the Operator does, on the Management "Elaborate ideas" tab.</summary>
public partial class ArchAgentService
{
    public ToolOutcome ToolListElaborateIdeas()
    {
        if (_elaborate is null) return new ToolOutcome(false, "error", "elaborate ideas are not available on this harness build");
        var items = _elaborate.All().Select(i => new
        {
            id = i.Id, title = i.Title,
            originHandle = i.OriginIdeaNumber > 0 ? Handles.IdeaHandle(i.OriginIdeaNumber) : null, originIdeaId = i.OriginIdeaId,
            updatedAt = i.UpdatedAt,
            excerpt = ElaborateMarkdown.Excerpt(ElaborateMarkdown.Render(i.Doc)),
            shapes = ElaborateMarkdown.SceneSummary(i.Scene).Shapes,
        }).ToList();
        AuditTool("list_elaborate_ideas", null, $"{items.Count} elaborate idea(s)");
        return new ToolOutcome(true, "ok", $"{items.Count} elaborate idea(s)", new { items });
    }

    /// <summary><paramref name="id"/> is an elaborate idea's id; <paramref name="idea"/> is the
    /// origin idea's handle ("#12" / "12") or id. Either resolves; id wins when both are given.</summary>
    public ToolOutcome ToolReadElaborateIdea(string? id, string? idea)
    {
        if (_elaborate is null) return new ToolOutcome(false, "error", "elaborate ideas are not available on this harness build");
        ElaborateIdeaStore.ElaborateIdea? item = null;
        if (!string.IsNullOrWhiteSpace(id)) item = _elaborate.Get(id);
        if (item is null && !string.IsNullOrWhiteSpace(idea))
        {
            var (note, err) = _notes.FindByRef(idea);
            if (note is null) return new ToolOutcome(false, "error", err ?? $"no idea {idea}");
            item = _elaborate.ByIdea(note.Id);
            if (item is null) return new ToolOutcome(false, "none", $"no elaborate idea for idea {Handles.IdeaHandle(note.Number)} — it has only its one-line text (see list_ideas)");
        }
        if (item is null) return new ToolOutcome(false, "error", string.IsNullOrWhiteSpace(id) && string.IsNullOrWhiteSpace(idea) ? "pass id (an elaborate idea) or idea (an idea handle)" : $"no elaborate idea {id}");
        var (shapes, byType, labels) = ElaborateMarkdown.SceneSummary(item.Scene);
        AuditTool("read_elaborate_idea", null, item.Id);
        return new ToolOutcome(true, "ok", $"elaborate idea \"{item.Title}\"", new
        {
            id = item.Id, title = item.Title,
            originHandle = item.OriginIdeaNumber > 0 ? Handles.IdeaHandle(item.OriginIdeaNumber) : null, originIdeaId = item.OriginIdeaId,
            updatedAt = item.UpdatedAt,
            markdown = Controllers.ElaborateController.RenderAll(item),
            whiteboard = new { shapes, byType, labels },
        });
    }
}
