using System.Text.Json;

namespace ClaudeWeb.Services.Arch;

/// <summary>
/// The attempt ids this harness already started a turn for (openspec send-as-written): a send
/// that carries an id found here is answered "already delivered" and starts no second turn, so
/// a hub that lost the answer to its first try can safely try again. Persisted (the last
/// <see cref="Max"/>), because the retry may come after a restart.
/// </summary>
public sealed class BriefLedger
{
    public const string FileName = "brief-ledger.json";
    public const int Max = 1000;

    public sealed record Entry(string Id, string RepoId, long At);
    private sealed record Persisted(List<Entry> Delivered);

    private readonly object _gate = new();
    private readonly string _path;
    private readonly List<Entry> _rows = new();

    public BriefLedger(string dir)
    {
        _path = Path.Combine(dir, FileName);
        try
        {
            if (File.Exists(_path) && JsonSerializer.Deserialize<Persisted>(File.ReadAllText(_path)) is { Delivered: { } rows })
                _rows.AddRange(rows.Where(r => !string.IsNullOrWhiteSpace(r.Id)));
        }
        catch { /* an unreadable ledger starts empty: the worst case is one repeated brief */ }
    }

    public Entry? Find(string? id)
    {
        if (string.IsNullOrWhiteSpace(id)) return null;
        lock (_gate) return _rows.FirstOrDefault(r => r.Id == id);
    }

    public void Mark(string? id, string repoId, long at)
    {
        if (string.IsNullOrWhiteSpace(id)) return;
        lock (_gate)
        {
            if (_rows.Any(r => r.Id == id)) return;
            _rows.Add(new Entry(id, repoId, at));
            if (_rows.Count > Max) _rows.RemoveRange(0, _rows.Count - Max);
            try
            {
                Directory.CreateDirectory(Path.GetDirectoryName(_path)!);
                var tmp = _path + ".tmp";
                File.WriteAllText(tmp, JsonSerializer.Serialize(new Persisted(_rows)));
                File.Move(tmp, _path, overwrite: true);
            }
            catch { /* kept in memory for this run */ }
        }
    }
}
