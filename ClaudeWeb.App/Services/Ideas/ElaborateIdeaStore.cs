using System.Text.Json;
using System.Text.Json.Nodes;
using ClaudeWeb.Services.Logging;

namespace ClaudeWeb.Services.Ideas;

/// <summary>
/// The elaborate ideas (openspec elaborate-ideas, fleet task 928ddeef): one working
/// document + whiteboard per idea the Operator wants to think through. Persisted to
/// <c>elaborate-ideas.json</c> under the data dir — atomic temp+rename writes, never
/// re-seeded over an unreadable file (the <c>RecurringTaskStore</c> shape). Per-harness
/// by design (D1): NOT replicated over the ideas sync / hub channel, and the Note record
/// is never touched — the "elaborated" marker on an idea is a join on
/// <see cref="ElaborateIdea.OriginIdeaId"/> at read time.
///
/// <c>Doc</c> is the editor's own JSON (a ProseMirror document); <c>Scene</c> is the
/// whiteboard's vector shape list (<c>{ v: 1, shapes: [...] }</c>). Both are opaque here
/// and rendered for humans / the arch by <see cref="ElaborateMarkdown"/>.
/// </summary>
public sealed class ElaborateIdeaStore
{
    private static readonly JsonSerializerOptions JsonOpts = new() { WriteIndented = true };
    private readonly Logger _logger;
    private readonly string _path;
    private readonly object _gate = new();
    private List<ElaborateIdea> _items = new();
    private bool _unreadable;

    /// <summary>Fires after every successful write (add / update / remove).</summary>
    public event Action? Changed;

    public sealed record ElaborateIdea(
        string Id,
        string Title,
        string? OriginIdeaId,
        int OriginIdeaNumber,
        JsonNode? Doc,
        JsonNode? Scene,
        long CreatedAt,
        long UpdatedAt);

    public ElaborateIdeaStore(Logger logger, string? dirOverride = null)
    {
        _logger = logger;
        var dir = dirOverride ?? AppPaths.DataDir;
        Directory.CreateDirectory(dir);
        _path = Path.Combine(dir, "elaborate-ideas.json");
        Load();
    }

    public IReadOnlyList<ElaborateIdea> All()
    {
        lock (_gate) return _items.OrderByDescending(i => i.UpdatedAt).ToList();
    }

    public ElaborateIdea? Get(string? id)
    {
        if (string.IsNullOrWhiteSpace(id)) return null;
        lock (_gate) return _items.FirstOrDefault(i => i.Id == id);
    }

    /// <summary>The elaborate idea promoted from this idea, if any (the join the
    /// Ideas tab and <c>list_ideas</c> use for their "elaborated" marker).</summary>
    public ElaborateIdea? ByIdea(string? ideaId)
    {
        if (string.IsNullOrWhiteSpace(ideaId)) return null;
        lock (_gate) return _items.FirstOrDefault(i => i.OriginIdeaId == ideaId);
    }

    /// <summary>idea id → elaborate idea, for list-wide joins without N lookups.</summary>
    public Dictionary<string, ElaborateIdea> ByIdeaMap()
    {
        lock (_gate)
            return _items.Where(i => !string.IsNullOrEmpty(i.OriginIdeaId))
                .GroupBy(i => i.OriginIdeaId!).ToDictionary(g => g.Key, g => g.First());
    }

    public ElaborateIdea Add(string? title, string? originIdeaId, int originIdeaNumber, JsonNode? doc, long now)
    {
        var item = new ElaborateIdea(
            Guid.NewGuid().ToString("N"),
            string.IsNullOrWhiteSpace(title) ? "Untitled" : title.Trim(),
            string.IsNullOrWhiteSpace(originIdeaId) ? null : originIdeaId,
            originIdeaNumber,
            doc ?? EmptyDoc(),
            EmptyScene(),
            now, now);
        lock (_gate) { _items.Add(item); Save(); }
        Changed?.Invoke();
        return item;
    }

    /// <summary>Partial update: only the non-null parts change; <c>UpdatedAt</c> always advances.</summary>
    public ElaborateIdea? Update(string id, string? title, JsonNode? doc, JsonNode? scene, long now)
    {
        ElaborateIdea? result;
        lock (_gate)
        {
            var i = _items.FindIndex(x => x.Id == id);
            if (i < 0) return null;
            var cur = _items[i];
            result = cur with
            {
                Title = title is null ? cur.Title : (string.IsNullOrWhiteSpace(title) ? "Untitled" : title.Trim()),
                Doc = doc ?? cur.Doc,
                Scene = scene ?? cur.Scene,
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

    // ---- seeds ----------------------------------------------------------------------------

    /// <summary>An empty ProseMirror document (one empty paragraph).</summary>
    public static JsonNode EmptyDoc() => new JsonObject
    {
        ["type"] = "doc",
        ["content"] = new JsonArray(new JsonObject { ["type"] = "paragraph" }),
    };

    public static JsonNode EmptyScene() => new JsonObject { ["v"] = 1, ["shapes"] = new JsonArray() };

    /// <summary>The seed document for a promoted idea: its text, one paragraph per line.</summary>
    public static JsonNode DocFromText(string? text)
    {
        var lines = (text ?? "").Replace("\r", "").Split('\n').Select(l => l.TrimEnd()).ToList();
        while (lines.Count > 0 && lines[^1].Length == 0) lines.RemoveAt(lines.Count - 1);
        if (lines.Count == 0) return EmptyDoc();
        var content = new JsonArray();
        foreach (var line in lines)
        {
            var p = new JsonObject { ["type"] = "paragraph" };
            if (line.Length > 0) p["content"] = new JsonArray(new JsonObject { ["type"] = "text", ["text"] = line });
            content.Add(p);
        }
        return new JsonObject { ["type"] = "doc", ["content"] = content };
    }

    /// <summary>The seed title for a promoted idea: its first line, clipped to 80 chars.</summary>
    public static string TitleFromText(string? text)
    {
        var first = (text ?? "").Replace("\r", "").Split('\n').Select(l => l.Trim()).FirstOrDefault(l => l.Length > 0) ?? "";
        if (first.Length == 0) return "Untitled";
        return first.Length <= 80 ? first : first[..77].TrimEnd() + "…";
    }

    // ---- persistence ----------------------------------------------------------------------

    private void Load()
    {
        try
        {
            if (!File.Exists(_path)) return;
            _items = JsonSerializer.Deserialize<List<ElaborateIdea>>(File.ReadAllText(_path)) ?? new();
            _logger.Info($"[ELABORATE] loaded {_items.Count} elaborate idea(s)");
        }
        catch (Exception ex)
        {
            // Keep the file: an unreadable store must never be overwritten by an empty one.
            _unreadable = true;
            _logger.Error($"[ELABORATE] {_path} is unreadable ({ex.Message}); elaborate ideas are read-only until it is fixed — the file is left untouched");
        }
    }

    // Caller holds _gate.
    private void Save()
    {
        if (_unreadable) { _logger.Error("[ELABORATE] not saving: elaborate-ideas.json was unreadable at startup"); return; }
        try
        {
            var tmp = _path + ".tmp";
            File.WriteAllText(tmp, JsonSerializer.Serialize(_items, JsonOpts));
            File.Move(tmp, _path, overwrite: true);
        }
        catch (Exception ex) { _logger.Error($"[ELABORATE] failed to save {_path}: {ex.Message}"); }
    }
}
