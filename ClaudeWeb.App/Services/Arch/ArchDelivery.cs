using ClaudeWeb.Services.Chat;

namespace ClaudeWeb.Services.Arch;

/// <summary>
/// Honest delivery to a local repo agent (fleet task 221de90e, openspec honest-delivery) — the pure half.
///
/// Root cause it answers: the arch resolved a repo agent's conversation to its MAIN-conversation pointer first, and
/// that pointer can go stale — it was seeded once from the dock tab and only follows turns that resume it, so when the
/// dock moved to a new thread the pointer kept naming the old one, whose transcript the CLI later cleaned up. Every
/// send then ran <c>--resume &lt;missing&gt;</c>; the CLI refused before starting a turn, yet the tool had already said
/// "sent"; and read_transcript read the missing file as "ok, 0 messages".
///
/// The LIVE session is the one the dock shows and the agent's next turn runs in, and only one the CLI accepts (its
/// transcript exists and belongs to this checkout): the dock's main tab first, then the main pointer, then the running
/// session. Subagent sessions never count. The resolution names every id it considered.
/// </summary>
public static class ArchDelivery
{
    public const string SourceDock = "dock";
    public const string SourcePointer = "main-pointer";
    public const string SourceRun = "run";
    public const string SourceNew = "new";

    /// <summary><paramref name="SessionId"/> null + <paramref name="Problem"/> null = the agent never had a conversation
    /// (a send may start one); null + a problem = it had one but none of the recorded ids is usable.</summary>
    public sealed record Resolution(string? SessionId, string Source, IReadOnlyList<string> Considered, string? Problem, bool PointerStale);

    public static Resolution Resolve(string? pointer, IEnumerable<string?> dockSessions, string? runSession, Func<string, bool> usable, Func<string, bool> foreign)
    {
        var considered = new List<string>();
        void Note(string? s) { if (!string.IsNullOrWhiteSpace(s) && !considered.Contains(s)) considered.Add(s); }
        bool Ok(string? s) => !string.IsNullOrWhiteSpace(s) && !foreign(s) && usable(s);
        var pointerStale = !string.IsNullOrWhiteSpace(pointer) && !usable(pointer);

        foreach (var s in dockSessions.Where(s => !string.IsNullOrWhiteSpace(s) && !foreign(s!)))
        {
            Note(s);
            if (Ok(s)) { Note(pointer); return new Resolution(s, SourceDock, considered, null, pointerStale); }
        }
        Note(pointer);
        if (Ok(pointer)) return new Resolution(pointer, SourcePointer, considered, null, false);
        Note(runSession);
        if (Ok(runSession)) return new Resolution(runSession, SourceRun, considered, null, pointerStale);
        if (considered.Count == 0) return new Resolution(null, SourceNew, considered, null, false);
        return new Resolution(null, SourceNew, considered, $"none of its recorded conversations can be resumed (missing transcript or another repository): {string.Join(", ", considered.Select(Short))}", pointerStale);
    }

    /// <summary>A short, whitespace-normalised probe of the sent text, to find it in the transcript.</summary>
    public static string Needle(string text)
    {
        var norm = string.Join(' ', (text ?? "").Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries));
        return norm.Length > 60 ? norm[..60] : norm;
    }

    /// <summary>Where the sent text landed: the index of the LAST user message containing the needle, else -1.</summary>
    public static int ProofIndex(IReadOnlyList<ChatMessage> messages, string needle)
    {
        if (string.IsNullOrEmpty(needle)) return -1;
        for (var i = messages.Count - 1; i >= 0; i--)
        {
            var m = messages[i];
            if (!string.Equals(m.Role, "user", StringComparison.OrdinalIgnoreCase)) continue;
            var t = string.Join(' ', (m.Text ?? "").Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries));
            if (t.Contains(needle, StringComparison.Ordinal)) return i;
        }
        return -1;
    }

    public static string Short(string s) => s.Length > 8 ? s[..8] : s;
}
