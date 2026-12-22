using System.Text.Json;
using ClaudeWeb.Services.Arch;
using ClaudeWeb.Services.Autopilot;
using ClaudeWeb.Services.Chat;
using ClaudeWeb.Services.Dock;
using ClaudeWeb.Services.Events;
using ClaudeWeb.Services.Logging;
using ClaudeWeb.Services.Repositories;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;

namespace ClaudeWeb.Services.Babysitter;

/// <summary>
/// The harness as the Babysitter's source of facts (openspec babysitter-report). Everything here
/// is a READ: the loop store, the run slot, the saved conversation, and one GET per fleet machine.
/// </summary>
public sealed class HarnessBabysitterSource : IBabysitterSource
{
    public const int TailTurns = 4;
    public const int MaxTurnChars = 600;
    private static readonly JsonSerializerOptions Json = new() { PropertyNameCaseInsensitive = true };

    private readonly ArchAgentService _arch;
    private readonly RepositoryRegistry _repos;
    private readonly DockRegistry _dock;
    private readonly LoopConfigStore _loops;
    private readonly RunSessionService _runs;
    private readonly SessionService _sessions;
    private readonly CollectorService _collector;
    private readonly FleetClient _fleet;

    public HarnessBabysitterSource(ArchAgentService arch, RepositoryRegistry repos, DockRegistry dock, LoopConfigStore loops,
        RunSessionService runs, SessionService sessions, CollectorService collector, FleetClient fleet)
    {
        _arch = arch; _repos = repos; _dock = dock; _loops = loops; _runs = runs; _sessions = sessions; _collector = collector; _fleet = fleet;
    }

    public string SelfLabel => _collector.SelfLabel;

    public IReadOnlyList<AgentFacts> LocalFacts()
    {
        // An agent = a registered repo that holds a dock tab or is in the arch's scope. No git is read.
        var ids = _dock.GetAll().Select(t => t.RepoId).ToHashSet(StringComparer.Ordinal);
        ids.UnionWith(_arch.ManagedRepoIds());
        var list = new List<AgentFacts>();
        foreach (var repo in _repos.GetAll().Where(r => ids.Contains(r.Id) && r.Exists))
        {
            var l = _loops.Get(repo.Id);
            var loop = l is null ? null : new LoopFacts(l.Kind, l.Mode, l.Status, l.Active, l.IterationsDone, l.MaxIterations,
                l.StopReason, l.StopDetail, l.LastSentAt, !string.IsNullOrWhiteSpace(l.PendingPrompt), l.ArmedBy);
            var turns = new List<Turn>();
            string? problem = null;
            long? lastPromptAt = null;
            try
            {
                var live = _arch.LiveSessionOf(repo);
                if (live.Problem is not null) problem = live.Problem;
                else if (live.SessionId is not null)
                {
                    var msgs = _sessions.GetMessages(repo.Path, live.SessionId).Where(m => !m.Synthetic && !string.IsNullOrWhiteSpace(m.Text)).ToList();
                    lastPromptAt = Ms(msgs.LastOrDefault(m => m.Role == "user")?.Timestamp);
                    turns = msgs.Skip(Math.Max(0, msgs.Count - TailTurns)).Select(m => new Turn(
                        m.Role == "user" ? "user" : "agent",
                        m.Text.Length > MaxTurnChars ? "…" + m.Text[^MaxTurnChars..] : m.Text,
                        Ms(m.Timestamp))).ToList();
                }
            }
            catch (Exception ex) { problem = ex.Message; }
            list.Add(new AgentFacts(repo.Id, repo.Name, _runs.IsBusy(repo.Id), loop, turns, problem, lastPromptAt));
        }
        return list;
    }

    private static long? Ms(DateTime? t)
    {
        if (t is null) return null;
        var v = t.Value.Kind == DateTimeKind.Unspecified ? DateTime.SpecifyKind(t.Value, DateTimeKind.Utc) : t.Value;
        return new DateTimeOffset(v.ToUniversalTime()).ToUnixTimeMilliseconds();
    }

    public IReadOnlyList<PeerAnswer> Peers()
    {
        var list = new List<PeerAnswer>();
        foreach (var src in _collector.ListSources().Where(s => s.Kind == "remote" && s.Active))
        {
            var o = _fleet.Babysit(src.Id);
            if (o.Ok && o.Data is not null)
            {
                try
                {
                    var rows = JsonSerializer.Deserialize<List<Row>>(JsonSerializer.Serialize(o.Data), Json) ?? new();
                    list.Add(new PeerAnswer(src.Id, src.Label, "ok", null, rows));
                    continue;
                }
                catch (Exception ex) { list.Add(new PeerAnswer(src.Id, src.Label, "error", "unreadable report: " + ex.Message, Array.Empty<Row>())); continue; }
            }
            if (o.Status == FleetClient.StatusUnreachable) { list.Add(new PeerAnswer(src.Id, src.Label, "dark", o.Detail, Array.Empty<Row>())); continue; }
            if (o.Status == FleetClient.StatusNoPeerApi)
            {
                // A build without a Babysitter: say what its describe shows — who is running — and no more.
                var snap = _fleet.SnapshotNonBlocking(src.Id);
                var rows = snap.Repos.Where(r => r.Exists && (r.Docked == true || r.Managed == true)).Select(r =>
                {
                    var running = r.RunningSince is not null;
                    return new Row(src.Label, src.Id, r.RepoId, r.Name, running ? BabysitterRules.Working : BabysitterRules.Unknown,
                        running ? "a turn is running" : "not running; this machine's harness is too old to say more", null, null, null,
                        new[] { "This machine's harness has no Babysitter yet (upgrade it). Only its describe was read: a turn is " + (running ? "running." : "not running.") },
                        Array.Empty<Turn>());
                }).ToList();
                list.Add(new PeerAnswer(src.Id, src.Label, "old", "its harness has no Babysitter yet — upgrade it for full rows", rows));
                continue;
            }
            list.Add(new PeerAnswer(src.Id, src.Label, "error", o.Detail, Array.Empty<Row>()));
        }
        return list;
    }
}

/// <summary>The Babysitter's clock: a 30 s tick that runs a pass when the interval has elapsed.
/// Yields before its first pass, like every hosted service here (openspec verifier-startup-yield).</summary>
public sealed class BabysitterScheduler : BackgroundService
{
    public static readonly TimeSpan Tick = TimeSpan.FromSeconds(30);
    private readonly BabysitterService _svc;
    private readonly Logger _logger;

    public BabysitterScheduler(BabysitterService svc, Logger logger) { _svc = svc; _logger = logger; }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        await Task.Yield();
        try { await Task.Delay(TimeSpan.FromSeconds(20), stoppingToken); } catch (OperationCanceledException) { return; }
        _logger.Info($"[BABYSITTER] running (every {_svc.Current.EveryMinutes} min, {(_svc.Current.Enabled ? "on" : "off")}; reads only — nothing is sent to any agent)");
        while (!stoppingToken.IsCancellationRequested)
        {
            try { if (_svc.Due()) await Task.Run(() => _svc.RunPass("timer"), stoppingToken); }
            catch (OperationCanceledException) { return; }
            catch (Exception ex) { _logger.Error($"[BABYSITTER] pass failed: {ex.Message}"); }
            try { await Task.Delay(Tick, stoppingToken); } catch (OperationCanceledException) { return; }
        }
    }
}

public static class BabysitterModuleExtensions
{
    /// <summary>The whole add-on. Remove this one registration (and the folder, the controller,
    /// the tab) and the harness is as it was.</summary>
    public static IServiceCollection AddBabysitterModule(this IServiceCollection services)
    {
        services.AddSingleton<IBabysitterSource, HarnessBabysitterSource>();
        services.AddSingleton(sp =>
        {
            var svc = new BabysitterService(sp.GetRequiredService<IBabysitterSource>(), sp.GetRequiredService<Logger>(), AppPaths.DataDir);
            // The arch's read-only view (read_babysitter). The Babysitter never calls the arch.
            sp.GetRequiredService<ArchAgentService>().BabysitterReader = svc.ArchView;
            return svc;
        });
        services.AddSingleton<BabysitterHistory>(); // when each agent was working, from the existing run ledger (openspec babysitter-history)
        services.AddHostedService<BabysitterScheduler>();
        return services;
    }
}
