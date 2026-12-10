using System.Text.Json;
using System.Text.Json.Nodes;
using ClaudeWeb.Services.Autopilot;
using ClaudeWeb.Services.Chat;

namespace ClaudeWeb.Services.Arch;

/// <summary>
/// Reading a GOAL CONVERSATION's own transcript from the arch side (fleet task 0cfc51de,
/// openspec read-goal-transcript): the pure half behind <c>read_goal_transcript</c> and the
/// arch-conversation branch of <c>read_transcript</c>. The arch could read a repo agent's
/// conversation but never a goal conversation's — so when a goal misbehaved nobody could audit
/// its sends. This folds the goal conversation's messages and its tool-call history into ONE
/// ordered list of items — the Operator's and the loop's prompts, every tool call with its
/// (shortened) arguments and the status its result returned, and the arch instance's replies —
/// pages it (tail + before), caps every body, and resolves a goal id or a conversation id to
/// the conversation and its pinned session. Everything here is framework-free and unit-tested;
/// the service binds it to the state store, the session reader and the audit.
/// </summary>
public static class ArchGoalTranscripts
{
    public const int DefaultTail = 30;
    public const int MaxTail = 60;
    public const int TextChars = 1500;
    public const int ArgsChars = 400;
    public const int ResultChars = 300;
    public const string KindText = "text";
    public const string KindToolCall = "tool_call";
    public const string KindToolResult = "tool_result";
    public const string ArchPrefix = "mcp__arch__";

    /// <summary>One transcript item: <c>N</c> is its 1-based position in the whole conversation
    /// (the paging key); <c>Role</c> user | assistant | tool; <c>Kind</c> text | tool_call |
    /// tool_result; <c>Actor</c> on user items (human | wake | goal …); <c>Tool</c> the short tool
    /// name; <c>Status</c> what a tool result returned (sent | busy | claimed | ok | error …).</summary>
    public sealed record Item(int N, string Role, string Kind, long? At, string? Actor, string? Tool, string? Status, string? Text, string? Args, string? CallId, int Turn);

    /// <summary>The whole conversation folded into items, in order: each user prompt, then the
    /// tool calls of that turn (call, then its result) in the order they were made, then the
    /// assistant's reply. Calls recorded before any prompt (turn 0) come first.</summary>
    public static List<Item> Build(IReadOnlyList<ChatMessage> messages, IReadOnlyList<ToolCallRecord> calls)
    {
        var byTurn = calls.GroupBy(c => c.Turn).ToDictionary(g => g.Key, g => g.OrderBy(c => c.At ?? DateTime.MinValue).ToList());
        var items = new List<Item>();
        var n = 0;
        void AddCalls(int turn)
        {
            if (!byTurn.Remove(turn, out var list)) return;
            foreach (var c in list)
            {
                var tool = ShortName(c.Name);
                items.Add(new Item(++n, "assistant", KindToolCall, Unix(c.At), null, tool, null, null, Shorten(c.Input?.ToJsonString() ?? "{}", ArgsChars), c.Id, turn));
                items.Add(new Item(++n, "tool", KindToolResult, Unix(c.ResultAt), null, tool, StatusOf(c), c.Ok is null ? "(no result recorded — still running or cut off)" : Shorten(ResultText(c), ResultChars), null, c.Id, turn));
            }
        }
        AddCalls(0);
        var turn = 0;
        foreach (var m in messages)
        {
            if (m.Role == "user" && !m.Synthetic && !string.IsNullOrWhiteSpace(m.Text))
            {
                turn++;
                items.Add(new Item(++n, "user", KindText, Unix(m.Timestamp), m.Actor ?? "human", null, null, Shorten(m.Text, TextChars), null, null, turn));
                AddCalls(turn);
                continue;
            }
            if (m.Role == "assistant")
            {
                AddCalls(turn);
                if (string.IsNullOrWhiteSpace(m.Text)) continue;
                items.Add(new Item(++n, "assistant", KindText, Unix(m.Timestamp), m.Synthetic ? "synthetic" : null, null, null, Shorten(m.Text, TextChars), null, null, turn));
                continue;
            }
            if (!string.IsNullOrWhiteSpace(m.Text))
                items.Add(new Item(++n, m.Role, KindText, Unix(m.Timestamp), m.Actor, null, null, Shorten(m.Text, TextChars), null, null, turn));
        }
        // Calls of turns the messages never reached (a transcript cut mid-turn): keep them at the end.
        foreach (var t in byTurn.Keys.OrderBy(k => k).ToList()) AddCalls(t);
        return items;
    }

    /// <summary>A page of items: the last <paramref name="tail"/> items whose position is below
    /// <paramref name="before"/> (null = the end). Returns the page, the total, and the
    /// position to pass as <c>before</c> for the previous page (null when nothing is earlier).</summary>
    public static (List<Item> Page, int Total, int? EarlierBefore, int From, int To) Page(IReadOnlyList<Item> items, int? tail, int? before)
    {
        var n = Math.Clamp(tail is null or <= 0 ? DefaultTail : tail.Value, 1, MaxTail);
        var upTo = before is { } b && b > 0 ? Math.Min(b - 1, items.Count) : items.Count;   // positions 1..upTo are eligible
        var from = Math.Max(1, upTo - n + 1);
        var page = upTo <= 0 ? new List<Item>() : items.Skip(from - 1).Take(upTo - from + 1).ToList();
        int? earlier = from > 1 ? from : null;
        return (page, items.Count, earlier, page.Count == 0 ? 0 : from, page.Count == 0 ? 0 : upTo);
    }

    /// <summary>What a tool result says: the <c>status</c> of a harness tool's JSON envelope
    /// (sent | busy | claimed | started | ok …), else ok / error, else pending.</summary>
    public static string StatusOf(ToolCallRecord c)
    {
        if (c.Ok is null) return "pending";
        if (c.Name.StartsWith(ArchPrefix, StringComparison.Ordinal) && !string.IsNullOrWhiteSpace(c.Result))
        {
            try
            {
                var t = c.Result.TrimStart();
                if (t.StartsWith('{') && JsonNode.Parse(c.Result) is JsonObject o && o["status"] is JsonValue sv && sv.TryGetValue<string>(out var s) && !string.IsNullOrWhiteSpace(s))
                    return s;
            }
            catch { /* not the envelope — fall through */ }
        }
        return c.Ok == true ? "ok" : "error";
    }

    /// <summary>The readable part of a harness tool's result: its <c>detail</c> line when the
    /// result is the envelope, else the raw text.</summary>
    public static string ResultText(ToolCallRecord c)
    {
        var r = c.Result ?? "";
        if (c.Name.StartsWith(ArchPrefix, StringComparison.Ordinal))
        {
            try
            {
                if (r.TrimStart().StartsWith('{') && JsonNode.Parse(r) is JsonObject o && o["detail"] is JsonValue dv && dv.TryGetValue<string>(out var d) && !string.IsNullOrWhiteSpace(d))
                    return d;
            }
            catch { /* raw */ }
        }
        return r;
    }

    public static string ShortName(string name) => name.StartsWith(ArchPrefix, StringComparison.Ordinal) ? name[ArchPrefix.Length..] : name;

    public static string Shorten(string s, int max)
    {
        var t = (s ?? "").Replace("\r\n", "\n");
        return t.Length <= max ? t : t[..max] + $"… [+{t.Length - max} chars]";
    }

    private static long? Unix(DateTime? t) => t is { } d ? new DateTimeOffset(DateTime.SpecifyKind(d, d.Kind == DateTimeKind.Unspecified ? DateTimeKind.Utc : d.Kind)).ToUnixTimeMilliseconds() : null;

    /// <summary>What a reference names: an arch conversation id (<c>@arch:xxxxxxxx</c> or its
    /// 8-hex suffix), or a goal id (exact, or a unique prefix of at least 4 chars). Returns the
    /// conversation id and the goal (null for a plain conversation), or an error.</summary>
    public static (string? ConversationId, ArchStateStore.ArchGoal? Goal, string? Error) Resolve(ArchStateStore state, string? reference)
    {
        var r = (reference ?? "").Trim();
        if (r.Length == 0) return (null, null, "give a goal id (list_arch_goals / list_conversations) or an arch conversation id (@arch:xxxxxxxx)");
        if (ArchStateStore.IsConversationId(r))
        {
            if (!state.HasConversation(r)) return (null, null, $"no arch conversation \"{r}\" on this harness (a purged goal's record is gone; its export may be on the hub under arch/goals/<goalId>/)");
            return (r, state.GoalOf(r), null);
        }
        if (state.FindGoal(r) is { } exact) return (exact.ConversationId, exact, null);
        var goals = state.Goals();
        var hits = r.Length >= 4 ? goals.Where(g => g.Id.StartsWith(r, StringComparison.OrdinalIgnoreCase)).ToList() : new List<ArchStateStore.ArchGoal>();
        if (hits.Count == 1) return (hits[0].ConversationId, hits[0], null);
        if (hits.Count > 1) return (null, null, $"\"{r}\" matches {hits.Count} goals ({string.Join(", ", hits.Select(h => h.Id))}); give the full id");
        var asConv = ArchStateStore.DefaultConversationId + ":" + r;
        if (ArchStateStore.IsConversationId(asConv) && state.HasConversation(asConv)) return (asConv, state.GoalOf(asConv), null);
        return (null, null, $"no goal or arch conversation \"{r}\" on this harness — list_conversations(filter: all) shows every id, archived ones included; a PURGED goal's record is gone (its export may be on the hub under arch/goals/<goalId>/)");
    }

    /// <summary>The goal's bucket for the reply: running | held | finished | archived | chat.</summary>
    public static string Bucket(ArchStateStore.ArchGoal? g, bool held)
    {
        if (g is null) return "chat";
        if (g.Running) return held ? "held" : "running";
        return g.Archived ? "archived" : "finished";
    }

    /// <summary>The item as the tool and the API return it.</summary>
    public static object View(Item i) => new
    {
        n = i.N, role = i.Role, kind = i.Kind, at = i.At, actor = i.Actor, turn = i.Turn, tool = i.Tool, status = i.Status, text = i.Text, args = i.Args, callId = i.CallId,
    };

    public static string Json(object o) => JsonSerializer.Serialize(o);
}
