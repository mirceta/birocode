using System.Text.Json.Nodes;
using ClaudeWeb.Services;
using ClaudeWeb.Services.Ideas;
using ClaudeWeb.Services.Logging;
using ClaudeWeb.Services.Notes;
using Microsoft.AspNetCore.Mvc;

namespace ClaudeWeb.Controllers;

/// <summary>
/// The Management "Elaborate ideas" tab's API (openspec elaborate-ideas, fleet task 928ddeef):
/// one working document + whiteboard per idea, on the harness's own store — never browser
/// storage. Behind the normal /api password gate.
///
///   GET    /api/elaborate               -> { items: [summary] }           newest-edited first
///   POST   /api/elaborate               { title?, ideaId? } -> { item }   ideaId = "#12" | "12" | id: seeds title + doc from the idea
///   GET    /api/elaborate/{id}          -> { item }                        summary + doc + scene
///   PUT    /api/elaborate/{id}          { title?, doc?, scene? } -> { item }   partial (autosave sends only what changed)
///   DELETE /api/elaborate/{id}          -> { deleted }
///   GET    /api/elaborate/{id}/markdown -> text/markdown                   the arch-readable form
///
/// Promoting keeps the idea (design D2): the Note is never changed here; the idea's card
/// shows the "elaborated" marker through the origin link on the elaborate idea.
/// </summary>
[ApiController]
[Route("api/elaborate")]
public class ElaborateController : ControllerBase
{
    private readonly ElaborateIdeaStore _store;
    private readonly NotesService _notes;
    private readonly Logger _logger;

    public ElaborateController(ElaborateIdeaStore store, NotesService notes, Logger logger)
    {
        _store = store;
        _notes = notes;
        _logger = logger;
    }

    public sealed record CreateRequest(string? Title, string? IdeaId);
    public sealed record UpdateRequest(string? Title, JsonNode? Doc, JsonNode? Scene);

    private static long Now() => DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();

    [HttpGet]
    public IActionResult List()
    {
        _logger.CountRequest();
        return Ok(new { items = _store.All().Select(Summary).ToList() });
    }

    [HttpPost]
    public IActionResult Create([FromBody] CreateRequest? req)
    {
        _logger.CountRequest();
        if (!string.IsNullOrWhiteSpace(req?.IdeaId))
        {
            var (idea, err) = _notes.FindByRef(req.IdeaId);
            if (idea is null) return NotFound(new { error = err ?? $"no idea {req.IdeaId}" });
            var existing = _store.ByIdea(idea.Id);
            if (existing is not null)
                return Conflict(new { error = $"idea {Handles.IdeaHandle(idea.Number)} already has an elaborate idea", item = Summary(existing) });
            var title = string.IsNullOrWhiteSpace(req.Title) ? ElaborateIdeaStore.TitleFromText(idea.Text) : req.Title;
            var created = _store.Add(title, idea.Id, idea.Number, ElaborateIdeaStore.DocFromText(idea.Text), Now());
            _logger.Info($"[ELABORATE] created {created.Id} from idea {Handles.IdeaHandle(idea.Number)} ({idea.Id})");
            return Ok(new { item = Full(created) });
        }
        var item = _store.Add(req?.Title, null, 0, null, Now());
        _logger.Info($"[ELABORATE] created {item.Id} from scratch");
        return Ok(new { item = Full(item) });
    }

    [HttpGet("{id}")]
    public IActionResult Get(string id)
    {
        _logger.CountRequest();
        var item = _store.Get(id);
        return item is null ? NotFound(new { error = $"no elaborate idea {id}" }) : Ok(new { item = Full(item) });
    }

    [HttpPut("{id}")]
    public IActionResult Update(string id, [FromBody] UpdateRequest? req)
    {
        _logger.CountRequest();
        if (req is null || (req.Title is null && req.Doc is null && req.Scene is null))
            return BadRequest(new { error = "nothing to update: pass title, doc and/or scene" });
        if (req.Doc is not null && req.Doc is not JsonObject) return BadRequest(new { error = "doc must be a ProseMirror document object" });
        if (req.Scene is not null && req.Scene is not JsonObject) return BadRequest(new { error = "scene must be an object { v, shapes }" });
        var item = _store.Update(id, req.Title, req.Doc, req.Scene, Now());
        return item is null ? NotFound(new { error = $"no elaborate idea {id}" }) : Ok(new { item = Full(item) });
    }

    [HttpDelete("{id}")]
    public IActionResult Delete(string id)
    {
        _logger.CountRequest();
        if (!_store.Remove(id)) return NotFound(new { error = $"no elaborate idea {id}" });
        _logger.Info($"[ELABORATE] deleted {id}");
        return Ok(new { deleted = id });
    }

    /// <summary>The arch-readable rendering (design D3): the document as markdown, then the whiteboard summary.</summary>
    [HttpGet("{id}/markdown")]
    public IActionResult Markdown(string id)
    {
        _logger.CountRequest();
        var item = _store.Get(id);
        if (item is null) return NotFound(new { error = $"no elaborate idea {id}" });
        return Content(RenderAll(item), "text/markdown; charset=utf-8");
    }

    public static string RenderAll(ElaborateIdeaStore.ElaborateIdea item)
    {
        var origin = item.OriginIdeaNumber > 0 ? $" (from idea {Handles.IdeaHandle(item.OriginIdeaNumber)})" : "";
        return $"# {item.Title}{origin}\n\n{ElaborateMarkdown.Render(item.Doc)}\n{ElaborateMarkdown.SceneText(item.Scene)}\n";
    }

    private static object Summary(ElaborateIdeaStore.ElaborateIdea i)
    {
        var (shapes, _, _) = ElaborateMarkdown.SceneSummary(i.Scene);
        return new
        {
            id = i.Id, title = i.Title, originIdeaId = i.OriginIdeaId, originIdeaNumber = i.OriginIdeaNumber,
            originHandle = i.OriginIdeaNumber > 0 ? Handles.IdeaHandle(i.OriginIdeaNumber) : null,
            createdAt = i.CreatedAt, updatedAt = i.UpdatedAt,
            excerpt = ElaborateMarkdown.Excerpt(ElaborateMarkdown.Render(i.Doc)),
            shapeCount = shapes,
        };
    }

    private static object Full(ElaborateIdeaStore.ElaborateIdea i)
    {
        var (shapes, _, _) = ElaborateMarkdown.SceneSummary(i.Scene);
        return new
        {
            id = i.Id, title = i.Title, originIdeaId = i.OriginIdeaId, originIdeaNumber = i.OriginIdeaNumber,
            originHandle = i.OriginIdeaNumber > 0 ? Handles.IdeaHandle(i.OriginIdeaNumber) : null,
            createdAt = i.CreatedAt, updatedAt = i.UpdatedAt,
            excerpt = ElaborateMarkdown.Excerpt(ElaborateMarkdown.Render(i.Doc)),
            shapeCount = shapes,
            doc = i.Doc, scene = i.Scene,
        };
    }
}
