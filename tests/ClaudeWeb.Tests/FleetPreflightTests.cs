using ClaudeWeb.Services.Arch;
using Xunit;

namespace ClaudeWeb.Tests;

/// <summary>openspec a2a-preflight — the pure verdict: open when every check passed; blocked when the
/// tunnel itself is shut (unreachable, refused, wrong build, a leg that fails); partly when only a
/// switch stands in the way; and the dry-run push read as a pass when the peer answers "no request".</summary>
public sealed class FleetPreflightTests
{
    private static FleetPreflight.Check C(string id, bool? ok, string? detail = null) => new(id, ok, detail);

    [Fact]
    public void Every_check_passed_is_open()
    {
        var (v, why) = FleetPreflight.Verdict(new[] { C("answers", true), C("credential", true), C("protocol", true), C("acceptsSends", true), C("gateOpen", true), C("pull", true), C("push", true) });
        Assert.Equal((FleetPreflight.Open, (string?)null), (v, why));
    }

    [Fact]
    public void A_switch_in_the_way_is_partly_and_names_the_first_one()
    {
        var (v, why) = FleetPreflight.Verdict(new[] { C("answers", true), C("credential", true), C("build", false, "older"), C("acceptsSends", false, "not opted in"), C("gateOpen", false, "closed"), C("pull", true), C("push", true) });
        Assert.Equal(FleetPreflight.Partly, v);
        Assert.Equal("build: older", why);
    }

    [Fact]
    public void A_shut_tunnel_is_blocked_even_when_switches_also_fail()
    {
        var (v, why) = FleetPreflight.Verdict(new[] { C("answers", true), C("credential", false, "alive — credential rejected (HTTP 401)"), C("acceptsSends", null), C("gateOpen", false, "closed") });
        Assert.Equal(FleetPreflight.Blocked, v);
        Assert.StartsWith("credential:", why);
        Assert.Equal(FleetPreflight.Blocked, FleetPreflight.Verdict(new[] { C("answers", false, "timed out"), C("credential", null) }).Verdict);
        Assert.Equal(FleetPreflight.Open, FleetPreflight.Verdict(new[] { C("answers", true), C("pull", null) }).Verdict);   // unknown is not a failure
    }

    [Fact]
    public void The_dry_run_push_passes_on_no_request_and_fails_on_not_accepting()
    {
        Assert.True(FleetPreflight.PushCheck(false, "error", "no request preflight-ab12 on this harness", 40).Ok);
        Assert.True(FleetPreflight.PushCheck(true, "dismissed", "request x dismissed by HUB", 40).Ok);
        var no = FleetPreflight.PushCheck(false, "not-accepting", "HUB2 does not accept fleet sends", 40);
        Assert.False(no.Ok); Assert.Contains("opted in", no.Detail);
        Assert.False(FleetPreflight.PushCheck(false, "unauthorized", "alive — credential rejected (HTTP 401)", 40).Ok);
        Assert.False(FleetPreflight.PushCheck(false, "no-peer-api", "alive — no peer API on that build (HTTP 404)", 40).Ok);
    }
}
