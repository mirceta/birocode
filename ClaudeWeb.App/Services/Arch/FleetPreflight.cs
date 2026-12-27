namespace ClaudeWeb.Services.Arch;

/// <summary>
/// The preflight of the Agent to agent tab (openspec a2a-preflight), the pure part: one row per
/// machine, each a list of checks along the way a brief travels — does the peer answer, is the
/// credential accepted, same protocol and build, does it accept fleet sends, may this hub send to
/// it, is its gate open, is anything there in this hub's scope, can this hub pull its requests,
/// can this hub push a decision back — and the one-word verdict the Operator reads first.
/// </summary>
public static class FleetPreflight
{
    /// <param name="Ok">true = passed, false = failed, null = not applicable / unknown (an earlier check failed).</param>
    public sealed record Check(string Id, bool? Ok, string? Detail = null, long? Ms = null);

    public const string Open = "open";          // every check passed: a brief would go through
    public const string Partly = "partly";      // reachable and trusted, but something the Operator can switch stands in the way
    public const string Blocked = "blocked";    // the tunnel itself is shut: unreachable, refused, wrong build

    public const string CheckAnswers = "answers";
    public const string CheckCredential = "credential";
    public const string CheckProtocol = "protocol";
    public const string CheckBuild = "build";
    public const string CheckAcceptsSends = "acceptsSends";
    public const string CheckSendsAllowed = "sendsAllowed";
    public const string CheckGateOpen = "gateOpen";
    public const string CheckScope = "scope";
    public const string CheckPull = "pull";
    public const string CheckPush = "push";

    /// <summary>The checks whose failure means the tunnel is shut rather than merely switched off.</summary>
    private static readonly HashSet<string> Hard = new(StringComparer.Ordinal) { CheckAnswers, CheckCredential, CheckProtocol, CheckPull, CheckPush };

    public static (string Verdict, string? Why) Verdict(IReadOnlyList<Check> checks)
    {
        var failed = checks.Where(c => c.Ok == false).ToList();
        if (failed.Count == 0) return (Open, null);
        var hard = failed.FirstOrDefault(c => Hard.Contains(c.Id));
        var first = hard ?? failed[0];
        return (hard is not null ? Blocked : Partly, $"{first.Id}: {first.Detail ?? "failed"}");
    }

    /// <summary>A pushed dry-run decision names an id no harness has: "no request" back from the peer is
    /// the proof the route, the credential and the opt-in all work, with nothing changed there.</summary>
    public static Check PushCheck(bool ok, string status, string detail, long ms)
    {
        if (ok) return new Check(CheckPush, true, "the peer took the dry run (unexpected, but the route works)", ms);
        if (status == "error" && detail.Contains("no request", StringComparison.OrdinalIgnoreCase)) return new Check(CheckPush, true, "the peer answered the dry run: route, credential and opt-in work", ms);
        if (status == "not-accepting") return new Check(CheckPush, false, "the peer does not accept fleet sends (its Operator has not opted in)", ms);
        return new Check(CheckPush, false, $"{status}: {detail}", ms);
    }
}
