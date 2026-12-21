using System.Text.Json.Serialization;

namespace ClaudeWeb.Services.Babysitter;

// The Babysitter (openspec babysitter-report): what one agent's facts are, and the PURE rules that
// sort an agent into one state. Nothing in this file reads a disk, a clock or a network.

/// <summary>One message of an agent's conversation as the Babysitter read it (unix ms, or null).</summary>
public sealed record Turn(
    [property: JsonPropertyName("role")] string Role,
    [property: JsonPropertyName("text")] string Text,
    [property: JsonPropertyName("at")] long? At);

/// <summary>The driving loop of an agent, as its loop store records it.</summary>
public sealed record LoopFacts(
    [property: JsonPropertyName("kind")] string Kind,
    [property: JsonPropertyName("mode")] string Mode,
    [property: JsonPropertyName("status")] string Status,
    [property: JsonPropertyName("active")] bool Active,
    [property: JsonPropertyName("done")] int Done,
    [property: JsonPropertyName("max")] int Max,
    [property: JsonPropertyName("stopReason")] string? StopReason,
    [property: JsonPropertyName("stopDetail")] string? StopDetail,
    [property: JsonPropertyName("lastSentAt")] long LastSentAt,
    [property: JsonPropertyName("pending")] bool Pending,
    [property: JsonPropertyName("armedBy")] string? ArmedBy);

/// <summary>Everything the sweep read about one local agent. <see cref="ReadProblem"/> is set
/// when its conversation could not be read (the verdict then rests on the loop alone).
/// <see cref="LastPromptAt"/> is the time of the newest prompt anywhere in the conversation (the
/// tail in <see cref="Turns"/> may hold only the agent's own messages).</summary>
public sealed record AgentFacts(string RepoId, string Name, bool Busy, LoopFacts? Loop, IReadOnlyList<Turn> Turns, string? ReadProblem = null, long? LastPromptAt = null);

/// <summary>One row of the report.</summary>
public sealed record Row(
    [property: JsonPropertyName("machine")] string Machine,
    [property: JsonPropertyName("sourceId")] string SourceId,
    [property: JsonPropertyName("repoId")] string RepoId,
    [property: JsonPropertyName("name")] string Name,
    [property: JsonPropertyName("state")] string State,
    [property: JsonPropertyName("note")] string Note,
    [property: JsonPropertyName("since")] long? Since,
    [property: JsonPropertyName("lastTurnAt")] long? LastTurnAt,
    [property: JsonPropertyName("loop")] LoopFacts? Loop,
    [property: JsonPropertyName("why")] IReadOnlyList<string> Why,
    [property: JsonPropertyName("turns")] IReadOnlyList<Turn> Turns,
    [property: JsonPropertyName("isNew")] bool IsNew = false);

public static class BabysitterRules
{
    public const string Working = "working";
    public const string Question = "question";
    public const string Error = "error";
    public const string Capped = "capped";
    public const string WaitingSend = "waiting-send";
    public const string Stuck = "stuck";
    public const string Finished = "finished";
    public const string Idle = "idle";
    /// <summary>A machine that did not answer the hub (a machine-level row).</summary>
    public const string Dark = "dark";
    /// <summary>The hub could not tell (an older peer build, or a peer error).</summary>
    public const string Unknown = "unknown";

    /// <summary>An active driven loop with no turn running is "between turns" for this long, then stuck.</summary>
    public static readonly TimeSpan StuckAfter = TimeSpan.FromMinutes(10);
    /// <summary>A prompt this much newer than a stopped loop's last send is somebody else's: the conversation moved on.</summary>
    public const long MovedOnMs = 60_000;
    /// <summary>A stopped loop nobody touched for this long is idle history.</summary>
    public static readonly TimeSpan StaleAfter = TimeSpan.FromDays(7);
    /// <summary>An agent that finished longer ago than this is idle, not asleep.</summary>
    public static readonly TimeSpan IdleAfter = TimeSpan.FromHours(24);

    /// <summary>The states that count as "asleep": the agent is not working and something was expected of it.</summary>
    public static bool IsAsleep(string state) => state is Question or Error or Capped or WaitingSend or Stuck or Finished or Dark;
    /// <summary>The asleep states that want the Operator (finished is amber: nothing is wrong, nothing is next).</summary>
    public static bool NeedsAttention(string state) => state is Question or Error or Capped or WaitingSend or Stuck or Dark;

    public sealed record Verdict(string State, string Note, long? Since, long? LastTurnAt, IReadOnlyList<string> Why);

    /// <summary>A loop that DRIVES the agent (recipe, goal, queue). The suggestion kind only proposes;
    /// the arch kind is the arch's own loop — neither says anything about a repo agent stopping.</summary>
    public static bool Drives(LoopFacts? l) => l is not null && l.Kind is "recipe" or "goal" or "queue";

    public static Verdict Judge(AgentFacts f, long now)
    {
        var why = new List<string>();
        var loop = Drives(f.Loop) ? f.Loop : null;
        var last = f.Turns.Count > 0 ? f.Turns[^1] : null;
        var lastAt = f.Turns.Select(t => t.At).LastOrDefault(a => a is not null);
        // The last thing that happened: the newest message, or the loop's newest send.
        long? activity = lastAt;
        if (loop is not null && loop.LastSentAt > 0 && (activity is null || loop.LastSentAt > activity)) activity = loop.LastSentAt;
        long? quietMs = activity is null ? null : Math.Max(0, now - activity.Value);

        why.Add("Loop: " + (loop is null
            ? (f.Loop is null ? "none armed" : $"{f.Loop.Kind} (does not drive the agent)")
            : $"{loop.Kind}, state \"{loop.Status}\", {loop.Done} of {loop.Max} turns, mode {loop.Mode}")
            + $". Turn running: {(f.Busy ? "yes" : "no")}. Last activity: {(quietMs is null ? "unknown" : Ago(quietMs.Value) + " ago")}.");
        if (f.ReadProblem is not null) why.Add("The conversation could not be read: " + f.ReadProblem);

        Verdict V(string state, string note, string reason, long? since)
        {
            why.Add(reason);
            return new Verdict(state, note, state == Working || state == Idle ? null : since, lastAt, why);
        }

        if (f.Busy) return V(Working, "mid-task", "A turn is running, so the agent is working.", null);

        // A loop that stopped a while ago says nothing once the Operator has gone on talking to the
        // agent: a prompt newer than the loop's last send means the conversation moved on.
        var lastPrompt = f.LastPromptAt ?? f.Turns.Where(t => t.Role == "user").Select(t => t.At).LastOrDefault(a => a is not null);
        if (loop is not null && !loop.Active && loop.LastSentAt > 0 && lastPrompt is not null && lastPrompt > loop.LastSentAt + MovedOnMs)
        {
            why.Add($"The {loop.Kind} loop stopped earlier (\"{loop.Status}\") and a newer prompt followed it, so the conversation decides, not the loop.");
            loop = null;
        }

        // A loop that stopped over a week ago and was never picked up is history, not an agent asleep.
        if (loop is not null && !loop.Active && quietMs is not null && quietMs >= StaleAfter.TotalMilliseconds)
            return V(Idle, $"its {loop.Kind} loop stopped ({loop.Status}) more than a week ago",
                $"The loop stopped over {(int)StaleAfter.TotalDays} days ago and nothing happened since: idle, not counted as asleep.", null);

        if (loop is not null)
        {
            var turns = $"{loop.Done} of {loop.Max} turns";
            if (loop.Status == "escalate")
                return V(Question, string.IsNullOrWhiteSpace(loop.StopDetail) ? "asked for a human" : "asks: " + loop.StopDetail!.Trim(),
                    "The loop stopped with state \"escalate\": the agent wrote NEEDS_HUMAN.", activity);
            if (loop.Status == "error")
                return V(Error, string.IsNullOrWhiteSpace(loop.StopDetail) ? "the loop errored" : loop.StopDetail!.Trim(),
                    "The loop stopped with state \"error\".", activity);
            if (loop.Status == "capped")
                return V(Capped, $"unfinished: stopped at its turn limit ({turns})",
                    "The loop stopped with state \"capped\": it used every turn it was given and the work is not marked done.", activity);
            if (loop.Active)
            {
                if (loop.Mode == "suggest" && loop.Pending)
                    return V(WaitingSend, "the loop prepared the next prompt and waits for you to send it",
                        "The loop is in suggest mode with a prompt pending: nobody is there to press send.", activity);
                if (quietMs is null || quietMs < StuckAfter.TotalMilliseconds)
                    return V(Working, "between turns", $"The loop is active and was last busy under {(int)StuckAfter.TotalMinutes} minutes ago: between two turns.", null);
                return V(Stuck, $"the loop says it is running, but nothing has happened for {Ago(quietMs.Value)}",
                    $"The loop is active, no turn is running, and the last activity is {(int)StuckAfter.TotalMinutes}+ minutes old: a turn was cut (a restart or deploy) or the loop is hung.", activity);
            }
        }

        if (last is null)
            return V(Idle, f.ReadProblem is null ? "no conversation yet" : "conversation not readable",
                "There is no conversation to judge, so the agent is idle.", null);

        if (last.Role == "user")
        {
            if (quietMs is not null && quietMs < StuckAfter.TotalMilliseconds)
                return V(Working, "a prompt was just sent", "The last message is a prompt under 10 minutes old and no turn runs yet.", null);
            return V(Stuck, "the last prompt got no reply", "The last message is a prompt, no turn is running and no reply came: the turn was cut or never started.", activity);
        }

        if (quietMs is not null && quietMs >= IdleAfter.TotalMilliseconds)
            return V(Idle, "finished more than a day ago", $"The agent's last reply is over {(int)IdleAfter.TotalHours} hours old: idle, not counted as asleep.", null);

        var text = last.Text.TrimEnd();
        var note = loop is not null && loop.Status == "done" ? "the loop finished and verified its goal"
            : text.Contains("NEEDS_HUMAN", StringComparison.OrdinalIgnoreCase) ? "its last words ask for a human"
            : text.EndsWith('?') ? "its last words end with a question"
            : "replied, and nothing is lined up next";
        return V(Finished, note,
            loop is not null && loop.Status == "done" ? "The loop stopped with state \"done\" and nothing runs."
            : "No loop drives the agent, no turn is running, and the last message is the agent's own.", activity);
    }

    /// <summary>"7 min", "2 h 5 min", "3 d 4 h".</summary>
    public static string Ago(long ms)
    {
        var m = ms / 60_000;
        if (m < 60) return $"{m} min";
        if (m < 60 * 48) return $"{m / 60} h {m % 60} min";
        return $"{m / 1440} d {m % 1440 / 60} h";
    }
}
