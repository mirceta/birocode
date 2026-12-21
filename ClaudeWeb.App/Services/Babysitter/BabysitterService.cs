using System.Text.Json;
using System.Text.Json.Serialization;
using ClaudeWeb.Services.Logging;

namespace ClaudeWeb.Services.Babysitter;

/// <summary>Where the sweep gets its facts (the harness in production, a fake in tests).</summary>
public interface IBabysitterSource
{
    /// <summary>How this harness names itself to the fleet.</summary>
    string SelfLabel { get; }
    /// <summary>The facts of every repo agent on THIS harness. Reads only.</summary>
    IReadOnlyList<AgentFacts> LocalFacts();
    /// <summary>One answer per fleet machine: its own Babysitter rows, or why there are none.</summary>
    IReadOnlyList<PeerAnswer> Peers();
}

/// <summary><see cref="Status"/>: ok (rows are the peer's own verdicts) · old (a build without a
/// Babysitter; rows are what its describe shows) · dark (did not answer) · error.</summary>
public sealed record PeerAnswer(string SourceId, string Label, string Status, string? Detail, IReadOnlyList<Row> Rows);

/// <summary>
/// The Babysitter (openspec babysitter-report): a polling sweep that reads every repo agent and
/// writes one report — who is working, who is asleep, why, since when. It is an ADD-ON: it sends
/// nothing to any agent, changes no loop, wakes nobody and makes no model call. Each harness
/// judges its own agents (<see cref="LocalRows"/>, also served to a hub over the peer route); a
/// pass adds one read per fleet machine. Settings and the last report persist in
/// <c>babysitter.json</c> in the data dir.
/// </summary>
public sealed class BabysitterService
{
    public const int DefaultEveryMinutes = 5;

    public sealed record Settings(
        [property: JsonPropertyName("enabled")] bool Enabled = true,
        [property: JsonPropertyName("everyMinutes")] int EveryMinutes = DefaultEveryMinutes);

    public sealed record MachineLine(
        [property: JsonPropertyName("sourceId")] string SourceId,
        [property: JsonPropertyName("label")] string Label,
        [property: JsonPropertyName("status")] string Status,
        [property: JsonPropertyName("detail")] string? Detail,
        [property: JsonPropertyName("agents")] int Agents);

    public sealed record Report(
        [property: JsonPropertyName("at")] long At,
        [property: JsonPropertyName("trigger")] string Trigger,
        [property: JsonPropertyName("tookMs")] long TookMs,
        [property: JsonPropertyName("rows")] IReadOnlyList<Row> Rows,
        [property: JsonPropertyName("machines")] IReadOnlyList<MachineLine> Machines);

    private sealed class Persisted
    {
        public Settings Settings { get; set; } = new();
        public Report? Report { get; set; }
        /// <summary>agent key → the state it was first seen in and when (the "asleep since" fallback).</summary>
        public Dictionary<string, Seen> Seen { get; set; } = new();
        public int Passes { get; set; }
    }
    public sealed record Seen(string State, long Since);

    private static readonly JsonSerializerOptions Json = new() { PropertyNameCaseInsensitive = true, WriteIndented = true };

    private readonly IBabysitterSource _source;
    private readonly Logger _logger;
    private readonly string _path;
    private readonly Func<long> _now;
    private readonly object _gate = new();
    private readonly object _passGate = new();
    private Persisted _state;

    public const string SelfId = "self";

    public BabysitterService(IBabysitterSource source, Logger logger, string dataDir, Func<long>? now = null)
    {
        _source = source;
        _logger = logger;
        _path = Path.Combine(dataDir, "babysitter.json");
        _now = now ?? (() => DateTimeOffset.UtcNow.ToUnixTimeMilliseconds());
        _state = Load();
    }

    public Settings Current { get { lock (_gate) return _state.Settings; } }
    public Report? LastReport { get { lock (_gate) return _state.Report; } }
    public int Passes { get { lock (_gate) return _state.Passes; } }
    public string SelfLabel => _source.SelfLabel;

    public Settings Update(bool? enabled, int? everyMinutes)
    {
        lock (_gate)
        {
            var s = _state.Settings;
            _state.Settings = new Settings(enabled ?? s.Enabled, Math.Clamp(everyMinutes ?? s.EveryMinutes, 1, 60));
            Save();
            return _state.Settings;
        }
    }

    /// <summary>Whether the timer should run a pass now.</summary>
    public bool Due()
    {
        lock (_gate)
        {
            if (!_state.Settings.Enabled) return false;
            var last = _state.Report?.At ?? 0;
            return _now() - last >= _state.Settings.EveryMinutes * 60_000L;
        }
    }

    /// <summary>This harness's own agents, judged now. What a hub reads over the peer route.</summary>
    public IReadOnlyList<Row> LocalRows()
    {
        var now = _now();
        var label = _source.SelfLabel;
        var rows = new List<Row>();
        foreach (var f in _source.LocalFacts())
        {
            var v = BabysitterRules.Judge(f, now);
            rows.Add(new Row(label, SelfId, f.RepoId, f.Name, v.State, v.Note, v.Since, v.LastTurnAt, f.Loop, v.Why, f.Turns));
        }
        return rows;
    }

    /// <summary>One pass: local agents, one read per fleet machine, compare with the last pass, persist.</summary>
    public Report RunPass(string trigger)
    {
        lock (_passGate)
        {
            var started = _now();
            var rows = new List<Row>(LocalRows());
            var machines = new List<MachineLine> { new(SelfId, _source.SelfLabel, "ok", null, rows.Count) };
            IReadOnlyList<PeerAnswer> peers;
            try { peers = _source.Peers(); }
            catch (Exception ex) { _logger.Error($"[BABYSITTER] reading the fleet failed: {ex.Message}"); peers = Array.Empty<PeerAnswer>(); }
            foreach (var p in peers)
            {
                machines.Add(new MachineLine(p.SourceId, p.Label, p.Status, p.Detail, p.Rows.Count));
                if (p.Status == "dark")
                    rows.Add(new Row(p.Label, p.SourceId, "", p.Label, BabysitterRules.Dark, p.Detail ?? "the machine did not answer", null, null, null,
                        new[] { "The hub's read of this machine failed: " + (p.Detail ?? "no answer") + "." }, Array.Empty<Turn>()));
                else if (p.Status == "error")
                    rows.Add(new Row(p.Label, p.SourceId, "", p.Label, BabysitterRules.Unknown, p.Detail ?? "the machine answered with an error", null, null, null,
                        new[] { "The machine answered, but not with a report: " + (p.Detail ?? "error") + "." }, Array.Empty<Turn>()));
                // The hub names the machine; the peer's own label and source id are its private view.
                rows.AddRange(p.Rows.Select(r => r with { Machine = p.Label, SourceId = p.SourceId, IsNew = false }));
            }

            var now = _now();
            Report report;
            lock (_gate)
            {
                var seen = new Dictionary<string, Seen>();
                var stamped = new List<Row>();
                foreach (var r in rows)
                {
                    var key = r.SourceId + "|" + r.RepoId;
                    _state.Seen.TryGetValue(key, out var old);
                    var same = old is not null && old.State == r.State;
                    var firstSeen = same ? old!.Since : now;
                    seen[key] = new Seen(r.State, firstSeen);
                    var asleep = BabysitterRules.IsAsleep(r.State);
                    stamped.Add(r with
                    {
                        // The time of the last activity when it is known; else when this state was first seen.
                        Since = asleep ? r.Since ?? firstSeen : null,
                        IsNew = asleep && old is not null && !same,
                    });
                }
                report = new Report(now, trigger, now - started, stamped, machines);
                _state.Report = report;
                _state.Seen = seen;
                _state.Passes++;
                Save();
            }
            return report;
        }
    }

    /// <summary>The report as the arch reads it: every row, without the conversation texts.</summary>
    public object ArchView()
    {
        Report? r; Settings s;
        lock (_gate) { r = _state.Report; s = _state.Settings; }
        var now = _now();
        return new
        {
            enabled = s.Enabled, everyMinutes = s.EveryMinutes,
            lastPassAt = r?.At, lastPassAgo = r is null ? null : BabysitterRules.Ago(now - r.At),
            machines = r?.Machines,
            agents = (r?.Rows ?? Array.Empty<Row>()).Select(x => new
            {
                machine = x.Machine, repoId = x.RepoId, name = x.Name, state = x.State, note = x.Note,
                asleepFor = x.Since is null ? null : BabysitterRules.Ago(Math.Max(0, now - x.Since.Value)),
                since = x.Since, lastTurnAt = x.LastTurnAt,
                loop = x.Loop is null ? null : new { x.Loop.Kind, x.Loop.Status, x.Loop.Done, x.Loop.Max, x.Loop.StopDetail },
                why = x.Why,
            }).ToList(),
        };
    }

    private Persisted Load()
    {
        try
        {
            if (File.Exists(_path))
                return JsonSerializer.Deserialize<Persisted>(File.ReadAllText(_path), Json) ?? new Persisted();
        }
        catch (Exception ex) { _logger.Error($"[BABYSITTER] could not read {_path}: {ex.Message} — starting empty"); }
        return new Persisted();
    }

    private void Save()
    {
        try
        {
            Directory.CreateDirectory(Path.GetDirectoryName(_path)!);
            var tmp = _path + ".tmp";
            File.WriteAllText(tmp, JsonSerializer.Serialize(_state, Json));
            File.Move(tmp, _path, overwrite: true);
        }
        catch (Exception ex) { _logger.Error($"[BABYSITTER] could not write {_path}: {ex.Message}"); }
    }
}
