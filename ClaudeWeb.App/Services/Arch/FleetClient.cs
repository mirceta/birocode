using System.Net;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;
using ClaudeWeb.Services.Events;
using ClaudeWeb.Services.Logging;

namespace ClaudeWeb.Services.Arch;

/// <summary>
/// The fleet arch agent's OUTBOUND channel (openspec: add-fleet-arch-agent, D1):
/// the one thing in the harness that ever POSTs to another harness. It borrows a
/// source's address and stored credential from the <see cref="CollectorService"/>
/// (which itself stays strictly read-only toward its sources) and talks to the
/// peer's <c>/api/arch/peer</c> surface: describe (posture + repos), send (a task
/// into a repo agent's own conversation) and transcript. Every remote outcome is
/// data with a named status; a dark peer is an answer, not an exception.
///
/// Describe results are cached per source (D6) so the engine tick never blocks on
/// a dead machine: tool calls and the Arch tab refresh a stale snapshot (bounded by
/// the HTTP timeout); wake composition reads the cache only.
/// </summary>
public class FleetClient
{
    /// <summary>Peer protocol this build speaks; the describe carries the peer's.</summary>
    public const int Protocol = 1;
    public const string PeerPath = "/api/arch/peer";

    public const string StatusOk = "ok";
    public const string StatusNever = "never";          // not asked yet
    public const string StatusUnreachable = "unreachable";
    public const string StatusUnauthorized = "unauthorized";
    public const string StatusNoPeerApi = "no-peer-api"; // 404: a build without the peer surface
    public const string StatusError = "error";

    private static readonly TimeSpan HttpTimeout = TimeSpan.FromSeconds(8);
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    private readonly CollectorService _collector;
    private readonly Logger _logger;
    private readonly HttpClient _http;
    private readonly object _lock = new();
    private readonly Dictionary<string, PeerSnapshot> _snapshots = new(StringComparer.Ordinal);

    public FleetClient(CollectorService collector, Logger logger)
    {
        _collector = collector;
        _logger = logger;
        _http = new HttpClient { Timeout = HttpTimeout };
    }

    // ---- wire shapes (the peer's describe) -------------------------------------

    public sealed record PeerRepo(
        [property: JsonPropertyName("repoId")] string RepoId,
        [property: JsonPropertyName("name")] string Name,
        [property: JsonPropertyName("remoteUrl")] string? RemoteUrl,
        [property: JsonPropertyName("branch")] string? Branch,
        [property: JsonPropertyName("defaultBranch")] string? DefaultBranch,
        [property: JsonPropertyName("dirty")] bool Dirty,
        [property: JsonPropertyName("availability")] string? Availability,
        [property: JsonPropertyName("lastActor")] string? LastActor,
        [property: JsonPropertyName("runningSince")] long? RunningSince,
        [property: JsonPropertyName("exists")] bool Exists,
        [property: JsonPropertyName("isSelf")] bool IsSelf,
        // Whether the PEER's own arch agent manages this repo (D8). Null = the peer
        // runs a build that predates scope reporting; treated as not sendable.
        [property: JsonPropertyName("managed")] bool? Managed = null,
        // Whether the repo holds a dock on the peer (openspec fleet-status-tab). Null =
        // a build that predates the field.
        [property: JsonPropertyName("docked")] bool? Docked = null,
        // The repo's handle on the peer ("prg#2", openspec stable-handles); null = older build.
        [property: JsonPropertyName("handle")] string? Handle = null,
        // openspec arch-branch-handover: why the peer reports it claimed (human-active |
        // pinned) or available on an unassigned branch; the Operator's pin; branches handed
        // to the arch there. Null = a build that predates hand-over.
        [property: JsonPropertyName("claimedReason")] string? ClaimedReason = null,
        [property: JsonPropertyName("pinned")] bool? Pinned = null,
        [property: JsonPropertyName("adoptedBranches")] List<string>? AdoptedBranches = null,
        // The dock's unseen-result latch (openspec status-agents-attention); null = a build that predates it.
        [property: JsonPropertyName("unseenResult")] bool? UnseenResult = null,
        // Repo-agent subagents (openspec repo-agent-subagents); null = an older build or none.
        [property: JsonPropertyName("subagents")] PeerSubagentCounts? Subagents = null,
        // The repo's registered local apps (openspec recurring-open-local-app); null = a build that predates it.
        [property: JsonPropertyName("apps")] List<PeerApp>? Apps = null,
        // The repository's own tools (openspec repo-agent-tools); null = none or a build that predates it.
        [property: JsonPropertyName("repoTools")] PeerRepoTools? RepoTools = null);

    /// <summary>A peer repo's own tools as its describe reports them (openspec repo-agent-tools), read-only.</summary>
    public sealed record PeerRepoTools(
        [property: JsonPropertyName("count")] int Count,
        [property: JsonPropertyName("names")] List<string>? Names,
        [property: JsonPropertyName("problem")] string? Problem);

    public sealed record PeerSubagentCounts(
        [property: JsonPropertyName("running")] int Running,
        [property: JsonPropertyName("total")] int Total,
        [property: JsonPropertyName("needsHuman")] int NeedsHuman,
        [property: JsonPropertyName("busy")] int Busy);

    /// <summary>One local app of a peer's repo, as its describe reports it (openspec recurring-open-local-app).</summary>
    public sealed record PeerApp(
        [property: JsonPropertyName("id")] string Id,
        [property: JsonPropertyName("name")] string? Name);

    public sealed record PeerInfo(
        [property: JsonPropertyName("protocol")] int Protocol,
        [property: JsonPropertyName("version")] string? Version,
        [property: JsonPropertyName("machine")] string? Machine,
        [property: JsonPropertyName("acceptsSends")] bool AcceptsSends,
        [property: JsonPropertyName("gateOpen")] bool GateOpen,
        [property: JsonPropertyName("repos")] List<PeerRepo>? Repos,
        [property: JsonPropertyName("managedRepoIds")] List<string>? ManagedRepoIds = null,
        // Receiving-side opt-in for fleet upgrades (openspec arch-peer-upgrades); absent = off.
        [property: JsonPropertyName("acceptsUpgrades")] bool AcceptsUpgrades = false,
        // Per-machine Overview for Fleet Status (openspec fleet-status-panels): null on a
        // build that predates the field — the hub then surfaces "n/a" per field, not an error.
        [property: JsonPropertyName("overview")] FleetOverview? Overview = null,
        // Receiving-side opt-in for fleet provisioning (openspec provision-repo-agent); absent = off.
        [property: JsonPropertyName("acceptsProvisioning")] bool AcceptsProvisioning = false,
        // Proxy role + addresses (openspec fleet-proxy); null on a build that predates it.
        [property: JsonPropertyName("proxy")] PeerProxy? Proxy = null);

    /// <summary>A peer's place in a proxy setup, as its describe reports it (openspec fleet-proxy).</summary>
    public sealed record PeerProxy(
        [property: JsonPropertyName("role")] string? Role,
        [property: JsonPropertyName("homeSubnet")] string? HomeSubnet,
        [property: JsonPropertyName("allowClients")] List<string>? AllowClients,
        [property: JsonPropertyName("targets")] List<string>? Targets,
        [property: JsonPropertyName("via")] string? Via,
        [property: JsonPropertyName("addresses")] List<string>? Addresses);

    /// <summary>What we last learned about a peer: transport status + the describe
    /// when it answered. <see cref="At"/> is when it was taken (unix ms).</summary>
    public sealed record PeerSnapshot(string SourceId, string Label, string Status, string? Detail, PeerInfo? Info, long At)
    {
        public bool Reachable => Status == StatusOk;
        public IReadOnlyList<PeerRepo> Repos => Info?.Repos ?? (IReadOnlyList<PeerRepo>)Array.Empty<PeerRepo>();
    }

    // The peer's send / transcript reply: the same outcome vocabulary as a local tool.
    private sealed record PeerReply(
        [property: JsonPropertyName("ok")] bool Ok,
        [property: JsonPropertyName("status")] string? Status,
        [property: JsonPropertyName("detail")] string? Detail,
        [property: JsonPropertyName("data")] JsonElement? Data);

    // ---- describe (cached) ------------------------------------------------------------

    /// <summary>The cached snapshot for a source, refreshed synchronously when older
    /// than <paramref name="maxAgeMs"/> and <paramref name="refresh"/> is set. With
    /// <paramref name="refresh"/> false this never touches the network (the engine
    /// tick's contract, D6).</summary>
    public PeerSnapshot Snapshot(string sourceId, int maxAgeMs = 5000, bool refresh = true)
    {
        PeerSnapshot? cached;
        lock (_lock) _snapshots.TryGetValue(sourceId, out cached);
        var now = Now();
        if (cached is not null && (!refresh || now - cached.At <= maxAgeMs)) return cached;
        if (!refresh)
        {
            var label = _collector.ResolveSource(sourceId)?.Label ?? sourceId;
            return new PeerSnapshot(sourceId, label, StatusNever, "not probed yet", null, 0);
        }
        if (KnownDead(sourceId, cached, now) is { } dead) return dead;
        return Refresh(sourceId);
    }

    /// <summary>How long an <see cref="StatusUnreachable"/> verdict is served without dialling
    /// again (openspec hub-perf-arch-state-snapshot). On top of this, a source the collector
    /// has in its unreachable backoff is never dialled for a describe at all.</summary>
    public static readonly TimeSpan UnreachableTtl = TimeSpan.FromSeconds(60);

    // The cached "unreachable" verdict while it is fresh, or a synthesized one while the
    // collector is backing off the source; null when the peer should be (re)dialled.
    private PeerSnapshot? KnownDead(string sourceId, PeerSnapshot? cached, long now)
    {
        var b = _collector.Backoff(sourceId);
        if (b.BackingOff)
        {
            if (cached is { Status: StatusUnreachable }) return cached;
            var label = _collector.ResolveSource(sourceId)?.Label ?? sourceId;
            // No countdown in the stored text (it would go stale); the UI reads the collector's next-try time.
            return Store(new PeerSnapshot(sourceId, label, StatusUnreachable, $"{b.Detail ?? "unreachable"} (not dialled while the collector backs it off)", null, now));
        }
        if (cached is { Status: StatusUnreachable } && now - cached.At < UnreachableTtl.TotalMilliseconds) return cached;
        return null;
    }

    /// <summary>The cached snapshot, whatever its age, never blocking the caller: when
    /// it is missing or older than <paramref name="maxAgeMs"/> a refresh runs in the
    /// background (one in flight per source) and the NEXT reader sees it. The UI's
    /// contract — the Arch tab must never wait on a peer's describe (a peer with many
    /// repos answers in seconds).</summary>
    public PeerSnapshot SnapshotNonBlocking(string sourceId, int maxAgeMs = 10_000)
    {
        PeerSnapshot? cached;
        bool start;
        lock (_lock) _snapshots.TryGetValue(sourceId, out cached);
        if (KnownDead(sourceId, cached, Now()) is { } dead) return dead;
        lock (_lock)
        {
            start = (cached is null || Now() - cached.At > maxAgeMs) && _inFlight.Add(sourceId);
        }
        if (start)
        {
            _ = Task.Run(async () =>
            {
                try { await RefreshAsync(sourceId, CancellationToken.None); }
                catch (Exception ex) { _logger.Error($"[FLEET] background describe of {sourceId} failed: {ex.Message}"); }
                finally { lock (_lock) _inFlight.Remove(sourceId); }
            });
        }
        if (cached is not null) return cached;
        var label = _collector.ResolveSource(sourceId)?.Label ?? sourceId;
        return new PeerSnapshot(sourceId, label, StatusNever, "probing…", null, 0);
    }

    private readonly HashSet<string> _inFlight = new(StringComparer.Ordinal);

    /// <summary>Blocking describe (bounded by the HTTP timeout).</summary>
    public PeerSnapshot Refresh(string sourceId)
    {
        try { return RefreshAsync(sourceId, CancellationToken.None).GetAwaiter().GetResult(); }
        catch (Exception ex)
        {
            var label = _collector.ResolveSource(sourceId)?.Label ?? sourceId;
            return Store(new PeerSnapshot(sourceId, label, StatusError, Trim(ex.Message), null, Now()));
        }
    }

    public async Task<PeerSnapshot> RefreshAsync(string sourceId, CancellationToken ct)
    {
        var src = _collector.ResolveSource(sourceId);
        var label = src?.Label ?? sourceId;
        var req = _collector.BuildPeerRequest(sourceId, HttpMethod.Get, PeerPath);
        if (req is null)
            return Store(new PeerSnapshot(sourceId, label, StatusError, "not a subscribed remote harness", null, Now()));

        HttpResponseMessage resp;
        try { resp = await _http.SendAsync(req, ct); }
        catch (Exception ex) when (ex is not OperationCanceledException || !ct.IsCancellationRequested)
        {
            return Store(new PeerSnapshot(sourceId, label, StatusUnreachable, ReachReason(ex), null, Now()));
        }
        using (resp)
        {
            var (status, detail) = Classify(resp);
            if (status != StatusOk) return Store(new PeerSnapshot(sourceId, label, status, detail, null, Now()));
            PeerInfo? info;
            try { info = await resp.Content.ReadFromJsonSafeAsync<PeerInfo>(Json, ct); }
            catch { info = null; }
            if (info is null || info.Protocol <= 0)
                return Store(new PeerSnapshot(sourceId, label, StatusError, "unexpected describe body (not a peer API)", null, Now()));
            return Store(new PeerSnapshot(sourceId, label, StatusOk,
                info.Protocol == Protocol ? null : $"peer protocol {info.Protocol}, ours {Protocol}", info, Now()));
        }
    }

    private PeerSnapshot Store(PeerSnapshot s)
    {
        lock (_lock) _snapshots[s.SourceId] = s;
        return s;
    }

    // ---- send + transcript ------------------------------------------------------------

    /// <summary>Deliver a task to a repo agent on a peer. The caller has already
    /// applied this harness's own checks (armed, managed, allow-sends);
    /// the peer applies its own and answers with the shared outcome vocabulary.</summary>
    public ArchAgentService.ToolOutcome Send(string sourceId, string repoId, string text, string? branch, string from, bool overrideClaimed = false, ArchAgentService.SendMeta? meta = null)
    {
        // `override` (openspec claimed-operator-override): the hub's operator explicitly
        // asked to reach this repo although it sits on someone's branch. A peer that
        // predates the field ignores it and still answers `claimed`.
        // requestId + kind (openspec send-as-written): a peer that predates them ignores both.
        var body = new { repoId, text, branch = string.IsNullOrWhiteSpace(branch) ? null : branch.Trim(), from, @override = overrideClaimed, requestId = meta?.RequestId, kind = meta?.Brief == true ? "brief" : null };
        return Post(sourceId, PeerPath + "/send", body);
    }

    public ArchAgentService.ToolOutcome ReadTranscript(string sourceId, string repoId, int tail, bool overrideClaimed = false)
    {
        // `override` + `from` (openspec arch-branch-handover): the hub's operator asked to
        // read a claimed repo's reply; a peer that predates the field still answers claimed.
        var path = $"{PeerPath}/transcript?repoId={Uri.EscapeDataString(repoId)}&tail={tail}"
            + (overrideClaimed ? $"&override=true&from={Uri.EscapeDataString(_collector.SelfLabel)}" : "");
        return Get(sourceId, path);
    }

    /// <summary>Hand a branch of a repo on a peer to that peer's arch (or take it back) on
    /// the hub Operator's ask (openspec arch-branch-handover); the peer applies its own
    /// accept-sends trust and records the branch in ITS assignments.</summary>
    public ArchAgentService.ToolOutcome HandOver(string sourceId, string repoId, string? branch, string from, bool adopt) =>
        Post(sourceId, PeerPath + "/handover", new { repoId, branch = string.IsNullOrWhiteSpace(branch) ? null : branch.Trim(), from, adopt });

    // ---- loops on a peer's agents (openspec arch-loop-tools) -------------------------------

    /// <summary>The loop rows of a peer's managed agents (optionally one). A peer without
    /// the route answers 404 → <see cref="StatusNoPeerApi"/>.</summary>
    /// <summary>A peer's own Babysitter rows (openspec babysitter-report): one read per machine per pass.</summary>
    public ArchAgentService.ToolOutcome Babysit(string sourceId) => Get(sourceId, PeerPath + "/babysit");

    /// <summary>A peer's own agents' working spans in a window (openspec babysitter-history).</summary>
    public ArchAgentService.ToolOutcome BabysitHistory(string sourceId, long from, long to) => Get(sourceId, $"{PeerPath}/babysit/history?from={from}&to={to}");

    public ArchAgentService.ToolOutcome Loops(string sourceId, string? repoId) =>
        Get(sourceId, PeerPath + "/loops" + (string.IsNullOrWhiteSpace(repoId) ? "" : $"?repoId={Uri.EscapeDataString(repoId)}"));

    /// <summary>Start / update / stop a loop on a peer's agent; the body carries the Loop
    /// panel's parameters plus <c>from</c> (this hub's label) and <c>override</c>.</summary>
    public ArchAgentService.ToolOutcome Loop(string sourceId, object body) => Post(sourceId, PeerPath + "/loop", body);

    /// <summary>Ask a peer to upgrade itself to a ref (openspec arch-peer-upgrades); the
    /// peer applies its own opt-in and answers started | busy | not-accepting | …</summary>
    public ArchAgentService.ToolOutcome Upgrade(string sourceId, string? refName, string from) =>
        Post(sourceId, PeerPath + "/upgrade", new { @ref = string.IsNullOrWhiteSpace(refName) ? null : refName.Trim(), from });

    public ArchAgentService.ToolOutcome UpgradeStatus(string sourceId, string jobId) =>
        Get(sourceId, $"{PeerPath}/upgrade/{Uri.EscapeDataString(jobId)}");

    /// <summary>Ask a peer to provision a repo agent on itself (openspec provision-repo-agent):
    /// clone as a sibling, register, dock, scope. The peer applies its own opt-in and answers
    /// provisioned | exists | not-accepting | bad-url | folder-conflict | auth-missing | …
    /// A peer without the route answers 404 → <see cref="StatusNoPeerApi"/>.</summary>
    public ArchAgentService.ToolOutcome Provision(string sourceId, string url, string? name, string? parentFolder, string? defaultBranch, string from) =>
        Post(sourceId, PeerPath + "/provision", new
        {
            url = url.Trim(), name = Blank(name), parentFolder = Blank(parentFolder), defaultBranch = Blank(defaultBranch), from,
        }, Slow);

    // A clone takes as long as the repository is big: this one call waits, the 8 s peer timeout does not apply.
    private static readonly HttpClient Slow = new() { Timeout = TimeSpan.FromMinutes(15) };

    private static string? Blank(string? s) => string.IsNullOrWhiteSpace(s) ? null : s.Trim();

    /// <summary>A peer's scoreboard/analytics for a window (openspec fleet-status-panels),
    /// fetched ON DEMAND — never on the fleet poll (the analytics fold re-reads the whole
    /// activity ledger). A peer without the route answers 404 → <see cref="StatusNoPeerApi"/>.
    /// The <c>data</c> of the outcome is the analytics payload the Scoreboard renders.</summary>
    public ArchAgentService.ToolOutcome Scoreboard(string sourceId, string? window) =>
        Get(sourceId, PeerPath + "/scoreboard" + (string.IsNullOrWhiteSpace(window) ? "" : $"?window={Uri.EscapeDataString(window)}"));

    // ---- the hub file system on a peer (openspec hub-file-system) ----------------------------

    /// <summary>A peer's hub file list (rows with the peer's machine label). 404 → no-peer-api.</summary>
    public ArchAgentService.ToolOutcome HubFiles(string sourceId, string? prefix) =>
        Get(sourceId, PeerPath + "/files" + (string.IsNullOrWhiteSpace(prefix) ? "" : $"?prefix={Uri.EscapeDataString(prefix)}"));

    // ---- finished, not yet checked (openspec status-agents-attention) -------------------------

    /// <summary>The hub's Operator marked a peer agent checked: clear its dock's unseen-result latch there.</summary>
    public ArchAgentService.ToolOutcome AgentChecked(string sourceId, string repoId, string from) =>
        Post(sourceId, PeerPath + "/agents/checked", new { repoId, from });

    // ---- repo-agent requests on a peer (openspec repo-agent-requests) ------------------------

    /// <summary>A peer's locally recorded repo-agent requests (every status, newest first). 404 → no-peer-api.</summary>
    public ArchAgentService.ToolOutcome AgentRequests(string sourceId) => Get(sourceId, PeerPath + "/requests");

    /// <summary>Push the Operator's decision on a pulled request back to the agent's harness.</summary>
    /// <summary>A peer's repo-agent subagents (openspec repo-agent-subagents): one repo's or all, with the
    /// selected one's last messages. 404 → no-peer-api.</summary>
    public ArchAgentService.ToolOutcome PeerSubagents(string sourceId, string? repoId, string? id, int tail) =>
        Get(sourceId, $"{PeerPath}/subagents?tail={tail}" + (string.IsNullOrWhiteSpace(repoId) ? "" : $"&repoId={Uri.EscapeDataString(repoId)}") + (string.IsNullOrWhiteSpace(id) ? "" : $"&id={Uri.EscapeDataString(id)}"));

    public ArchAgentService.ToolOutcome AgentRequestDecision(string sourceId, string id, string status, string from, long? decidedAt, object? progress = null) =>
        Post(sourceId, PeerPath + "/requests/decision", new { id, status, from, decidedAt, progress });

    // A second client for file bodies (openspec hubfs-large-files-tree): no timeout — a multi-GB
    // transfer streams for minutes; the peer's request/response data-rate guards and the job's
    // own accounting are the safety net, not a wall clock.
    private static readonly HttpClient Bulk = new() { Timeout = Timeout.InfiniteTimeSpan };

    public sealed record HubFileProvenance(string From, string UploadedBy, string Machine, string? Note, long? UploadedAt, bool Overwrite);

    /// <summary>An open peer file body: dispose it to release the response.</summary>
    public sealed class HubFileBody : IDisposable
    {
        private readonly HttpResponseMessage _resp;
        public Stream Stream { get; }
        public HubFileBody(HttpResponseMessage resp, Stream stream) { _resp = resp; Stream = stream; }
        public void Dispose() { try { Stream.Dispose(); } catch { /* best effort */ } _resp.Dispose(); }
    }

    /// <summary>What a fetch returned: either <c>Error</c> (the peer's refusal or a transport
    /// status) or an open <c>Body</c> with the provenance the peer put in headers.</summary>
    public sealed record HubFilePull(ArchAgentService.ToolOutcome? Error, HubFileBody? Body, long? Length, string UploadedBy, string Machine, string? Note, long? UploadedAt);

    /// <summary>Open a peer's file as a raw stream (headers read, body not yet) — the caller
    /// copies it wherever it goes and disposes the body. A JSON reply is the peer's refusal.</summary>
    public HubFilePull HubFileOpen(string sourceId, string path)
    {
        HubFilePull Fail(string status, string detail) => new(new ArchAgentService.ToolOutcome(false, status, detail), null, null, "", "", null, null);
        var req = _collector.BuildPeerRequest(sourceId, HttpMethod.Get, $"{PeerPath}/files/content?path={Uri.EscapeDataString(path)}");
        if (req is null) return Fail(StatusError, "not a subscribed remote harness");
        HttpResponseMessage resp;
        try { resp = Bulk.SendAsync(req, HttpCompletionOption.ResponseHeadersRead).GetAwaiter().GetResult(); }
        catch (Exception ex) { return Fail(StatusUnreachable, _collector.ScrubFor(sourceId, ReachReason(ex))); }
        var (status, detail) = Classify(resp);
        if (status != StatusOk) { resp.Dispose(); return Fail(status, detail ?? status); }
        var mediaType = resp.Content.Headers.ContentType?.MediaType ?? "";
        if (mediaType.Contains("json", StringComparison.OrdinalIgnoreCase))
        {
            // The peer answered with the envelope: a logical refusal (not-found, unavailable …).
            PeerReply? reply = null;
            try { reply = resp.Content.ReadFromJsonSafeAsync<PeerReply>(Json, CancellationToken.None).GetAwaiter().GetResult(); } catch { /* fall through */ }
            resp.Dispose();
            return Fail(reply?.Status ?? StatusError, _collector.ScrubFor(sourceId, reply?.Detail ?? "unexpected reply body from the peer"));
        }
        string H(string name) => resp.Headers.TryGetValues(name, out var v) ? Uri.UnescapeDataString(v.FirstOrDefault() ?? "") : "";
        long? at = long.TryParse(H("X-Hub-UploadedAt"), out var a) ? a : null;
        Stream stream;
        try { stream = resp.Content.ReadAsStreamAsync().GetAwaiter().GetResult(); }
        catch (Exception ex) { resp.Dispose(); return Fail(StatusUnreachable, _collector.ScrubFor(sourceId, ReachReason(ex))); }
        var note = H("X-Hub-Note");
        return new HubFilePull(null, new HubFileBody(resp, stream), resp.Content.Headers.ContentLength,
            H("X-Hub-UploadedBy") is { Length: > 0 } by ? by : "unknown", H("X-Hub-Machine") is { Length: > 0 } m ? m : "?", note.Length == 0 ? null : note, at);
    }

    /// <summary>Push a file into a peer's store as a raw body straight from a stream (never
    /// buffered); the provenance rides in the query, the peer applies its own accept-sends opt-in.</summary>
    public ArchAgentService.ToolOutcome HubFilePutStream(string sourceId, string path, Stream content, long length, HubFileProvenance prov)
    {
        var q = $"?path={Uri.EscapeDataString(path)}&from={Uri.EscapeDataString(prov.From)}&uploadedBy={Uri.EscapeDataString(prov.UploadedBy)}&machine={Uri.EscapeDataString(prov.Machine)}"
            + (prov.Note is null ? "" : $"&note={Uri.EscapeDataString(prov.Note)}") + (prov.UploadedAt is { } at ? $"&uploadedAt={at}" : "") + (prov.Overwrite ? "&overwrite=true" : "");
        var req = _collector.BuildPeerRequest(sourceId, HttpMethod.Post, PeerPath + "/files" + q);
        if (req is null) return new ArchAgentService.ToolOutcome(false, StatusError, "not a subscribed remote harness");
        var body = new StreamContent(content, 1024 * 1024);
        body.Headers.ContentType = new System.Net.Http.Headers.MediaTypeHeaderValue("application/octet-stream");
        body.Headers.ContentLength = length;
        req.Content = body;
        try
        {
            using var resp = Bulk.SendAsync(req).GetAwaiter().GetResult();
            var (status, detail) = Classify(resp);
            if (status != StatusOk) return new ArchAgentService.ToolOutcome(false, status, detail ?? status);
            var reply = resp.Content.ReadFromJsonSafeAsync<PeerReply>(Json, CancellationToken.None).GetAwaiter().GetResult();
            if (reply is null) return new ArchAgentService.ToolOutcome(false, StatusError, "unexpected reply body from the peer");
            return new ArchAgentService.ToolOutcome(reply.Ok, reply.Status ?? StatusError, _collector.ScrubFor(sourceId, reply.Detail ?? ""), reply.Data);
        }
        catch (Exception ex)
        {
            var reason = ReachReason(ex);
            _logger.Info($"[FLEET] POST files to source {sourceId}: {reason}");
            return new ArchAgentService.ToolOutcome(false, StatusUnreachable, _collector.ScrubFor(sourceId, reason));
        }
    }

    /// <summary>A read-through stream that reports the bytes read so far (a transfer's progress).</summary>
    public sealed class CountingStream : Stream
    {
        private readonly Stream _inner;
        private readonly Action<long> _onRead;
        private long _read;
        public CountingStream(Stream inner, Action<long> onRead) { _inner = inner; _onRead = onRead; }
        public override bool CanRead => _inner.CanRead;
        public override bool CanSeek => _inner.CanSeek;
        public override bool CanWrite => false;
        public override long Length => _inner.Length;
        public override long Position { get => _inner.Position; set => _inner.Position = value; }
        public override void Flush() { }
        public override int Read(byte[] buffer, int offset, int count) { var n = _inner.Read(buffer, offset, count); if (n > 0) { _read += n; _onRead(_read); } return n; }
        public override async Task<int> ReadAsync(byte[] buffer, int offset, int count, CancellationToken ct) { var n = await _inner.ReadAsync(buffer.AsMemory(offset, count), ct); if (n > 0) { _read += n; _onRead(_read); } return n; }
        public override async ValueTask<int> ReadAsync(Memory<byte> buffer, CancellationToken ct = default) { var n = await _inner.ReadAsync(buffer, ct); if (n > 0) { _read += n; _onRead(_read); } return n; }
        public override long Seek(long offset, SeekOrigin origin) => _inner.Seek(offset, origin);
        public override void SetLength(long value) => throw new NotSupportedException();
        public override void Write(byte[] buffer, int offset, int count) => throw new NotSupportedException();
    }

    private ArchAgentService.ToolOutcome Post(string sourceId, string path, object body, HttpClient? client = null)
    {
        var req = _collector.BuildPeerRequest(sourceId, HttpMethod.Post, path);
        if (req is null) return new ArchAgentService.ToolOutcome(false, StatusError, "not a subscribed remote harness");
        req.Content = new StringContent(JsonSerializer.Serialize(body, Json), Encoding.UTF8, "application/json");
        return Exchange(sourceId, req, client);
    }

    private ArchAgentService.ToolOutcome Get(string sourceId, string path)
    {
        // A read of a peer the collector has in its unreachable backoff is answered at once
        // (openspec hub-perf-arch-state-snapshot): these GETs sit on polling paths (the
        // requests tab's pull, hub files, loops) and each used to wait out the 8 s timeout.
        // A POST — a send, a decision, an upgrade — is an act and still dials.
        var b = _collector.Backoff(sourceId);
        if (b.BackingOff)
            return new ArchAgentService.ToolOutcome(false, StatusUnreachable,
                $"{_collector.ScrubFor(sourceId, b.Detail ?? "unreachable")} (not dialled; next try in {Math.Max(0, (b.NextRetryAtMs - Now()) / 1000)} s)");
        var req = _collector.BuildPeerRequest(sourceId, HttpMethod.Get, path);
        if (req is null) return new ArchAgentService.ToolOutcome(false, StatusError, "not a subscribed remote harness");
        return Exchange(sourceId, req);
    }

    private ArchAgentService.ToolOutcome Exchange(string sourceId, HttpRequestMessage req, HttpClient? client = null)
    {
        try
        {
            using var resp = (client ?? _http).SendAsync(req).GetAwaiter().GetResult();
            var (status, detail) = Classify(resp);
            if (status != StatusOk) return new ArchAgentService.ToolOutcome(false, status, detail ?? status);
            var reply = resp.Content.ReadFromJsonSafeAsync<PeerReply>(Json, CancellationToken.None).GetAwaiter().GetResult();
            if (reply is null) return new ArchAgentService.ToolOutcome(false, StatusError, "unexpected reply body from the peer");
            return new ArchAgentService.ToolOutcome(reply.Ok, reply.Status ?? StatusError,
                _collector.ScrubFor(sourceId, reply.Detail ?? ""), reply.Data);
        }
        catch (Exception ex)
        {
            var reason = ReachReason(ex);
            _logger.Info($"[FLEET] {req.Method} {req.RequestUri?.AbsolutePath} to source {sourceId}: {reason}");
            return new ArchAgentService.ToolOutcome(false, StatusUnreachable, _collector.ScrubFor(sourceId, reason));
        }
    }

    // ---- helpers ------------------------------------------------------------------------

    private static (string Status, string? Detail) Classify(HttpResponseMessage resp) => (int)resp.StatusCode switch
    {
        >= 200 and < 300 => (StatusOk, null),
        401 => (StatusUnauthorized, "alive — credential rejected (HTTP 401)"),
        403 => (StatusUnauthorized, "alive — refused by an access gate (HTTP 403)"),
        404 => (StatusNoPeerApi, "alive — no peer API on that build (HTTP 404); upgrade it"),
        429 => (StatusUnauthorized, "alive — throttled (HTTP 429)"),
        var code => (StatusError, $"HTTP {code}"),
    };

    private static string ReachReason(Exception ex)
    {
        if (ex is TaskCanceledException or OperationCanceledException) return "timed out";
        var msg = (ex.InnerException ?? ex).Message;
        var oic = StringComparison.OrdinalIgnoreCase;
        if (msg.Contains("refused", oic)) return "connection refused";
        if (msg.Contains("host", oic) && (msg.Contains("known", oic) || msg.Contains("resolve", oic))) return "host not found";
        if (msg.Contains("timed out", oic) || msg.Contains("timeout", oic)) return "timed out";
        return Trim(msg);
    }

    private static string Trim(string s) => s.Length > 160 ? s[..160] : s;

    private static long Now() => DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
}

file static class HttpContentJson
{
    /// <summary>Reads JSON leniently: an empty body is null, never an exception.</summary>
    public static async Task<T?> ReadFromJsonSafeAsync<T>(this HttpContent content, JsonSerializerOptions opts, CancellationToken ct)
    {
        var text = await content.ReadAsStringAsync(ct);
        if (string.IsNullOrWhiteSpace(text)) return default;
        return JsonSerializer.Deserialize<T>(text, opts);
    }
}
