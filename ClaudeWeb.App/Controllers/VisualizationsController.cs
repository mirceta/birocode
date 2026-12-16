using Microsoft.AspNetCore.Http;
using ClaudeWeb.Services.Logging;
using ClaudeWeb.Services.Visualizations;
using Microsoft.AspNetCore.Mvc;

namespace ClaudeWeb.Controllers;

/// <summary>The Visualizations store over REST (openspec visualizations-tab, D6) and the
/// sandboxed page the Management tab iframes (D2). The page is served no-store with the
/// embed CSP; the dashboard adds <c>sandbox="allow-scripts"</c> on its side.</summary>
[ApiController]
[Route("api/visualizations")]
public class VisualizationsController : ControllerBase
{
    private readonly VisualizationStore _store;
    private readonly Logger _logger;

    public VisualizationsController(VisualizationStore store, Logger logger)
    {
        _store = store;
        _logger = logger;
    }

    public sealed record WriteRequest(string? Title, string? Content);

    private static long Now() => DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();

    [HttpGet]
    public IActionResult List()
    {
        _logger.CountRequest();
        return Ok(new { items = _store.All().Select(Summary).ToList(), unreadable = _store.Unreadable });
    }

    [HttpPost]
    public IActionResult Create([FromBody] WriteRequest? req)
    {
        _logger.CountRequest();
        if (_store.Unreadable) return StatusCode(StatusCodes.Status503ServiceUnavailable, new { error = "visualizations.json is unreadable; fix or move it before writing" });
        var item = _store.Add(req?.Title, req?.Content, Now());
        _logger.Info($"[VIZ] created {item.Id} \"{item.Title}\" ({item.Content.Length} chars)");
        return Ok(new { item = Full(item) });
    }

    [HttpGet("{id}")]
    public IActionResult Get(string id)
    {
        _logger.CountRequest();
        var item = _store.Get(id);
        return item is null ? NotFound(new { error = $"no visualization {id}" }) : Ok(new { item = Full(item) });
    }

    [HttpPut("{id}")]
    public IActionResult Update(string id, [FromBody] WriteRequest? req)
    {
        _logger.CountRequest();
        if (req is null || (req.Title is null && req.Content is null)) return BadRequest(new { error = "nothing to update: pass title and/or content" });
        if (_store.Unreadable) return StatusCode(StatusCodes.Status503ServiceUnavailable, new { error = "visualizations.json is unreadable; fix or move it before writing" });
        var item = _store.Update(id, req.Title, req.Content, Now());
        if (item is null) return NotFound(new { error = $"no visualization {id}" });
        _logger.Info($"[VIZ] updated {item.Id} \"{item.Title}\" ({item.Content.Length} chars)");
        return Ok(new { item = Full(item) });
    }

    [HttpDelete("{id}")]
    public IActionResult Delete(string id)
    {
        _logger.CountRequest();
        if (_store.Unreadable) return StatusCode(StatusCodes.Status503ServiceUnavailable, new { error = "visualizations.json is unreadable; fix or move it before writing" });
        if (!_store.Remove(id)) return NotFound(new { error = $"no visualization {id}" });
        _logger.Info($"[VIZ] deleted {id}");
        return Ok(new { deleted = id });
    }

    /// <summary>The page the tab iframes: the authored content with the embed runtime injected,
    /// no-store (an overwrite shows on the next reload) and fenced by the embed CSP.</summary>
    [HttpGet("{id}/page")]
    public IActionResult Page(string id)
    {
        _logger.CountRequest();
        var item = _store.Get(id);
        if (item is null) return NotFound(new { error = $"no visualization {id}" });
        Response.Headers["Cache-Control"] = "no-store, no-cache, must-revalidate";
        Response.Headers["Pragma"] = "no-cache";
        Response.Headers["Content-Security-Policy"] = VisualizationPage.Csp;
        Response.Headers["X-Frame-Options"] = "SAMEORIGIN";
        Response.Headers["X-Content-Type-Options"] = "nosniff";
        Response.Headers["Referrer-Policy"] = "no-referrer";
        return Content(VisualizationPage.Compose(item.Content), "text/html; charset=utf-8");
    }

    public static object Summary(VisualizationStore.Visualization v)
    {
        var (agents, cards) = VisualizationPage.CountEmbeds(v.Content);
        return new { id = v.Id, title = v.Title, createdAt = v.CreatedAt, updatedAt = v.UpdatedAt, size = v.Content.Length, embeds = new { agents, cards, apps = VisualizationPage.CountAppEmbeds(v.Content) }, libraries = VisualizationPage.LibrariesOf(v.Content) };
    }

    private static object Full(VisualizationStore.Visualization v)
    {
        var (agents, cards) = VisualizationPage.CountEmbeds(v.Content);
        return new { id = v.Id, title = v.Title, createdAt = v.CreatedAt, updatedAt = v.UpdatedAt, size = v.Content.Length, embeds = new { agents, cards, apps = VisualizationPage.CountAppEmbeds(v.Content) }, libraries = VisualizationPage.LibrariesOf(v.Content), content = v.Content };
    }
}
