using System.Text;
using ClaudeWeb.Services.Audit;
using ClaudeWeb.Services.Chat;
using ClaudeWeb.Services.Logging;
using ClaudeWeb.Services.Repositories;
using ClaudeWeb.Services.Tools;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;

namespace ClaudeWeb.Controllers;

/// <summary>
/// Chat endpoints (M1). Auto-discovered by AddControllers() -- no Program.cs
/// changes needed. Password auth is applied globally by PasswordAuthMiddleware.
///
///   POST /api/chat        -- starts a detached Run, streams it as SSE.
///   GET  /api/chat/stream  -- reattaches to the repo's Run (replay + live).
///   POST /api/chat/stop    -- cancels the repo's Run (kills the CLI).
///   GET  /api/runs         -- per-repo run status for reconciliation.
///   GET  /api/sessions     -- lists prior sessions for the working directory.
///
/// The Run is owned by RunSessionService, not by the HTTP connection: a client
/// disconnect (phone lock, tab close) drops only the SSE attachment while the
/// CLI keeps working. See plans/detached-runs.md.
/// </summary>
[ApiController]
[Route("api")]
public class ChatController : ControllerBase
{
    private readonly CliRunnerService _cli;
    private readonly RunSessionService _runs;
    private readonly SessionService _sessions;
    private readonly RepositoryResolver _repos;
    private readonly AuditService _audit;
    private readonly ToolsConfigStore _tools;
    private readonly RepositoryRegistry _registry;
    private readonly Logger _logger;

    private readonly ChromeGateService _chrome;
    private readonly ChromePreflightService _preflight;

    private readonly Services.Autopilot.AutopilotAuditLog _sendAudit;

    public ChatController(CliRunnerService cli, RunSessionService runs, SessionService sessions, RepositoryResolver repos, AuditService audit, ToolsConfigStore tools, RepositoryRegistry registry, Logger logger, ChromeGateService chrome, Services.Autopilot.AutopilotAuditLog sendAudit, ChromePreflightService preflight)
    {
        _cli = cli;
        _runs = runs;
        _sessions = sessions;
        _repos = repos;
        _audit = audit;
        _tools = tools;
        _registry = registry;
        _logger = logger;
        _chrome = chrome;
        _preflight = preflight;
        _sendAudit = sendAudit;
    }

    /// <summary>Request body for POST /api/chat. <c>Lane</c> selects the run lane:
    /// <c>builder</c> (default, full capability) or <c>ask</c> (read-only side
    /// conversation that can run concurrently with the builder — see
    /// plans/repo-ask-chat.md). <c>Browser</c> requests Claude-in-Chrome browser
    /// mode for this turn (openspec claude-in-chrome; builder lane only).</summary>
    /// <summary><c>Echo</c>: the sender is not the chat that shows this conversation (the phone remote, the Android
    /// app's TV tab), so the prompt is also announced on the run's stream as a <c>user</c> event — the same event a loop
    /// or arch send emits — and every attached chat draws the bubble. A composer send leaves it off: it drew its own.</summary>
    public record ChatRequest(string? Message, string? SessionId, string? Model, string? Lane, bool? Browser, string? Provider = null, bool? Echo = null);

    /// <summary>Only two lanes exist; anything unrecognized falls back to the
    /// builder so a stray value can never spawn an unexpected run mode.</summary>
    private static string NormalizeLane(string? lane) => lane == "ask" ? "ask" : "builder";

    /// <summary>
    /// Starts one detached chat turn and attaches this response to it as SSE.
    /// The Run executes on a background task with the Run Session's own token,
    /// so dropping this connection leaves the CLI working; reattach via
    /// GET /api/chat/stream. Only one turn runs at a time per repo -- 409.
    /// </summary>
    [HttpPost("chat")]
    public async Task Chat([FromBody] ChatRequest? request)
    {
        _logger.CountRequest();

        var message = request?.Message;
        if (string.IsNullOrWhiteSpace(message))
        {
            Response.StatusCode = StatusCodes.Status400BadRequest;
            await Response.WriteAsJsonAsync(new { error = "message is required" });
            return;
        }

        var repo = _repos.Current();
        if (repo is null)
        {
            Response.StatusCode = StatusCodes.Status400BadRequest;
            await Response.WriteAsJsonAsync(new { error = "No repository selected or configured." });
            return;
        }

        // Per-(repo, lane) single-flight: a turn already running on THIS repo's
        // lane is rejected, but other repos -- and the repo's OTHER lane (builder
        // vs read-only ask) -- can run concurrently (plans/repo-ask-chat.md).
        var lane = NormalizeLane(request?.Lane);

        // Provider (openspec provider-agnostic-runner): per-turn override, else
        // the repo's persisted choice, else claude. Unknown values read as claude.
        var provider = AgentProviders.Normalize(request?.Provider ?? repo.Provider);
        if (provider != AgentProviders.Claude)
            _logger.Info($"[CHAT] Engine {provider} for \"{repo.Name}\" ({(request?.Provider is null ? "repo setting" : "turn override")})");

        // Browser mode (openspec claude-in-chrome): builder lane only — the ask
        // lane's contract is structurally read-only, and browser tools mutate the
        // world. Claude-only: Codex has no --chrome equivalent. The single-holder
        // gate is claimed BEFORE the run slot so a conflict is a clean 409 with
        // nothing to unwind.
        if (request?.Browser == true && lane == "builder" && provider != AgentProviders.Claude)
        {
            Response.StatusCode = StatusCodes.Status400BadRequest;
            await Response.WriteAsJsonAsync(new { error = "Claude-in-Chrome requires the Claude engine. Switch this repository to Claude for browser tasks.", code = "provider-capability" });
            return;
        }
        // Per agent (openspec chrome-per-agent-mode): only a turn that itself asks for the
        // browser is a browser turn; a turn without the flag never touches the gate, so
        // one agent's browser run cannot block prompts to any other agent.
        var browser = ChromeGateService.IsBrowserTurn(request?.Browser, lane, provider);
        if (browser && !_chrome.TryAcquire(repo.Name, repo.Id, out var holderRepo))
        {
            _logger.Info($"[CHAT] Rejected: browser is held by \"{holderRepo}\" (requested for \"{repo.Name}\").");
            Response.StatusCode = StatusCodes.Status409Conflict;
            await Response.WriteAsJsonAsync(new
            {
                error = $"The browser is in use by another agent ({holderRepo}).",
                code = "browser-busy",
                repo = holderRepo,
            });
            return;
        }

        // One writer in a checkout (openspec repo-agent-subagents): a writer subagent's turn owns the
        // working tree; the parent's builder turn waits for it (the ask lane is read-only and may run).
        if (lane == "builder" && HttpContext.RequestServices.GetService(typeof(Services.Agents.RepoSubagentService)) is Services.Agents.RepoSubagentService subs
            && subs.WriterRunning(repo.Id) is { } writer)
        {
            if (browser) _chrome.Release();
            _logger.Info($"[CHAT] Rejected: goal conversation {writer.Id} is writing in \"{repo.Name}\".");
            Response.StatusCode = StatusCodes.Status409Conflict;
            await Response.WriteAsJsonAsync(new { error = $"Goal conversation \"{writer.Name}\" is running a turn in this checkout — wait for it, or stop it from the Goal conversations lane.", code = "goal-conversation-busy", goalConversation = writer.Id });
            return;
        }

        if (!_runs.TryBeginRun(repo.Id, lane, out var session))
        {
            if (browser) _chrome.Release();
            _logger.Info($"[CHAT] Rejected: a {lane} turn is already running for \"{repo.Name}\".");
            Response.StatusCode = StatusCodes.Status409Conflict;
            await Response.WriteAsJsonAsync(new { error = "Another chat request is already in progress for this project." });
            return;
        }

        // A send from a remote that names no conversation continues the agent's main one, never a new one.
        var echo = request?.Echo == true;
        var sessionId = MainConversationStore.RemoteSendSession(request?.SessionId, echo, lane,
            (HttpContext.RequestServices.GetService(typeof(MainConversationStore)) as MainConversationStore)?.Get(repo.Id),
            sid => { try { return SessionOwnership.BelongsTo(provider, sid, repo.Path); } catch { return false; } });
        if (sessionId != request?.SessionId)
            _logger.Info($"[CHAT] Remote send without a conversation for \"{repo.Name}\": continuing the main conversation {sessionId}.");

        _logger.Info(string.IsNullOrWhiteSpace(sessionId)
            ? "[CHAT] New chat turn (detached)"
            : $"[CHAT] Resume chat turn (session {sessionId}, detached)");

        // The Run itself: background task, Run Session token (NOT RequestAborted).
        session.ResumedFrom = string.IsNullOrWhiteSpace(sessionId) ? null : sessionId;   // the main pointer follows forks of the main thread
        var model = request?.Model;
        // A model from the other engine's family (a Claude id on a codex repo, or the
        // reverse) would make the CLI fail on --model; drop it and let the CLI use its
        // default. The client's picker keeps the two in step; this is the backstop
        // (openspec codex-account-and-models).
        if (!string.IsNullOrWhiteSpace(model) && !AgentProviders.ModelBelongsTo(provider, model))
        {
            _logger.Info($"[CHAT] Model \"{model}\" is not a {provider} model; running {provider} with its default model.");
            model = null;
        }
        var path = repo.Path;
        if (!string.IsNullOrWhiteSpace(model) && model != repo.Model)
            _registry.SetProvider(repo.Id, provider, model);
        var readOnly = lane == "ask"; // the ask lane runs claude in read-only plan mode
        // Per-project permission presets were removed (openspec add-resilient-auth):
        // a user past both gates is fully trusted, bounded only by the OS account. The
        // read-only "ask" lane above remains as a user-selected mode.

        // Action audit (openspec add-action-audit): resolve the actor NOW, on the request
        // thread (HttpContext is gone inside the detached Task.Run), log the prompt, and
        // thread an AuditContext into the run so mutating tool calls are attributed too.
        var auditCtx = new AuditContext { Actor = _audit.ResolveActor(HttpContext), Repo = repo.Name, Lane = lane };
        _audit.LogPrompt(auditCtx.Actor, repo.Name, lane, message);

        // Per-repo MCP tools (openspec add-dock-tools-lane): resolved NOW on the
        // request thread, injected into both lanes. Null (tool disabled, or its
        // server entry missing on disk) leaves the CLI invocation untouched.
        var mcpConfigJson = _tools.BuildMcpConfigJson(repo.Id, _registry.GetAll().Select(r => r.Path));

        _ = Task.Run(async () =>
        {
            try
            {
                // Before a browser turn (openspec chrome-readiness-preflight): repair what the
                // harness can — start Chrome, ask the extension to reconnect — and say up front
                // what only the Operator can fix. The turn runs either way.
                // A send from the remote (seen 2026-12-28: a message sent from the phone ran, but the chat on the big
                // screen never showed it — only the answer): announce the prompt to the attached chats first.
                if (echo) await session.EmitAsync(new { type = "user", text = message });
                if (browser)
                {
                    try
                    {
                        if (_preflight.EnsureReadyForTurn(repo.Name) is { } notice)
                            await session.EmitAsync(new { type = "error", message = notice });
                    }
                    catch (Exception ex) { _logger.Error($"[CHROME] pre-turn readiness failed: {ex.Message}"); }
                }
                await _cli.RunAsync(
                    message,
                    sessionId,
                    workingDirectory: path,
                    model: model,
                    emit: session.EmitAsync,
                    ct: session.Cts.Token,
                    readOnly: readOnly,
                    audit: auditCtx,
                    repoId: repo.Id,
                    repoName: repo.Name,
                    mcpConfigJson: mcpConfigJson,
                    browser: browser,
                    provider: provider);
            }
            catch (Exception ex)
            {
                _logger.Error($"[CHAT] Detached run crashed: {ex.Message}");
            }
            finally
            {
                if (browser) _chrome.Release();
                session.Complete();
            }
        });

        // This response is just the first attachment.
        await AttachAsync(session, after: 0);
    }

    /// <summary>
    /// Reattaches to the repo's Run: replays buffered events with
    /// seq &gt; <paramref name="after"/>, then streams live ones. Also works
    /// after the Run finished (replay only), so a reopened tab can catch up.
    /// </summary>
    [HttpGet("chat/stream")]
    public async Task ChatStream([FromQuery] int after = 0, [FromQuery] string? lane = null)
    {
        _logger.CountRequest();

        var laneName = NormalizeLane(lane);
        var repo = _repos.Current();
        var session = repo is null ? null : _runs.Get(repo.Id, laneName);
        if (session is null)
        {
            Response.StatusCode = StatusCodes.Status404NotFound;
            await Response.WriteAsJsonAsync(new { error = "No run found for this repository." });
            return;
        }

        _logger.Info($"[CHAT] Reattach to {laneName} run in \"{repo!.Name}\" (after seq {after}, status {session.Status})");
        await AttachAsync(session, after);
    }

    /// <summary>
    /// Multiplexed attachment (openspec reduce-connection-appetite): one SSE
    /// connection carrying the events of every requested (repoId, lane) run,
    /// each enveloped with its origin. <c>subs</c> is URL-encoded JSON:
    /// <c>[{"repoId":"…","lane":"builder","after":123}, …]</c> (≤32 entries).
    /// A sub with no session gets <c>ctl:"none"</c> (the 404 analogue); a sub
    /// whose stream completes gets <c>ctl:"end"</c>; the response ends when all
    /// subs have. Repos are addressed explicitly — docks span repos, so this
    /// endpoint ignores the global selection and the X-Repo-Id header.
    /// </summary>
    [HttpGet("chat/stream-multi")]
    public async Task ChatStreamMulti([FromQuery] string? subs)
    {
        _logger.CountRequest();

        List<ChatStreamMultiplexer.Sub>? parsed = null;
        try
        {
            if (!string.IsNullOrWhiteSpace(subs))
                parsed = System.Text.Json.JsonSerializer.Deserialize<List<ChatStreamMultiplexer.Sub>>(
                    subs, new System.Text.Json.JsonSerializerOptions { PropertyNameCaseInsensitive = true });
        }
        catch (System.Text.Json.JsonException) { /* handled below */ }
        if (parsed is null || parsed.Count == 0 || parsed.Count > ChatStreamMultiplexer.MaxSubs
            || parsed.Any(s => string.IsNullOrWhiteSpace(s.RepoId)))
        {
            Response.StatusCode = StatusCodes.Status400BadRequest;
            await Response.WriteAsJsonAsync(new { error = $"subs must be 1..{ChatStreamMultiplexer.MaxSubs} entries of {{repoId, lane, after}}." });
            return;
        }

        var resolved = parsed
            .Select(s =>
            {
                var sub = s with { Lane = NormalizeLane(s.Lane) };
                return (Sub: sub, Session: _runs.Get(sub.RepoId, sub.Lane));
            })
            .ToList();
        _logger.Info($"[CHAT] Multi-attach: {resolved.Count} sub(s), {resolved.Count(r => r.Session?.Status == "running")} running");

        Response.StatusCode = StatusCodes.Status200OK;
        Response.ContentType = "text/event-stream";
        Response.Headers.CacheControl = "no-cache";
        Response.Headers.Connection = "keep-alive";
        try
        {
            await foreach (var json in ChatStreamMultiplexer.Merge(resolved, HttpContext.RequestAborted))
            {
                var bytes = Encoding.UTF8.GetBytes($"data: {json}\n\n");
                await Response.Body.WriteAsync(bytes, HttpContext.RequestAborted);
                await Response.Body.FlushAsync(HttpContext.RequestAborted);
            }
        }
        catch (OperationCanceledException)
        {
            // Client detached (screen lock, sub-set change reopen) — runs continue.
            _logger.Info("[CHAT] Client detached from multi-stream; runs continue.");
        }
    }

    /// <summary>Explicitly stops the repo's running turn (kills the CLI process
    /// tree). The only way a Run dies early -- disconnects no longer stop it.</summary>
    [HttpPost("chat/stop")]
    public IActionResult ChatStop([FromQuery] string? lane = null)
    {
        _logger.CountRequest();

        var laneName = NormalizeLane(lane);
        var repo = _repos.Current();
        var session = repo is null ? null : _runs.Get(repo.Id, laneName);
        if (session is null || session.Status != "running")
            return NotFound(new { error = "No running turn for this repository." });

        _logger.Info($"[CHAT] Stop requested for {laneName} run in \"{repo!.Name}\"");
        session.RequestStop();
        return Ok(new { stopped = true });
    }

    /// <summary>Per-repo run state so the frontend can reconcile tab status on
    /// load/unlock and decide whether to reattach.</summary>
    [HttpGet("runs")]
    public IActionResult Runs()
    {
        _logger.CountRequest();
        return Ok(_runs.Snapshot());
    }

    /// <summary>One SSE attachment to a Run Session. RequestAborted ends only
    /// this attachment; the Run keeps going.</summary>
    private async Task AttachAsync(RunSession session, int after)
    {
        Response.StatusCode = StatusCodes.Status200OK;
        Response.ContentType = "text/event-stream";
        Response.Headers.CacheControl = "no-cache";
        Response.Headers.Connection = "keep-alive";

        try
        {
            await foreach (var json in session.StreamAsync(after, HttpContext.RequestAborted))
            {
                var bytes = Encoding.UTF8.GetBytes($"data: {json}\n\n");
                await Response.Body.WriteAsync(bytes, HttpContext.RequestAborted);
                await Response.Body.FlushAsync(HttpContext.RequestAborted);
            }
        }
        catch (OperationCanceledException)
        {
            // Client detached (screen lock, tab close) -- the Run continues.
            _logger.Info("[CHAT] Client detached from stream; run continues.");
        }
    }

    /// <summary>Lists prior sessions for the selected repository, newest first.</summary>
    [HttpGet("sessions")]
    public IActionResult Sessions()
    {
        _logger.CountRequest();
        var repo = _repos.Current();
        if (repo is null) return BadRequest(new { error = "No repository selected or configured." });

        var sessions = _sessions.ListSessions(repo.Path);
        _logger.Info($"[CHAT] Listed {sessions.Count} session(s) for \"{repo.Name}\"");
        // The main conversation is marked, and a subagent's sessions are named (openspec repo-agent-subagents):
        // the folder holds every conversation run in this checkout; the picker says which is which.
        var main = (HttpContext.RequestServices.GetService(typeof(MainConversationStore)) as MainConversationStore)?.Get(repo.Id);
        var subs = HttpContext.RequestServices.GetService(typeof(Services.Agents.RepoSubagentStore)) as Services.Agents.RepoSubagentStore;
        return Ok(sessions.Select(s => new
        {
            id = s.Id, title = s.Title, turnCount = s.TurnCount, lastModified = s.LastModified, firstPrompt = s.FirstPrompt, provider = s.Provider,
            isMain = s.Id == main,
            subagent = subs?.OwnerOfSession(s.Id) is { } sa ? new { id = sa.Id, name = sa.Name } : null,
        }));
    }

    /// <summary>
    /// Returns the human-visible transcript (user + assistant text, in order) for
    /// one session, so the UI can show a past conversation when it is reopened.
    /// </summary>
    public sealed record MainConversationRequest(string? SessionId);

    /// <summary>The repo agent's MAIN conversation (openspec repo-agent-subagents): read, or set it explicitly
    /// (the picker's "make main"). Every harness path that needs "the agent's conversation" reads this.</summary>
    [HttpGet("main-conversation")]
    public IActionResult MainConversation()
    {
        _logger.CountRequest();
        var repo = _repos.Current();
        if (repo is null) return BadRequest(new { error = "No repository selected or configured." });
        var main = HttpContext.RequestServices.GetService(typeof(MainConversationStore)) as MainConversationStore;
        var e = main?.GetEntry(repo.Id);
        return Ok(new { repoId = repo.Id, sessionId = e?.SessionId, setAt = e?.SetAt, setBy = e?.SetBy });
    }

    [HttpPost("main-conversation")]
    public IActionResult SetMainConversation([FromBody] MainConversationRequest? req)
    {
        _logger.CountRequest();
        var repo = _repos.Current();
        if (repo is null) return BadRequest(new { error = "No repository selected or configured." });
        if (string.IsNullOrWhiteSpace(req?.SessionId)) return BadRequest(new { error = "sessionId is required" });
        if (HttpContext.RequestServices.GetService(typeof(MainConversationStore)) is not MainConversationStore main) return StatusCode(500, new { error = "no main-conversation store" });
        if (!_sessions.ListSessions(repo.Path).Any(s => s.Id == req.SessionId)) return NotFound(new { error = "no such conversation in this repo" });
        if (main.Foreign(req.SessionId)) return Conflict(new { error = "that is a goal conversation; it can never be the repo agent's main one", code = "goal-conversation-session" });
        main.Set(repo.Id, req.SessionId, "operator");
        return Ok(new { repoId = repo.Id, sessionId = req.SessionId });
    }

    [HttpGet("sessions/{id}/messages")]
    public IActionResult SessionMessages(string id)
    {
        _logger.CountRequest();
        var repo = _repos.Current();
        if (repo is null) return BadRequest(new { error = "No repository selected or configured." });

        var messages = _sessions.GetMessages(repo.Path, id);
        _logger.Info($"[CHAT] Loaded {messages.Count} message(s) for session {id}");
        // Restore each non-human user message's actor tag from the send audit
        // (openspec: add-arch-agent) — loop and arch sends stay attributed after a reload.
        return Ok(MessageActors.Annotate(messages, _sendAudit.Recent(5000), repo.Id));
    }

    /// <summary>
    /// The dashboard's per-dock liveness digest in one request (openspec:
    /// reduce-transcript-io, D2): <c>ids</c> is a comma-separated list of
    /// <c>repoId:sessionId</c> pairs; the reply maps each session id to
    /// { activity, lastUserAt, count } computed server-side from the cached
    /// transcript. Replaces N full-transcript fetches every 5 s. Unknown repos
    /// and missing transcripts are simply absent from the reply. GET (not POST)
    /// so read-only guests can use the dashboard.
    /// </summary>
    [HttpGet("sessions/activity")]
    public IActionResult SessionsActivity([FromQuery] string? ids)
    {
        _logger.CountRequest();
        var result = new Dictionary<string, object>(StringComparer.Ordinal);
        if (string.IsNullOrWhiteSpace(ids)) return Ok(result);

        var repos = _registry.GetAll();
        foreach (var pair in ids.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries).Take(64))
        {
            var colon = pair.IndexOf(':');
            if (colon <= 0 || colon == pair.Length - 1) continue;
            var repoId = pair[..colon];
            var sessionId = pair[(colon + 1)..];
            if (result.ContainsKey(sessionId)) continue;
            var repo = repos.FirstOrDefault(r => string.Equals(r.Id, repoId, StringComparison.Ordinal));
            if (repo is null) continue;
            var a = _sessions.GetActivity(repo.Path, sessionId);
            if (a is null) continue;
            result[sessionId] = new { activity = a.Activity, lastUserAt = a.LastUserAt, count = a.Count };
        }
        return Ok(result);
    }

    /// <summary>
    /// Returns the tool-call history (tool_use paired with tool_result, in order)
    /// for one session, reconstructed from the JSONL transcript. Unlike the
    /// message transcript above, this keeps the tool blocks — it's the durable
    /// source for the Tool calls panel after a reload (plans: add-tool-call-history).
    /// </summary>
    [HttpGet("sessions/{id}/tools")]
    public IActionResult SessionTools(string id)
    {
        _logger.CountRequest();
        var repo = _repos.Current();
        if (repo is null) return BadRequest(new { error = "No repository selected or configured." });

        var tools = _sessions.GetToolCalls(repo.Path, id);
        _logger.Info($"[CHAT] Loaded {tools.Count} tool call(s) for session {id}");
        return Ok(tools);
    }

}
