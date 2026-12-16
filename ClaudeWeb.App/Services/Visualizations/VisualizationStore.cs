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
    private readonly string _historyDir;
    private readonly object _gate = new();
    private List<Visualization> _items = new();
    private bool _unreadable;

    public event Action? Changed;

    public sealed record Visualization(string Id, string Title, string Content, long CreatedAt, long UpdatedAt);

    public const int MaxContentChars = 2_000_000;
    /// <summary>How many earlier versions of one page are kept on disk (openspec arch-viz-paged-read-patch).</summary>
    public const int MaxVersionsKept = 20;

    /// <summary>An earlier version of a page: the edit stamp it had, its size, and when it was set aside.</summary>
    public sealed record Version(long UpdatedAt, int Size, string Title);

    public VisualizationStore(Logger logger, string? dirOverride = null, bool seed = true)
    {
        _logger = logger;
        var dir = dirOverride ?? AppPaths.DataDir;
        Directory.CreateDirectory(dir);
        _path = Path.Combine(dir, "visualizations.json");
        _historyDir = Path.Combine(dir, "visualizations.history");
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
            if (content is not null && Clip(content) != cur.Content) Keep(cur);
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
            var gone = _items.FirstOrDefault(i => i.Id == id);
            if (gone is null) return false;
            Keep(gone);   // a deleted page stays recoverable from visualizations.history/<id>/
            _items.Remove(gone);
            Save();
        }
        Changed?.Invoke();
        return true;
    }

    // ---- history (openspec arch-viz-paged-read-patch) ---------------------------------------
    // The store has no git and no backup, and the arch can now change a page with a small patch.
    // So the version a change or a delete replaces is set aside first, as a plain .html file the
    // Operator can open: visualizations.history/<id>/<updatedAt>.html (+ a .title beside it).
    // Best effort: a history write that fails is logged and never blocks the edit.

    private void Keep(Visualization v)
    {
        try
        {
            var dir = Path.Combine(_historyDir, v.Id);
            Directory.CreateDirectory(dir);
            File.WriteAllText(Path.Combine(dir, v.UpdatedAt + ".html"), v.Content);
            File.WriteAllText(Path.Combine(dir, v.UpdatedAt + ".title"), v.Title);
            foreach (var old in StampsOf(v.Id).Skip(MaxVersionsKept))
                foreach (var ext in new[] { ".html", ".title" })
                    try { File.Delete(Path.Combine(dir, old + ext)); } catch { /* best effort */ }
        }
        catch (Exception ex) { _logger.Info($"[VIZ] could not keep the previous version of {v.Id}: {ex.Message}"); }
    }

    private List<long> StampsOf(string id)
    {
        var dir = Path.Combine(_historyDir, id);
        if (!IsId(id) || !Directory.Exists(dir)) return new();
        return Directory.GetFiles(dir, "*.html")
            .Select(f => long.TryParse(Path.GetFileNameWithoutExtension(f), out var n) ? n : -1)
            .Where(n => n >= 0).OrderByDescending(n => n).ToList();
    }

    private static bool IsId(string? id) => !string.IsNullOrEmpty(id) && id.Length <= 64 && id.All(char.IsLetterOrDigit);

    /// <summary>The earlier versions kept for a page, newest first.</summary>
    public IReadOnlyList<Version> Versions(string? id)
    {
        if (!IsId(id)) return Array.Empty<Version>();
        lock (_gate)
        {
            var dir = Path.Combine(_historyDir, id!);
            return StampsOf(id!).Select(s =>
            {
                var title = "";
                try { title = File.ReadAllText(Path.Combine(dir, s + ".title")); } catch { /* older or missing */ }
                long size = 0;
                try { size = File.ReadAllText(Path.Combine(dir, s + ".html")).Length; } catch { /* unreadable */ }
                return new Version(s, (int)size, title);
            }).ToList();
        }
    }

    /// <summary>The content of one kept version (null = no such version).</summary>
    public string? VersionContent(string? id, long updatedAt)
    {
        if (!IsId(id)) return null;
        var file = Path.Combine(_historyDir, id!, updatedAt + ".html");
        try { return File.Exists(file) ? File.ReadAllText(file) : null; } catch { return null; }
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
