using ClaudeWeb.Services.Babysitter;
using ClaudeWeb.Services.Logging;
using Microsoft.AspNetCore.Mvc;

namespace ClaudeWeb.Controllers;

/// <summary>
/// The Babysitter's API (openspec babysitter-report): the report the Management tab shows, "Run
/// now", and the on/off switch + interval. A second route serves THIS harness's own rows to a
/// fleet hub, beside the other peer routes. Everything here reads; nothing reaches an agent.
/// </summary>
[ApiController]
public class BabysitterController : ControllerBase
{
    private readonly BabysitterService _svc;
    private readonly BabysitterHistory _history;
    private readonly Logger _logger;

    public BabysitterController(BabysitterService svc, BabysitterHistory history, Logger logger) { _svc = svc; _history = history; _logger = logger; }

    private object View() => new
    {
        settings = _svc.Current, report = _svc.LastReport, passes = _svc.Passes, machine = _svc.SelfLabel,
        now = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds(),
    };

    [HttpGet("api/babysitter")]
    public IActionResult Get() { _logger.CountRequest(); return Ok(View()); }

    [HttpPost("api/babysitter/run")]
    public IActionResult Run()
    {
        _logger.CountRequest();
        _svc.RunPass("operator");
        return Ok(View());
    }

    public sealed record SettingsRequest(bool? Enabled, int? EveryMinutes);

    [HttpPut("api/babysitter/settings")]
    public IActionResult Settings([FromBody] SettingsRequest? req)
    {
        _logger.CountRequest();
        _svc.Update(req?.Enabled, req?.EveryMinutes);
        return Ok(View());
    }

    private static long Now => DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();

    /// <summary>When every agent on the fleet was running a turn inside a window (openspec babysitter-history):
    /// this harness's ledger plus one read per fleet machine. Default: the last 24 hours.</summary>
    [HttpGet("api/babysitter/history")]
    public IActionResult History([FromQuery] long? from = null, [FromQuery] long? to = null)
    {
        _logger.CountRequest();
        var (f, t) = BabysitterHistory.Window(from, to, Now);
        return Ok(_history.Fleet(f, t));
    }

    /// <summary>This harness's own agents' working spans — what a hub's history read asks for.</summary>
    [HttpGet("api/arch/peer/babysit/history")]
    public IActionResult PeerHistory([FromQuery] long? from = null, [FromQuery] long? to = null)
    {
        _logger.CountRequest();
        var (f, t) = BabysitterHistory.Window(from, to, Now);
        return Ok(new { ok = true, status = "ok", detail = "babysitter history", data = _history.Local(f, t) });
    }

    /// <summary>This harness's own agents, judged now — what a hub's pass reads (one GET per machine).</summary>
    [HttpGet("api/arch/peer/babysit")]
    public IActionResult Peer()
    {
        _logger.CountRequest();
        return Ok(new { ok = true, status = "ok", detail = "babysitter rows", data = _svc.LocalRows() });
    }
}
