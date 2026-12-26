using System.Text.Json.Nodes;
using ClaudeWeb.Services.Repositories;

namespace ClaudeWeb.Services.Agents.RepoTools;

/// <summary>
/// The per-repo face of repo tools (openspec repo-agent-tools): what ONE repo's agent gets —
/// its command / http tools as MCP tools on the <c>claude-web</c> server, its declared mcp servers
/// as extra <c>mcpServers</c> entries, each tool's state against the Operator's acknowledgements,
/// and the dispatch. Identity is structural: the repo id comes from the MCP URL the harness
/// wrote, and the repo's path from the registry — never from the model.
/// </summary>
public sealed class RepoToolsCatalog
{
    public const string DescriptionTag = "[repo tool · repo-tools.json]";
    public const string ServerPrefix = "repo:";

    public sealed record Entry(RepoToolsFile.Tool Tool, string State, bool Callable, string? Why);
    public sealed record RepoView(string RepoId, string RepoName, string FilePath, bool Exists, string? Problem, IReadOnlyList<Entry> Entries, bool RequireApproval, long ReadAt)
    {
        public IEnumerable<Entry> Valid => Entries.Where(e => e.Tool.Problem is null);
    }

    private readonly RepoToolsStore _store;
    private readonly RepoToolAcks _acks;
    private readonly Func<string, RepoFacts?> _repo;
    private readonly Func<string, IReadOnlyList<RepositoryRegistry.LocalAppInfo>> _apps;
    private readonly Action<string, string, string, string>? _audit;   // (tool, repoId, repoName, outcome)

    public RepoToolsCatalog(RepoToolsStore store, RepoToolAcks acks, Func<string, RepoFacts?> repo,
        Func<string, IReadOnlyList<RepositoryRegistry.LocalAppInfo>>? apps = null, Action<string, string, string, string>? audit = null)
    {
        _store = store;
        _acks = acks;
        _repo = repo;
        _apps = apps ?? (_ => Array.Empty<RepositoryRegistry.LocalAppInfo>());
        _audit = audit;
    }

    public RepoToolAcks Acks => _acks;

    /// <summary>The repo's declaration with every tool's state; null for an unknown repo.</summary>
    public RepoView? View(string? repoId)
    {
        if (string.IsNullOrWhiteSpace(repoId) || _repo(repoId) is not { } repo) return null;
        var v = _store.Load(repo.Id, repo.Path);
        var require = _acks.RequireApproval;
        var entries = v.Tools.Select(t =>
        {
            var state = _acks.StateOf(repo.Id, t);
            if (t.Problem is not null) return new Entry(t, state, false, t.Problem);
            if (require && state != RepoToolAcks.StateAcknowledged) return new Entry(t, state, false, $"awaiting the Operator's approval ({state}) — the Tools tab's Approve button");
            return new Entry(t, state, true, null);
        }).ToList();
        return new RepoView(repo.Id, repo.Name, v.FilePath, v.Exists, v.Problem, entries, require, v.ReadAt);
    }

    /// <summary>The callable command / http tools as MCP tool objects (the agent's tools/list).</summary>
    public JsonArray McpTools(string? repoId)
    {
        var arr = new JsonArray();
        var v = View(repoId);
        if (v is null) return arr;
        foreach (var e in v.Entries.Where(e => e.Callable && e.Tool.Kind is RepoToolsFile.KindCommand or RepoToolsFile.KindHttp))
            arr.Add(new JsonObject
            {
                ["name"] = e.Tool.Name,
                ["description"] = $"{e.Tool.Description} {DescriptionTag}",
                ["inputSchema"] = RepoToolsFile.InputSchema(e.Tool),
            });
        return arr;
    }

    /// <summary>The declared mcp servers of a repo, as <c>mcpServers</c> entries named <c>repo:&lt;name&gt;</c>; null when none.</summary>
    public IReadOnlyDictionary<string, object>? McpServers(string? repoId)
    {
        var v = View(repoId);
        if (v is null) return null;
        var repo = _repo(repoId!)!;
        var servers = new Dictionary<string, object>();
        foreach (var e in v.Entries.Where(e => e.Callable && e.Tool.Kind == RepoToolsFile.KindMcp))
        {
            var t = e.Tool;
            if (!string.IsNullOrEmpty(t.ServerUrl))
                servers[ServerPrefix + t.Name] = new Dictionary<string, object> { ["type"] = "http", ["url"] = t.ServerUrl! };
            else
            {
                var program = t.ServerCommand!;
                if ((program.Contains('/') || program.Contains('\\')) && !Path.IsPathRooted(program))
                    program = RepoToolsFile.ResolveUnder(repo.Path, program) ?? program;
                var args = t.ServerArgs.Select(a => (a.Contains('/') || a.Contains('\\')) && !Path.IsPathRooted(a) && File.Exists(Path.Combine(repo.Path, a)) ? Path.Combine(repo.Path, a) : a).ToArray();
                servers[ServerPrefix + t.Name] = new Dictionary<string, object>
                {
                    ["command"] = program, ["args"] = args,
                    ["cwd"] = RepoToolsFile.ResolveUnder(repo.Path, t.Cwd) ?? repo.Path,
                };
            }
        }
        return servers.Count == 0 ? null : servers;
    }

    /// <summary>Is <paramref name="name"/> declared (valid or not, callable or not) for this repo?</summary>
    public bool IsDeclared(string? repoId, string name) => View(repoId)?.Entries.Any(e => e.Tool.Name == name) == true;

    /// <summary>Dispatch a call. Null = not a repo tool of this repo (the server answers "unknown tool").</summary>
    public RepoAgentToolbox.ToolOutcome? Call(string? repoId, string name, JsonObject args)
    {
        var v = View(repoId);
        var e = v?.Entries.FirstOrDefault(x => x.Tool.Name == name);
        if (v is null || e is null) return null;
        var repo = _repo(repoId!)!;
        if (!e.Callable)
        {
            var status = e.Tool.Problem is not null ? "invalid" : "awaiting-approval";
            _audit?.Invoke(name, repo.Id, repo.Name, status);
            return new RepoAgentToolbox.ToolOutcome(false, status, $"{name} is declared in {RepoToolsFile.FileName} but not callable: {e.Why}", new { tool = name, state = e.State, problem = e.Tool.Problem });
        }
        RepoToolRunner.Outcome r;
        switch (e.Tool.Kind)
        {
            case RepoToolsFile.KindCommand:
                r = RepoToolRunner.RunCommand(e.Tool, repo.Path, args);
                break;
            case RepoToolsFile.KindHttp:
            {
                var app = ResolveApp(repo.Id, e.Tool.App!);
                if (app is null)
                    return new RepoAgentToolbox.ToolOutcome(false, "error", $"{name}: \"{e.Tool.App}\" is not one of {repo.Name}'s registered local apps (my_local_apps lists them; register_local_app adds one)", new { tool = name, app = e.Tool.App });
                r = RepoToolRunner.CallHttpAsync(e.Tool, app.Port, app.Name, args).GetAwaiter().GetResult();
                break;
            }
            default:
                return new RepoAgentToolbox.ToolOutcome(false, "error", $"{name} is a declared MCP server (repo:{name}); its tools are on that server, not callable here", new { tool = name, kind = e.Tool.Kind });
        }
        _audit?.Invoke(name, repo.Id, repo.Name, r.Status);
        return new RepoAgentToolbox.ToolOutcome(r.Ok, r.Status, r.Detail, r.Data);
    }

    private RepositoryRegistry.LocalAppInfo? ResolveApp(string repoId, string app)
    {
        var apps = _apps(repoId).Where(a => a.Kind == "repo").ToList();
        var key = app.Trim();
        return apps.FirstOrDefault(a => string.Equals(a.Id, key, StringComparison.OrdinalIgnoreCase))
            ?? apps.FirstOrDefault(a => string.Equals(a.Name, key, StringComparison.OrdinalIgnoreCase))
            ?? (int.TryParse(key, out var port) ? apps.FirstOrDefault(a => a.Port == port) : null);
    }

    /// <summary>The read-only fleet record: count of callable tools, their names, the file problem (null = no file).</summary>
    public object? FleetJson(string? repoId)
    {
        var v = View(repoId);
        if (v is null) return null;
        if (!v.Exists) return null;
        var valid = v.Valid.Select(e => e.Tool.Name).ToList();
        return new { count = valid.Count, names = valid, problem = v.Problem ?? (v.Entries.Any(e => e.Tool.Problem is not null) ? $"{v.Entries.Count(e => e.Tool.Problem is not null)} invalid tool(s)" : null) };
    }

    /// <summary>The Tools tab's JSON of a repo's declaration.</summary>
    public object? TabJson(string? repoId)
    {
        var v = View(repoId);
        if (v is null) return null;
        return new
        {
            file = RepoToolsFile.FileName, path = v.FilePath, exists = v.Exists, problem = v.Problem, readAt = v.ReadAt,
            requireApproval = v.RequireApproval, format = RepoToolsFile.Format,
            pending = v.Entries.Count(e => e.Tool.Problem is null && e.State != RepoToolAcks.StateAcknowledged),
            tools = v.Entries.Select(e => new
            {
                name = e.Tool.Name, kind = e.Tool.Kind, description = e.Tool.Description, state = e.State, callable = e.Callable, why = e.Why,
                problem = e.Tool.Problem, fingerprint = e.Tool.Fingerprint,
                command = e.Tool.Command, args = e.Tool.Args, cwd = e.Tool.Cwd, timeoutSec = e.Tool.TimeoutSec, env = e.Tool.Env,
                app = e.Tool.App, method = e.Tool.Method, path = e.Tool.Path, body = e.Tool.Body,
                server = e.Tool.Kind == RepoToolsFile.KindMcp ? new { command = e.Tool.ServerCommand, args = e.Tool.ServerArgs, url = e.Tool.ServerUrl, name = ServerPrefix + e.Tool.Name } : null,
                inputSchema = RepoToolsFile.InputSchema(e.Tool),
            }).ToList(),
        };
    }

    /// <summary>Mark every (or the named) declared tool as seen / approved at its current fingerprint.</summary>
    public object? Acknowledge(string? repoId, IEnumerable<string>? names)
    {
        var v = View(repoId);
        if (v is null) return null;
        var set = names is null ? null : new HashSet<string>(names, StringComparer.Ordinal);
        var chosen = v.Entries.Where(e => e.Tool.Problem is null && (set is null || set.Contains(e.Tool.Name))).Select(e => e.Tool);
        _acks.Acknowledge(v.RepoId, chosen, v.Entries.Select(e => e.Tool));
        return TabJson(repoId);
    }
}
