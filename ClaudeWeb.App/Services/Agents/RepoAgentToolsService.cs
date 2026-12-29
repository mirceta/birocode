using ClaudeWeb.Models;
using ClaudeWeb.Services.Autopilot;
using ClaudeWeb.Services.Chat;
using ClaudeWeb.Services.Dock;
using ClaudeWeb.Services.Logging;
using ClaudeWeb.Services.Repositories;
using ClaudeWeb.Services.TaskGraph;
using ClaudeWeb.Services.Tasks;
using ClaudeWeb.Services.Tools;
using Microsoft.Extensions.Hosting;

namespace ClaudeWeb.Services.Agents;

/// <summary>
/// Wires the repo-agent tool server into every repo agent's turn (openspec
/// cross-repo-effort-legs): the per-process bearer token, and the <c>claude-web</c> entry
/// the per-repo MCP config carries — registered on <see cref="ToolsConfigStore"/> at startup
/// (a hosted service, so it exists before the first turn) and therefore present on every
/// path that builds a repo agent's config: the chat, the loops, the arch's sends. The URL
/// names the repo, which is how a tool call knows whom it speaks for.
/// </summary>
public sealed class RepoAgentToolsService : IHostedService
{
    private readonly McpBearer _bearer = new();
    private readonly AppConfig _appConfig;
    private readonly Logger _logger;

    public RepoAgentToolbox Toolbox { get; }

    /// <summary>The repositories' own tools (openspec repo-agent-tools): read from each repo's
    /// repo-tools.json on use, scoped to that repo's agent.</summary>
    public RepoTools.RepoToolsCatalog RepoToolCatalog { get; }

    public RepoAgentToolsService(ToolsConfigStore tools, AppConfig appConfig, TaskGraphService graph, RepositoryRegistry repos, Logger logger,
        DockRegistry? dock = null, RunSessionService? runs = null, LoopConfigStore? loops = null, AutopilotConfigStore? autopilot = null,
        LoopRecipeStore? recipes = null, AutopilotGate? gate = null, AutopilotAuditLog? audit = null,
        HubFs.HubFileStore? hubFiles = null, Events.CollectorService? collector = null,
        StructuredAsk.LocalAppDiscoveryCache? discovery = null, StructuredAsk.LocalAppRunner? runner = null, Events.RepoEventLog? events = null,
        AgentRequestStore? requests = null, IServiceProvider? services = null, RepoTools.RepoToolsStore? repoToolsStore = null, RepoTools.RepoToolAcks? repoToolAcks = null)
    {
        _appConfig = appConfig;
        _logger = logger;
        // Repo-specific tools (openspec repo-agent-tools): the store stats repo-tools.json on use, the acks
        // are the Operator's; the catalogue resolves the repo's path and local apps from the registry.
        var store = repoToolsStore ?? new RepoTools.RepoToolsStore(logger, RepoAgentMcpServer.CommonToolNames);
        store.Events ??= events is null ? null : (repoId, op, phase, title, detail) => events.Emit(repoId, op, phase, title, detail);
        RepoToolCatalog = new RepoTools.RepoToolsCatalog(store, repoToolAcks ?? new RepoTools.RepoToolAcks(logger),
            id => repos.GetAll().FirstOrDefault(r => r.Id == id) is { } r ? new RepoFacts(r.Id, r.Name, r.Path, r.Handle) : null,
            id => repos.GetAll().FirstOrDefault(r => r.Id == id)?.LocalApps ?? Array.Empty<RepositoryRegistry.LocalAppInfo>(),
            (tool, repoId, repoName, outcome) => audit?.Record(new AutopilotAuditLog.Entry(
                DateTimeOffset.UtcNow.ToUnixTimeMilliseconds(), repoId, repoName, "", 1.0, outcome, "repo-tool", false, 0, "agent", tool)));
        tools.RepoServers = RepoToolCatalog.McpServers;
        Toolbox = new RepoAgentToolbox(graph, (src, repoId) =>
        {
            if (src is not null) return $"{src[..Math.Min(8, src.Length)]}/{repoId}";
            var r = repos.GetAll().FirstOrDefault(x => x.Id == repoId);
            return r is null ? repoId : (string.IsNullOrWhiteSpace(r.Handle) ? r.Name : r.Handle);
        });
        // The self-service tools' environment (openspec repo-agent-harness-tools): the harness's own
        // docs (the self repo's checkout, the embedded copy as fallback), the dock stash, the loop
        // armer shared with the arch, the Operator's gate, the audit log.
        var sessions = new SessionService(logger);
        Toolbox.Environment = new RepoAgentEnvironment
        {
            Repo = id => repos.GetAll().FirstOrDefault(r => r.Id == id) is { } r ? new RepoFacts(r.Id, r.Name, r.Path, r.Handle) : null,
            Knowledge = new HarnessKnowledge(() => repos.GetAll().FirstOrDefault(r => r.IsSelf)?.Path),
            Dock = dock,
            RunningSession = id => runs?.Get(id)?.SessionId,
            NewestSession = path => { try { return sessions.ListSessions(path).FirstOrDefault()?.Id; } catch { return null; } },
            Armer = loops is null || dock is null ? null : new LoopArmer(loops, () => autopilot?.Get().AutoAdvance ?? false, dock.GetStash,
                repoId => LoopArmer.ResolveQueueTab(dock, repoId),
                q => recipes is null ? null : (recipes.Get(q.Trim()) ?? recipes.List().FirstOrDefault(r => string.Equals(r.Name, q.Trim(), StringComparison.OrdinalIgnoreCase)))),
            Loops = loops,
            GateOpen = () => gate?.Enabled ?? false,
            Audit = (tool, repoId, repoName, outcome) => audit?.Record(new AutopilotAuditLog.Entry(
                DateTimeOffset.UtcNow.ToUnixTimeMilliseconds(), repoId, repoName, "", 1.0, outcome, "tool", false, 0, "agent", tool)),
            Machine = collector?.SelfLabel ?? System.Environment.MachineName,
            HubFiles = hubFiles,
            // The agent's own local apps (openspec repo-agent-local-apps): the registry's list, the
            // discovery cache, the Local Apps panel's runner with its guards, the Event Console.
            RegisteredApps = id => repos.GetAll().FirstOrDefault(r => r.Id == id)?.LocalApps ?? Array.Empty<RepositoryRegistry.LocalAppInfo>(),
            Discovery = discovery,
            AppRegistry = repos,
            LocalAppOps = runner is null ? null : new RunnerOps(runner),
            Events = events is null ? null : (repoId, op, phase, title, detail) => events.Emit(repoId, op, phase, title, detail),
            HarnessPort = appConfig.Port,
            // Requests up to the arch (openspec repo-agent-requests): recorded here, decided by the Operator.
            Requests = requests,
            // The fleet directory (openspec repo-agent-my-peers), resolved lazily so this hosted service never
            // depends on the arch at construction; the arch reads its snapshot and cached describes only.
            Peers = () => (services?.GetService(typeof(Arch.ArchAgentService)) as Arch.ArchAgentService)?.PeerFleet(),
            ArchSentAt = repoId => (services?.GetService(typeof(Arch.ArchAgentService)) as Arch.ArchAgentService)?.ArchSentAt(repoId),
            // The Babysitter's stored report (openspec send-as-written): read only, resolved lazily.
            PeerStates = () => (services?.GetService(typeof(Babysitter.BabysitterService)) as Babysitter.BabysitterService)?.LastReport is { } rep
                ? new PeerStates(rep.At, rep.Rows.Select(r => new PeerState(r.Machine, r.RepoId, r.State, r.Note, r.Since)).ToList())
                : null,
            // Subagents (openspec repo-agent-subagents), resolved lazily like the arch.
            SubagentsFactory = () => services?.GetService(typeof(RepoSubagentService)) as RepoSubagentService,
            MainSession = id => (services?.GetService(typeof(MainConversationStore)) as MainConversationStore)?.Get(id),
        };
        tools.HarnessServers = ServersFor;
        tools.SubagentServers = (repoId, sub) => ServersFor(repoId, sub);
    }

    public bool ValidateMcpToken(string? supplied) => _bearer.Validate(supplied);

    /// <summary>The <c>mcpServers</c> entry every repo agent's turn carries.</summary>
    public IReadOnlyDictionary<string, object> ServersFor(string repoId) => ServersFor(repoId, null);

    /// <summary>As above; <paramref name="subagentId"/> set = a subagent's turn (openspec repo-agent-subagents).</summary>
    public IReadOnlyDictionary<string, object> ServersFor(string repoId, string? subagentId) => new Dictionary<string, object>
    {
        [RepoAgentMcpServer.ServerName] = new Dictionary<string, object>
        {
            ["type"] = "http",
            ["url"] = $"http://127.0.0.1:{_appConfig.Port}/api/agents/mcp?repo={Uri.EscapeDataString(repoId)}" + (subagentId is null ? "" : $"&sub={Uri.EscapeDataString(subagentId)}"),
            ["headers"] = new Dictionary<string, string> { ["Authorization"] = $"Bearer {_bearer.Token}" },
        },
    };

    public Task StartAsync(CancellationToken cancellationToken)
    {
        _logger.Info("[AGENT-TOOLS] repo-agent tool server ready: my_effort, report_leg, harness_help, stash_prompt, arm_my_loop, hub_upload, hub_download, hub_files, my_local_apps, register_local_app, update_local_app, remove_local_app, export_local_apps, import_local_apps, request_arch, my_peers, my_requests, start_goal_conversation, list_goal_conversations, stop_goal_conversation, message_goal_conversation, mark_step, edit_goal_plan at POST /api/agents/mcp");
        return Task.CompletedTask;
    }

    public Task StopAsync(CancellationToken cancellationToken) => Task.CompletedTask;
}
