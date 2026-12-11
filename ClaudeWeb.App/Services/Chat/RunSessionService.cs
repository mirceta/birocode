using System.Runtime.CompilerServices;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Threading.Channels;
using Microsoft.Extensions.Hosting;

namespace ClaudeWeb.Services.Chat;

/// <summary>
/// One backend-owned chat turn (a "Run") for one repo. Owns the run's
/// cancellation source, status, and a seq-numbered buffer of every SSE event
/// emitted, so clients can detach and reattach freely (see
/// plans/detached-runs.md). The Run never depends on an HTTP connection:
/// disconnects drop only the attachment, and only <see cref="Cts"/> (user
/// Stop / app shutdown) kills the CLI process.
/// </summary>
public class RunSession
{
    private static readonly JsonSerializerOptions SseJson = new()
    {
        DefaultIgnoreCondition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull
    };

    // Soft cap on buffered events. When exceeded, the oldest are dropped --
    // a reattach that far behind reloads the transcript from disk instead.
    private const int MaxBufferedEvents = 10_000;
    private const int TrimChunk = 1_000;

    private readonly object _lock = new();
    private readonly List<(int Seq, string Json)> _events = new();
    private readonly List<Channel<string>> _subscribers = new();
    private readonly System.Text.StringBuilder _reply = new();
    private DateTime? _replyAtUtc;
    private int _seq;
    private bool _sawDone;
    private bool _sawError;

    /// <param name="startSeq">Seq to continue counting from (the previous
    /// run's last seq). Seq is monotonic per repo across runs so a client
    /// holding an old watermark never discards a new run's events.</param>
    public RunSession(string repoId, string lane = "builder", int startSeq = 0)
    {
        RepoId = repoId;
        Lane = lane;
        _seq = startSeq;
    }

    public string RepoId { get; }

    /// <summary>When this run started (unix ms) — a turn that never ends is recognisable by how long it has been
    /// running (fleet task 7c727af1: a goal turn hung on a lapsed CLI login and showed busy forever).</summary>
    public long StartedAt { get; } = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();

    /// <summary>Run lane ("builder" or "ask"); see <see cref="RunSessionService.TryBeginRun"/>.</summary>
    public string Lane { get; }

    /// <summary>
    /// Completion callback, installed by <see cref="RunSessionService"/> at creation
    /// (openspec auto-understanding-after-turn). Invoked exactly once, when
    /// <see cref="Complete"/> performs the single running→terminal transition — the
    /// backend choke point for "this turn ended", covering every run starter
    /// (user send, autopilot, loops). Must never throw into the completion path.
    /// </summary>
    public Action<RunSession>? Completed { get; set; }

    /// <summary>"running" | "done" | "stopped" | "error". "stopped" is an
    /// operator-requested cancel (openspec: advance-queue-loop, D1) — a user
    /// action, distinct from a crash/is_error so consumers (the loop engine
    /// above all) never report a rescue Stop as an agent failure.</summary>
    public string Status { get; private set; } = "running";

    private bool _stopRequested;

    /// <summary>Cancels the run because the OPERATOR asked (the chat Stop
    /// button). Records the intent before firing <see cref="Cts"/>, so
    /// <see cref="Complete"/> finalizes as "stopped" rather than "error".
    /// Shutdown/internal cancels keep calling <see cref="Cts"/> directly and
    /// still finalize as "error".</summary>
    public void RequestStop()
    {
        lock (_lock) _stopRequested = true;
        Cts.Cancel();
    }

    /// <summary>Claude session id, captured from the "session" event.</summary>
    public string? SessionId { get; private set; }

    /// <summary>The session this run RESUMED (null = a new conversation), set by whoever starts the
    /// run — the main-conversation pointer follows a fork only from the main session.</summary>
    public string? ResumedFrom { get; set; }

    /// <summary>The last <c>usage.contextTokens</c> the CLI reported in this run (the size of
    /// the conversation's context on its last turn), or null when it reported none.</summary>
    public long? LastContextTokens { get; private set; }

    /// <summary>Cancels the run (kills the CLI process tree). Fired only by an
    /// explicit user Stop or app shutdown -- never by a client disconnect.</summary>
    public CancellationTokenSource Cts { get; } = new();

    public int LastSeq { get { lock (_lock) return _seq; } }

    /// <summary>The turn's WITNESSED reply (openspec: fix-loop-verify-stale-reply):
    /// every streamed "token" event's text, concatenated as it arrived. The CLI can
    /// complete a run without ever persisting the reply to the transcript (seen live
    /// 2026-07-31), so this is the harness's first-hand record of what the agent
    /// said — kept for the session object's lifetime (until the next run replaces
    /// it). Empty string when the turn streamed no visible text.</summary>
    public string ReplyText { get { lock (_lock) return _reply.ToString(); } }

    /// <summary>UTC arrival time of the last streamed reply token; null when the
    /// turn streamed no visible text. Compared against a loop's last-send stamp to
    /// establish that the witnessed reply answers THAT send.</summary>
    public DateTime? ReplyTextAtUtc { get { lock (_lock) return _replyAtUtc; } }

    /// <summary>
    /// Appends one stable SSE event to the buffer (tagged with the next seq)
    /// and broadcasts it to all attached clients. Also sniffs the event to
    /// capture the session id and notice the terminal "done".
    /// </summary>
    public Task EmitAsync(object evt)
    {
        var node = JsonSerializer.SerializeToNode(evt, SseJson)!.AsObject();
        lock (_lock)
        {
            node["seq"] = ++_seq;
            var json = node.ToJsonString();

            var type = (string?)node["type"];
            if (type == "session" || type == "done")
            {
                var sid = (string?)node["sessionId"];
                if (!string.IsNullOrEmpty(sid)) SessionId = sid;
            }
            if (type == "done") _sawDone = true;
            if (type == "error") _sawError = true;
            // The CLI's context size for this turn (openspec kanban-policeman-conversation):
            // what a forever-running conversation is measured against before it is rolled over.
            if (type == "usage" && node["contextTokens"] is { } ct && long.TryParse(ct.ToString(), out var contextTokens) && contextTokens > 0)
                LastContextTokens = contextTokens;
            if (type == "token")
            {
                var text = (string?)node["text"];
                if (!string.IsNullOrEmpty(text))
                {
                    _reply.Append(text);
                    _replyAtUtc = DateTime.UtcNow;
                }
            }

            _events.Add((_seq, json));
            if (_events.Count > MaxBufferedEvents) _events.RemoveRange(0, TrimChunk);

            foreach (var ch in _subscribers) ch.Writer.TryWrite(json);
        }
        return Task.CompletedTask;
    }

    /// <summary>
    /// Marks the run finished (after the CLI process has fully ended) and
    /// closes all attached streams. "done" only if the terminal done event was
    /// emitted; an operator-stopped run finalizes as "stopped"; a crashed,
    /// is_error, or shutdown-cancelled run finalizes as "error".
    /// </summary>
    public void Complete()
    {
        Action<RunSession>? completed;
        lock (_lock)
        {
            if (Status != "running") return;
            Status = _sawDone && !_sawError ? "done" : (_stopRequested ? "stopped" : "error");
            foreach (var ch in _subscribers) ch.Writer.TryComplete();
            _subscribers.Clear();
            completed = Completed;
        }
        // The single-transition guard above guarantees exactly-once; the callback
        // runs outside the lock so a handler can never deadlock against EmitAsync
        // or StreamAsync. Swallow everything: a broken observer must never fail
        // or delay the chat turn's completion.
        try { completed?.Invoke(this); }
        catch { /* observers own their errors (logged in RunSessionService) */ }
    }

    /// <summary>
    /// One attachment: replays buffered events with seq &gt; <paramref name="after"/>,
    /// then streams live events until the run completes or the client drops.
    /// Snapshot and subscription happen under one lock, so no event is missed
    /// or duplicated across the replay/live boundary.
    /// </summary>
    public async IAsyncEnumerable<string> StreamAsync(
        int after, [EnumeratorCancellation] CancellationToken ct = default)
    {
        List<string> replay;
        Channel<string>? channel = null;
        lock (_lock)
        {
            replay = _events.Where(e => e.Seq > after).Select(e => e.Json).ToList();
            if (Status == "running")
            {
                channel = Channel.CreateUnbounded<string>();
                _subscribers.Add(channel);
            }
        }

        try
        {
            foreach (var json in replay)
            {
                ct.ThrowIfCancellationRequested();
                yield return json;
            }
            if (channel is null) yield break; // run already finished: replay only

            await foreach (var json in channel.Reader.ReadAllAsync(ct))
                yield return json;
        }
        finally
        {
            if (channel is not null)
                lock (_lock) _subscribers.Remove(channel);
        }
    }
}

/// <summary>
/// Registry of Run Sessions, one slot per repo. Replaces the old
/// CliRunnerService._busyRepos set as the per-repo single-flight gate: a repo
/// is busy iff its session is "running". A finished session is kept (so late
/// clients can replay the turn) until the next run for that repo starts.
/// Cancels all running sessions on app shutdown so no CLI process leaks.
/// </summary>
public class RunSessionService
{
    private readonly object _gate = new();
    private readonly Dictionary<string, RunSession> _sessions = new();
    private readonly Logging.Logger _logger;

    public RunSessionService(IHostApplicationLifetime lifetime, Logging.Logger logger)
    {
        _logger = logger;
        lifetime.ApplicationStopping.Register(StopAll);
    }

    /// <summary>What a completed run looked like, for <see cref="RunCompleted"/>.</summary>
    public sealed record RunCompletedEvent(string RepoId, string Lane, string Status, string? SessionId, string? ResumedFrom = null);

    /// <summary>
    /// Raised exactly once per run, when it reaches its terminal status
    /// ("done", "stopped", or "error") — the single choke point for "a chat turn ended",
    /// whatever started it (user send, autopilot auto-send, loop resend). Other
    /// modules subscribe here (dependency direction stays module → chat); the
    /// understanding module's auto-trigger is the first consumer (openspec
    /// auto-understanding-after-turn). Handlers run fire-and-forget on the
    /// completing thread: exceptions are caught and logged, never blocking or
    /// failing the turn's completion.
    /// </summary>
    public event Action<RunCompletedEvent>? RunCompleted;

    /// <summary>What a just-started run looks like, for <see cref="RunStarted"/>.</summary>
    public sealed record RunStartedEvent(string RepoId, string Lane, long StartedAtMs);

    /// <summary>
    /// Mirror of <see cref="RunCompleted"/> for the other end of a run: raised
    /// exactly once per run, right after <see cref="TryBeginRun"/> claims the
    /// (repo, lane) slot — the single choke point for "a prompt was sent",
    /// whatever sent it. Same contract: handlers run synchronously on the
    /// starting thread with each subscriber isolated, exceptions caught and
    /// logged, never failing the send. First consumer: the dock module's
    /// last-prompt stamp (openspec dock-recent-tab-emphasis).
    /// </summary>
    public event Action<RunStartedEvent>? RunStarted;

    /// <summary>
    /// A run "lane" lets one repo host two independent conversations at once: the
    /// default <c>builder</c> (full-capability, the only writer) and a read-only
    /// <c>ask</c> side conversation (plans/repo-ask-chat.md). Lanes get separate
    /// run slots, sessions, and seq streams. The builder keeps the bare repoId as
    /// its dictionary key, so existing clients and per-repo seq continuity are
    /// unaffected; other lanes are suffixed.
    /// </summary>
    private static string Key(string repoId, string lane) =>
        string.IsNullOrEmpty(lane) || lane == "builder" ? repoId : $"{repoId}#{lane}";

    /// <summary>
    /// Atomically claims the run slot for a (repo, lane). False if a run is
    /// already in progress on that lane; otherwise creates a fresh session
    /// (discarding the previous finished one) and returns it. Different lanes of
    /// the same repo (builder + ask) can run concurrently.
    /// </summary>
    public bool TryBeginRun(string repoId, string lane, out RunSession session)
    {
        var key = Key(repoId, lane);
        lock (_gate)
        {
            if (_sessions.TryGetValue(key, out var existing) && existing.Status == "running")
            {
                session = existing;
                return false;
            }
            session = new RunSession(repoId, lane, existing?.LastSeq ?? 0);
            session.Completed = OnSessionCompleted;
            _sessions[key] = session;
        }
        // Outside the lock: subscribers may take their own locks (the dock
        // registry does) and must never hold up other runs' slot claims.
        RaiseRunStarted(repoId, lane);
        return true;
    }

    private void RaiseRunStarted(string repoId, string lane)
    {
        var handlers = RunStarted;
        if (handlers is null) return;
        var evt = new RunStartedEvent(repoId, lane, DateTimeOffset.UtcNow.ToUnixTimeMilliseconds());
        foreach (var handler in handlers.GetInvocationList().Cast<Action<RunStartedEvent>>())
        {
            try { handler(evt); }
            catch (Exception ex)
            {
                _logger.Error($"[CHAT] RunStarted handler failed for \"{repoId}\" ({lane}): {ex.Message}");
            }
        }
    }

    public RunSession? Get(string repoId, string lane = "builder")
    {
        lock (_gate) return _sessions.GetValueOrDefault(Key(repoId, lane));
    }

    public bool IsBusy(string repoId, string lane = "builder") => Get(repoId, lane)?.Status == "running";

    /// <summary>Per-(repo, lane) run state for GET /api/runs. The builder lane is
    /// keyed by the bare repoId; other lanes (e.g. ask) are keyed
    /// <c>repoId#lane</c> so the frontend can reconcile each independently.</summary>
    public Dictionary<string, object> Snapshot()
    {
        lock (_gate)
        {
            return _sessions.ToDictionary(
                kv => kv.Key,
                kv => (object)new
                {
                    status = kv.Value.Status,
                    sessionId = kv.Value.SessionId,
                    lastSeq = kv.Value.LastSeq,
                });
        }
    }

    // Bridges a session's exactly-once completion callback to the RunCompleted
    // event. Each subscriber is invoked independently so one broken handler
    // can't starve the others; every exception is caught and logged here — the
    // completion path must never observe a failure.
    private void OnSessionCompleted(RunSession s)
    {
        var handlers = RunCompleted;
        if (handlers is null) return;
        foreach (var handler in handlers.GetInvocationList().Cast<Action<RunCompletedEvent>>())
        {
            try { handler(new RunCompletedEvent(s.RepoId, s.Lane, s.Status, s.SessionId, s.ResumedFrom)); }
            catch (Exception ex)
            {
                _logger.Error($"[CHAT] RunCompleted handler failed for \"{s.RepoId}\" ({s.Lane}/{s.Status}): {ex.Message}");
            }
        }
    }

    private void StopAll()
    {
        List<RunSession> running;
        lock (_gate) running = _sessions.Values.Where(s => s.Status == "running").ToList();
        foreach (var s in running)
        {
            try { s.Cts.Cancel(); } catch { /* already disposed */ }
        }
    }
}
