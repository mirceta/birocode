using ClaudeWeb.Services.Logging;
using ClaudeWeb.Services.Network;
using Microsoft.AspNetCore.Mvc;

namespace ClaudeWeb.Controllers;

/// <summary>
/// This harness's Wi-Fi keep-alive (openspec wifi-keepalive), for Management → Settings:
///   GET  /api/network/keepalive            -- { settings, status, events, capabilities }
///   PUT  /api/network/keepalive            -- the settings card, whole -> the same
///   POST /api/network/keepalive/reconnect  -- reconnect now (ignores the backoff) -> status
///   POST /api/network/keepalive/check      -- one check now -> status
/// Per machine: this is THIS computer's network. Behind the password gate.
/// </summary>
[ApiController]
[Route("api/network/keepalive")]
public class NetworkController : ControllerBase
{
    private readonly WifiKeepAliveService _svc;
    private readonly Logger _logger;

    public NetworkController(WifiKeepAliveService svc, Logger logger)
    {
        _svc = svc;
        _logger = logger;
    }

    private object Payload() => new
    {
        settings = _svc.Settings.Current,
        status = _svc.View(),
        events = _svc.Journal.Recent(80),
        capabilities = new
        {
            elevated = _svc.Elevated,
            // What works without elevation, said once here and shown in the card.
            reconnect = "netsh wlan connect name=<profile> needs no elevation for a profile this Windows user already saved",
            adapterReset = _svc.Elevated ? "the harness runs elevated: the adapter reset can work" : "the harness is NOT elevated: the adapter reset is skipped (netsh interface set interface needs administrator)",
        },
    };

    [HttpGet("")]
    public IActionResult Get()
    {
        _logger.CountRequest();
        return Ok(Payload());
    }

    [HttpPut("")]
    public IActionResult Put([FromBody] KeepAliveSettings.Values? body)
    {
        _logger.CountRequest();
        if (body is null) return BadRequest(new { error = "no settings" });
        if (body.Enabled && string.IsNullOrWhiteSpace(body.Ssid)) return BadRequest(new { error = "name the network (SSID) before enabling the keep-alive" });
        _svc.Save(body);
        return Ok(Payload());
    }

    [HttpPost("reconnect")]
    public async Task<IActionResult> Reconnect(CancellationToken ct)
    {
        _logger.CountRequest();
        _svc.ReconnectNow();
        await _svc.TickAsync(ct);
        return Ok(Payload());
    }

    [HttpPost("check")]
    public async Task<IActionResult> Check(CancellationToken ct)
    {
        _logger.CountRequest();
        await _svc.TickAsync(ct);
        return Ok(Payload());
    }
}
