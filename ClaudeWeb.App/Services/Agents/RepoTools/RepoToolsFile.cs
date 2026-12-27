using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;

namespace ClaudeWeb.Services.Agents.RepoTools;

/// <summary>
/// The committable declaration of a repository's OWN tools (openspec repo-agent-tools):
/// <c>repo-tools.json</c> at the repo root, format <see cref="Format"/>, the sibling of
/// <c>local-apps.json</c>. Pure — parse, validate, fingerprint; no disk, no registry — so the
/// shape and every rule are unit-tested on their own. An invalid TOOL is kept in the list with
/// its <see cref="Tool.Problem"/> (the Tools tab shows it) and is never exposed to the agent; an
/// unreadable FILE is one <see cref="Parsed.Problem"/> and no tools.
/// </summary>
public static class RepoToolsFile
{
    public const string Format = "claude-web/repo-tools@1";
    public const string FileName = "repo-tools.json";
    public const string KindCommand = "command";
    public const string KindHttp = "http";
    public const string KindMcp = "mcp";
    public const int DefaultTimeoutSec = 60;
    public const int MaxTimeoutSec = 600;
    public static readonly Regex NameRx = new("^[a-z][a-z0-9_]{1,39}$", RegexOptions.Compiled);
    private static readonly HashSet<string> ParamTypes = new(StringComparer.Ordinal) { "string", "number", "integer", "boolean" };
    private static readonly HashSet<string> Methods = new(StringComparer.OrdinalIgnoreCase) { "GET", "POST", "PUT", "PATCH", "DELETE" };

    public sealed record Param(string Name, string Type, string? Description, bool Required);

    /// <summary>One declared tool. <see cref="Problem"/> set = invalid (listed, never exposed).</summary>
    public sealed record Tool(
        string Name, string Kind, string Description, IReadOnlyList<Param> Parameters,
        string? Command, IReadOnlyList<string> Args, string? Cwd, int TimeoutSec, IReadOnlyDictionary<string, string> Env,
        string? App, string? Method, string? Path, string? Body,
        string? ServerCommand, IReadOnlyList<string> ServerArgs, string? ServerUrl,
        string Fingerprint, string? Problem);

    public sealed record Parsed(IReadOnlyList<Tool> Tools, string? Problem);

    /// <summary>Parse the file text. <paramref name="reservedNames"/> are the common tools' names a
    /// repo tool may not shadow; <paramref name="repoPath"/> (when given) bounds <c>cwd</c>.</summary>
    public static Parsed Parse(string json, IEnumerable<string>? reservedNames = null, string? repoPath = null)
    {
        var reserved = new HashSet<string>(reservedNames ?? Array.Empty<string>(), StringComparer.Ordinal);
        JsonNode? root;
        try { root = JsonNode.Parse(json, documentOptions: new JsonDocumentOptions { AllowTrailingCommas = true, CommentHandling = JsonCommentHandling.Skip }); }
        catch (Exception ex) { return new Parsed(Array.Empty<Tool>(), $"{FileName} is not valid JSON: {ex.Message}"); }
        if (root is not JsonObject obj) return new Parsed(Array.Empty<Tool>(), $"{FileName} must be a JSON object with \"format\" and \"tools\"");
        var format = obj["format"]?.GetValue<string>();
        if (!string.Equals(format, Format, StringComparison.Ordinal))
            return new Parsed(Array.Empty<Tool>(), $"{FileName}: unknown format \"{format ?? "(missing)"}\" — this harness reads {Format}");
        if (obj["tools"] is not JsonArray arr) return new Parsed(Array.Empty<Tool>(), $"{FileName}: \"tools\" must be an array");

        var tools = new List<Tool>();
        var seen = new HashSet<string>(StringComparer.Ordinal);
        var i = 0;
        foreach (var item in arr)
        {
            i++;
            if (item is not JsonObject t)
            {
                tools.Add(Invalid($"tool_{i}", $"tools[{i - 1}] is not an object"));
                continue;
            }
            tools.Add(ParseTool(t, i - 1, reserved, seen, repoPath));
        }
        return new Parsed(tools, null);
    }

    private static Tool Invalid(string name, string problem) =>
        new(name, "?", "", Array.Empty<Param>(), null, Array.Empty<string>(), null, DefaultTimeoutSec, new Dictionary<string, string>(),
            null, null, null, null, null, Array.Empty<string>(), null, Fingerprint(name + problem), problem);

    private static Tool ParseTool(JsonObject t, int index, HashSet<string> reserved, HashSet<string> seen, string? repoPath)
    {
        var problems = new List<string>();
        var name = Str(t, "name") ?? $"tool_{index + 1}";
        if (!NameRx.IsMatch(name)) problems.Add($"name \"{name}\" must match ^[a-z][a-z0-9_]{{1,39}}$");
        else if (reserved.Contains(name)) problems.Add($"name \"{name}\" is a common harness tool — a repo tool cannot shadow it");
        else if (!seen.Add(name)) problems.Add($"name \"{name}\" is declared twice");
        var kind = (Str(t, "kind") ?? "").Trim().ToLowerInvariant();
        if (kind is not (KindCommand or KindHttp or KindMcp)) problems.Add($"kind must be {KindCommand} | {KindHttp} | {KindMcp} (got \"{kind}\")");
        var description = (Str(t, "description") ?? "").Trim();
        if (description.Length == 0) problems.Add("description is required (one line: what the tool does and when to call it)");
        if (description.Length > 1000) description = description[..1000];

        // Parameters: { name: { type, description, required } } or an array of the same with "name".
        var pars = new List<Param>();
        if (t["parameters"] is JsonObject po)
        {
            foreach (var (pn, pv) in po)
            {
                if (!NameRx.IsMatch(pn)) { problems.Add($"parameter \"{pn}\" must match ^[a-z][a-z0-9_]{{1,39}}$"); continue; }
                var ptype = (pv?["type"]?.GetValue<string>() ?? "string").Trim().ToLowerInvariant();
                if (!ParamTypes.Contains(ptype)) { problems.Add($"parameter \"{pn}\": type must be string | number | integer | boolean"); continue; }
                pars.Add(new Param(pn, ptype, pv?["description"]?.GetValue<string>(), Bool(pv?["required"])));
            }
        }
        else if (t["parameters"] is not null && t["parameters"] is not JsonObject) problems.Add("parameters must be an object { name: { type, description, required } }");

        string? command = null, cwd = null, app = null, method = null, path = null, body = null, serverCommand = null, serverUrl = null;
        var args = new List<string>(); var serverArgs = new List<string>(); var env = new Dictionary<string, string>(StringComparer.Ordinal);
        var timeout = DefaultTimeoutSec;
        if (t["timeoutSec"] is { } ts)
        {
            try { timeout = ts.GetValue<int>(); } catch { problems.Add("timeoutSec must be an integer (seconds)"); }
            if (timeout < 1 || timeout > MaxTimeoutSec) problems.Add($"timeoutSec must be 1..{MaxTimeoutSec}");
        }
        switch (kind)
        {
            case KindCommand:
                command = Str(t, "command")?.Trim();
                if (string.IsNullOrEmpty(command)) problems.Add("a command tool needs \"command\": the program to run (no shell; arguments go in \"args\")");
                args = StrList(t["args"], "args", problems);
                cwd = Str(t, "cwd");
                if (cwd is not null && repoPath is not null && ResolveUnder(repoPath, cwd) is null) problems.Add($"cwd \"{cwd}\" must stay under the repository");
                if (t["env"] is JsonObject eo)
                    foreach (var (k, v) in eo)
                    {
                        if (!Regex.IsMatch(k, "^[A-Za-z_][A-Za-z0-9_]{0,63}$")) { problems.Add($"env name \"{k}\" is not a variable name"); continue; }
                        env[k] = v?.GetValue<string>() ?? "";
                    }
                else if (t["env"] is not null) problems.Add("env must be an object { NAME: \"$HARNESS_VARIABLE\" }");
                break;
            case KindHttp:
                app = Str(t, "app")?.Trim();
                if (string.IsNullOrEmpty(app)) problems.Add("an http tool needs \"app\": the id, name or port of one of this repo's registered local apps");
                method = (Str(t, "method") ?? "GET").Trim().ToUpperInvariant();
                if (!Methods.Contains(method)) problems.Add($"method must be one of {string.Join(" | ", Methods)}");
                path = Str(t, "path");
                if (string.IsNullOrEmpty(path) || !path.StartsWith('/')) problems.Add("an http tool needs \"path\" starting with / (e.g. /search?q={q})");
                body = Str(t, "body");
                break;
            case KindMcp:
                var server = t["server"] as JsonObject;
                serverCommand = server?["command"]?.GetValue<string>()?.Trim();
                serverUrl = server?["url"]?.GetValue<string>()?.Trim();
                serverArgs = StrList(server?["args"], "server.args", problems);
                cwd = server?["cwd"]?.GetValue<string>();
                if (cwd is not null && repoPath is not null && ResolveUnder(repoPath, cwd) is null) problems.Add($"server.cwd \"{cwd}\" must stay under the repository");
                if (string.IsNullOrEmpty(serverCommand) && string.IsNullOrEmpty(serverUrl)) problems.Add("an mcp tool needs \"server\": { command, args } (stdio) or { url } (http)");
                if (!string.IsNullOrEmpty(serverUrl) && !Uri.TryCreate(serverUrl, UriKind.Absolute, out _)) problems.Add($"server.url \"{serverUrl}\" is not an absolute URL");
                break;
        }
        // Every {placeholder} used must be a declared parameter.
        foreach (var ph in Placeholders(args.Concat(new[] { path ?? "", body ?? "" })))
            if (!pars.Any(p => p.Name == ph)) problems.Add($"{{{ph}}} is used but no parameter \"{ph}\" is declared");

        return new Tool(name, kind, description, pars, command, args, cwd, timeout, env, app, method, path, body,
            serverCommand, serverArgs, serverUrl, Fingerprint(Canonical(t)), problems.Count == 0 ? null : string.Join("; ", problems));
    }

    public static IEnumerable<string> Placeholders(IEnumerable<string> texts) =>
        texts.SelectMany(s => Regex.Matches(s ?? "", @"\{([a-z][a-z0-9_]*)\}").Select(m => m.Groups[1].Value)).Distinct(StringComparer.Ordinal);

    /// <summary>A repo-relative path resolved under <paramref name="repoPath"/>; null when it escapes.</summary>
    public static string? ResolveUnder(string repoPath, string? rel)
    {
        try
        {
            var root = System.IO.Path.GetFullPath(repoPath).TrimEnd(System.IO.Path.DirectorySeparatorChar, System.IO.Path.AltDirectorySeparatorChar);
            var full = System.IO.Path.GetFullPath(System.IO.Path.Combine(root, (rel ?? "").Trim().Replace('/', System.IO.Path.DirectorySeparatorChar)));
            var fullT = full.TrimEnd(System.IO.Path.DirectorySeparatorChar, System.IO.Path.AltDirectorySeparatorChar);
            if (string.Equals(fullT, root, StringComparison.OrdinalIgnoreCase)) return root;
            return fullT.StartsWith(root + System.IO.Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase) ? fullT : null;
        }
        catch { return null; }
    }

    /// <summary>The MCP input schema of a tool: its declared parameters.</summary>
    public static JsonObject InputSchema(Tool t)
    {
        var props = new JsonObject();
        var required = new JsonArray();
        foreach (var p in t.Parameters)
        {
            props[p.Name] = new JsonObject { ["type"] = p.Type, ["description"] = p.Description ?? "" };
            if (p.Required) required.Add(p.Name);
        }
        return new JsonObject { ["type"] = "object", ["properties"] = props, ["required"] = required, ["additionalProperties"] = false };
    }

    /// <summary>SHA-256 over the tool's canonical JSON (keys sorted, recursively): a reorder is not a change.</summary>
    public static string Canonical(JsonNode? n) => n switch
    {
        JsonObject o => "{" + string.Join(",", o.OrderBy(kv => kv.Key, StringComparer.Ordinal).Select(kv => JsonSerializer.Serialize(kv.Key) + ":" + Canonical(kv.Value))) + "}",
        JsonArray a => "[" + string.Join(",", a.Select(Canonical)) + "]",
        null => "null",
        _ => n.ToJsonString(),
    };

    public static string Fingerprint(string text) => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(text)))[..16].ToLowerInvariant();

    private static string? Str(JsonObject o, string key) { try { return o[key]?.GetValue<string>(); } catch { return o[key]?.ToJsonString(); } }
    private static bool Bool(JsonNode? n) { if (n is null) return false; try { return n.GetValue<bool>(); } catch { return string.Equals(n.ToString(), "true", StringComparison.OrdinalIgnoreCase); } }
    private static List<string> StrList(JsonNode? n, string what, List<string> problems)
    {
        var list = new List<string>();
        if (n is null) return list;
        if (n is not JsonArray a) { problems.Add($"{what} must be an array of strings"); return list; }
        foreach (var x in a) { try { list.Add(x?.GetValue<string>() ?? ""); } catch { list.Add(x?.ToJsonString() ?? ""); } }
        return list;
    }
}
