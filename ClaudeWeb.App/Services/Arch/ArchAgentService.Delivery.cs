using System.Text.Json;
using ClaudeWeb.Services.Chat;
using ClaudeWeb.Services.Repositories;

namespace ClaudeWeb.Services.Arch;

/// <summary>Honest delivery to a local repo agent (fleet task 221de90e, openspec honest-delivery): the live session,
/// a send that is "sent" only with proof that the message is in that session, and a read that never passes off a
/// missing conversation as an empty one. See <see cref="ArchDelivery"/>.</summary>
public partial class ArchAgentService
{
    /// <summary>How long a local send waits for the message to appear in the live session before answering.</summary>
    public static TimeSpan DeliveryTimeout = TimeSpan.FromSeconds(30);
    /// <summary>The same for a send arriving through the peer API (the hub's fleet call times out at 8 s).</summary>
    public static TimeSpan PeerDeliveryTimeout = TimeSpan.FromSeconds(6);

    public const string Undelivered = "undelivered";
    public const string NoSession = "no-session";
    public const string Unconfirmed = "unconfirmed";
    public const string EmptySession = "empty-session";
    public const string NoConversation = "no-conversation";

    /// <summary>The conversation the dock shows and the agent's next turn runs in — repairing a stale main pointer on
    /// the way (logged), so the dock, the sender and the reader all name the same session.</summary>
    internal ArchDelivery.Resolution LiveSessionOf(RepositoryRegistry.RepositoryInfo repo)
    {
        bool Usable(string sid)
        {
            try { return SessionOwnership.BelongsTo(repo.Provider, sid, repo.Path); } catch { return false; }
        }
        bool Foreign(string sid) => _main?.Foreign(sid) ?? false;
        var dock = _dock.GetAll().Where(t => t.RepoId == repo.Id && !string.IsNullOrWhiteSpace(t.SessionId))
            .OrderByDescending(t => t.Dashboard).ThenByDescending(t => t.CreatedAt).Select(t => t.SessionId);
        var r = ArchDelivery.Resolve(_main?.Get(repo.Id), dock, _runs.Get(repo.Id)?.SessionId, Usable, Foreign);
        if (r.PointerStale && r.SessionId is not null) _main?.RepairIfUnusable(repo.Id, r.SessionId, Usable);
        return r;
    }

    /// <summary>Watches a send's run until the message is provably in the session (proof: the session id and the
    /// message's position in its transcript), the run ended without it (undelivered, with the CLI's reason), or the
    /// timeout passed (unconfirmed).</summary>
    private (string Status, string? SessionId, int Position, string? Reason) AwaitDelivery(RunSession run, RepositoryRegistry.RepositoryInfo repo,
        string? sessionId, string text, Func<string?> lastError, TimeSpan timeout)
    {
        var needle = ArchDelivery.Needle(text);
        var until = DateTime.UtcNow + timeout;
        while (true)
        {
            var sid = run.SessionId ?? sessionId;
            if (!string.IsNullOrWhiteSpace(sid))
            {
                try
                {
                    var at = ArchDelivery.ProofIndex(_sessions.GetMessages(repo.Path, sid), needle);
                    if (at >= 0) return ("sent", sid, at, null);
                }
                catch { /* a transcript being written can fail to parse for a moment */ }
            }
            if (run.Status != "running")
                return (Undelivered, sid, -1, lastError() ?? $"the turn ended ({run.Status}) before the message reached the conversation");
            if (DateTime.UtcNow >= until)
                return (Unconfirmed, sid, -1, $"the turn started but the message was not seen in session {(sid is null ? "(none yet)" : ArchDelivery.Short(sid))} within {timeout.TotalSeconds:0} s");
            Thread.Sleep(300);
        }
    }

    /// <summary>An emit that forwards every event to the run's stream and keeps the last error message.</summary>
    private static Func<object, Task> CapturingErrors(Func<object, Task> inner, Action<string> onError) => async o =>
    {
        try
        {
            var e = JsonSerializer.SerializeToElement(o);
            if (e.ValueKind == JsonValueKind.Object && e.TryGetProperty("type", out var t) && t.GetString() == "error"
                && e.TryGetProperty("message", out var m) && m.GetString() is { Length: > 0 } msg)
                onError(msg);
        }
        catch { /* never let observing break the stream */ }
        await inner(o);
    };

    /// <summary>Records one send attempt on the calling conversation (the goal's Subagents view and read_goal_transcript
    /// show them) and passes the outcome through unchanged.</summary>
    public ToolOutcome RecordSendAttempt(string? convId, string tool, string? machine, string? target, ToolOutcome o)
    {
        try
        {
            string? Str(JsonElement e, string k) => e.ValueKind == JsonValueKind.Object && e.TryGetProperty(k, out var v) && v.ValueKind == JsonValueKind.String ? v.GetString() : null;
            var d = o.Data is null ? default : JsonSerializer.SerializeToElement(o.Data);
            int? index = d.ValueKind == JsonValueKind.Object && d.TryGetProperty("delivery", out var del) && del.ValueKind == JsonValueKind.Object
                && del.TryGetProperty("messageIndex", out var mi) && mi.TryGetInt32(out var n) ? n : null;
            var who = Str(d, "name") ?? target ?? "?";
            var label = string.IsNullOrWhiteSpace(machine) || machine == "self" ? who : $"{machine}/{who}";
            var reason = o.Ok ? null : (Str(d, "reason") ?? o.Detail);
            _state.RecordSendAttempt(KeyOrDefault(convId), new ArchStateStore.SendAttempt(Now(), tool, label, o.Status, Str(d, "sessionId"), index, reason is null ? null : Truncate(reason, 300)));
        }
        catch (Exception ex) { _logger.Error($"[ARCH] could not record a send attempt: {ex.Message}"); }
        return o;
    }

    /// <summary>The send attempts of a conversation, newest last, as the goal view shows them.</summary>
    public IReadOnlyList<object> SendAttemptViews(string convId, int max = 20) =>
        _state.SendAttemptsOf(convId).TakeLast(max).Select(a => (object)new
        {
            at = a.At, tool = a.Tool, target = a.Target, status = a.Status, sessionId = a.SessionId, messageIndex = a.MessageIndex, reason = a.Reason,
        }).ToList();
}
