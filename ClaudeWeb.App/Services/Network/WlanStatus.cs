using System.Text.RegularExpressions;

namespace ClaudeWeb.Services.Network;

/// <summary>What the wireless interface is doing right now (openspec wifi-keepalive).</summary>
public enum WlanState
{
    /// <summary>The box has no WLAN service at all (a wired VM, a server without the WLAN
    /// AutoConfig service): <c>netsh wlan</c> itself is not available. Nothing to keep alive.</summary>
    Unsupported,
    /// <summary>WLAN works but the box has no wireless interface.</summary>
    NoInterface,
    Disconnected,
    Connected,
}

/// <summary>
/// One reading of <c>netsh wlan show interfaces</c>, parsed. Pure: <see cref="Parse"/> takes the
/// command's text and exit code and never runs anything. The parser is key-based and
/// tolerant: Windows localises the labels AND the values ("State : connected" is
/// "Stanje : povezano" on a Slovenian box), so the SSID line (the one label Windows never
/// translates) is the ground truth — an SSID present means connected, no SSID means not.
/// The English State / Profile / Signal lines refine it when they are there.
/// </summary>
public sealed record WlanStatus(
    WlanState State,
    string? Ssid,
    string? Profile,
    string? InterfaceName,
    int? SignalPercent,
    string? Detail)
{
    public static WlanStatus Unsupported(string? detail = null) => new(WlanState.Unsupported, null, null, null, null, detail);

    private static readonly Regex KeyValue = new(@"^\s*(?<k>[^:]+?)\s*:\s*(?<v>.*?)\s*$", RegexOptions.Compiled);
    private static readonly Regex ZeroInterfaces = new(@"\b(There (is|are) 0 interfaces?|0 interface)", RegexOptions.Compiled | RegexOptions.IgnoreCase);

    public static WlanStatus Parse(string? output, int exitCode)
    {
        var text = output ?? "";
        // netsh without the WLAN service: "The following command was not found: wlan show
        // interfaces." (and a non-zero exit). Also the "Wireless AutoConfig Service (wlansvc)
        // is not running" case.
        if (exitCode != 0 && (text.Contains("not found", StringComparison.OrdinalIgnoreCase) || text.Trim().Length == 0))
            return Unsupported(FirstLine(text) ?? $"netsh exit {exitCode}");
        if (text.Contains("wlansvc", StringComparison.OrdinalIgnoreCase) && text.Contains("not running", StringComparison.OrdinalIgnoreCase))
            return Unsupported(FirstLine(text));
        if (ZeroInterfaces.IsMatch(text))
            return new WlanStatus(WlanState.NoInterface, null, null, null, null, FirstLine(text));

        string? ssid = null, profile = null, name = null, state = null;
        int? signal = null;
        foreach (var raw in text.Split('\n'))
        {
            var m = KeyValue.Match(raw.TrimEnd('\r'));
            if (!m.Success) continue;
            var k = m.Groups["k"].Value.Trim();
            var v = m.Groups["v"].Value.Trim();
            if (k.Equals("SSID", StringComparison.OrdinalIgnoreCase)) { if (ssid is null && v.Length > 0) ssid = v; }
            else if (k.Equals("Profile", StringComparison.OrdinalIgnoreCase) || k.Equals("Profil", StringComparison.OrdinalIgnoreCase)) { if (profile is null && v.Length > 0) profile = v; }
            else if (k.Equals("Name", StringComparison.OrdinalIgnoreCase) || k.Equals("Ime", StringComparison.OrdinalIgnoreCase)) { name ??= v; }
            else if (k.Equals("State", StringComparison.OrdinalIgnoreCase) || k.Equals("Stanje", StringComparison.OrdinalIgnoreCase)) { state ??= v; }
            else if (k.Equals("Signal", StringComparison.OrdinalIgnoreCase))
            {
                var d = new string(v.TakeWhile(char.IsDigit).ToArray());
                if (int.TryParse(d, out var pct)) signal = pct;
            }
        }
        if (name is null && ssid is null && state is null)
            return exitCode == 0
                ? new WlanStatus(WlanState.NoInterface, null, null, null, null, FirstLine(text))
                : Unsupported(FirstLine(text) ?? $"netsh exit {exitCode}");

        var connected = ssid is not null
            && !(state is not null && state.Contains("disconnect", StringComparison.OrdinalIgnoreCase));
        return new WlanStatus(connected ? WlanState.Connected : WlanState.Disconnected, connected ? ssid : null, profile, name, connected ? signal : null, state);
    }

    private static string? FirstLine(string text)
    {
        var l = text.Split('\n').Select(x => x.Trim()).FirstOrDefault(x => x.Length > 0);
        return string.IsNullOrEmpty(l) ? null : l;
    }
}
