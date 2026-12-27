using System.Diagnostics;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace ClaudeWeb.Services.Agents.RepoTools;

/// <summary>
/// Executes a repo tool (openspec repo-agent-tools, design D2 / D5). A COMMAND tool is one
/// process — the program and its arguments through <c>ArgumentList</c> (no shell), the checkout
/// (or a <c>cwd</c> under it) as working directory, the harness process environment plus the
/// variables the file names (<c>$NAME</c> = pass the harness's NAME through), a timeout and an
/// output cap. An HTTP tool is one request to one of the agent's OWN registered local apps on
/// loopback. Nothing here grants a right the agent's shell does not already have.
/// </summary>
public static class RepoToolRunner
{
    public const int OutputCap = 64 * 1024;
    private static readonly HttpClient Http = new(new HttpClientHandler { AllowAutoRedirect = false }) { Timeout = Timeout.InfiniteTimeSpan };

    public sealed record Outcome(bool Ok, string Status, string Detail, object? Data);

    /// <summary>Substitute <c>{name}</c> placeholders from the call's arguments; <paramref name="encode"/> transforms each value.</summary>
    public static (string? Text, string? Error) Substitute(string? template, RepoToolsFile.Tool tool, JsonObject args, Func<string, string>? encode = null)
    {
        if (template is null) return (null, null);
        string? error = null;
        var text = System.Text.RegularExpressions.Regex.Replace(template, @"\{([a-z][a-z0-9_]*)\}", m =>
        {
            var name = m.Groups[1].Value;
            var p = tool.Parameters.FirstOrDefault(x => x.Name == name);
            if (p is null) { error ??= $"{{{name}}} is not a declared parameter"; return m.Value; }
            var v = ArgText(args[name]);
            if (v is null)
            {
                if (p.Required) error ??= $"parameter \"{name}\" is required";
                return "";
            }
            return encode is null ? v : encode(v);
        });
        return error is null ? (text, null) : (null, error);
    }

    public static string? ArgText(JsonNode? n) => n switch
    {
        null => null,
        JsonValue v when v.TryGetValue<string>(out var s) => s,
        JsonValue v when v.TryGetValue<bool>(out var b) => b ? "true" : "false",
        _ => n.ToJsonString(),
    };

    /// <summary>Missing required parameters, as one sentence (null when all are there).</summary>
    public static string? MissingRequired(RepoToolsFile.Tool tool, JsonObject args)
    {
        var missing = tool.Parameters.Where(p => p.Required && args[p.Name] is null).Select(p => p.Name).ToList();
        return missing.Count == 0 ? null : $"required parameter{(missing.Count == 1 ? "" : "s")} missing: {string.Join(", ", missing)}";
    }

    public static Outcome RunCommand(RepoToolsFile.Tool tool, string repoPath, JsonObject args)
    {
        if (MissingRequired(tool, args) is { } miss) return new Outcome(false, "error", miss, null);
        var cwd = RepoToolsFile.ResolveUnder(repoPath, tool.Cwd);
        if (cwd is null) return new Outcome(false, "error", $"cwd \"{tool.Cwd}\" is outside the repository", null);
        var argv = new List<string>();
        foreach (var a in tool.Args)
        {
            var (text, err) = Substitute(a, tool, args);
            if (err is not null) return new Outcome(false, "error", err, null);
            argv.Add(text ?? "");
        }
        // A relative program path with a directory part is resolved under the checkout; a bare name goes to PATH.
        var program = tool.Command ?? "";
        if ((program.Contains('/') || program.Contains('\\')) && !Path.IsPathRooted(program))
            program = RepoToolsFile.ResolveUnder(repoPath, program) ?? program;

        var psi = new ProcessStartInfo
        {
            FileName = program, WorkingDirectory = cwd, UseShellExecute = false, CreateNoWindow = true,
            RedirectStandardOutput = true, RedirectStandardError = true, RedirectStandardInput = true,
            StandardOutputEncoding = Encoding.UTF8, StandardErrorEncoding = Encoding.UTF8,
        };
        foreach (var a in argv) psi.ArgumentList.Add(a);
        var envNotes = new List<string>();
        foreach (var (k, v) in tool.Env)
        {
            if (v.StartsWith('$'))
            {
                var src = v[1..];
                var val = Environment.GetEnvironmentVariable(src);
                if (val is null) envNotes.Add($"{k}: harness has no {src} (left unset)");
                else psi.Environment[k] = val;
            }
            else psi.Environment[k] = v;
        }
        psi.Environment["CLAUDE_WEB_REPO"] = repoPath;
        psi.Environment["CLAUDE_WEB_TOOL"] = tool.Name;

        var stdout = new StringBuilder(); var stderr = new StringBuilder();
        var truncated = false;
        void Take(StringBuilder sb, string? line)
        {
            if (line is null) return;
            lock (sb)
            {
                if (sb.Length >= OutputCap) { truncated = true; return; }
                sb.AppendLine(line.Length > OutputCap - sb.Length ? line[..(OutputCap - sb.Length)] : line);
            }
        }
        var sw = Stopwatch.StartNew();
        Process proc;
        try
        {
            proc = new Process { StartInfo = psi, EnableRaisingEvents = true };
            proc.OutputDataReceived += (_, e) => Take(stdout, e.Data);
            proc.ErrorDataReceived += (_, e) => Take(stderr, e.Data);
            proc.Start();
            try { proc.StandardInput.Close(); } catch { /* no stdin */ }
            proc.BeginOutputReadLine();
            proc.BeginErrorReadLine();
        }
        catch (Exception ex)
        {
            return new Outcome(false, "error", $"could not start {tool.Command}: {ex.Message}", new { command = tool.Command, args = argv, cwd });
        }
        var timedOut = false;
        if (!proc.WaitForExit(tool.TimeoutSec * 1000))
        {
            timedOut = true;
            try { proc.Kill(entireProcessTree: true); } catch { /* already gone */ }
            try { proc.WaitForExit(2000); } catch { /* best effort */ }
        }
        else proc.WaitForExit(); // flush the async readers
        sw.Stop();
        var exit = timedOut ? (int?)null : proc.ExitCode;
        var ok = !timedOut && exit == 0;
        var status = timedOut ? "timeout" : exit == 0 ? "ok" : $"exit-{exit}";
        var outText = stdout.ToString(); var errText = stderr.ToString();
        var detail = timedOut ? $"{tool.Name} did not finish within {tool.TimeoutSec} s and was killed"
            : ok ? (outText.Trim().Length > 0 ? Head(outText) : $"{tool.Name} finished (exit 0, no output)")
            : $"{tool.Name} exited {exit}: {Head(errText.Trim().Length > 0 ? errText : outText)}";
        return new Outcome(ok, status, detail, new
        {
            tool = tool.Name, kind = tool.Kind, command = tool.Command, args = argv, cwd, exitCode = exit, timedOut,
            durationMs = sw.ElapsedMilliseconds, stdout = outText, stderr = errText, truncated, env = envNotes,
        });
    }

    public static async Task<Outcome> CallHttpAsync(RepoToolsFile.Tool tool, int port, string appName, JsonObject args)
    {
        if (MissingRequired(tool, args) is { } miss) return new Outcome(false, "error", miss, null);
        var (path, perr) = Substitute(tool.Path, tool, args, Uri.EscapeDataString);
        if (perr is not null) return new Outcome(false, "error", perr, null);
        var (body, berr) = Substitute(tool.Body, tool, args, v => JsonEncodedText.Encode(v).ToString());
        if (berr is not null) return new Outcome(false, "error", berr, null);
        var url = $"http://127.0.0.1:{port}{path}";
        var sw = Stopwatch.StartNew();
        try
        {
            using var req = new HttpRequestMessage(new HttpMethod(tool.Method ?? "GET"), url);
            if (body is not null) req.Content = new StringContent(body, Encoding.UTF8, "application/json");
            using var cts = new CancellationTokenSource(TimeSpan.FromSeconds(tool.TimeoutSec));
            using var res = await Http.SendAsync(req, HttpCompletionOption.ResponseHeadersRead, cts.Token);
            var text = await res.Content.ReadAsStringAsync(cts.Token);
            var truncated = text.Length > OutputCap;
            if (truncated) text = text[..OutputCap];
            sw.Stop();
            var code = (int)res.StatusCode;
            var ok = res.IsSuccessStatusCode;
            return new Outcome(ok, ok ? "ok" : $"http-{code}", ok ? Head(text, $"{tool.Name}: HTTP {code} from {appName}, empty body") : $"{tool.Name}: HTTP {code} from {appName} — {Head(text)}",
                new { tool = tool.Name, kind = tool.Kind, app = appName, url, method = tool.Method, status = code, body = text, truncated, durationMs = sw.ElapsedMilliseconds, contentType = res.Content.Headers.ContentType?.ToString() });
        }
        catch (OperationCanceledException)
        {
            return new Outcome(false, "timeout", $"{tool.Name}: {appName} did not answer {url} within {tool.TimeoutSec} s", new { tool = tool.Name, app = appName, url });
        }
        catch (Exception ex)
        {
            return new Outcome(false, "error", $"{tool.Name}: {appName} unreachable at {url} — {(ex.InnerException ?? ex).Message}. Is the app running? (my_local_apps action start)", new { tool = tool.Name, app = appName, url });
        }
    }

    private static string Head(string s, string empty = "(empty)")
    {
        var t = s.Trim();
        if (t.Length == 0) return empty;
        return t.Length <= 600 ? t : t[..600] + " …";
    }
}
