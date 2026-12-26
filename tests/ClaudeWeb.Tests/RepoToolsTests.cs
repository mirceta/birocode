using System.Net;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using ClaudeWeb.Models;
using ClaudeWeb.Services.Agents;
using ClaudeWeb.Services.Agents.RepoTools;
using ClaudeWeb.Services.Logging;
using ClaudeWeb.Services.Repositories;
using ClaudeWeb.Services.TaskGraph;
using ClaudeWeb.Services.Tools;
using Xunit;

namespace ClaudeWeb.Tests;

/// <summary>
/// openspec repo-agent-tools — tools only one repo agent has, declared in repo-tools.json at
/// its repo root: the file's rules, stat-on-use reload, the structural scope (repo A's tools are
/// not repo B's), a real command run with substitution / cwd / env / timeout, an http tool against
/// a real loopback listener, the Operator's approval setting, a declared mcp server in the turn
/// config, and a broken file that keeps the common tools.
/// </summary>
public sealed class RepoToolsTests : IDisposable
{
    private readonly string _dir = Path.Combine(Path.GetTempPath(), "cw-repo-tools-" + Guid.NewGuid().ToString("N"));
    private readonly string _aPath, _bPath;
    private readonly RepositoryRegistry _registry;
    private readonly string _aId, _bId;
    private readonly Logger _logger = new();
    private readonly List<(string Repo, string Op, string Phase, string Title, string Detail)> _events = new();

    public RepoToolsTests()
    {
        Directory.CreateDirectory(_dir);
        _aPath = Path.Combine(_dir, "repo-a"); _bPath = Path.Combine(_dir, "repo-b");
        Directory.CreateDirectory(Path.Combine(_aPath, "tools")); Directory.CreateDirectory(_bPath);
        _registry = new RepositoryRegistry(new AppConfig(), _logger, Path.Combine(_dir, "data"));
        _aId = _registry.Add(_aPath, "repo-a").Id;
        _bId = _registry.Add(_bPath, "repo-b").Id;
    }
    public void Dispose() { try { Directory.Delete(_dir, true); } catch { /* best effort */ } }

    private RepoToolsStore Store() => new(_logger, RepoAgentMcpServer.CommonToolNames) { Events = (r, op, ph, ti, de) => _events.Add((r, op, ph, ti, de)) };
    private RepoToolAcks Acks() => new(_logger, Path.Combine(_dir, "acks"));
    private RepoToolsCatalog Catalog(RepoToolsStore? store = null, RepoToolAcks? acks = null) => new(store ?? Store(), acks ?? Acks(),
        id => _registry.GetAll().FirstOrDefault(r => r.Id == id) is { } r ? new RepoFacts(r.Id, r.Name, r.Path, r.Handle) : null,
        id => _registry.GetAll().FirstOrDefault(r => r.Id == id)?.LocalApps ?? Array.Empty<RepositoryRegistry.LocalAppInfo>());
    private RepoAgentMcpServer Server(RepoToolsCatalog? cat = null) => new(new RepoAgentToolbox(new TaskGraphService(_logger, Path.Combine(_dir, "graph"))), cat ?? Catalog());

    private void WriteFile(string repoPath, string json, DateTime? mtime = null)
    {
        var p = Path.Combine(repoPath, RepoToolsFile.FileName);
        File.WriteAllText(p, json);
        File.SetLastWriteTimeUtc(p, mtime ?? DateTime.UtcNow);
    }

    private const string Good = """
        {
          "format": "claude-web/repo-tools@1",
          "tools": [
            { "name": "say", "kind": "command", "description": "echo through node",
              "command": "node", "args": ["-e", "console.log('hi ' + process.argv[1] + ' in ' + process.cwd() + ' env=' + (process.env.X_PASS||'-') + ' lit=' + (process.env.LIT||'-'))", "{who}"],
              "cwd": "tools", "timeoutSec": 20, "env": { "X_PASS": "$CW_TEST_PASS", "LIT": "fixed" },
              "parameters": { "who": { "type": "string", "description": "a name", "required": true } } },
            { "name": "ping_app", "kind": "http", "description": "GET the app", "app": "console", "method": "GET", "path": "/hello?name={name}",
              "parameters": { "name": { "type": "string", "required": true } } },
            { "name": "db", "kind": "mcp", "description": "a stdio server", "server": { "command": "node", "args": ["tools/db.mjs"] } }
          ]
        }
        """;

    private static JsonObject Rpc(string method, JsonObject? @params = null, int id = 1) => new() { ["jsonrpc"] = "2.0", ["id"] = id, ["method"] = method, ["params"] = @params };
    private static List<string> Names(JsonNode? reply) => reply!["result"]!["tools"]!.AsArray().Select(t => t!["name"]!.GetValue<string>()).ToList();
    private static JsonElement Json(object? o) => JsonSerializer.SerializeToElement(o);

    // ---- the file ------------------------------------------------------------------------------

    [Fact]
    public void A_valid_file_parses_three_kinds_and_fingerprints_ignore_key_order()
    {
        var p = RepoToolsFile.Parse(Good, RepoAgentMcpServer.CommonToolNames(), _aPath);
        Assert.Null(p.Problem);
        Assert.Equal(new[] { "say", "ping_app", "db" }, p.Tools.Select(t => t.Name));
        Assert.All(p.Tools, t => Assert.Null(t.Problem));
        var say = p.Tools[0];
        Assert.Equal("command", say.Kind); Assert.Equal("node", say.Command); Assert.Equal("tools", say.Cwd); Assert.Equal(20, say.TimeoutSec);
        Assert.Equal("$CW_TEST_PASS", say.Env["X_PASS"]);
        Assert.Single(say.Parameters); Assert.True(say.Parameters[0].Required);
        var schema = RepoToolsFile.InputSchema(say);
        Assert.Equal("string", schema["properties"]!["who"]!["type"]!.GetValue<string>());
        Assert.Equal("who", schema["required"]![0]!.GetValue<string>());
        // Same tool, keys in another order → the same fingerprint (a reformat is not a change).
        var reordered = RepoToolsFile.Parse("""{"tools":[{"description":"a stdio server","server":{"args":["tools/db.mjs"],"command":"node"},"kind":"mcp","name":"db"}],"format":"claude-web/repo-tools@1"}""");
        Assert.Equal(p.Tools[2].Fingerprint, reordered.Tools[0].Fingerprint);
        Assert.NotEqual(p.Tools[0].Fingerprint, p.Tools[1].Fingerprint);
    }

    [Fact]
    public void Invalid_files_and_invalid_tools_say_why_and_are_never_exposed()
    {
        Assert.Contains("not valid JSON", RepoToolsFile.Parse("{ nope").Problem);
        Assert.Contains("unknown format", RepoToolsFile.Parse("""{"format":"something@9","tools":[]}""").Problem);
        Assert.Contains("\"tools\" must be an array", RepoToolsFile.Parse("""{"format":"claude-web/repo-tools@1","tools":{}}""").Problem);

        var p = RepoToolsFile.Parse("""
            {"format":"claude-web/repo-tools@1","tools":[
              {"name":"my_effort","kind":"command","description":"shadow","command":"x"},
              {"name":"Bad Name","kind":"command","description":"d","command":"x"},
              {"name":"dup","kind":"command","description":"d","command":"x"},
              {"name":"dup","kind":"command","description":"d","command":"x"},
              {"name":"escape","kind":"command","description":"d","command":"x","cwd":"../elsewhere"},
              {"name":"holes","kind":"command","description":"d","command":"x","args":["{nope}"]},
              {"name":"weird","kind":"teleport","description":"d"},
              {"name":"slow","kind":"command","description":"d","command":"x","timeoutSec":9999},
              {"name":"web","kind":"http","description":"d","app":"a","path":"no-slash"},
              {"name":"srv","kind":"mcp","description":"d","server":{}},
              {"name":"fine","kind":"command","description":"d","command":"x"}
            ]}
            """, RepoAgentMcpServer.CommonToolNames(), _aPath);
        Assert.Null(p.Problem);
        var by = p.Tools.Where(t => t.Name != "dup").ToDictionary(t => t.Name, t => t.Problem);
        Assert.Contains("common harness tool", by["my_effort"]);
        Assert.Contains("must match", by["Bad Name"]);
        Assert.Contains("declared twice", p.Tools.Where(t => t.Name == "dup").Select(t => t.Problem).Last());
        Assert.Contains("must stay under the repository", by["escape"]);
        Assert.Contains("{nope}", by["holes"]);
        Assert.Contains("kind must be", by["weird"]);
        Assert.Contains("timeoutSec", by["slow"]);
        Assert.Contains("starting with /", by["web"]);
        Assert.Contains("needs \"server\"", by["srv"]);
        Assert.Null(by["fine"]);

        // Only the valid one reaches the agent; the invalid ones are listed for the Tools tab with their problem.
        WriteFile(_aPath, """{"format":"claude-web/repo-tools@1","tools":[{"name":"my_effort","kind":"command","description":"shadow","command":"x"},{"name":"fine","kind":"command","description":"d","command":"x"}]}""");
        var cat = Catalog();
        Assert.Equal(new[] { "fine" }, cat.McpTools(_aId).Select(t => t!["name"]!.GetValue<string>()));
        var tab = Json(cat.TabJson(_aId));
        Assert.Equal(2, tab.GetProperty("tools").GetArrayLength());
        Assert.Contains("common harness tool", tab.GetProperty("tools")[0].GetProperty("problem").GetString());
        var refused = cat.Call(_aId, "my_effort", new JsonObject());   // the catalogue never runs an invalid tool
        Assert.NotNull(refused); Assert.False(refused!.Ok); Assert.Equal("invalid", refused.Status);
    }

    // ---- discovery -----------------------------------------------------------------------------

    [Fact]
    public void The_store_reads_on_use_and_reloads_when_the_file_changes_or_goes()
    {
        var store = Store();
        var none = store.Load(_aId, _aPath);
        Assert.False(none.Exists); Assert.Empty(none.Tools); Assert.Null(none.Problem);
        Assert.Empty(_events);   // a missing file is not news

        WriteFile(_aPath, Good, DateTime.UtcNow.AddMinutes(-2));
        var v1 = store.Load(_aId, _aPath);
        Assert.True(v1.Exists); Assert.Equal(3, v1.Tools.Count);
        Assert.Single(_events); Assert.Equal(("repo-tools", "done"), (_events[0].Op, _events[0].Phase)); Assert.Contains("declared", _events[0].Title);
        Assert.Same(v1, store.Load(_aId, _aPath));   // unchanged file → the cached view, no re-parse, no event

        WriteFile(_aPath, """{"format":"claude-web/repo-tools@1","tools":[{"name":"only","kind":"command","description":"d","command":"node"}]}""", DateTime.UtcNow.AddMinutes(-1));
        var v2 = store.Load(_aId, _aPath);
        Assert.Equal(new[] { "only" }, v2.Tools.Select(t => t.Name));
        Assert.Equal(2, _events.Count); Assert.Contains("changed", _events[1].Title);

        WriteFile(_aPath, "{ broken", DateTime.UtcNow);
        var v3 = store.Load(_aId, _aPath);
        Assert.Empty(v3.Tools); Assert.Contains("not valid JSON", v3.Problem);
        Assert.Equal("error", _events[2].Phase);

        File.Delete(Path.Combine(_aPath, RepoToolsFile.FileName));
        var v4 = store.Load(_aId, _aPath);
        Assert.False(v4.Exists); Assert.Null(v4.Problem);
        Assert.Contains("removed", _events[3].Title);
    }

    // ---- scope ---------------------------------------------------------------------------------

    [Fact]
    public void Repo_A_tools_are_on_A_list_only_and_unknown_to_B()
    {
        WriteFile(_aPath, Good);
        var server = Server();
        var common = RepoAgentMcpServer.CommonToolNames().ToList();

        var a = Names(server.Handle(Rpc("tools/list"), _aId).Body);
        Assert.Equal(common.Count + 2, a.Count);   // command + http; the mcp kind is a server, not a tool here
        Assert.Contains("say", a); Assert.Contains("ping_app", a); Assert.DoesNotContain("db", a);
        var sayTool = server.Handle(Rpc("tools/list"), _aId).Body!["result"]!["tools"]!.AsArray().First(t => t!["name"]!.GetValue<string>() == "say")!;
        Assert.EndsWith(RepoToolsCatalog.DescriptionTag, sayTool["description"]!.GetValue<string>());

        var b = Names(server.Handle(Rpc("tools/list"), _bId).Body);
        Assert.Equal(common, b);
        var call = server.Handle(Rpc("tools/call", new JsonObject { ["name"] = "say", ["arguments"] = new JsonObject { ["who"] = "x" } }), _bId).Body!;
        Assert.Equal(-32602, call["error"]!["code"]!.GetValue<int>());   // unknown tool for B
        Assert.Equal(common, Names(server.Handle(Rpc("tools/list"), null).Body));   // no identity → common only
    }

    // ---- running -------------------------------------------------------------------------------

    [Fact]
    public void A_command_tool_runs_under_the_checkout_with_substitution_env_passthrough_and_data()
    {
        WriteFile(_aPath, Good);
        Environment.SetEnvironmentVariable("CW_TEST_PASS", "through");
        try
        {
            var server = Server();
            var reply = server.Handle(Rpc("tools/call", new JsonObject { ["name"] = "say", ["arguments"] = new JsonObject { ["who"] = "Ada Lovelace" } }), _aId).Body!;
            var text = reply["result"]!["content"]![0]!["text"]!.GetValue<string>();
            var o = JsonDocument.Parse(text).RootElement;
            Assert.True(o.GetProperty("ok").GetBoolean(), text);
            Assert.Equal("ok", o.GetProperty("status").GetString());
            var stdout = o.GetProperty("data").GetProperty("stdout").GetString()!;
            Assert.Contains("hi Ada Lovelace", stdout);                                   // one argv entry, spaces kept (no shell)
            Assert.Contains(Path.Combine(_aPath, "tools"), stdout, StringComparison.OrdinalIgnoreCase);   // cwd under the checkout
            Assert.Contains("env=through", stdout);                                       // $CW_TEST_PASS passed through by name
            Assert.Contains("lit=fixed", stdout);
            Assert.Equal(0, o.GetProperty("data").GetProperty("exitCode").GetInt32());
            Assert.False(reply["result"]!["isError"]!.GetValue<bool>());

            var missing = server.Handle(Rpc("tools/call", new JsonObject { ["name"] = "say", ["arguments"] = new JsonObject() }), _aId).Body!;
            var m = JsonDocument.Parse(missing["result"]!["content"]![0]!["text"]!.GetValue<string>()).RootElement;
            Assert.False(m.GetProperty("ok").GetBoolean());
            Assert.Contains("required parameter missing: who", m.GetProperty("detail").GetString());
        }
        finally { Environment.SetEnvironmentVariable("CW_TEST_PASS", null); }
    }

    [Fact]
    public void A_command_that_overruns_its_timeout_is_killed_and_reported()
    {
        WriteFile(_aPath, """{"format":"claude-web/repo-tools@1","tools":[{"name":"sleepy","kind":"command","description":"d","command":"node","args":["-e","setTimeout(()=>{}, 20000)"],"timeoutSec":1}]}""");
        var r = Catalog().Call(_aId, "sleepy", new JsonObject())!;
        Assert.False(r.Ok); Assert.Equal("timeout", r.Status);
        Assert.Contains("1 s", r.Detail);
        Assert.True(Json(r.Data).GetProperty("timedOut").GetBoolean());
    }

    [Fact]
    public async Task An_http_tool_calls_only_one_of_the_repos_own_registered_apps()
    {
        WriteFile(_aPath, Good);
        var cat = Catalog();
        // Not registered yet → refused with the way to register, nothing called.
        var unregistered = cat.Call(_aId, "ping_app", new JsonObject { ["name"] = "x" })!;
        Assert.False(unregistered.Ok); Assert.Contains("not one of repo-a's registered local apps", unregistered.Detail);

        var port = FreePort();
        using var listener = new HttpListener();
        listener.Prefixes.Add($"http://127.0.0.1:{port}/");
        listener.Start();
        var serve = Task.Run(async () =>
        {
            var ctx = await listener.GetContextAsync();
            var bytes = Encoding.UTF8.GetBytes("{\"hello\":\"" + ctx.Request.QueryString["name"] + "\"}");
            ctx.Response.ContentType = "application/json"; ctx.Response.OutputStream.Write(bytes); ctx.Response.Close();
            return ctx.Request.Url!.PathAndQuery;
        });
        _registry.AddLocalApp(_aId, "console", port, "repo", RepositoryRegistry.OperatorActor);
        var r = cat.Call(_aId, "ping_app", new JsonObject { ["name"] = "A & B" })!;
        var seen = await serve.WaitAsync(TimeSpan.FromSeconds(10));
        Assert.True(r.Ok, r.Detail); Assert.Equal("ok", r.Status);
        Assert.Equal("/hello?name=A%20%26%20B", seen);   // {name} URL-encoded
        Assert.Contains("\"hello\":\"A & B\"", Json(r.Data).GetProperty("body").GetString());
        Assert.Equal(200, Json(r.Data).GetProperty("status").GetInt32());
        listener.Stop();
    }

    // ---- approval ------------------------------------------------------------------------------

    [Fact]
    public void New_and_changed_marks_and_the_approval_setting_gate_exposure()
    {
        WriteFile(_aPath, Good, DateTime.UtcNow.AddMinutes(-3));
        var acks = Acks();
        var cat = Catalog(acks: acks);
        var tab = Json(cat.TabJson(_aId));
        Assert.All(tab.GetProperty("tools").EnumerateArray(), t => Assert.Equal("new", t.GetProperty("state").GetString()));
        Assert.Equal(3, tab.GetProperty("pending").GetInt32());
        Assert.Equal(2, cat.McpTools(_aId).Count);   // off by default: new tools are callable at once

        cat.Acknowledge(_aId, null);
        tab = Json(cat.TabJson(_aId));
        Assert.All(tab.GetProperty("tools").EnumerateArray(), t => Assert.Equal("acknowledged", t.GetProperty("state").GetString()));
        Assert.Equal(0, tab.GetProperty("pending").GetInt32());

        // The setting on: a changed tool is hidden and its call answers awaiting-approval; the others stay.
        acks.SetRequireApproval(true);
        WriteFile(_aPath, Good.Replace("echo through node", "echo through node (v2)"), DateTime.UtcNow.AddMinutes(-2));
        tab = Json(cat.TabJson(_aId));
        var say = tab.GetProperty("tools").EnumerateArray().First(t => t.GetProperty("name").GetString() == "say");
        Assert.Equal("changed", say.GetProperty("state").GetString()); Assert.False(say.GetProperty("callable").GetBoolean());
        Assert.Equal(new[] { "ping_app" }, cat.McpTools(_aId).Select(t => t!["name"]!.GetValue<string>()));
        var r = cat.Call(_aId, "say", new JsonObject { ["who"] = "x" })!;
        Assert.False(r.Ok); Assert.Equal("awaiting-approval", r.Status);
        Assert.NotNull(cat.McpServers(_aId));

        cat.Acknowledge(_aId, new[] { "say" });
        Assert.Equal(2, cat.McpTools(_aId).Count);
        Assert.True(cat.Call(_aId, "say", new JsonObject { ["who"] = "x" })!.Ok);

        // A brand-new tool under the setting: hidden until approved; the acks file survives a reload.
        WriteFile(_aPath, Good.Replace("echo through node", "echo through node (v2)").Replace("\"name\": \"db\"", "\"name\": \"db2\""), DateTime.UtcNow.AddMinutes(-1));
        var again = Catalog(acks: Acks());
        Assert.True(again.Acks.RequireApproval);
        Assert.Null(again.McpServers(_aId));   // db2 is new → not in the turn config yet
        Assert.Equal(2, again.McpTools(_aId).Count);   // say (v2, approved) + ping_app
    }

    // ---- declared mcp servers + fleet ----------------------------------------------------------

    [Fact]
    public void A_declared_mcp_server_joins_that_repos_turn_config_only_and_the_fleet_record_is_read_only()
    {
        WriteFile(_aPath, Good);
        var cat = Catalog();
        var tools = new ToolsConfigStore(_logger, Path.Combine(_dir, "tools-data")) { RepoServers = cat.McpServers };
        var a = tools.BuildMcpConfigJson(_aId)!;
        var db = JsonNode.Parse(a)!["mcpServers"]!["repo:db"]!;
        Assert.Equal("node", db["command"]!.GetValue<string>());
        Assert.Equal(_aPath, db["cwd"]!.GetValue<string>());
        Assert.Null(tools.BuildMcpConfigJson(_bId));   // B: no harness servers wired here, no repo servers → no config

        var fleet = Json(cat.FleetJson(_aId));
        Assert.Equal(3, fleet.GetProperty("count").GetInt32());
        Assert.Equal(new[] { "say", "ping_app", "db" }, fleet.GetProperty("names").EnumerateArray().Select(x => x.GetString()));
        Assert.Null(cat.FleetJson(_bId));   // no file → null (unknown / none), never an invented empty list
    }

    [Fact]
    public void A_broken_file_keeps_the_common_tools_and_shows_the_problem()
    {
        WriteFile(_aPath, "{ this is not json");
        var cat = Catalog();
        var server = Server(cat);
        Assert.Equal(RepoAgentMcpServer.CommonToolNames().ToList(), Names(server.Handle(Rpc("tools/list"), _aId).Body));
        var tab = Json(cat.TabJson(_aId));
        Assert.True(tab.GetProperty("exists").GetBoolean());
        Assert.Contains("not valid JSON", tab.GetProperty("problem").GetString());
        Assert.Equal(0, tab.GetProperty("tools").GetArrayLength());
        Assert.Contains("not valid JSON", Json(cat.FleetJson(_aId)).GetProperty("problem").GetString());
    }

    private static int FreePort()
    {
        var l = new System.Net.Sockets.TcpListener(IPAddress.Loopback, 0);
        l.Start(); var p = ((IPEndPoint)l.LocalEndpoint).Port; l.Stop(); return p;
    }
}
