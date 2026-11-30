using System.Text.Json;

namespace ClaudeWeb.Services.Network;

/// <summary>
/// The keep-alive's event log (openspec wifi-keepalive): every drop, every reconnect attempt
/// and its result, every adapter reset, every settings change — the last few hundred, kept
/// in the data dir so a harness restart keeps the history the Operator reads in Settings.
/// </summary>
public sealed class KeepAliveJournal
{
    public const string FileName = "network-keepalive-log.json";
    public const int Keep = 300;

    public sealed record Entry(long At, string Kind, string Text);

    private readonly object _gate = new();
    private readonly string? _path;
    private List<Entry> _entries = new();

    public KeepAliveJournal(string? dir)
    {
        if (dir is null) return;
        Directory.CreateDirectory(dir);
        _path = Path.Combine(dir, FileName);
        try
        {
            if (File.Exists(_path))
                _entries = JsonSerializer.Deserialize<List<Entry>>(File.ReadAllText(_path), new JsonSerializerOptions { PropertyNameCaseInsensitive = true }) ?? new();
        }
        catch { _entries = new(); }
    }

    public void Add(string kind, string text, long? at = null)
    {
        lock (_gate)
        {
            _entries.Add(new Entry(at ?? DateTimeOffset.UtcNow.ToUnixTimeMilliseconds(), kind, text));
            if (_entries.Count > Keep) _entries.RemoveRange(0, _entries.Count - Keep);
            if (_path is not null)
            {
                try { File.WriteAllText(_path, JsonSerializer.Serialize(_entries)); } catch { /* best effort */ }
            }
        }
    }

    /// <summary>Newest first.</summary>
    public IReadOnlyList<Entry> Recent(int take = 60)
    {
        lock (_gate) return _entries.AsEnumerable().Reverse().Take(Math.Max(0, take)).ToList();
    }
}
