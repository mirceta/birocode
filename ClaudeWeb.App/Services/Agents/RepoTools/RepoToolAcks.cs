using System.Text.Json;
using ClaudeWeb.Services.Logging;

namespace ClaudeWeb.Services.Agents.RepoTools;

/// <summary>
/// What the Operator has acknowledged (openspec repo-agent-tools, design D6): per repo, the
/// fingerprint of each repo tool last marked as seen / approved, plus the one host setting
/// <see cref="RequireApproval"/>. Persisted to <c>repo-tools-acks.json</c> in the data dir. A tool
/// whose fingerprint is not here is NEW (no fingerprint under its name) or CHANGED (another one).
/// With the setting on, such a tool is hidden from the agent until approved.
/// </summary>
public sealed class RepoToolAcks
{
    public const string StateNew = "new";
    public const string StateChanged = "changed";
    public const string StateAcknowledged = "acknowledged";

    private sealed class FileModel
    {
        public bool RequireApproval { get; set; }
        public Dictionary<string, Dictionary<string, string>> Acked { get; set; } = new();
    }

    private static readonly JsonSerializerOptions JsonOpts = new() { WriteIndented = true };
    private readonly Logger _logger;
    private readonly string _path;
    private readonly object _gate = new();
    private FileModel _file = new();

    public RepoToolAcks(Logger logger, string? dataDir = null)
    {
        _logger = logger;
        _path = Path.Combine(dataDir ?? AppPaths.DataDir, "repo-tools-acks.json");
        try
        {
            if (File.Exists(_path)) _file = JsonSerializer.Deserialize<FileModel>(File.ReadAllText(_path)) ?? new FileModel();
            _file.Acked ??= new();
        }
        catch (Exception ex) { _logger.Error($"[REPO-TOOLS] could not read {_path}: {ex.Message}"); }
    }

    public bool RequireApproval { get { lock (_gate) return _file.RequireApproval; } }

    public void SetRequireApproval(bool on)
    {
        lock (_gate) { _file.RequireApproval = on; Save(); }
        _logger.Info($"[REPO-TOOLS] require approval for new / changed repo tools: {(on ? "on" : "off")}");
    }

    public string? AckedFingerprint(string repoId, string name)
    {
        lock (_gate) return _file.Acked.TryGetValue(repoId, out var m) && m.TryGetValue(name, out var fp) ? fp : null;
    }

    public string StateOf(string repoId, RepoToolsFile.Tool tool)
    {
        var acked = AckedFingerprint(repoId, tool.Name);
        return acked is null ? StateNew : acked == tool.Fingerprint ? StateAcknowledged : StateChanged;
    }

    /// <summary>Mark these tools as seen / approved at their current fingerprints; names no longer declared are dropped.</summary>
    public void Acknowledge(string repoId, IEnumerable<RepoToolsFile.Tool> tools, IEnumerable<RepoToolsFile.Tool> allDeclared)
    {
        lock (_gate)
        {
            if (!_file.Acked.TryGetValue(repoId, out var m)) _file.Acked[repoId] = m = new Dictionary<string, string>(StringComparer.Ordinal);
            foreach (var t in tools) m[t.Name] = t.Fingerprint;
            var declared = new HashSet<string>(allDeclared.Select(t => t.Name), StringComparer.Ordinal);
            foreach (var gone in m.Keys.Where(k => !declared.Contains(k)).ToList()) m.Remove(gone);
            Save();
        }
    }

    private void Save()
    {
        try
        {
            Directory.CreateDirectory(Path.GetDirectoryName(_path)!);
            var tmp = _path + ".tmp";
            File.WriteAllText(tmp, JsonSerializer.Serialize(_file, JsonOpts));
            File.Move(tmp, _path, overwrite: true);
        }
        catch (Exception ex) { _logger.Error($"[REPO-TOOLS] could not write {_path}: {ex.Message}"); }
    }
}
