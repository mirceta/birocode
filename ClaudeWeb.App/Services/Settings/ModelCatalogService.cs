using System.Text.Json;
using System.Text.Json.Serialization;
using System.Text.RegularExpressions;
using ClaudeWeb.Services.Chat;
using ClaudeWeb.Services.Logging;

namespace ClaudeWeb.Services.Settings;

/// <summary>
/// The editable model list behind every agent chat's model dropdown (openspec editable-model-list,
/// fleet task bf916630): the arch chat and the repo-agent chats read ONE persisted catalogue
/// from this harness instead of a hard-coded array, so a new model release is an edit in the
/// dropdown's "Manage models…" dialog — not a harness change and a fleet redeploy.
///
/// Kept beside the other dashboard settings (<c>models.json</c> in the data dir, temp+rename
/// write). Seeded on first read with the catalogue the client shipped with plus the Claude 5.5
/// family; the default stays <c>claude-fable-5-1</c> (the brief: add Fable 5.2, do not change
/// the default). Per harness by design — nothing syncs settings hub → peers; a peer picks a
/// new model up by the same edit there (or by copying this file).
///
/// Validation is SHAPE only (one word, printable ASCII, unique, ≤ 60 entries): the provider is
/// the judge of an id, and a rejected id shows the provider's error in the chat, as today.
/// </summary>
public class ModelCatalogService
{
    public const string FileName = "models.json";
    public const int MaxModels = 60;
    public const string DefaultId = "claude-fable-5-1";

    /// <param name="Id">The id passed through as <c>--model</c>, exactly.</param>
    /// <param name="Label">What the dropdown shows.</param>
    /// <param name="Provider">claude | codex | other — derived from the id when not given.</param>
    /// <param name="Notes">Free words for the Operator (when added, why, caveats).</param>
    public sealed record Entry(
        [property: JsonPropertyName("id")] string Id,
        [property: JsonPropertyName("label")] string Label,
        [property: JsonPropertyName("provider")] string Provider,
        [property: JsonPropertyName("notes")] string? Notes);

    public sealed record Catalog(
        [property: JsonPropertyName("models")] List<Entry> Models,
        [property: JsonPropertyName("defaultId")] string DefaultId,
        [property: JsonPropertyName("updatedAt")] long UpdatedAt);

    /// <summary>The list every harness starts with (the client's former static catalogue, newest
    /// first, plus the Claude 5 family that is out now). Verified against the installed CLI on
    /// 2026-11-30: claude-fable-5-2, claude-opus-5-5, claude-sonnet-5-5 and claude-haiku-5-5
    /// all answer; <c>gpt-6-astra</c> is the Codex CLI's own default and a fallback only — the
    /// picker merges the account's real Codex list in live.</summary>
    public static IReadOnlyList<Entry> Seed { get; } = new[]
    {
        new Entry("claude-fable-5-2", "Fable 5.2", AgentProviders.Claude, "Mythos-class, newest"),
        new Entry("claude-fable-5-1", "Fable 5.1", AgentProviders.Claude, null),
        new Entry("claude-fable-5", "Fable 5", AgentProviders.Claude, null),
        new Entry("claude-opus-5-5", "Opus 5.5", AgentProviders.Claude, null),
        new Entry("claude-sonnet-5-5", "Sonnet 5.5", AgentProviders.Claude, null),
        new Entry("claude-haiku-5-5", "Haiku 5.5", AgentProviders.Claude, null),
        new Entry("claude-opus-4-8", "Opus 4.8", AgentProviders.Claude, null),
        new Entry("claude-opus-4-7", "Opus 4.7", AgentProviders.Claude, null),
        new Entry("claude-opus-4-6", "Opus 4.6", AgentProviders.Claude, null),
        new Entry("claude-sonnet-4-6", "Sonnet 4.6", AgentProviders.Claude, null),
        new Entry("claude-haiku-4-5-20251001", "Haiku 4.5", AgentProviders.Claude, null),
        new Entry("gpt-6-astra", "GPT-6 Astra", AgentProviders.Codex, "the Codex CLI's default; the account's real list is merged in live"),
    };

    private static readonly Regex IdRx = new(@"^[\x21-\x7e]{1,120}$", RegexOptions.Compiled);
    private static readonly JsonSerializerOptions JsonOpts = new() { WriteIndented = true };

    private readonly Logger _logger;
    private readonly string _path;
    private readonly object _gate = new();
    private Catalog? _catalog;

    public ModelCatalogService(Logger logger, string? dirOverride = null)
    {
        _logger = logger;
        var dir = dirOverride ?? AppPaths.DataDir;
        Directory.CreateDirectory(dir);
        _path = Path.Combine(dir, FileName);
    }

    public Catalog Current { get { lock (_gate) return Load(); } }

    /// <summary>Replace the catalogue (the dialog saves the whole list). Returns the cleaned
    /// catalogue or an error the Operator can read; nothing is written on an error.</summary>
    public (Catalog? Catalog, string? Error) Replace(IEnumerable<Entry?>? models, string? defaultId, long now)
    {
        var (clean, err) = Normalize(models, defaultId, now);
        if (err is not null) return (null, err);
        lock (_gate)
        {
            _catalog = clean;
            Persist(clean!);
        }
        _logger.Info($"[MODELS] catalogue saved: {clean!.Models.Count} model(s), default {clean.DefaultId}");
        return (clean, null);
    }

    /// <summary>Pure: trim, derive the provider from the id when missing, label = id when blank,
    /// refuse a bad shape / a duplicate / too many, and keep the default inside the list (an
    /// absent or removed default falls back to the first Claude model, then the first model).</summary>
    public static (Catalog? Catalog, string? Error) Normalize(IEnumerable<Entry?>? models, string? defaultId, long now)
    {
        var list = new List<Entry>();
        var seen = new HashSet<string>(StringComparer.Ordinal);
        foreach (var raw in models ?? Array.Empty<Entry>())
        {
            if (raw is null) continue;
            var id = (raw.Id ?? "").Trim();
            if (id.Length == 0) return (null, "a model needs an id");
            if (!IdRx.IsMatch(id)) return (null, $"\"{id}\" is not a model id: one word, printable ASCII, up to 120 characters");
            if (!seen.Add(id)) return (null, $"\"{id}\" is listed twice");
            var label = string.IsNullOrWhiteSpace(raw.Label) ? id : raw.Label.Trim();
            if (label.Length > 80) label = label[..80];
            var provider = NormalizeProvider(raw.Provider, id);
            var notes = string.IsNullOrWhiteSpace(raw.Notes) ? null : raw.Notes.Trim();
            if (notes is { Length: > 400 }) notes = notes[..400];
            list.Add(new Entry(id, label, provider, notes));
        }
        if (list.Count == 0) return (null, "the list cannot be empty — keep at least one model");
        if (list.Count > MaxModels) return (null, $"at most {MaxModels} models");
        var def = (defaultId ?? "").Trim();
        if (def.Length == 0 || !seen.Contains(def))
            def = (list.FirstOrDefault(m => m.Provider == AgentProviders.Claude) ?? list[0]).Id;
        return (new Catalog(list, def, now), null);
    }

    private static string NormalizeProvider(string? given, string id)
    {
        var g = (given ?? "").Trim().ToLowerInvariant();
        if (g == AgentProviders.Claude || g == AgentProviders.Codex || g == "other") return g;
        return AgentProviders.ProviderOfModel(id) ?? "other";
    }

    public static Catalog SeedCatalog(long now) => new(Seed.ToList(), DefaultId, now);

    private Catalog Load()
    {
        if (_catalog is not null) return _catalog;
        try
        {
            if (File.Exists(_path))
            {
                var raw = JsonSerializer.Deserialize<Catalog>(File.ReadAllText(_path));
                var (clean, err) = Normalize(raw?.Models, raw?.DefaultId, raw?.UpdatedAt ?? 0);
                if (clean is not null) { _catalog = clean; return _catalog; }
                _logger.Error($"[MODELS] {_path} is not a valid catalogue ({err}) — using the seed in memory, the file is left alone");
            }
        }
        catch (Exception ex)
        {
            _logger.Error($"[MODELS] read failed ({_path}): {ex.Message} — using the seed in memory, the file is left alone");
        }
        _catalog = SeedCatalog(0);
        return _catalog;
    }

    private void Persist(Catalog c)
    {
        try
        {
            var tmp = _path + ".tmp";
            File.WriteAllText(tmp, JsonSerializer.Serialize(c, JsonOpts));
            File.Move(tmp, _path, overwrite: true);
        }
        catch (Exception ex) { _logger.Error($"[MODELS] write failed ({_path}): {ex.Message}"); }
    }
}
