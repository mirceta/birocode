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

    /// <summary>One page, in slices that always fit a tool result (openspec arch-viz-paged-read-patch):
    /// the whole page when it is small, else the first slice with where the next one starts; a slice by
    /// <paramref name="offset"/> / <paramref name="length"/>; or one element by its id. Every reply
    /// carries the page's total size, so "is there more?" is never a guess.</summary>
    public ToolOutcome ToolReadVisualization(string? id, string? title, int? offset = null, int? length = null, string? element = null)
    {
        if (_visualizations is null) return new ToolOutcome(false, "error", VizUnavailable);
        var item = _visualizations.Get(id) ?? _visualizations.ByTitle(title);
        if (item is null)
            return new ToolOutcome(false, "error", string.IsNullOrWhiteSpace(id) && string.IsNullOrWhiteSpace(title)
                ? "pass id (from list_visualizations) or title"
                : $"no visualization {(string.IsNullOrWhiteSpace(id) ? $"titled \"{title}\"" : id)}");
        if (offset is < 0 || length is <= 0) return new ToolOutcome(false, "error", "offset must be >= 0 and length > 0 (both in characters)");
        var content = item.Content;
        var outline = VisualizationEdit.Outline(content);
        VisualizationEdit.Element? el = null;
        if (!string.IsNullOrWhiteSpace(element))
        {
            var hits = outline.Where(e => e.Id == element.Trim()).ToList();
            if (hits.Count != 1)
                return new ToolOutcome(false, "error", hits.Count == 0
                    ? $"no element with id=\"{element.Trim()}\" in \"{item.Title}\" (ids are case-sensitive) — the ids it has: {IdList(outline)}"
                    : $"{hits.Count} elements have id=\"{element.Trim()}\" — read by offset instead: {string.Join(", ", hits.Select(h => $"offset {h.Offset} length {h.Length}"))}");
            el = hits[0];
        }
        var slice = el is null
            ? VisualizationEdit.Page(content, offset, length)
            : VisualizationEdit.Page(content, offset is null ? el.Offset : el.Offset + offset.Value, length, el.Offset, el.Offset + el.Length);
        var whole = el is null && slice.Offset == 0 && slice.NextOffset is null;
        var (agents, cards) = VisualizationPage.CountEmbeds(content);
        AuditTool("read_visualization", null, whole ? item.Id : $"{item.Id} [{slice.Offset}..{slice.Offset + slice.Length}) of {content.Length}{(el is null ? "" : $" element #{el.Id}")}");
        var detail = whole
            ? $"visualization \"{item.Title}\" — the whole page ({content.Length} chars)"
            : el is not null
                ? $"element #{el.Id} of \"{item.Title}\": chars {slice.Offset}–{slice.Offset + slice.Length} of the page's {content.Length}" + (slice.NextOffset is { } n1 ? $" — the element continues: call again with element=\"{el.Id}\" offset={n1 - el.Offset}" : " — the whole element")
                : $"visualization \"{item.Title}\": chars {slice.Offset}–{slice.Offset + slice.Length} of {content.Length}" + (slice.NextOffset is { } n2 ? $" — NOT the whole page: call again with offset={n2} for the next part, or element=\"<id>\" for one part (ids in outline)" : " — the last part");
        return new ToolOutcome(true, "ok", detail, new
        {
            id = item.Id, title = item.Title, createdAt = item.CreatedAt, updatedAt = item.UpdatedAt, size = content.Length,
            embeds = new { agents, cards, apps = VisualizationPage.CountAppEmbeds(content) }, libraries = VisualizationPage.LibrariesOf(content),
            offset = slice.Offset, length = slice.Length, nextOffset = slice.NextOffset, complete = whole,
            element = el is null ? null : new { id = el.Id, tag = el.Tag, offset = el.Offset, length = el.Length },
            // The page's map — its elements that carry an id — whenever the reply is only a part of it.
            outline = whole ? null : outline.Take(VisualizationEdit.MaxOutline).Select(e => new { id = e.Id, tag = e.Tag, offset = e.Offset, length = e.Length }).ToList(),
            outlineTruncated = !whole && outline.Count > VisualizationEdit.MaxOutline ? (int?)outline.Count : null,
            versionsKept = _visualizations.Versions(item.Id).Count,
            content = slice.Text,
        });
    }

    private static string IdList(List<VisualizationEdit.Element> outline) =>
        outline.Count == 0 ? "(none — no element on this page carries an id; read by offset)" : string.Join(", ", outline.Take(60).Select(e => e.Id)) + (outline.Count > 60 ? ", …" : "");

    /// <summary>Change ONE part of a stored page without resending it (openspec arch-viz-paged-read-patch):
    /// an exact text (<paramref name="find"/> → <paramref name="replace"/>) or the whole element with an
    /// id (<paramref name="element"/> → <paramref name="html"/>). Nothing is changed unless the target is
    /// found exactly once (or <paramref name="all"/> for a text). The version it replaces is kept.</summary>
    public ToolOutcome ToolPatchVisualization(string? id, string? find, string? replace, string? element, string? html, bool? all, long? ifUpdatedAt = null)
    {
        if (_visualizations is null) return new ToolOutcome(false, "error", VizUnavailable);
        if (_visualizations.Unreadable) return new ToolOutcome(false, "error", "visualizations.json is unreadable; the Operator must fix or move it before anything can be written");
        if (string.IsNullOrWhiteSpace(id)) return new ToolOutcome(false, "error", "pass id (from list_visualizations)");
        var item = _visualizations.Get(id.Trim());
        if (item is null) return new ToolOutcome(false, "error", $"no visualization {id}");
        var byText = !string.IsNullOrEmpty(find);
        var byElement = !string.IsNullOrWhiteSpace(element);
        if (byText == byElement) return new ToolOutcome(false, "error", "pass exactly one target: find (+ replace) for an exact text, or element (+ html) for the whole element with that id");
        if (byText && replace is null) return new ToolOutcome(false, "error", "replace is required with find (an empty string deletes the text)");
        if (byElement && html is null) return new ToolOutcome(false, "error", "html is required with element (an empty string removes the element)");
        if (ifUpdatedAt is { } expected && expected != item.UpdatedAt)
            return new ToolOutcome(false, "error", $"the page changed since you read it (updatedAt is {item.UpdatedAt}, you passed {expected}) — read the part again, then patch");
        var result = byText
            ? VisualizationEdit.ReplaceText(item.Content, find!, replace!, all == true)
            : VisualizationEdit.ReplaceElement(item.Content, element!.Trim(), html!);
        if (!result.Ok) return new ToolOutcome(false, "error", $"nothing changed: {result.Error}");
        if (result.Content.Length > VisualizationStore.MaxContentChars) return new ToolOutcome(false, "error", $"nothing changed: the page would be {result.Content.Length} chars, over the {VisualizationStore.MaxContentChars} limit");
        var updated = _visualizations.Update(item.Id, null, result.Content, Now());
        if (updated is null) return new ToolOutcome(false, "error", $"no visualization {id}");
        var what = byText ? $"replaced {(all == true ? result.Replaced : 1)} occurrence(s) of the text" : $"replaced element #{element!.Trim()}";
        AuditTool("patch_visualization", null, $"{updated.Id} \"{updated.Title}\": {what} ({item.Content.Length} -> {updated.Content.Length} chars)");
        var (agents, cards) = VisualizationPage.CountEmbeds(updated.Content);
        return new ToolOutcome(true, "ok", $"{what} in \"{updated.Title}\" ({item.Content.Length} -> {updated.Content.Length} chars) — the rest of the page is untouched; the version before this edit is kept (restore_visualization)", new
        {
            id = updated.Id, title = updated.Title, updatedAt = updated.UpdatedAt, sizeBefore = item.Content.Length, size = updated.Content.Length,
            replaced = byText && all == true ? result.Replaced : 1, at = result.At,
            embeds = new { agents, cards, apps = VisualizationPage.CountAppEmbeds(updated.Content) },
            previousVersion = item.UpdatedAt, versionsKept = _visualizations.Versions(updated.Id).Count,
            // The changed place as it now reads, so the edit can be checked without another read.
            around = VisualizationEdit.Around(updated.Content, result.At, byText ? replace!.Length : html!.Length),
        });
    }

    /// <summary>Put a page back to an earlier kept version (openspec arch-viz-paged-read-patch). No
    /// <paramref name="version"/> = list them. The current content is itself kept first, so a restore
    /// can be undone.</summary>
    public ToolOutcome ToolRestoreVisualization(string? id, long? version)
    {
        if (_visualizations is null) return new ToolOutcome(false, "error", VizUnavailable);
        if (string.IsNullOrWhiteSpace(id)) return new ToolOutcome(false, "error", "pass id (from list_visualizations)");
        var item = _visualizations.Get(id.Trim());
        if (item is null) return new ToolOutcome(false, "error", $"no visualization {id} (a deleted page's versions stay on the hub's disk under visualizations.history — the Operator can recover one)");
        var versions = _visualizations.Versions(item.Id);
        var rows = versions.Select(v => new { version = v.UpdatedAt, size = v.Size, title = v.Title }).ToList();
        if (version is null)
        {
            AuditTool("restore_visualization", null, $"{item.Id}: listed {versions.Count} version(s)");
            return new ToolOutcome(true, "ok", versions.Count == 0 ? $"\"{item.Title}\" has no earlier version kept (nothing has changed it since versions are kept)" : $"\"{item.Title}\" has {versions.Count} earlier version(s), newest first — pass version to restore one", new { id = item.Id, title = item.Title, updatedAt = item.UpdatedAt, size = item.Content.Length, versions = rows });
        }
        if (_visualizations.Unreadable) return new ToolOutcome(false, "error", "visualizations.json is unreadable; nothing can be written until the Operator fixes it");
        var content = _visualizations.VersionContent(item.Id, version.Value);
        if (content is null) return new ToolOutcome(false, "error", $"no kept version {version} of \"{item.Title}\" — the kept ones: {(versions.Count == 0 ? "none" : string.Join(", ", versions.Select(v => v.UpdatedAt)))}");
        if (content == item.Content) return new ToolOutcome(false, "error", "nothing changed: the page already is exactly that version");
        var updated = _visualizations.Update(item.Id, null, content, Now());
        if (updated is null) return new ToolOutcome(false, "error", $"no visualization {id}");
        AuditTool("restore_visualization", null, $"{updated.Id} \"{updated.Title}\": restored version {version} ({item.Content.Length} -> {updated.Content.Length} chars)");
        return new ToolOutcome(true, "ok", $"restored \"{updated.Title}\" to version {version} ({item.Content.Length} -> {updated.Content.Length} chars); what it replaced is kept as version {item.UpdatedAt}", Row(updated, "restored"));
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
        // (The deleted page's last content is set aside under visualizations.history/<id>/ by the store.)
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
