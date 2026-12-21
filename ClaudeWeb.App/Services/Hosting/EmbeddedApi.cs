using ClaudeWeb.Models;
using Microsoft.AspNetCore.Http;
using ClaudeWeb.Services.Accounts;
using ClaudeWeb.Services.AgenticAudit;
using ClaudeWeb.Services.Analytics;
using ClaudeWeb.Services.ArchPlan;
using ClaudeWeb.Services.Autopilot;
using ClaudeWeb.Services.Auth;
using ClaudeWeb.Services.Chat;
using ClaudeWeb.Services.Deploy;
using ClaudeWeb.Services.Dock;
using ClaudeWeb.Services.Events;
using ClaudeWeb.Services.Expose;
using ClaudeWeb.Services.Files;
using ClaudeWeb.Services.FleetProxy;
using ClaudeWeb.Services.Git;
using ClaudeWeb.Services.IpFilter;
using ClaudeWeb.Services.Logging;
using ClaudeWeb.Services.LoopEvals;
using ClaudeWeb.Services.LoopEval;
using ClaudeWeb.Services.Monitoring;
using ClaudeWeb.Services.Notes;
using ClaudeWeb.Services.Pins;
using ClaudeWeb.Services.Prompts;
using ClaudeWeb.Services.PromptPlans;
using ClaudeWeb.Services.PromptNotes;
using ClaudeWeb.Services.Repositories;
using ClaudeWeb.Services.Screen;
using ClaudeWeb.Services.OpenspecCockpit;
using ClaudeWeb.Services.Settings;
using ClaudeWeb.Services.StatusMonitor;
using ClaudeWeb.Services.StructuredAsk;
using ClaudeWeb.Services.TaskGraph;
using ClaudeWeb.Services.Terminal;
using ClaudeWeb.Services.Tools;
using ClaudeWeb.Services.Arch;
using ClaudeWeb.Services.Recurring;
using ClaudeWeb.Services.Tasks;
using ClaudeWeb.Services.Ideas;
using ClaudeWeb.Services.Visualizations;
using ClaudeWeb.Services.Agents;
using ClaudeWeb.Services.Remote;
using ClaudeWeb.Services.HubFs;
using ClaudeWeb.Services.Traffic;
using ClaudeWeb.Services.Understanding;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.StaticFiles;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.FileProviders;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using ClaudeWeb.Services.Babysitter;
using ClaudeWeb.Services.Policeman;

namespace ClaudeWeb.Services.Hosting;

/// <summary>
/// Hosts the embedded Kestrel web server on a background thread so the
/// WinForms message loop stays responsive. Wires up:
///   - CORS allow-all (needed for the Vite dev-server proxy)
///   - shared singletons (Logger, AppConfig) in DI
///   - attribute-routed controllers via AddControllers() (auto-discovery)
///   - the shared-password auth middleware
///   - static file serving from client/dist with SPA fallback to index.html
///
/// MODULE REGISTRATION CONVENTION
/// ------------------------------
/// New modules (M1/M2/M3/...) must NOT edit this file. Instead each module
/// ships a static extension class in its own file, e.g.
///   public static class ChatModuleExtensions
///   { public static IServiceCollection AddChatModule(this IServiceCollection s) {...} }
/// and the orchestrator un-comments the matching line in the marked region
/// below between build phases. Controllers register themselves automatically
/// through AddControllers(), so a new controller needs zero changes here.
/// See claude-web/plans/INTEGRATION.md.
/// </summary>
public class EmbeddedApi
{
    private readonly AppConfig _config;
    private readonly Logger _logger;
    private readonly CallLog _callLog;
    private readonly RepositoryRegistry _repositories;
    private readonly IpAllowlistService _ipAllowlist;
    private readonly Autopilot.AutopilotGate _autopilotGate;
    private readonly Auth.DeviceTokenService _deviceTokens;
    private readonly Audit.AuditService _audit;
    private readonly Auth.AuthService _auth;
    private WebApplication? _app;

    public bool IsRunning { get; private set; }
    public int Port => _config.Port;

    public EmbeddedApi(AppConfig config, Logger logger, CallLog callLog, RepositoryRegistry repositories, IpAllowlistService ipAllowlist, Autopilot.AutopilotGate autopilotGate, Auth.DeviceTokenService deviceTokens, Audit.AuditService audit, Auth.AuthService auth)
    {
        _config = config;
        _logger = logger;
        _callLog = callLog;
        _repositories = repositories;
        _ipAllowlist = ipAllowlist;
        _autopilotGate = autopilotGate;
        _deviceTokens = deviceTokens;
        _audit = audit;
        _auth = auth;
    }

    public void Start()
    {
        var thread = new Thread(RunApi) { IsBackground = true };
        thread.Start();
    }

    private void RunApi()
    {
        try
        {
            var distPath = ResolveDistPath();

            // Point the web root at the built React app so static file serving
            // and the SPA fallback (index.html) share one provider. Must be set
            // via WebApplicationOptions -- changing it after CreateBuilder is unsupported.
            var options = new WebApplicationOptions();
            if (distPath != null)
                options = new WebApplicationOptions { WebRootPath = distPath };

            var builder = WebApplication.CreateBuilder(options);
            builder.WebHost.UseUrls($"http://0.0.0.0:{_config.Port}");

            // Which peers may speak for clients via X-Forwarded-For
            // (plans/auth-ip-filter.md §1). Must happen before any request.
            ClientIp.Configure(_config);
            // Which resolved client IPs skip the guest list (openspec lan-bypass-ip-gate).
            LanBypass.Configure(_config, _logger);
            builder.Logging.ClearProviders();

            // Shared singletons -- every module can inject these.
            builder.Services.AddSingleton(_config);
            builder.Services.AddSingleton(_logger);
            builder.Services.AddSingleton(_callLog);
            // Pre-built so the WinForms UI and the API share one instance.
            builder.Services.AddSingleton(_repositories);
            builder.Services.AddSingleton(_ipAllowlist);
            // Pre-built so the WinForms "Trusted devices" GUI and the API share one
            // instance (openspec add-resilient-auth).
            builder.Services.AddSingleton(_deviceTokens);
            // Pre-built so the WinForms "Activity" tab (reader) and the API (writer) share
            // one instance (openspec add-action-audit).
            builder.Services.AddSingleton(_audit);
            // Pre-built so the WinForms host (the ONLY surface that can flip it) and
            // the API share one instance (plans/loop-autopilot-safety.md).
            builder.Services.AddSingleton(_autopilotGate);
            // Harness-provided Understanding app (plans/multiple-local-apps.md Slice 2).
            builder.Services.AddSingleton<Understanding.UnderstandingApp>();
            // Harness-provided Goal app, the Understanding app's twin (openspec goal-app).
            builder.Services.AddSingleton<Understanding.GoalApp>();
            // Harness-provided Agentic Engineering Lab app (plans/agentic-lab.md).
            builder.Services.AddSingleton<Understanding.LabApp>();

            // Controllers auto-discovered here -- new controllers need NO changes.
            builder.Services.AddControllers();

            // HttpClient for the Local-tab reverse proxy (plans/local-app-proxy.md).
            builder.Services.AddHttpClient("localview", c => c.Timeout = TimeSpan.FromSeconds(100));
            // Short-timeout client for the Exposure check probes (plans/product-onboarding.md).
            builder.Services.AddHttpClient("expose", c => c.Timeout = TimeSpan.FromSeconds(4));

            // CORS allow-all for the React dev-server proxy.
            builder.Services.AddCors(options =>
                options.AddDefaultPolicy(p => p
                    .AllowAnyOrigin()
                    .AllowAnyHeader()
                    .AllowAnyMethod()));

            // === MODULE SERVICE REGISTRATION (orchestrator wires these between phases) ===
            builder.Services.AddIpFilterModule(); // IP allowlist (plans/auth-ip-filter.md)
            builder.Services.AddAuthModule(_auth);   // session login (plans/auth-login.md); pre-built so the desktop can set the access code
            builder.Services.AddRepositoryModule(); // multi-repo (resolver + HttpContext)
            builder.Services.AddChatModule();   // M1
            builder.Services.AddFileModule();   // M2
            builder.Services.AddGitModule();    // M3
            builder.Services.AddDockModule();   // dock sync (plans/dock-sync.md)
            builder.Services.AddScreenModule(); // screen tab (plans/screen-tab.md)
            builder.Services.AddTerminalModule(); // terminal tab (plans/terminal-tab.md)
            builder.Services.AddSettingsModule(); // UI settings (plans/settings-tab.md)
            builder.Services.AddNotesModule();  // per-project ideas (plans/ideas-tab.md)
            builder.Services.AddArchPlanModule(); // architectural-plan doc (plans/ideas-arch-plan.md)
            builder.Services.AddPinsModule();   // per-project Files pins (plans/plan-files-merge.md)
            builder.Services.AddPromptsModule(); // user-defined composer prompts (plans/custom-prompts.md)
            builder.Services.AddPromptPlansModule(); // user-defined prompt plans (plans/prompt-plans.md)
            builder.Services.AddPromptNotesModule(); // user-defined prompt notes — ⚙ pop-up Notes tab (openspec add-prompt-notes-tab)
            builder.Services.AddDeployModule(); // deployments tab (plans/deployments-tab.md)
            builder.Services.AddExposeModule(); // exposure check (plans/product-onboarding.md)
            builder.Services.AddAnalyticsModule(); // scoreboard (plans/scoreboard-analytics.md)
            builder.Services.AddAccountsModule(); // dashboard account chips: gh + claude identity (openspec add-account-status)
            builder.Services.AddAutopilotModule(); // loop-autopilot discovery (plans/loop-autopilot.md)
            builder.Services.AddTaskGraphModule(); // task dependency graph (plans/task-dependency-graph.md)
            builder.Services.AddStructuredAskModule(); // discover local apps (openspec discover-local-apps)
            builder.Services.AddUnderstandingModule(); // ask for understanding — fork → build Understanding app (openspec add-ask-for-understanding)
            builder.Services.AddEventsModule(); // per-repo agent-dock Event Console log (openspec agent-dock-event-console)
            builder.Services.AddAgenticAuditModule(); // durable agentic-call audit trail (openspec add-agent-audit-trail)
            builder.Services.AddOpenspecCockpitModule(); // harness OpenSpec Cockpit (openspec openspec-cockpit-in-harness)
            builder.Services.AddStatusMonitorModule(); // third-monitor wallboard board endpoint (openspec status-monitor-dashboard)
            builder.Services.AddTrafficModule(); // HTTP throughput counters (openspec traffic-monitor)
            builder.Services.AddLoopEvalsModule(); // golden-example curation + bundle export (openspec loop-evals)
            builder.Services.AddLoopEvalModule(); // Tests-tab E2E eval runner (openspec add-loop-eval-ui-runner)
            builder.Services.AddToolsModule(); // per-repo MCP tool registry — dock Tools lane (openspec add-dock-tools-lane)
            builder.Services.AddArchModule(); // the arch agent: middle management over repo agents (openspec add-arch-agent)
            builder.Services.AddRecurringModule(); // recurring tasks: scheduled goal loops per repo agent, with a run history (openspec recurring-tasks)
            builder.Services.AddPolicemanModule(); // the board policeman: one code loop with one model question per card (openspec one-policeman-conversation)
            builder.Services.AddBabysitterModule(); // the Babysitter: a read-only sweep reporting which repo agents are asleep and why (openspec babysitter-report)
            builder.Services.AddTasksModule(); // the Tasks agent: MCP tools over the ideas board + task graph (openspec tasks-agent)
            builder.Services.AddElaborateIdeasModule(); // elaborate ideas: a document + whiteboard per idea, Management "Elaborate ideas" tab (openspec elaborate-ideas)
            builder.Services.AddVisualizationsModule(); // visualizations: arch-authored pages with live repo-agent buttons, Management "Visualizations" tab (openspec visualizations-tab)
            builder.Services.AddHubFsModule(); // the hub file system: one sandboxed store per harness (openspec hub-file-system)
            builder.Services.AddAgentsModule(); // the repo-agent tool server: my_effort / report_leg for every repo agent's turn (openspec cross-repo-effort-legs)
            builder.Services.AddRemoteModule(); // sofa mode: the phone remote's command channel, the big screens' heartbeats, the pairing PIN (openspec sofa-mode)
            builder.Services.AddFleetProxyModule(); // proxy computer / proxies-through roles + the one-way forwarding door, outermost (openspec fleet-proxy)
            // === END MODULE SERVICE REGISTRATION ===

            // Response compression (openspec board-load-live): nothing this server sent was
            // compressed — the Management App's 1.5 MB script, the 295 KB board polled every
            // 5 s, the Dashboard's 2.2 MB script. JSON, JS, CSS and HTML compress 5–10x.
            // text/event-stream is deliberately NOT in the list: the SSE streams must flush
            // per event. Fastest level: the cost is a few ms per response.
            builder.Services.AddResponseCompression(o =>
            {
                o.EnableForHttps = true;
                o.Providers.Add<Microsoft.AspNetCore.ResponseCompression.BrotliCompressionProvider>();
                o.Providers.Add<Microsoft.AspNetCore.ResponseCompression.GzipCompressionProvider>();
                o.MimeTypes = CompressedMimeTypes;
            });
            builder.Services.Configure<Microsoft.AspNetCore.ResponseCompression.BrotliCompressionProviderOptions>(o => o.Level = System.IO.Compression.CompressionLevel.Fastest);
            builder.Services.Configure<Microsoft.AspNetCore.ResponseCompression.GzipCompressionProviderOptions>(o => o.Level = System.IO.Compression.CompressionLevel.Fastest);

            _app = builder.Build();

            // Traffic counters wrap EVERYTHING — outermost so the numbers are
            // true wire volume: static files, the localview proxy legs, even
            // IP-filter rejections (openspec traffic-monitor). Measures only;
            // never blocks.
            _app.UseMiddleware<TrafficMiddleware>();

            // IP allowlist gate — the OUTERMOST check, before even static
            // files: an unapproved IP never receives the SPA shell or the
            // login screen, only a standalone rejection page. Admission = guest
            // entry, configured LAN range, or device cookie (plans/auth-ip-filter.md,
            // openspec lan-bypass-ip-gate); the hub token path is the one exemption.
            _app.UseMiddleware<IpFilterMiddleware>();

            // Before anything that writes a body (static files, the proxy legs, controllers).
            _app.UseResponseCompression();

            // Pipeline order matters. Static files MUST run before routing:
            // StaticFileMiddleware skips serving once an endpoint is selected,
            // and WebApplication auto-inserts UseRouting at the start of the
            // pipeline unless we call it explicitly. Without this, the catch-all
            // SPA fallback endpoint is matched for /assets/*.js BEFORE static
            // files run, so assets were served as index.html (text/html) and
            // module scripts broke in the browser. Serving static files first
            // (and before auth -- assets need no password) fixes it. Both the
            // static middleware and the fallback share ONE explicit
            // PhysicalFileProvider rooted at client/dist to avoid any web-root
            // ambiguity.
            IFileProvider? distProvider = distPath != null ? new PhysicalFileProvider(distPath) : null;
            ConfigureStaticFiles(_app, distPath, distProvider);

            // Prevent caching of index.html so redeployments are picked up
            // immediately by browsers and the ARR proxy.
            _app.Use(async (context, next) =>
            {
                context.Response.OnStarting(() =>
                {
                    var path = context.Request.Path.Value ?? "";
                    if (context.Response.ContentType?.Contains("text/html") == true
                        && !path.StartsWith("/api/"))
                    {
                        context.Response.Headers.CacheControl = "no-store, no-cache, must-revalidate";
                    }
                    return Task.CompletedTask;
                });
                await next();
            });

            _app.UseRouting();

            _app.UseCors();

            // Auth gate for /api/* — session cookie or X-Auth-Password header
            // (plans/auth-login.md). Health + static assets already served
            // above, so they never reach this. Deps resolve from DI.
            _app.UseMiddleware<PasswordAuthMiddleware>();

            _app.MapControllers();

            // SPA fallback: any non-API, non-file route serves the React shell
            // from the same provider as the static files. Excludes /api/* so
            // unknown API routes return a real 404 instead of HTML.
            if (distProvider != null)
            {
                // The shell is templated per request (board task c97579f3): the tab
                // title is this machine's LAN IP, stamped server-side so it is right on
                // first paint. Same no-store policy as the static shell.
                var dist = distProvider;
                _app.MapFallback("{*path:regex(^(?!api/).*$)}", async ctx =>
                {
                    if (!await SpaShell.TryWriteAsync(ctx, dist)) ctx.Response.StatusCode = StatusCodes.Status404NotFound;
                });
            }

            IsRunning = true;
            _logger.Info($"[SERVER] Kestrel running on http://0.0.0.0:{_config.Port}");
            _logger.Info($"[SERVER] Health: GET /api/health (no auth)  |  /api/* requires password");

            _app.Run();
        }
        catch (Exception ex)
        {
            IsRunning = false;
            _logger.Error($"[SERVER] Failed to start: {ex.Message}");
        }
    }

    /// <summary>
    /// Serves the built React app from client/dist when present. The folder
    /// won't exist until the frontend is built; we degrade gracefully so the
    /// API still runs (the SPA fallback simply won't find index.html).
    /// </summary>
    private void ConfigureStaticFiles(WebApplication app, string? distPath, IFileProvider? distProvider)
    {
        if (distProvider == null)
        {
            _logger.Info("[SERVER] client/dist not found -- serving API only (build the frontend to enable the app shell)");
            return;
        }

        // "/" and "/index.html" are the shell too: template them (tab title = this
        // machine's LAN IP, board task c97579f3) before the static middleware would
        // serve the raw file.
        var dist = distProvider;
        app.Use(async (ctx, next) =>
        {
            var p = ctx.Request.Path.Value ?? "";
            if (HttpMethods.IsGet(ctx.Request.Method) && (p == "/" || p.Equals("/index.html", StringComparison.OrdinalIgnoreCase)))
            {
                if (await SpaShell.TryWriteAsync(ctx, dist)) return;
            }
            await next();
        });
        // Explicit provider so static files resolve from client/dist regardless
        // of the host's implicit web root.
        app.UseDefaultFiles(new DefaultFilesOptions { FileProvider = distProvider });
        app.UseStaticFiles(new StaticFileOptions { FileProvider = distProvider, OnPrepareResponse = SetSpaCacheHeaders });
        _logger.Info($"[SERVER] Serving static files from {distPath}");
    }

    /// <summary>
    /// Cache policy that kills stale-SPA-shell bugs (an open tab/proxy keeping the
    /// OLD index.html, which pins OLD hashed asset names → "the deploy didn't ship").
    /// index.html and version.json are served <c>no-store</c> so every reload
    /// revalidates and picks up the new asset hashes; the content-hashed
    /// <c>/assets/*</c> files are immutable (the hash changes when content does), so
    /// they cache for a year. Other files (icons, manifest) keep the default.
    /// </summary>
    /// <summary>What is compressed on the wire. No <c>text/event-stream</c> (SSE flushes per
    /// event) and no <c>text/plain</c> (a proxied product may stream it).</summary>
    internal static readonly string[] CompressedMimeTypes =
    {
        "application/json", "application/javascript", "text/javascript", "text/css", "text/html",
        "image/svg+xml", "application/manifest+json", "application/xml", "text/xml",
    };

    internal static void SetSpaCacheHeaders(StaticFileResponseContext ctx)
    {
        var name = ctx.File.Name;
        var path = ctx.Context.Request.Path.Value ?? string.Empty;
        if (string.Equals(name, "index.html", StringComparison.OrdinalIgnoreCase) ||
            string.Equals(name, "version.json", StringComparison.OrdinalIgnoreCase))
        {
            ctx.Context.Response.Headers["Cache-Control"] = "no-store, no-cache, must-revalidate";
            ctx.Context.Response.Headers["Pragma"] = "no-cache";
            ctx.Context.Response.Headers["Expires"] = "0";
        }
        else if (path.StartsWith("/assets/", StringComparison.OrdinalIgnoreCase))
        {
            ctx.Context.Response.Headers["Cache-Control"] = "public, max-age=31536000, immutable";
        }
    }

    /// <summary>
    /// Finds client/dist relative to either the build output or the repo
    /// source tree, so it works whether run from bin/ or via `dotnet run`.
    /// </summary>
    private static string? ResolveDistPath()
    {
        var candidates = new[]
        {
            Path.Combine(AppContext.BaseDirectory, "client", "dist"),
            Path.GetFullPath(Path.Combine(AppContext.BaseDirectory, "..", "..", "..", "..", "client", "dist")),
        };
        return candidates.FirstOrDefault(Directory.Exists);
    }

    public void Stop()
    {
        try { _app?.StopAsync().Wait(TimeSpan.FromSeconds(3)); } catch { }
        IsRunning = false;
    }
}
