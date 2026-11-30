using ClaudeWeb.Services.Logging;
using ClaudeWeb.Services.Settings;
using Microsoft.AspNetCore.Mvc;

namespace ClaudeWeb.Controllers;

/// <summary>
/// The editable model list behind the agent chats' model dropdowns (openspec editable-model-list):
///   GET /api/settings/models  -- { models: [{ id, label, provider, notes }], defaultId, updatedAt, seed: bool }
///   PUT /api/settings/models  -- { models, defaultId } (the whole list) -> the same; 400 with a readable error
/// Per harness, behind the password gate.
/// </summary>
[ApiController]
[Route("api/settings/models")]
public class ModelCatalogController : ControllerBase
{
    private readonly ModelCatalogService _models;
    private readonly Logger _logger;

    public ModelCatalogController(ModelCatalogService models, Logger logger)
    {
        _models = models;
        _logger = logger;
    }

    public sealed record PutRequest(List<ModelCatalogService.Entry?>? Models, string? DefaultId);

    private static object View(ModelCatalogService.Catalog c) => new { models = c.Models, defaultId = c.DefaultId, updatedAt = c.UpdatedAt, seed = c.UpdatedAt == 0 };

    [HttpGet]
    public IActionResult Get()
    {
        _logger.CountRequest();
        return Ok(View(_models.Current));
    }

    [HttpPut]
    public IActionResult Put([FromBody] PutRequest? req)
    {
        _logger.CountRequest();
        if (req is null) return BadRequest(new { error = "no catalogue" });
        var (c, err) = _models.Replace(req.Models, req.DefaultId, DateTimeOffset.UtcNow.ToUnixTimeMilliseconds());
        if (err is not null) return BadRequest(new { error = err });
        return Ok(View(c!));
    }
}
