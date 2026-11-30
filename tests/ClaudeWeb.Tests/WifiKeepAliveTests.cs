using ClaudeWeb.Services.Logging;
using ClaudeWeb.Services.Network;
using Xunit;

namespace ClaudeWeb.Tests;

/// <summary>openspec wifi-keepalive (fleet task a3b00032): the netsh parser (connected / wrong
/// SSID / disconnected / no interface / no WLAN service), the pure decision table (connected ·
/// wrong SSID · disconnected · reconnect success · failure · backoff · adapter reset · forced
/// reconnect · drops over 24 h), the settings bounds, and the loop over a fake netsh — including
/// the box this was written on, a wired VM where <c>netsh wlan</c> does not exist.</summary>
public class WifiKeepAliveTests : IDisposable
{
    private readonly string _dir = Path.Combine(Path.GetTempPath(), "cwtest-wifi-" + Guid.NewGuid().ToString("N"));
    public WifiKeepAliveTests() => Directory.CreateDirectory(_dir);
    public void Dispose() { try { Directory.Delete(_dir, recursive: true); } catch { /* best effort */ } }

    private const string Connected = """
        There is 1 interface on the system:

            Name                   : Wi-Fi
            Description            : Intel(R) Wi-Fi 6 AX201 160MHz
            GUID                   : 7c0a0b0c-0000-0000-0000-000000000000
            Physical address       : aa:bb:cc:dd:ee:ff
            Interface type         : Primary
            State                  : connected
            SSID                   : mirkoshome
            BSSID                  : 11:22:33:44:55:66
            Network type           : Infrastructure
            Radio type             : 802.11ax
            Authentication         : WPA2-Personal
            Cipher                 : CCMP
            Connection mode        : Profile
            Band                   : 5 GHz
            Channel                : 36
            Receive rate (Mbps)    : 1201
            Transmit rate (Mbps)   : 1201
            Signal                 : 87%
            Profile                : mirkoshome

            Hosted network status  : Not available
        """;

    private const string Disconnected = """
        There is 1 interface on the system:

            Name                   : Wi-Fi
            Description            : Intel(R) Wi-Fi 6 AX201 160MHz
            GUID                   : 7c0a0b0c-0000-0000-0000-000000000000
            Physical address       : aa:bb:cc:dd:ee:ff
            Interface type         : Primary
            State                  : disconnected
            Radio status           : Hardware On
                                     Software On

            Hosted network status  : Not available
        """;

    private static string OnSsid(string ssid) => Connected.Replace("mirkoshome", ssid);

    private static readonly KeepAliveSettings.Values Cfg = KeepAliveSettings.Defaults with { Enabled = true, Ssid = "mirkoshome", IntervalSeconds = 30, MinBackoffSeconds = 5, MaxBackoffSeconds = 60 };

    // ---- the parser --------------------------------------------------------------------------

    [Fact]
    public void Parses_a_connected_interface()
    {
        var s = WlanStatus.Parse(Connected, 0);
        Assert.Equal(WlanState.Connected, s.State);
        Assert.Equal("mirkoshome", s.Ssid);
        Assert.Equal("mirkoshome", s.Profile);
        Assert.Equal("Wi-Fi", s.InterfaceName);
        Assert.Equal(87, s.SignalPercent);
    }

    [Fact]
    public void Parses_disconnected_no_interface_and_no_wlan_service()
    {
        var d = WlanStatus.Parse(Disconnected, 0);
        Assert.Equal(WlanState.Disconnected, d.State);
        Assert.Null(d.Ssid);
        Assert.Equal("Wi-Fi", d.InterfaceName);

        Assert.Equal(WlanState.NoInterface, WlanStatus.Parse("There is 0 interface on the system:", 0).State);
        // This box (razvoj2016, a Hyper-V VM): netsh has no wlan context at all.
        var u = WlanStatus.Parse("The following command was not found: wlan show interfaces.", 1);
        Assert.Equal(WlanState.Unsupported, u.State);
        Assert.Contains("not found", u.Detail);
        Assert.Equal(WlanState.Unsupported, WlanStatus.Parse("", 1).State);
    }

    [Fact]
    public void A_localised_windows_still_parses_by_the_ssid_line()
    {
        // Labels and values translated (Slovenian): no English "State : connected" anywhere,
        // but SSID is SSID on every Windows. SSID present → connected; absent → not.
        const string sl = """
            V sistemu je 1 vmesnik:

                Ime                    : Wi-Fi
                Stanje                 : povezano
                SSID                   : mirkoshome
                Profil                 : mirkoshome
                Signal                 : 70%
            """;
        var s = WlanStatus.Parse(sl, 0);
        Assert.Equal(WlanState.Connected, s.State);
        Assert.Equal("mirkoshome", s.Ssid);
        Assert.Equal(70, s.SignalPercent);
        var off = WlanStatus.Parse("V sistemu je 1 vmesnik:\n    Ime : Wi-Fi\n    Stanje : prekinjeno\n", 0);
        Assert.Equal(WlanState.Disconnected, off.State);
    }

    // ---- the decision table ------------------------------------------------------------------

    private static KeepAliveObservation Obs(string netsh, bool? reach = null) => new(WlanStatus.Parse(netsh, 0), reach);

    [Fact]
    public void Connected_to_the_required_ssid_is_ok_and_nothing_runs()
    {
        var (s, a) = KeepAliveMachine.Step(KeepAliveState.Initial, Cfg, Obs(Connected), 1_000);
        Assert.Equal(KeepAlivePhase.Ok, s.Phase);
        Assert.Equal(KeepAliveAction.None, a);
        Assert.Equal(1_000, s.ConnectedSince);
        // ConnectedSince is kept across ticks.
        var (s2, _) = KeepAliveMachine.Step(s, Cfg, Obs(Connected), 31_000);
        Assert.Equal(1_000, s2.ConnectedSince);
    }

    [Fact]
    public void Disabled_never_acts()
    {
        var (s, a) = KeepAliveMachine.Step(KeepAliveState.Initial, Cfg with { Enabled = false }, Obs(Disconnected), 1_000);
        Assert.Equal(KeepAlivePhase.Disabled, s.Phase);
        Assert.Equal(KeepAliveAction.None, a);
    }

    [Fact]
    public void No_wifi_on_this_machine_is_unsupported_not_down()
    {
        var (s, a) = KeepAliveMachine.Step(KeepAliveState.Initial, Cfg, new KeepAliveObservation(WlanStatus.Parse("The following command was not found: wlan show interfaces.", 1), null), 1_000);
        Assert.Equal(KeepAlivePhase.Unsupported, s.Phase);
        Assert.Equal(KeepAliveAction.None, a);
        Assert.Empty(s.DropTimes);
    }

    [Theory]
    [InlineData("wrong")]        // on another network
    [InlineData("disconnected")] // off entirely
    [InlineData("unreachable")]  // on the network, nothing answers
    public void Off_the_network_records_the_drop_and_reconnects(string how)
    {
        var (ok, _) = KeepAliveMachine.Step(KeepAliveState.Initial, Cfg, Obs(Connected), 1_000);
        var obs = how switch { "wrong" => Obs(OnSsid("neighbour")), "disconnected" => Obs(Disconnected), _ => Obs(Connected, reach: false) };
        var (s, a) = KeepAliveMachine.Step(ok, Cfg with { ReachabilityEnabled = true }, obs, 40_000);
        Assert.Equal(KeepAlivePhase.Reconnecting, s.Phase);
        Assert.Equal(KeepAliveAction.Reconnect, a);
        Assert.Equal(40_000, s.LastDropAt);
        Assert.Equal(1, s.DropsLast24h(40_000));
        Assert.Null(s.ConnectedSince);
        Assert.Equal(40_000, s.LastAttemptAt);
    }

    [Fact]
    public void Failed_reconnects_back_off_five_to_sixty_and_then_down_never_hot()
    {
        var (s, _) = KeepAliveMachine.Step(KeepAliveState.Initial, Cfg, Obs(Disconnected), 0);
        var waits = new List<int>();
        long now = 0;
        for (var i = 0; i < 7; i++)
        {
            s = KeepAliveMachine.AfterAttempt(s, Cfg, KeepAliveAction.Reconnect, false, "no profile", now);
            waits.Add(s.BackoffSeconds);
            // A tick before the backoff is due observes only.
            var (same, a) = KeepAliveMachine.Step(s, Cfg, Obs(Disconnected), now + 1_000);
            Assert.Equal(KeepAliveAction.None, a);
            Assert.Equal(s.ConsecutiveFailures, same.ConsecutiveFailures);
            now = s.NextAttemptAt!.Value;
            var (due, a2) = KeepAliveMachine.Step(s, Cfg, Obs(Disconnected), now);
            Assert.Equal(KeepAliveAction.Reconnect, a2);
            s = due;
        }
        Assert.Equal(new[] { 5, 10, 20, 40, 60, 60, 60 }, waits);
        Assert.Equal(KeepAlivePhase.Down, s.Phase);
        Assert.Equal(7, s.ConsecutiveFailures);
        // Only ONE drop was recorded for the whole outage.
        Assert.Equal(1, s.DropsLast24h(now));
    }

    [Fact]
    public void A_successful_reconnect_is_judged_by_the_next_reading_and_resets_the_backoff()
    {
        var (s, _) = KeepAliveMachine.Step(KeepAliveState.Initial, Cfg, Obs(Disconnected), 0);
        s = KeepAliveMachine.AfterAttempt(s, Cfg, KeepAliveAction.Reconnect, false, "x", 0);
        s = KeepAliveMachine.AfterAttempt(s, Cfg, KeepAliveAction.Reconnect, true, "Connection request was completed successfully.", 5_000);
        Assert.Equal(KeepAlivePhase.Reconnecting, s.Phase);   // not Ok yet: the network needs a moment
        Assert.Equal(10_000, s.NextAttemptAt);                  // one short settle
        var (back, a) = KeepAliveMachine.Step(s, Cfg, Obs(Connected), 10_000);
        Assert.Equal(KeepAlivePhase.Ok, back.Phase);
        Assert.Equal(KeepAliveAction.None, a);
        Assert.Equal(0, back.ConsecutiveFailures);
        Assert.Equal(0, back.BackoffSeconds);
        Assert.Null(back.NextAttemptAt);
        Assert.Equal("reconnected", back.LastAttemptResult);
        Assert.Equal(10_000, back.ConnectedSince);
    }

    [Fact]
    public void Reconnect_now_ignores_the_backoff()
    {
        var (s, _) = KeepAliveMachine.Step(KeepAliveState.Initial, Cfg, Obs(Disconnected), 0);
        s = KeepAliveMachine.AfterAttempt(s, Cfg, KeepAliveAction.Reconnect, false, "x", 0);
        s = KeepAliveMachine.AfterAttempt(s, Cfg, KeepAliveAction.Reconnect, false, "x", 5_000);   // next at 15 s
        var (_, waiting) = KeepAliveMachine.Step(s, Cfg, Obs(Disconnected), 6_000);
        Assert.Equal(KeepAliveAction.None, waiting);
        var (_, forced) = KeepAliveMachine.Step(s, Cfg, Obs(Disconnected), 6_000, force: true);
        Assert.Equal(KeepAliveAction.Reconnect, forced);
    }

    [Fact]
    public void Adapter_reset_after_n_failures_only_when_enabled_and_once_per_streak()
    {
        var cfg = Cfg with { AdapterResetEnabled = true, ResetAfterFailures = 3 };
        var (s, _) = KeepAliveMachine.Step(KeepAliveState.Initial, cfg, Obs(Disconnected), 0);
        long now = 0;
        for (var i = 0; i < 3; i++) { s = KeepAliveMachine.AfterAttempt(s, cfg, KeepAliveAction.Reconnect, false, "x", now); now = s.NextAttemptAt!.Value; }
        var (afterThree, a) = KeepAliveMachine.Step(s, cfg, Obs(Disconnected), now);
        Assert.Equal(KeepAliveAction.ResetAdapter, a);
        s = KeepAliveMachine.AfterAttempt(afterThree, cfg, KeepAliveAction.ResetAdapter, true, "toggled", now);
        Assert.Equal(1, s.ResetsDone);
        // The streak continues with reconnects, not another reset, until three MORE failures.
        var (_, a2) = KeepAliveMachine.Step(s, cfg, Obs(Disconnected), s.NextAttemptAt!.Value);
        Assert.Equal(KeepAliveAction.Reconnect, a2);
        // Disabled reset: never.
        var (_, a3) = KeepAliveMachine.Step(afterThree, Cfg, Obs(Disconnected), now);
        Assert.Equal(KeepAliveAction.Reconnect, a3);
    }

    [Fact]
    public void Drops_older_than_a_day_fall_out_of_the_count()
    {
        var (s, _) = KeepAliveMachine.Step(KeepAliveState.Initial, Cfg, Obs(Connected), 0);
        (s, _) = KeepAliveMachine.Step(s, Cfg, Obs(Disconnected), 1_000);          // drop 1
        (s, _) = KeepAliveMachine.Step(s, Cfg, Obs(Connected), 2_000);
        (s, _) = KeepAliveMachine.Step(s, Cfg, Obs(Disconnected), 3_000);          // drop 2
        Assert.Equal(2, s.DropsLast24h(3_000));
        (s, _) = KeepAliveMachine.Step(s, Cfg, Obs(Connected), 3_000 + 24 * 3600_000L + 1);
        Assert.Equal(0, s.DropsLast24h(3_000 + 24 * 3600_000L + 1));
    }

    // ---- settings ----------------------------------------------------------------------------

    [Fact]
    public void Settings_are_off_by_default_bounded_and_persist()
    {
        var fresh = new KeepAliveSettings(_dir);
        Assert.False(fresh.Current.Enabled);
        Assert.Equal(30, fresh.Current.IntervalSeconds);
        // Enabled with no SSID stays disabled; bounds hold; the profile defaults to the SSID.
        var v = fresh.Replace(KeepAliveSettings.Defaults with { Enabled = true, Ssid = "  ", IntervalSeconds = 1, MinBackoffSeconds = 0, MaxBackoffSeconds = 2 });
        Assert.False(v.Enabled);
        Assert.Equal(5, v.IntervalSeconds);
        Assert.Equal(5, v.MinBackoffSeconds);
        Assert.Equal(5, v.MaxBackoffSeconds);   // max never below min
        var on = fresh.Replace(KeepAliveSettings.Defaults with { Enabled = true, Ssid = " mirkoshome " });
        Assert.True(on.Enabled);
        Assert.Equal("mirkoshome", on.EffectiveProfile);
        Assert.Equal("mirkoshome", new KeepAliveSettings(_dir).Current.Ssid);
    }

    // ---- the loop over a fake netsh ------------------------------------------------------------

    private sealed class FakeOps : IWlanOps
    {
        public string Netsh = Connected;
        public int ExitCode;
        public bool ConnectOk = true;
        public bool ConnectBringsItBack = true;
        public bool Reach = true;
        public readonly List<string> Calls = new();
        public bool Elevated { get; set; }
        public Task<(int, string)> ShowInterfacesAsync(CancellationToken ct) { Calls.Add("show"); return Task.FromResult((ExitCode, Netsh)); }
        public Task<(bool, string)> ConnectAsync(string profile, CancellationToken ct)
        {
            Calls.Add($"connect {profile}");
            if (ConnectOk && ConnectBringsItBack) Netsh = Connected;
            return Task.FromResult(ConnectOk ? (true, "Connection request was completed successfully.") : (false, $"There is no profile \"{profile}\" assigned to the specified interface."));
        }
        public Task<(bool, string)> ResetAdapterAsync(string adapter, CancellationToken ct) { Calls.Add($"reset {adapter}"); return Task.FromResult((true, "toggled")); }
        public Task<(bool, string)> ReachableAsync(string target, int timeoutMs, CancellationToken ct) { Calls.Add("reach"); return Task.FromResult(Reach ? (true, "ping ok") : (false, "ping timed out")); }
    }

    private (WifiKeepAliveService Svc, FakeOps Ops, Func<long> Now, Action<long> Advance) Rig(KeepAliveSettings.Values cfg)
    {
        var settings = new KeepAliveSettings(null);
        settings.Replace(cfg);
        var ops = new FakeOps();
        long now = 1_000_000;
        var svc = new WifiKeepAliveService(settings, new KeepAliveJournal(null), ops, new Logger(), null, () => now);
        return (svc, ops, () => now, (ms) => now += ms);
    }

    [Fact]
    public async Task The_loop_reconnects_through_the_saved_profile_and_logs_it()
    {
        var (svc, ops, _, advance) = Rig(Cfg with { ProfileName = "Home 5G" });
        await svc.TickAsync();
        Assert.Equal(KeepAlivePhase.Ok, svc.State.Phase);
        ops.Netsh = Disconnected;
        advance(30_000);
        await svc.TickAsync();
        Assert.Contains("connect Home 5G", ops.Calls);
        Assert.Equal(KeepAlivePhase.Reconnecting, svc.State.Phase);
        advance(5_000);
        await svc.TickAsync();
        Assert.Equal(KeepAlivePhase.Ok, svc.State.Phase);
        var kinds = svc.Journal.Recent().Select(e => e.Kind).ToList();
        Assert.Contains("drop", kinds);
        Assert.Contains("reconnect", kinds);
        Assert.Contains("connected", kinds);
        Assert.Equal(1, svc.State.DropsLast24h(1_000_000 + 35_000));
    }

    [Fact]
    public async Task A_connect_that_does_not_bring_the_network_back_counts_as_a_failure()
    {
        var (svc, ops, now, advance) = Rig(Cfg);
        ops.Netsh = Disconnected;
        ops.ConnectBringsItBack = false;
        await svc.TickAsync();                       // drop + connect issued (ok)
        Assert.Equal(0, svc.State.ConsecutiveFailures);
        advance(5_000);
        await svc.TickAsync();                       // still down → that connect failed → backoff 5
        Assert.Equal(1, svc.State.ConsecutiveFailures);
        Assert.Equal(5, svc.State.BackoffSeconds);
        Assert.Equal(1, ops.Calls.Count(c => c.StartsWith("connect")));
        advance(1_000);
        await svc.TickAsync();                       // before the backoff: observe only
        Assert.Equal(1, ops.Calls.Count(c => c.StartsWith("connect")));
        advance(4_000);
        await svc.TickAsync();                       // due: connect again
        Assert.Equal(2, ops.Calls.Count(c => c.StartsWith("connect")));
        Assert.True(svc.State.NextAttemptAt > now());
    }

    [Fact]
    public async Task Adapter_reset_is_skipped_when_not_elevated_and_runs_when_it_is()
    {
        var cfg = Cfg with { AdapterResetEnabled = true, ResetAfterFailures = 2 };
        var (svc, ops, _, advance) = Rig(cfg);
        ops.Netsh = Disconnected; ops.ConnectOk = false;
        await svc.TickAsync();                 // fail 1 (backoff 5)
        advance(5_000); await svc.TickAsync(); // fail 2 (backoff 10)
        advance(10_000); await svc.TickAsync(); // due: reset (not elevated → skipped, counted as a failure)
        Assert.DoesNotContain(ops.Calls, c => c.StartsWith("reset"));
        Assert.Contains(svc.Journal.Recent(), e => e.Kind == "adapter" && e.Text.Contains("elevated"));

        var (svc2, ops2, _, adv2) = Rig(cfg);
        ops2.Elevated = true; ops2.Netsh = Disconnected; ops2.ConnectOk = false;
        await svc2.TickAsync();
        adv2(5_000); await svc2.TickAsync();
        adv2(10_000); await svc2.TickAsync();
        Assert.Contains("reset Wi-Fi", ops2.Calls);
    }

    [Fact]
    public async Task On_a_wired_vm_the_loop_reports_unsupported_and_never_runs_netsh_connect()
    {
        var (svc, ops, _, _) = Rig(Cfg);
        ops.Netsh = "The following command was not found: wlan show interfaces."; ops.ExitCode = 1;
        await svc.TickAsync();
        Assert.Equal(KeepAlivePhase.Unsupported, svc.State.Phase);
        Assert.DoesNotContain(ops.Calls, c => c.StartsWith("connect"));
        var d = svc.Describe();
        Assert.Equal("unsupported", d.State);
        Assert.Equal("mirkoshome", d.RequiredSsid);
    }

    /// <summary>The real hands on whatever box runs the suite: never throws, and the reading is
    /// one of the four states. On razvoj2016 (a wired Hyper-V VM) that is Unsupported — the
    /// live reconnect test needs a box with Wi-Fi; the Operator does it on the hub.</summary>
    [Fact]
    public async Task Real_netsh_on_this_box_parses_to_a_state_without_throwing()
    {
        var ops = new NetshWlanOps();
        var (code, output) = await ops.ShowInterfacesAsync(CancellationToken.None);
        var s = WlanStatus.Parse(output, code);
        Assert.True(Enum.IsDefined(s.State));
        if (s.State == WlanState.Connected) Assert.False(string.IsNullOrEmpty(s.Ssid));
    }

    [Fact]
    public async Task Disabled_loop_runs_no_netsh_and_describes_disabled()
    {
        var (svc, ops, _, _) = Rig(Cfg with { Enabled = false });
        await svc.TickAsync();
        Assert.Empty(ops.Calls);
        Assert.Equal("disabled", svc.Describe().State);
        Assert.Null(svc.Describe().RequiredSsid);
    }
}
