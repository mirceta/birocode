using System.Collections.Concurrent;
using ClaudeWeb.Services.Logging;

namespace ClaudeWeb.Services.Agents.RepoTools;

/// <summary>
/// Reads each repo's <c>repo-tools.json</c> ON USE (openspec repo-agent-tools, design D3): every
/// <c>Load</c> stats the file and re-parses only when its (mtime, length) pair changed — one
/// cheap stat per tools/list, tools/call or Tools-tab GET, and that single rule covers a harness
/// start, an edit, a checkout and a pull with no watcher and no restart. A missing file is "no
/// repo tools", not a problem. When the parsed result changes, one Event Console line says so.
/// </summary>
public sealed class RepoToolsStore
{
    public sealed record View(string RepoId, string RepoPath, string FilePath, bool Exists, long ReadAt, IReadOnlyList<RepoToolsFile.Tool> Tools, string? Problem)
    {
        public string Signature => (Problem ?? "") + "|" + string.Join(",", Tools.Select(t => t.Name + "=" + t.Fingerprint + (t.Problem is null ? "" : "!")));
    }

    private sealed record Cached(long Mtime, long Length, bool Exists, View View);

    private readonly Logger _logger;
    private readonly Func<IEnumerable<string>> _reserved;
    private readonly ConcurrentDictionary<string, Cached> _cache = new(StringComparer.Ordinal);

    /// <summary>(repoId, op, phase, title, detail) → the dock's Event Console; null = silent.</summary>
    public Action<string, string, string, string, string>? Events { get; set; }

    public RepoToolsStore(Logger logger, Func<IEnumerable<string>>? reservedNames = null)
    {
        _logger = logger;
        _reserved = reservedNames ?? (() => Array.Empty<string>());
    }

    public static string FilePathOf(string repoPath) => Path.Combine(repoPath, RepoToolsFile.FileName);

    /// <summary>The repo's current declaration (re-read when the file changed).</summary>
    public View Load(string repoId, string repoPath)
    {
        var file = FilePathOf(repoPath);
        long mtime = 0, length = 0; var exists = false;
        try
        {
            var fi = new FileInfo(file);
            exists = fi.Exists;
            if (exists) { mtime = fi.LastWriteTimeUtc.Ticks; length = fi.Length; }
        }
        catch { /* unreadable stat = treat as absent */ }

        if (_cache.TryGetValue(repoId, out var c) && c.Exists == exists && c.Mtime == mtime && c.Length == length && c.View.RepoPath == repoPath)
            return c.View;

        View view;
        var now = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
        if (!exists) view = new View(repoId, repoPath, file, false, now, Array.Empty<RepoToolsFile.Tool>(), null);
        else
        {
            try
            {
                var parsed = RepoToolsFile.Parse(File.ReadAllText(file), _reserved(), repoPath);
                view = new View(repoId, repoPath, file, true, now, parsed.Tools, parsed.Problem);
            }
            catch (Exception ex)
            {
                view = new View(repoId, repoPath, file, true, now, Array.Empty<RepoToolsFile.Tool>(), $"{RepoToolsFile.FileName} could not be read: {ex.Message}");
            }
        }
        var previous = c?.View;
        _cache[repoId] = new Cached(mtime, length, exists, view);
        if (previous is null ? (exists || view.Problem is not null) : previous.Signature != view.Signature) Announce(previous, view);
        return view;
    }

    private void Announce(View? previous, View view)
    {
        var valid = view.Tools.Count(t => t.Problem is null);
        var invalid = view.Tools.Count - valid;
        string title, detail, phase;
        if (view.Problem is not null) { phase = "error"; title = "Repo tools · file problem"; detail = view.Problem; }
        else if (!view.Exists) { phase = "done"; title = "Repo tools · file removed"; detail = $"{RepoToolsFile.FileName} is gone — the agent keeps the common tools only"; }
        else
        {
            phase = invalid > 0 ? "error" : "done";
            title = previous is null || !previous.Exists ? "Repo tools · declared" : "Repo tools · changed";
            detail = $"{valid} tool{(valid == 1 ? "" : "s")} from {RepoToolsFile.FileName}: {string.Join(", ", view.Tools.Where(t => t.Problem is null).Select(t => t.Name))}"
                + (invalid > 0 ? $" · {invalid} invalid: {string.Join("; ", view.Tools.Where(t => t.Problem is not null).Select(t => $"{t.Name} — {t.Problem}"))}" : "");
        }
        _logger.Info($"[REPO-TOOLS] {view.RepoId}: {title} — {detail}");
        try { Events?.Invoke(view.RepoId, "repo-tools", phase, title, detail); } catch { /* instrumentation never throws */ }
    }

    /// <summary>Forget a repo (tests, a repo removed from the registry).</summary>
    public void Forget(string repoId) => _cache.TryRemove(repoId, out _);
}
