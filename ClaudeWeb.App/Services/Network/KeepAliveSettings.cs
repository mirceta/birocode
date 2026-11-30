using System.Text.Json;

namespace ClaudeWeb.Services.Network;

/// <summary>
/// The Wi-Fi keep-alive's knobs (openspec wifi-keepalive), per machine, persisted beside the
/// other harness settings in the data dir. OFF by default everywhere: a box only keeps a
/// network alive once its Operator names the SSID and enables it in Management → Settings.
/// </summary>
public sealed class KeepAliveSettings
{
    public const string FileName = "network-keepalive.json";
    public const int DefaultIntervalSeconds = 30;
    public const int DefaultMinBackoffSeconds = 5;
    public const int DefaultMaxBackoffSeconds = 60;
    public const int DefaultResetAfterFailures = 3;
    public const int DefaultReachabilityTimeoutMs = 2500;

    /// <param name="Enabled">The loop runs at all.</param>
    /// <param name="Ssid">The network the box must be on.</param>
    /// <param name="ProfileName">The saved WLAN profile <c>netsh wlan connect name=</c> uses; blank = the SSID.</param>
    /// <param name="IntervalSeconds">How often the loop looks while things are fine.</param>
    /// <param name="MinBackoffSeconds">First wait after a failed reconnect …</param>
    /// <param name="MaxBackoffSeconds">… doubling up to this.</param>
    /// <param name="AdapterResetEnabled">After <paramref name="ResetAfterFailures"/> failed reconnects, toggle the adapter off / on (needs an elevated harness).</param>
    /// <param name="ResetAfterFailures">How many consecutive failed reconnects before the adapter reset.</param>
    /// <param name="AdapterName">The adapter to reset; blank = the wireless interface netsh reports.</param>
    /// <param name="ReachabilityEnabled">Also treat "connected but nothing answers" as a drop.</param>
    /// <param name="ReachabilityTarget">A host / IP to ping or an http(s) URL to GET; blank = the default gateway.</param>
    /// <param name="ReachabilityTimeoutMs">How long one probe may take.</param>
    public sealed record Values(
        bool Enabled,
        string Ssid,
        string ProfileName,
        int IntervalSeconds,
        int MinBackoffSeconds,
        int MaxBackoffSeconds,
        bool AdapterResetEnabled,
        int ResetAfterFailures,
        string AdapterName,
        bool ReachabilityEnabled,
        string ReachabilityTarget,
        int ReachabilityTimeoutMs)
    {
        /// <summary>The profile the reconnect names: the explicit one, else the SSID.</summary>
        public string EffectiveProfile => string.IsNullOrWhiteSpace(ProfileName) ? Ssid : ProfileName;
    }

    public static Values Defaults => new(false, "", "", DefaultIntervalSeconds, DefaultMinBackoffSeconds, DefaultMaxBackoffSeconds,
        false, DefaultResetAfterFailures, "", false, "", DefaultReachabilityTimeoutMs);

    private readonly object _gate = new();
    private readonly string? _path;
    private Values _values = Defaults;

    /// <param name="dir">The data dir to persist in; null = memory only (tests).</param>
    public KeepAliveSettings(string? dir)
    {
        if (dir is null) return;
        Directory.CreateDirectory(dir);
        _path = Path.Combine(dir, FileName);
        try
        {
            if (File.Exists(_path))
            {
                var v = JsonSerializer.Deserialize<Values>(File.ReadAllText(_path), new JsonSerializerOptions { PropertyNameCaseInsensitive = true });
                if (v is not null) _values = Clean(v);
            }
        }
        catch { /* a corrupt file is the defaults: off */ }
    }

    public Values Current { get { lock (_gate) return _values; } }

    /// <summary>Replace the settings wholesale (the Settings form posts the whole card).</summary>
    public Values Replace(Values v)
    {
        lock (_gate)
        {
            _values = Clean(v);
            if (_path is not null)
            {
                try { File.WriteAllText(_path, JsonSerializer.Serialize(_values, new JsonSerializerOptions { WriteIndented = true })); } catch { /* best effort */ }
            }
            return _values;
        }
    }

    /// <summary>Pure: the bounds every value is held to. An enabled loop with no SSID is
    /// meaningless, so it is kept disabled.</summary>
    public static Values Clean(Values v)
    {
        var ssid = (v.Ssid ?? "").Trim();
        var min = Math.Clamp(v.MinBackoffSeconds <= 0 ? DefaultMinBackoffSeconds : v.MinBackoffSeconds, 1, 600);
        var max = Math.Clamp(v.MaxBackoffSeconds <= 0 ? DefaultMaxBackoffSeconds : v.MaxBackoffSeconds, min, 3600);
        return new Values(
            v.Enabled && ssid.Length > 0,
            ssid,
            (v.ProfileName ?? "").Trim(),
            Math.Clamp(v.IntervalSeconds <= 0 ? DefaultIntervalSeconds : v.IntervalSeconds, 5, 3600),
            min,
            max,
            v.AdapterResetEnabled,
            Math.Clamp(v.ResetAfterFailures <= 0 ? DefaultResetAfterFailures : v.ResetAfterFailures, 1, 50),
            (v.AdapterName ?? "").Trim(),
            v.ReachabilityEnabled,
            (v.ReachabilityTarget ?? "").Trim(),
            Math.Clamp(v.ReachabilityTimeoutMs <= 0 ? DefaultReachabilityTimeoutMs : v.ReachabilityTimeoutMs, 200, 30_000));
    }
}
