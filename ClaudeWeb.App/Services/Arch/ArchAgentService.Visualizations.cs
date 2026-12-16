using ClaudeWeb.Services.Visualizations;

namespace ClaudeWeb.Services.Arch;

/// <summary>The arch's visualization tools (openspec visualizations-tab, D7): the Management
/// "Visualizations" tab's pages — list, read, write (create or update), delete. The arch is the
/// author here: this is the ONE place it writes something the Operator sees on the dashboard,
/// and every call is audited. The content is free-form HTML/SVG/JS that runs sandboxed; the live
/// agent buttons come from the <c>&lt;repo-agent handle&gt;</c> embed the role prompt teaches.</summary>
public partial class ArchAgentService
{
    private const string VizUnavailable = "visualizations are not available on this harness build";

    public ToolOutcome ToolListVisualizations()
    {
        if (_visualizations is null) return new ToolOutcome(false, "error", VizUnavailable);
        var items = _visualizations.All().Select(v =>
        {
            var (agents, cards) = VisualizationPage.CountEmbeds(v.Content);
            return new { id = v.Id, title = v.Title, createdAt = v.CreatedAt, updatedAt = v.UpdatedAt, size = v.Content.Length, embeds = new { agents, cards, apps = VisualizationPage.CountAppEmbeds(v.Content) }, libraries = VisualizationPage.LibrariesOf(v.Content) };
        }).ToList();
        AuditTool("list_visualizations", null, $"{items.Count} visualization(s)");
        return new ToolOutcome(true, "ok", $"{items.Count} visualization(s)" + (_visualizations.Unreadable ? " — visualizations.json is unreadable; writes are refused" : ""), new { items });
    }

    public ToolOutcome ToolReadVisualization(string? id, string? title)
    {
        if (_visualizations is null) return new ToolOutcome(false, "error", VizUnavailable);
        var item = _visualizations.Get(id) ?? _visualizations.ByTitle(title);
        if (item is null)
            return new ToolOutcome(false, "error", string.IsNullOrWhiteSpace(id) && string.IsNullOrWhiteSpace(title)
                ? "pass id (from list_visualizations) or title"
                : $"no visualization {(string.IsNullOrWhiteSpace(id) ? $"titled \"{title}\"" : id)}");
        var (agents, cards) = VisualizationPage.CountEmbeds(item.Content);
        AuditTool("read_visualization", null, item.Id);
        return new ToolOutcome(true, "ok", $"visualization \"{item.Title}\"", new
        {
            id = item.Id, title = item.Title, createdAt = item.CreatedAt, updatedAt = item.UpdatedAt, size = item.Content.Length,
            embeds = new { agents, cards, apps = VisualizationPage.CountAppEmbeds(item.Content) }, libraries = VisualizationPage.LibrariesOf(item.Content), content = item.Content,
        });
    }

    public ToolOutcome ToolWriteVisualization(string? id, string? title, string? content)
    {
        if (_visualizations is null) return new ToolOutcome(false, "error", VizUnavailable);
        if (_visualizations.Unreadable) return new ToolOutcome(false, "error", "visualizations.json is unreadable; the Operator must fix or move it before anything can be written");
        var now = Now();
        if (!string.IsNullOrWhiteSpace(id))
        {
            if (title is null && content is null) return new ToolOutcome(false, "error", "nothing to update: pass title and/or content with the id");
            var updated = _visualizations.Update(id.Trim(), title, content, now);
            if (updated is null) return new ToolOutcome(false, "error", $"no visualization {id} — omit id to create a new one");
            AuditTool("write_visualization", null, $"updated {updated.Id} \"{updated.Title}\" ({updated.Content.Length} chars)");
            return new ToolOutcome(true, "ok", $"updated \"{updated.Title}\" — it shows on the Management Visualizations tab (reload the page if it is open)", Row(updated, "updated"));
        }
        if (string.IsNullOrWhiteSpace(content)) return new ToolOutcome(false, "error", "content is required for a new visualization (the HTML/SVG/JS of the page)");
        if (string.IsNullOrWhiteSpace(title)) return new ToolOutcome(false, "error", "title is required for a new visualization");
        var created = _visualizations.Add(title, content, now);
        AuditTool("write_visualization", null, $"created {created.Id} \"{created.Title}\" ({created.Content.Length} chars)");
        return new ToolOutcome(true, "ok", $"created \"{created.Title}\" ({created.Id}) — it shows on the Management Visualizations tab", Row(created, "created"));
    }

    public ToolOutcome ToolDeleteVisualization(string? id)
    {
        if (_visualizations is null) return new ToolOutcome(false, "error", VizUnavailable);
        if (string.IsNullOrWhiteSpace(id)) return new ToolOutcome(false, "error", "pass id (from list_visualizations)");
        if (_visualizations.Unreadable) return new ToolOutcome(false, "error", "visualizations.json is unreadable; nothing can be deleted until the Operator fixes it");
        var item = _visualizations.Get(id.Trim());
        if (item is null || !_visualizations.Remove(item.Id)) return new ToolOutcome(false, "error", $"no visualization {id}");
        AuditTool("delete_visualization", null, $"deleted {item.Id} \"{item.Title}\"");
        return new ToolOutcome(true, "ok", $"deleted \"{item.Title}\"", new { deleted = item.Id, title = item.Title });
    }

    private static object Row(VisualizationStore.Visualization v, string action)
    {
        var (agents, cards) = VisualizationPage.CountEmbeds(v.Content);
        return new { action, id = v.Id, title = v.Title, updatedAt = v.UpdatedAt, size = v.Content.Length, embeds = new { agents, cards, apps = VisualizationPage.CountAppEmbeds(v.Content) }, libraries = VisualizationPage.LibrariesOf(v.Content) };
    }
}
