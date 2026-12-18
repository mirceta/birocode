using System.Text.Json;
using System.Text.Json.Serialization;
using ClaudeWeb.Services.StructuredAsk;

namespace ClaudeWeb.Services.Agents;

/// <summary>
/// The committable record of a repo's local apps (openspec agent-local-apps-self-service): what
/// <c>export_local_apps</c> writes and <c>import_local_apps</c> reads, so a fresh checkout or
/// another machine registers the same apps in one call. Pure — no registry, no disk — so the
/// shape, the parse and the path rule are unit-tested on their own. Only kind-<c>repo</c> apps
/// are in it: the always-on harness apps are the harness's, present on every repo anyway.
/// </summary>
public static class LocalAppExport
{
    /// <summary>The format tag every file carries; an unknown tag is refused, never guessed at.</summary>
    public const string Format = "claude-web/local-apps@1";
    /// <summary>Where the file goes when the agent names no path: the repo root, visible, committable.</summary>
    public const string DefaultPath = "local-apps.json";

    private static readonly JsonSerializerOptions JsonOpts = new()
    {
        WriteIndented = true,
        DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull,
        PropertyNameCaseInsensitive = true,
    };

    public sealed class File
    {
        [JsonPropertyName("format")] public string FormatTag { get; set; } = Format;
        [JsonPropertyName("repo")] public string? Repo { get; set; }
        [JsonPropertyName("exportedAt")] public DateTimeOffset? ExportedAt { get; set; }
        [JsonPropertyName("exportedBy")] public string? ExportedBy { get; set; }
        [JsonPropertyName("apps")] public List<Entry> Apps { get; set; } = new();
    }

    /// <summary>One app: the registration (id, name, port) plus what the discovery cache holds
    /// for it (repo-relative folder, commands, evidence). Folder "" = the repo root.</summary>
    public sealed class Entry
    {
        [JsonPropertyName("id")] public string? Id { get; set; }
        [JsonPropertyName("name")] public string Name { get; set; } = "";
        [JsonPropertyName("port")] public int Port { get; set; }
        [JsonPropertyName("folder")] public string? Folder { get; set; }
        [JsonPropertyName("startCommand")] public string? StartCommand { get; set; }
        [JsonPropertyName("buildCommand")] public string? BuildCommand { get; set; }
        [JsonPropertyName("evidence")] public string? Evidence { get; set; }
    }

    /// <summary>The file for a repo's current apps: the registered kind-repo apps with their
    /// cached folder and commands. Folders are written repo-relative (forward slashes) so the
    /// file is the same on every checkout.</summary>
    public static File Build(string repoName, string exportedBy, DateTimeOffset at, IReadOnlyList<LocalAppCatalog.App> apps, string repoPath)
    {
        var entries = apps
            .Where(a => a.Kind == LocalAppCatalog.KindRepo && a.Registered)
            .Select(a => new Entry
            {
                Id = a.Id, Name = a.Name, Port = a.Port,
                Folder = a.Folder is null ? null : Relative(repoPath, a.Folder),
                StartCommand = a.StartCommand, BuildCommand = a.BuildCommand, Evidence = a.Evidence,
            })
            .ToList();
        return new File { Repo = repoName, ExportedAt = at, ExportedBy = exportedBy, Apps = entries };
    }

    public static string Serialize(File file) => JsonSerializer.Serialize(file, JsonOpts);

    /// <summary>Parse an import payload: the full file, or a bare array of entries. Returns the
    /// file, or the reason it is not one — a wrong format tag, no apps array, an app without a
    /// name or with a port outside 1..65535, two apps on one port.</summary>
    public static (File? File, string? Error) Parse(string json)
    {
        if (string.IsNullOrWhiteSpace(json)) return (null, "the file is empty");
        File? file;
        try
        {
            var trimmed = json.Trim();
            if (trimmed.StartsWith('['))
                file = new File { Apps = JsonSerializer.Deserialize<List<Entry>>(trimmed, JsonOpts) ?? new() };
            else
                file = JsonSerializer.Deserialize<File>(trimmed, JsonOpts);
        }
        catch (JsonException ex) { return (null, $"not valid JSON: {ex.Message}"); }
        if (file is null) return (null, "not a local-apps file");
        if (!string.Equals(file.FormatTag, Format, StringComparison.Ordinal))
            return (null, $"unknown format \"{file.FormatTag}\" — this harness reads {Format}");
        if (file.Apps is null) return (null, "the file has no \"apps\" array");
        var ports = new HashSet<int>();
        for (var i = 0; i < file.Apps.Count; i++)
        {
            var a = file.Apps[i];
            if (a is null) return (null, $"apps[{i}] is null");
            if (string.IsNullOrWhiteSpace(a.Name)) return (null, $"apps[{i}] has no name");
            if (a.Port is < 1 or > 65535) return (null, $"apps[{i}] \"{a.Name}\": port {a.Port} is not in 1..65535");
            if (!ports.Add(a.Port)) return (null, $"two apps are on port {a.Port} — one app per port");
            a.Name = a.Name.Trim();
            a.Id = string.IsNullOrWhiteSpace(a.Id) ? null : a.Id.Trim();
        }
        return (file, null);
    }

    /// <summary>A file path an agent names, resolved under its repo — or the reason it is
    /// refused: absolute, or climbing out of the repo. Null / blank = <see cref="DefaultPath"/>.</summary>
    public static (string? Full, string? Relative, string? Error) PathUnder(string repoPath, string? relative)
    {
        var rel = string.IsNullOrWhiteSpace(relative) ? DefaultPath : relative.Trim().Replace('/', Path.DirectorySeparatorChar);
        if (Path.IsPathRooted(rel)) return (null, null, $"path must be relative to your repo folder, not {rel}");
        string full;
        try { full = Path.GetFullPath(Path.Combine(repoPath, rel)); } catch (Exception ex) { return (null, null, $"path: {ex.Message}"); }
        var root = Path.GetFullPath(repoPath).TrimEnd(Path.DirectorySeparatorChar) + Path.DirectorySeparatorChar;
        if (!full.StartsWith(root, StringComparison.OrdinalIgnoreCase)) return (null, null, $"path leaves your repo folder — only files under {repoPath}");
        return (full, Relative(repoPath, full), null);
    }

    /// <summary>A repo-relative, forward-slash form of an absolute path inside the repo ("" = the root).</summary>
    public static string Relative(string repoPath, string full)
    {
        var root = Path.GetFullPath(repoPath).TrimEnd(Path.DirectorySeparatorChar);
        var rel = Path.GetRelativePath(root, Path.GetFullPath(full));
        return rel == "." ? "" : rel.Replace(Path.DirectorySeparatorChar, '/');
    }

    /// <summary>The discovery-cache finding an entry stands for (the cache is where folders and commands live).</summary>
    public static LocalAppFinding ToFinding(Entry e, string evidenceFallback) => new()
    {
        Name = e.Name, Port = e.Port, Folder = (e.Folder ?? "").Trim(),
        StartCommand = (e.StartCommand ?? "").Trim(), BuildCommand = (e.BuildCommand ?? "").Trim(),
        Evidence = string.IsNullOrWhiteSpace(e.Evidence) ? evidenceFallback : e.Evidence.Trim(),
    };
}
