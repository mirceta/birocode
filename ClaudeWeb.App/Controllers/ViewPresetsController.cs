using ClaudeWeb.Services.Logging;
using ClaudeWeb.Services.Settings;
using Microsoft.AspNetCore.Mvc;

namespace ClaudeWeb.Controllers;

/// <summary>
/// The Management dashboard's view presets — stored on THIS harness only, the one list every browser and computer
/// opening this dashboard sees (fleet task 0ae3e593, openspec backend-view-presets; first hub copy: d6e499cd):
///   GET    /api/settings/view-presets                 -> { presets, savedAt, defaultId }
///   POST   /api/settings/view-presets                 { preset }            create (appended)
///   PUT    /api/settings/view-presets/{id}            { preset }            update / rename (content replaced, id kept)
///   DELETE /api/settings/view-presets/{id}                                  delete
///   PUT    /api/settings/view-presets/order           { ids }               reorder
///   PUT    /api/settings/view-presets/default         { id | null }         set / clear the default
///   POST   /api/settings/view-presets/import          { presets, onlyIfEmpty }  the one-time migration of a browser's local list
///   PUT    /api/settings/view-presets                 { presets }           replace all (kept for older dashboard bundles)
/// Every answer is the snapshot (+ error / added / skipped). Refusals are 409/404 with the reason. Auth: the global middleware.
/// </summary>
[ApiController]
[Route("api/settings/view-presets")]
public class ViewPresetsController : ControllerBase
{
    private readonly ViewPresetsService _presets;
    private readonly Logger _logger;

    public ViewPresetsController(ViewPresetsService presets, Logger logger)
    {
        _presets = presets;
        _logger = logger;
    }

    private static long Now() => DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();

    private IActionResult Reply(ViewPresetsService.OpResult r, bool notFoundOnError = false)
    {
        var body = new { presets = r.Snapshot.Presets, savedAt = r.Snapshot.SavedAt, defaultId = r.Snapshot.DefaultId, error = r.Error, added = r.Added, skipped = r.Skipped };
        if (r.Error is null) return Ok(body);
        return notFoundOnError && r.Error.StartsWith("no preset", StringComparison.Ordinal) ? NotFound(body) : Conflict(body);
    }

    public record SaveRequest(List<ViewPresetsService.Preset?>? Presets);
    public record OneRequest(ViewPresetsService.Preset? Preset);
    public record OrderRequest(List<string>? Ids);
    public record DefaultRequest(string? Id);
    public record ImportRequest(List<ViewPresetsService.Preset?>? Presets, bool OnlyIfEmpty = true);

    [HttpGet]
    public IActionResult Get()
    {
        _logger.CountRequest();
        return Ok(_presets.Get());
    }

    [HttpPost]
    public IActionResult Create([FromBody] OneRequest? req)
    {
        _logger.CountRequest();
        return Reply(_presets.Create(req?.Preset, Now()));
    }

    [HttpPut("order")]
    public IActionResult Order([FromBody] OrderRequest? req)
    {
        _logger.CountRequest();
        return Reply(_presets.Reorder(req?.Ids, Now()));
    }

    [HttpPut("default")]
    public IActionResult Default([FromBody] DefaultRequest? req)
    {
        _logger.CountRequest();
        return Reply(_presets.SetDefault(req?.Id, Now()), notFoundOnError: true);
    }

    [HttpPost("import")]
    public IActionResult Import([FromBody] ImportRequest? req)
    {
        _logger.CountRequest();
        var r = _presets.Import(req?.Presets, req?.OnlyIfEmpty ?? true, Now());
        // "the hub already has presets" is an answer, not a failure: the browser keeps its copy and is told so.
        return Ok(new { presets = r.Snapshot.Presets, savedAt = r.Snapshot.SavedAt, defaultId = r.Snapshot.DefaultId, error = r.Error, added = r.Added, skipped = r.Skipped });
    }

    [HttpPut("{id}")]
    public IActionResult Update(string id, [FromBody] OneRequest? req)
    {
        _logger.CountRequest();
        return Reply(_presets.Update(id, req?.Preset, Now()), notFoundOnError: true);
    }

    [HttpDelete("{id}")]
    public IActionResult Delete(string id)
    {
        _logger.CountRequest();
        return Reply(_presets.Delete(id, Now()));
    }

    [HttpPut]
    public IActionResult Save([FromBody] SaveRequest? request)
    {
        _logger.CountRequest();
        if (request?.Presets is null) return BadRequest(new { error = "presets (a list) is required." });
        return Ok(_presets.Save(request.Presets, Now()));
    }
}
