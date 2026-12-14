using System.Text.Json;
using ClaudeWeb.Services.Logging;

namespace ClaudeWeb.Services.Visualizations;

/// <summary>The Management "Visualizations" tab's store (openspec visualizations-tab, fleet
/// task 91029ef0): arch-authored free-form HTML/SVG/JS pages with live repo-agent buttons,
/// kept in <c>visualizations.json</c> under the data dir — the same store family as
/// <c>elaborate-ideas.json</c> / <c>recurring.json</c>. Atomic temp+rename save; an unreadable
/// file is never overwritten by a re-seed. The demo visualization is written ONCE, when the
/// store file does not exist yet — a deleted demo stays deleted.</summary>
public sealed class VisualizationStore
{
    private static readonly JsonSerializerOptions JsonOpts = new() { WriteIndented = true };
    private readonly Logger _logger;
    private readonly string _path;
    private readonly object _gate = new();
    private List<Visualization> _items = new();
    private bool _unreadable;

    public event Action? Changed;

    public sealed record Visualization(string Id, string Title, string Content, long CreatedAt, long UpdatedAt);

    public const int MaxContentChars = 2_000_000;

    public VisualizationStore(Logger logger, string? dirOverride = null, bool seed = true)
    {
        _logger = logger;
        var dir = dirOverride ?? AppPaths.DataDir;
        Directory.CreateDirectory(dir);
        _path = Path.Combine(dir, "visualizations.json");
        if (File.Exists(_path)) Load();
        else if (seed)
        {
            var now = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
            _items.Add(new Visualization(Guid.NewGuid().ToString("N"), VisualizationSeeds.DemoTitle, VisualizationSeeds.DemoContent, now, now));
            Save();
            _logger.Info("[VIZ] seeded the demo visualization (first run)");
        }
    }

    public bool Unreadable => _unreadable;

    public IReadOnlyList<Visualization> All()
    {
        lock (_gate) return _items.OrderByDescending(i => i.UpdatedAt).ToList();
    }

    public Visualization? Get(string? id)
    {
        if (string.IsNullOrWhiteSpace(id)) return null;
        lock (_gate) return _items.FirstOrDefault(i => i.Id == id);
    }

    /// <summary>By exact title, case-insensitive; null when none or ambiguous.</summary>
    public Visualization? ByTitle(string? title)
    {
        if (string.IsNullOrWhiteSpace(title)) return null;
        lock (_gate)
        {
            var hits = _items.Where(i => string.Equals(i.Title, title.Trim(), StringComparison.OrdinalIgnoreCase)).ToList();
            return hits.Count == 1 ? hits[0] : null;
        }
    }

    public Visualization Add(string? title, string? content, long now)
    {
        var item = new Visualization(Guid.NewGuid().ToString("N"), CleanTitle(title), Clip(content ?? ""), now, now);
        lock (_gate) { _items.Add(item); Save(); }
        Changed?.Invoke();
        return item;
    }

    public Visualization? Update(string id, string? title, string? content, long now)
    {
        Visualization? result;
        lock (_gate)
        {
            var i = _items.FindIndex(x => x.Id == id);
            if (i < 0) return null;
            var cur = _items[i];
            result = cur with
            {
                Title = title is null ? cur.Title : CleanTitle(title),
                Content = content is null ? cur.Content : Clip(content),
                UpdatedAt = Math.Max(now, cur.UpdatedAt + 1),
            };
            _items[i] = result;
            Save();
        }
        Changed?.Invoke();
        return result;
    }

    public bool Remove(string id)
    {
        lock (_gate)
        {
            if (_items.RemoveAll(i => i.Id == id) == 0) return false;
            Save();
        }
        Changed?.Invoke();
        return true;
    }

    public static string CleanTitle(string? title)
    {
        var t = (title ?? "").Replace("\r", " ").Replace("\n", " ").Trim();
        if (t.Length == 0) return "Untitled";
        return t.Length <= 120 ? t : t[..117].TrimEnd() + "…";
    }

    private static string Clip(string content) => content.Length <= MaxContentChars ? content : content[..MaxContentChars];

    // ---- persistence ----------------------------------------------------------------------

    private void Load()
    {
        try
        {
            _items = JsonSerializer.Deserialize<List<Visualization>>(File.ReadAllText(_path)) ?? new();
            _logger.Info($"[VIZ] loaded {_items.Count} visualization(s)");
        }
        catch (Exception ex)
        {
            // Never re-seed over a file we could not read: the Operator's pages are worth more
            // than a working empty store. Reads answer from memory; writes are refused.
            _unreadable = true;
            _items = new();
            _logger.Info($"[VIZ] {_path} is unreadable ({ex.Message}); refusing to overwrite it");
        }
    }

    private void Save()
    {
        if (_unreadable) throw new InvalidOperationException($"{Path.GetFileName(_path)} is unreadable; fix or move it before writing visualizations");
        var tmp = _path + ".tmp";
        File.WriteAllText(tmp, JsonSerializer.Serialize(_items, JsonOpts));
        File.Move(tmp, _path, overwrite: true);
    }
}
