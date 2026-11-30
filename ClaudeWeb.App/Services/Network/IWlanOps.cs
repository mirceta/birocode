using System.Net.NetworkInformation;
using System.Security.Principal;
using ClaudeWeb.Services.Accounts;

namespace ClaudeWeb.Services.Network;

/// <summary>The keep-alive's hands (openspec wifi-keepalive): what it runs on the box. One
/// real implementation over <c>netsh</c>; tests hand the loop a fake.</summary>
public interface IWlanOps
{
    /// <summary><c>netsh wlan show interfaces</c> — exit code and text.</summary>
    Task<(int ExitCode, string Output)> ShowInterfacesAsync(CancellationToken ct);
    /// <summary><c>netsh wlan connect name=&lt;profile&gt;</c>. Works without elevation for a saved profile.</summary>
    Task<(bool Ok, string Detail)> ConnectAsync(string profile, CancellationToken ct);
    /// <summary>Adapter off, pause, on. Needs an elevated harness.</summary>
    Task<(bool Ok, string Detail)> ResetAdapterAsync(string adapter, CancellationToken ct);
    /// <summary>Ping a host / IP, or GET an http(s) URL; blank = the default gateway.</summary>
    Task<(bool Ok, string Detail)> ReachableAsync(string target, int timeoutMs, CancellationToken ct);
    /// <summary>Whether this process runs elevated (the adapter reset's precondition).</summary>
    bool Elevated { get; }
}

/// <summary>The real thing: <c>netsh</c> through <see cref="ProcessProbe"/> (bounded, no shell,
/// never throws), ICMP / HTTP for reachability.</summary>
public sealed class NetshWlanOps : IWlanOps
{
    private static readonly HttpClient Http = new(new SocketsHttpHandler { UseProxy = false, AllowAutoRedirect = false, ConnectTimeout = TimeSpan.FromSeconds(5) });

    public bool Elevated { get; } = IsElevated();

    public Task<(int, string)> ShowInterfacesAsync(CancellationToken ct)
    {
        var r = ProcessProbe.Run("netsh.exe", new[] { "wlan", "show", "interfaces" }, 10_000);
        return Task.FromResult((r.TimedOut ? -1 : r.ExitCode, (r.StdOut + "\n" + r.StdErr).Trim()));
    }

    public Task<(bool, string)> ConnectAsync(string profile, CancellationToken ct)
    {
        var r = ProcessProbe.Run("netsh.exe", new[] { "wlan", "connect", $"name={profile}" }, 20_000);
        var text = (r.StdOut + " " + r.StdErr).Trim().Replace("\r", "").Replace("\n", " ");
        if (r.TimedOut) return Task.FromResult((false, "netsh wlan connect timed out"));
        // netsh says "Connection request was completed successfully." on success; a missing
        // profile says "There is no profile "x" assigned to the specified interface."
        var ok = r.ExitCode == 0 && !text.Contains("no profile", StringComparison.OrdinalIgnoreCase) && !text.Contains("not found", StringComparison.OrdinalIgnoreCase);
        return Task.FromResult((ok, string.IsNullOrEmpty(text) ? $"netsh exit {r.ExitCode}" : text));
    }

    public async Task<(bool, string)> ResetAdapterAsync(string adapter, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(adapter)) return (false, "no adapter name to reset");
        var off = ProcessProbe.Run("netsh.exe", new[] { "interface", "set", "interface", $"name={adapter}", "admin=disable" }, 20_000);
        var offText = (off.StdOut + " " + off.StdErr).Trim().Replace("\r", "").Replace("\n", " ");
        if (off.ExitCode != 0 || offText.Contains("elevation", StringComparison.OrdinalIgnoreCase) || offText.Contains("administrator", StringComparison.OrdinalIgnoreCase))
            return (false, $"adapter disable failed (exit {off.ExitCode}): {offText}".Trim());
        try { await Task.Delay(3000, ct); } catch (OperationCanceledException) { /* still bring it back */ }
        var on = ProcessProbe.Run("netsh.exe", new[] { "interface", "set", "interface", $"name={adapter}", "admin=enable" }, 20_000);
        var onText = (on.StdOut + " " + on.StdErr).Trim().Replace("\r", "").Replace("\n", " ");
        return on.ExitCode == 0 ? (true, $"adapter {adapter} toggled off/on") : (false, $"adapter enable failed (exit {on.ExitCode}): {onText}".Trim());
    }

    public async Task<(bool, string)> ReachableAsync(string target, int timeoutMs, CancellationToken ct)
    {
        var t = (target ?? "").Trim();
        try
        {
            if (t.StartsWith("http://", StringComparison.OrdinalIgnoreCase) || t.StartsWith("https://", StringComparison.OrdinalIgnoreCase))
            {
                using var cts = CancellationTokenSource.CreateLinkedTokenSource(ct);
                cts.CancelAfter(timeoutMs);
                using var res = await Http.GetAsync(t, HttpCompletionOption.ResponseHeadersRead, cts.Token);
                return (true, $"HTTP {(int)res.StatusCode} from {t}");
            }
            if (t.Length == 0)
            {
                t = DefaultGateway() ?? "";
                if (t.Length == 0) return (false, "no default gateway");
            }
            using var ping = new Ping();
            var reply = await ping.SendPingAsync(t, timeoutMs);
            return reply.Status == IPStatus.Success ? (true, $"ping {t} {reply.RoundtripTime} ms") : (false, $"ping {t}: {reply.Status}");
        }
        catch (Exception ex)
        {
            return (false, $"{t}: {ex.GetType().Name} {ex.Message}".Trim());
        }
    }

    /// <summary>The first IPv4 default gateway of an up, non-loopback interface.</summary>
    public static string? DefaultGateway()
    {
        try
        {
            return NetworkInterface.GetAllNetworkInterfaces()
                .Where(n => n.OperationalStatus == OperationalStatus.Up && n.NetworkInterfaceType != NetworkInterfaceType.Loopback)
                .SelectMany(n => n.GetIPProperties().GatewayAddresses.Select(g => g.Address))
                .FirstOrDefault(a => a.AddressFamily == System.Net.Sockets.AddressFamily.InterNetwork && !a.Equals(System.Net.IPAddress.Any))?.ToString();
        }
        catch { return null; }
    }

    private static bool IsElevated()
    {
        try
        {
            if (!OperatingSystem.IsWindows()) return false;
            using var id = WindowsIdentity.GetCurrent();
            return new WindowsPrincipal(id).IsInRole(WindowsBuiltInRole.Administrator);
        }
        catch { return false; }
    }
}
