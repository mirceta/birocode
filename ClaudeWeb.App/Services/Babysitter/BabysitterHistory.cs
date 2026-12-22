using System.Text.Json;
using System.Text.Json.Serialization;
using ClaudeWeb.Services.Analytics;
using ClaudeWeb.Services.Arch;
using ClaudeWeb.Services.Chat;
using ClaudeWeb.Services.Dock;
using ClaudeWeb.Services.Events;
using ClaudeWeb.Services.Repositories;

namespace ClaudeWeb.Services.Babysitter;

/// <summary>One agent's working spans inside a window: [start, end] pairs in unix ms, oldest first.</summary>
public sealed record HistoryRow(
    [property: JsonPropertyName("sourceId")] string SourceId,
    [property: JsonPropertyName("repoId")] string RepoId,
    [property: JsonPropertyName("spans")] IReadOnlyList<long[]> Spans,
    [property: JsonPropertyName("workedMs")] long WorkedMs);

/// <summary>What one machine answered for the history: ok · old (a build without it) · dark · error.</summary>
public sealed record HistoryMachine(
    [property: JsonPropertyName("sourceId")] string SourceId,
    [property: JsonPropertyName("label")] string Label,
    [property: JsonPropertyName("status")] string Status,
    [property: JsonPropertyName("detail")] string? Detail);

public sealed record HistoryReport(
    [property: JsonPropertyName("from")] long From,
    [property: JsonPropertyName("to")] long To,
    [property: JsonPropertyName("rows")] IReadOnlyList<HistoryRow> Rows,
    [property: JsonPropertyName("machines")] IReadOnlyList<HistoryMachine> Machines);

/// <summary>
/// The Babysitter's history view (openspec babysitter-history): WHEN each repo agent was running a
/// turn, read from the ledger the harness already keeps (<see cref="ActivityLog"/>: one start and
/// one finish line per run). Nothing new is recorded and nothing is sent to an agent. Each harness
/// answers for its own agents; the hub adds one read per fleet machine.
/// </summary>
public sealed class BabysitterHistory
{
    public const long MaxWindowMs = 31L * 24 * 3600_000;
    public const long DefaultWindowMs = 24L * 3600_000;
    private static readonly JsonSerializerOptions Json = new() { PropertyNameCaseInsensitive = true };

    private readonly ActivityLog _log;
    private readonly RepositoryRegistry _repos;
    private readonly DockRegistry _dock;
    private readonly ArchAgentService _arch;
    private readonly RunSessionService _runs;
    private readonly CollectorService _collector;
    private readonly FleetClient _fleet;

    public BabysitterHistory(ActivityLog log, RepositoryRegistry repos, DockRegistry dock, ArchAgentService arch,
        RunSessionService runs, CollectorService collector, FleetClient fleet)
    {
        _log = log; _repos = repos; _dock = dock; _arch = arch; _runs = runs; _collector = collector; _fleet = fleet;
    }

    /// <summary>Pure: a sane window from whatever the caller sent (default the last 24 h, at most 31 days, never the future).</summary>
    public static (long From, long To) Window(long? from, long? to, long now)
    {
        var t = to is > 0 ? Math.Min(to.Value, now) : now;
        var f = from is > 0 ? from.Value : t - DefaultWindowMs;
        if (f >= t) f = t - DefaultWindowMs;
        if (t - f > MaxWindowMs) f = t - MaxWindowMs;
        return (f, t);
    }

    /// <summary>The ledger's agent key for a path: case-insensitive, no trailing separator.</summary>
    public static string PathKey(string? path) => (path ?? "").Trim().TrimEnd('\\', '/').Replace('/', '\\').ToLowerInvariant();

    /// <summary>
    /// Pure: per agent path, the runs that touch [from, to], clipped to it. A start with no finish
    /// counts up to <paramref name="now"/> only when that agent is running right now
    /// (<paramref name="busy"/>); otherwise the run was cut (a restart) and its length is unknown,
    /// so it is left out rather than guessed. A second start before a finish replaces the first.
    /// </summary>
    public static Dictionary<string, List<long[]>> Spans(IEnumerable<ActivityLog.Event> events, long from, long to, long now, Func<string, bool> busy)
    {
        var open = new Dictionary<string, long>();
        var spans = new Dictionary<string, List<long[]>>();
        void Add(string key, long start, long end)
        {
            if (end < from || start > to || end <= start) return;
            if (!spans.TryGetValue(key, out var list)) spans[key] = list = new List<long[]>();
            list.Add(new[] { Math.Max(start, from), Math.Min(end, to) });
        }
        foreach (var e in events)
        {
            var key = PathKey(e.Agent);
            if (key.Length == 0) continue;
            if (e.EventType == "start") open[key] = e.Ts;
            else if (e.EventType == "finish" && open.Remove(key, out var start)) Add(key, start, Math.Max(start, e.Ts));
        }
        foreach (var (key, start) in open)
            if (busy(key)) Add(key, start, now);
        return spans;
    }

    /// <summary>This harness's own agents (a dock tab, or in the arch's scope) with their spans in the window.</summary>
    public IReadOnlyList<HistoryRow> Local(long from, long to)
    {
        var now = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
        var ids = _dock.GetAll().Select(t => t.RepoId).ToHashSet(StringComparer.Ordinal);
        ids.UnionWith(_arch.ManagedRepoIds());
        var agents = _repos.GetAll().Where(r => ids.Contains(r.Id) && r.Exists).ToList();
        var busyPaths = agents.Where(r => _runs.IsBusy(r.Id)).Select(r => PathKey(r.Path)).ToHashSet(StringComparer.Ordinal);
        var spans = Spans(_log.Read(), from, to, now, busyPaths.Contains);
        return agents.Select(r =>
        {
            var list = spans.TryGetValue(PathKey(r.Path), out var s) ? s : new List<long[]>();
            return new HistoryRow(BabysitterService.SelfId, r.Id, list, list.Sum(x => x[1] - x[0]));
        }).ToList();
    }

    /// <summary>The hub's view: its own agents plus one read per fleet machine, in parallel.</summary>
    public HistoryReport Fleet(long from, long to)
    {
        var rows = new List<HistoryRow>(Local(from, to));
        var machines = new List<HistoryMachine> { new(BabysitterService.SelfId, _collector.SelfLabel, "ok", null) };
        var remotes = _collector.ListSources().Where(s => s.Kind == "remote" && s.Active).ToList();
        var answers = new (HistoryMachine Machine, List<HistoryRow> Rows)[remotes.Count];
        Parallel.For(0, remotes.Count, i =>
        {
            var src = remotes[i];
            var got = new List<HistoryRow>();
            HistoryMachine m;
            try
            {
                var o = _fleet.BabysitHistory(src.Id, from, to);
                if (o.Ok && o.Data is not null)
                {
                    got = (JsonSerializer.Deserialize<List<HistoryRow>>(JsonSerializer.Serialize(o.Data), Json) ?? new())
                        .Select(r => r with { SourceId = src.Id }).ToList();
                    m = new HistoryMachine(src.Id, src.Label, "ok", null);
                }
                else m = new HistoryMachine(src.Id, src.Label,
                    o.Status == FleetClient.StatusUnreachable ? "dark" : o.Status == FleetClient.StatusNoPeerApi ? "old" : "error", o.Detail);
            }
            catch (Exception ex) { m = new HistoryMachine(src.Id, src.Label, "error", ex.Message); }
            answers[i] = (m, got);
        });
        foreach (var a in answers) { machines.Add(a.Machine); rows.AddRange(a.Rows); }
        return new HistoryReport(from, to, rows, machines);
    }
}
