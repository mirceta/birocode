using System.Text.Json;
using System.Text.Json.Nodes;
using ClaudeWeb.Models;
using ClaudeWeb.Services.Agents;
using ClaudeWeb.Services.Logging;
using ClaudeWeb.Services.Repositories;
using ClaudeWeb.Services.StructuredAsk;
using ClaudeWeb.Services.TaskGraph;
using Xunit;

namespace ClaudeWeb.Tests;

/// <summary>
/// openspec agent-local-apps-self-service — a repo agent manages its OWN local apps through the
/// harness: <c>register_local_app</c>, <c>update_local_app</c>, <c>remove_local_app</c>,
/// <c>export_local_apps</c>, <c>import_local_apps</c>, against a REAL registry and a REAL
/// discovery cache in a temp data dir (the same two records the Local tab writes), with the
/// attribution stamp, the Event Console lines, the guards (harness port, folder outside the
/// repo, duplicate port, harness apps) and the structural "only your own repo" scope.
/// </summary>
public sealed class RepoAgentLocalAppsManageTests : IDisposable
{
    private readonly string _dir = Path.Combine(Path.GetTempPath(), "cw-apps-manage-" + Guid.NewGuid().ToString("N"));
    private readonly string _prgPath, _otherPath;
    private readonly RepositoryRegistry _registry;
    private readonly LocalAppDiscoveryCache _cache;
    private readonly string _prgId, _otherId;
    private readonly List<(string Repo, string Op, string Phase, string Title, string Detail)> _events = new();
    private readonly List<(string Tool, string Repo, string Outcome)> _audit = new();

    public RepoAgentLocalAppsManageTests()
    {
        Directory.CreateDirectory(_dir);
        _prgPath = Path.Combine(_dir, "prg");
        _otherPath = Path.Combine(_dir, "other");
        Directory.CreateDirectory(Path.Combine(_prgPath, "apps", "admin"));
        Directory.CreateDirectory(Path.Combine(_prgPath, "apps", "api"));
        Directory.CreateDirectory(_otherPath);
        var logger = new Logger();
        _registry = new RepositoryRegistry(new AppConfig(), logger, Path.Combine(_dir, "data"));
        _prgId = _registry.Add(_prgPath, "prg").Id;
        _otherId = _registry.Add(_otherPath, "other").Id;
        _registry.AddLocalApp(_otherId, "Other console", 5300, "repo", RepositoryRegistry.OperatorActor);
        _cache = new LocalAppDiscoveryCache(logger, Path.Combine(_dir, "cache"));
    }
    public void Dispose() { try { Directory.Delete(_dir, true); } catch { /* best effort */ } }

    private sealed class FakeOps : ILocalAppOps
    {
        public HashSet<int> Listening = new();
        public bool IsListening(int port) => Listening.Contains(port);
        public (int? Pid, string? Error) Launch(string startCommand, string folder) => (4242, null);
        public (int? Pid, string? Error) Stop(int port) { Listening.Remove(port); return (777, null); }
        public bool WaitForPortFree(int port, TimeSpan timeout) => true;
    }

    private readonly FakeOps _ops = new();

    private RepoAgentToolbox Toolbox(bool registry = true)
    {
        var g = new TaskGraphService(new Logger(), Path.Combine(_dir, "graph"));
        return new RepoAgentToolbox(g, (src, repo) => "spacex/" + repo, () => 100)
        {
            Environment = new RepoAgentEnvironment
            {
                Repo = id => _registry.GetAll().FirstOrDefault(r => r.Id == id) is { } r ? new RepoFacts(r.Id, r.Name, r.Path, r.Handle) : null,
                RegisteredApps = id => _registry.GetAll().FirstOrDefault(r => r.Id == id)?.LocalApps ?? Array.Empty<RepositoryRegistry.LocalAppInfo>(),
                Discovery = _cache,
                AppRegistry = registry ? _registry : null,
                LocalAppOps = _ops,
                Events = (r, op, phase, title, detail) => _events.Add((r, op, phase, title, detail)),
                Audit = (tool, repoId, _, outcome) => _audit.Add((tool, repoId, outcome)),
                HarnessPort = 5099,
            },
        };
    }

    private IReadOnlyList<RepositoryRegistry.LocalAppInfo> PrgApps => _registry.GetAll().First(r => r.Id == _prgId).LocalApps;
    private IReadOnlyList<RepositoryRegistry.LocalAppInfo> OtherApps => _registry.GetAll().First(r => r.Id == _otherId).LocalApps;
    private LocalAppFinding? Finding(int port) => _cache.Load(_prgId)?.Report.Apps.FirstOrDefault(a => a.Port == port);
    private static JsonElement Json(object? o) => JsonSerializer.SerializeToElement(o);

    // ---- register ---------------------------------------------------------------------------------

    [Fact]
    public void Register_writes_the_registry_and_the_cache_stamps_the_agent_and_tells_the_console()
    {
        var t = Toolbox();
        var r = t.RegisterLocalApp(_prgId, "Admin console", 5300, "apps/admin", "npm run dev", "npm run build", null);

        Assert.True(r.Ok, r.Detail);
        Assert.Equal("registered", r.Status);
        var reg = Assert.Single(PrgApps, a => a.Kind == "repo");
        Assert.Equal("admin-console", reg.Id);
        Assert.Equal(5300, reg.Port);
        Assert.Equal("agent:prg", reg.UpdatedBy);
        Assert.NotNull(reg.UpdatedAt);
        var f = Finding(5300)!;
        Assert.Equal("apps/admin", f.Folder);
        Assert.Equal("npm run dev", f.StartCommand);
        Assert.Equal("npm run build", f.BuildCommand);
        Assert.Contains("registered by agent:prg", f.Evidence);
        var data = Json(r.Data);
        Assert.Equal("admin-console", data.GetProperty("id").GetString());
        Assert.Equal(Path.Combine(_prgPath, "apps", "admin"), data.GetProperty("folder").GetString());
        Assert.Equal("agent:prg", data.GetProperty("updatedBy").GetString());
        Assert.Equal($"http://127.0.0.1:5099/api/localview/{_prgId}/app/admin-console/", data.GetProperty("servedAt").GetString());
        Assert.Contains("Local tab", r.Detail);
        var ev = Assert.Single(_events);
        Assert.Equal(("register", "done", "Register · Admin console (agent)"), (ev.Op, ev.Phase, ev.Title));
        Assert.Contains("agent:prg", ev.Detail);
        Assert.Contains(_audit, a => a.Tool == "register_local_app" && a.Repo == _prgId);

        // my_local_apps reads the same two records: the new app is the next answer, startable.
        var list = t.MyLocalApps(_prgId, "list", "5300");
        Assert.Equal("not-listening", list.Status);
        Assert.Contains("npm run dev", list.Detail);
        var start = t.MyLocalApps(_prgId, "start", "admin-console");
        Assert.Equal("launched", start.Status);
    }

    [Fact]
    public void Register_keeps_a_given_id_defaults_the_folder_to_the_repo_root_and_registers_without_a_command()
    {
        var r = Toolbox().RegisterLocalApp(_prgId, "Public API", 5400, null, null, null, "api");
        Assert.True(r.Ok, r.Detail);
        Assert.Equal("api", PrgApps.Single(a => a.Kind == "repo").Id);
        Assert.Equal("", Finding(5400)!.Folder);
        Assert.Equal("", Finding(5400)!.StartCommand);
        Assert.Contains("once a start command is set", r.Detail);
    }

    [Fact]
    public void Register_refuses_a_missing_name_or_port_the_harness_port_a_folder_outside_the_repo_and_a_missing_folder()
    {
        var t = Toolbox();
        Assert.Equal("error", t.RegisterLocalApp(_prgId, " ", 5300, null, null, null, null).Status);
        Assert.Equal("error", t.RegisterLocalApp(_prgId, "x", null, null, null, null, null).Status);
        Assert.Equal("error", t.RegisterLocalApp(_prgId, "x", 70000, null, null, null, null).Status);
        var harness = t.RegisterLocalApp(_prgId, "x", 5099, null, null, null, null);
        Assert.Equal("error", harness.Status); Assert.Contains("harness itself", harness.Detail);
        var outside = t.RegisterLocalApp(_prgId, "x", 5300, "../other", null, null, null);
        Assert.Equal("error", outside.Status); Assert.Contains("leaves your repo", outside.Detail);
        var missing = t.RegisterLocalApp(_prgId, "x", 5300, "apps/nope", null, null, null);
        Assert.Equal("error", missing.Status); Assert.Contains("does not exist", missing.Detail);
        Assert.DoesNotContain(PrgApps, a => a.Kind == "repo");
        Assert.Null(_cache.Load(_prgId));
        Assert.Empty(_events);
    }

    [Fact]
    public void Register_refuses_a_port_or_id_already_registered_for_this_repo_and_points_at_update()
    {
        var t = Toolbox();
        Assert.True(t.RegisterLocalApp(_prgId, "Admin console", 5300, "apps/admin", "npm run dev", null, null).Ok);
        var dup = t.RegisterLocalApp(_prgId, "Another", 5300, null, null, null, null);
        Assert.Equal("conflict", dup.Status);
        Assert.Contains("update_local_app app=admin-console", dup.Detail);
        var dupId = t.RegisterLocalApp(_prgId, "Another", 5301, null, null, null, "admin-console");
        Assert.Equal("conflict", dupId.Status);
        Assert.Single(PrgApps, a => a.Kind == "repo");
    }

    // ---- only your own repo -----------------------------------------------------------------------

    [Fact]
    public void An_agent_only_ever_touches_its_own_repo_the_other_repo_is_untouched_and_an_unknown_identity_is_refused()
    {
        var t = Toolbox();
        var before = OtherApps.ToList();
        Assert.True(t.RegisterLocalApp(_prgId, "Admin console", 5300, "apps/admin", "npm run dev", null, null).Ok);   // :5300 is also "other"'s port — no clash across repos
        Assert.True(t.UpdateLocalApp(_prgId, "5300", "Admin", null, null, null, null).Ok);
        Assert.True(t.RemoveLocalApp(_prgId, "admin-console", false).Ok);
        Assert.Equal(before, OtherApps.ToList());
        Assert.Null(_cache.Load(_otherId));

        Assert.Equal("error", t.RegisterLocalApp(null, "x", 5300, null, null, null, null).Status);
        Assert.Equal("error", t.RegisterLocalApp("nope", "x", 5300, null, null, null, null).Status);
        Assert.Equal("error", t.UpdateLocalApp("nope", "x", "y", null, null, null, null).Status);
        Assert.Equal("error", t.RemoveLocalApp("nope", "x", false).Status);
        Assert.Equal("error", t.ExportLocalApps("nope", null, false).Status);
        Assert.Equal("error", t.ImportLocalApps("nope", null, false, false).Status);
        // The "other" repo's app cannot be named from prg's identity: resolve is per repo.
        Assert.Equal("not-found", t.RemoveLocalApp(_prgId, "Other console", false).Status);
    }

    [Fact]
    public void Without_a_registry_the_write_tools_say_so_and_the_read_tool_still_works()
    {
        var t = Toolbox(registry: false);
        var r = t.RegisterLocalApp(_prgId, "x", 5300, null, null, null, null);
        Assert.Equal("unavailable", r.Status);
        Assert.Contains("register_local_app", r.Detail);
        Assert.True(t.MyLocalApps(_prgId, "list", null).Ok);
    }

    // ---- update -----------------------------------------------------------------------------------

    [Fact]
    public void Update_changes_only_the_given_fields_keeps_the_id_moves_the_cache_row_on_a_port_change_and_restamps()
    {
        var t = Toolbox();
        t.RegisterLocalApp(_prgId, "Admin console", 5300, "apps/admin", "npm run dev", "npm run build", null);
        _events.Clear();

        var r = t.UpdateLocalApp(_prgId, "Admin console", null, 5310, null, "npm start", null);
        Assert.True(r.Ok, r.Detail);
        Assert.Equal("updated", r.Status);
        var reg = PrgApps.Single(a => a.Kind == "repo");
        Assert.Equal("admin-console", reg.Id);
        Assert.Equal("Admin console", reg.Name);
        Assert.Equal(5310, reg.Port);
        Assert.Equal("agent:prg", reg.UpdatedBy);
        Assert.Null(Finding(5300));
        var f = Finding(5310)!;
        Assert.Equal("apps/admin", f.Folder);          // kept
        Assert.Equal("npm start", f.StartCommand);     // changed
        Assert.Equal("npm run build", f.BuildCommand); // kept
        Assert.Contains("port 5300 → 5310", r.Detail);
        Assert.Contains("start → \"npm start\"", r.Detail);
        Assert.Equal("Update · Admin console (agent)", Assert.Single(_events).Title);

        // A registered-but-never-discovered app gets its folder and command this way.
        _registry.AddLocalApp(_prgId, "Public API", 5400, "repo", RepositoryRegistry.OperatorActor, "api");
        var r2 = t.UpdateLocalApp(_prgId, "api", null, null, "apps/api", "dotnet run", null);
        Assert.True(r2.Ok, r2.Detail);
        Assert.Equal("apps/api", Finding(5400)!.Folder);
        Assert.Equal("dotnet run", Finding(5400)!.StartCommand);
        Assert.Equal("agent:prg", PrgApps.Single(a => a.Id == "api").UpdatedBy);   // the Operator's row, now the agent's change
        Assert.Equal("launched", t.MyLocalApps(_prgId, "start", "api").Status);
    }

    [Fact]
    public void Update_refuses_harness_apps_unknown_apps_unregistered_findings_nothing_to_change_and_a_taken_port()
    {
        var t = Toolbox();
        t.RegisterLocalApp(_prgId, "Admin console", 5300, "apps/admin", "npm run dev", null, null);
        t.RegisterLocalApp(_prgId, "Public API", 5400, "apps/api", null, null, null);
        _cache.Save(_prgId, LocalAppExposureReport.Parse("""{"apps":[{"name":"worker","port":5500,"folder":"apps","evidence":"x","startCommand":"node w.mjs","buildCommand":""}]}"""), DateTimeOffset.UtcNow);

        Assert.Equal("always-on", t.UpdateLocalApp(_prgId, "understanding", "x", null, null, null, null).Status);
        Assert.Equal("not-found", t.UpdateLocalApp(_prgId, "ghost", "x", null, null, null, null).Status);
        Assert.Equal("error", t.UpdateLocalApp(_prgId, null, "x", null, null, null, null).Status);
        var unreg = t.UpdateLocalApp(_prgId, "5500", "x", null, null, null, null);
        Assert.Equal("unregistered", unreg.Status); Assert.Contains("register_local_app", unreg.Detail);
        Assert.Equal("error", t.UpdateLocalApp(_prgId, "admin-console", null, null, null, null, null).Status);
        Assert.Equal("conflict", t.UpdateLocalApp(_prgId, "admin-console", null, 5400, null, null, null).Status);
        Assert.Equal("error", t.UpdateLocalApp(_prgId, "admin-console", null, 5099, null, null, null).Status);
        Assert.Equal("error", t.UpdateLocalApp(_prgId, "admin-console", null, null, "../../x", null, null).Status);
        Assert.Equal(5300, PrgApps.Single(a => a.Id == "admin-console").Port);
    }

    // ---- remove -----------------------------------------------------------------------------------

    [Fact]
    public void Remove_drops_the_registration_and_the_cache_row_or_keeps_the_row_on_request_and_never_a_harness_app()
    {
        var t = Toolbox();
        t.RegisterLocalApp(_prgId, "Admin console", 5300, "apps/admin", "npm run dev", null, null);
        t.RegisterLocalApp(_prgId, "Public API", 5400, "apps/api", "dotnet run", null, "api");
        _ops.Listening.Add(5300);
        _events.Clear();

        var r = t.RemoveLocalApp(_prgId, "5300", false);
        Assert.True(r.Ok, r.Detail);
        Assert.Equal("removed", r.Status);
        Assert.DoesNotContain(PrgApps, a => a.Id == "admin-console");
        Assert.Null(Finding(5300));
        Assert.Contains("still listening", r.Detail);      // removing a registration stops nothing
        Assert.Equal("Remove · Admin console (agent)", Assert.Single(_events).Title);

        var kept = t.RemoveLocalApp(_prgId, "api", true);
        Assert.Equal("removed", kept.Status);
        Assert.DoesNotContain(PrgApps, a => a.Id == "api");
        Assert.NotNull(Finding(5400));
        var list = t.MyLocalApps(_prgId, "list", null);
        Assert.Contains("(unregistered)", list.Detail);

        Assert.Equal("always-on", t.RemoveLocalApp(_prgId, "goal", false).Status);
        Assert.Equal("not-found", t.RemoveLocalApp(_prgId, "ghost", false).Status);
        Assert.Equal("error", t.RemoveLocalApp(_prgId, null, false).Status);
        Assert.Equal(2, PrgApps.Count(a => a.Kind == "harness"));
    }

    // ---- export / import --------------------------------------------------------------------------

    [Fact]
    public void Export_writes_a_committable_file_with_relative_folders_and_refuses_to_clobber_or_leave_the_repo()
    {
        var t = Toolbox();
        t.RegisterLocalApp(_prgId, "Admin console", 5300, "apps/admin", "npm run dev", "npm run build", null);
        t.RegisterLocalApp(_prgId, "Public API", 5400, null, null, null, "api");

        var r = t.ExportLocalApps(_prgId, null, false);
        Assert.True(r.Ok, r.Detail);
        Assert.Equal("exported", r.Status);
        var full = Path.Combine(_prgPath, LocalAppExport.DefaultPath);
        Assert.True(File.Exists(full));
        var doc = JsonDocument.Parse(File.ReadAllText(full)).RootElement;
        Assert.Equal(LocalAppExport.Format, doc.GetProperty("format").GetString());
        Assert.Equal("prg", doc.GetProperty("repo").GetString());
        Assert.Equal("agent:prg", doc.GetProperty("exportedBy").GetString());
        var apps = doc.GetProperty("apps");
        Assert.Equal(2, apps.GetArrayLength());     // harness apps are not in the file
        Assert.Equal("admin-console", apps[0].GetProperty("id").GetString());
        Assert.Equal("apps/admin", apps[0].GetProperty("folder").GetString());
        Assert.Equal("npm run dev", apps[0].GetProperty("startCommand").GetString());
        Assert.Equal("", apps[1].GetProperty("folder").GetString());
        Assert.Contains("no start command recorded for Public API", r.Detail);

        Assert.Equal("exists", t.ExportLocalApps(_prgId, null, false).Status);
        Assert.Equal("exported", t.ExportLocalApps(_prgId, "ops/apps.json", true).Status);
        Assert.True(File.Exists(Path.Combine(_prgPath, "ops", "apps.json")));
        Assert.Equal("error", t.ExportLocalApps(_prgId, "../escape.json", true).Status);
        Assert.Equal("error", t.ExportLocalApps(_prgId, Path.Combine(_dir, "abs.json"), true).Status);
        Assert.False(File.Exists(Path.Combine(_dir, "escape.json")));
    }

    [Fact]
    public void Import_registers_a_fresh_checkout_from_the_file_updates_what_differs_skips_what_is_unsafe_and_replace_prunes()
    {
        var t = Toolbox();
        File.WriteAllText(Path.Combine(_prgPath, "local-apps.json"), """
        {
          "format": "claude-web/local-apps@1",
          "repo": "prg",
          "apps": [
            { "id": "admin-console", "name": "Admin console", "port": 5300, "folder": "apps/admin", "startCommand": "npm run dev", "buildCommand": "npm run build" },
            { "id": "api", "name": "Public API", "port": 5400, "folder": "apps/api", "startCommand": "dotnet run" },
            { "name": "Harness clash", "port": 5099, "folder": "" },
            { "name": "Escape", "port": 5600, "folder": "../other" }
          ]
        }
        """);
        var dry = t.ImportLocalApps(_prgId, null, false, true);
        Assert.Equal("dry-run", dry.Status);
        Assert.DoesNotContain(PrgApps, a => a.Kind == "repo");
        Assert.Contains("2 added", dry.Detail); Assert.Contains("2 skipped", dry.Detail);

        var r = t.ImportLocalApps(_prgId, null, false, false);
        Assert.True(r.Ok, r.Detail);
        Assert.Equal("imported", r.Status);
        Assert.Contains("2 added, 0 updated, 0 unchanged, 2 skipped", r.Detail);
        Assert.Equal(new[] { "admin-console", "api" }, PrgApps.Where(a => a.Kind == "repo").Select(a => a.Id));
        Assert.All(PrgApps.Where(a => a.Kind == "repo"), a => Assert.Equal("agent:prg", a.UpdatedBy));
        Assert.Equal("apps/api", Finding(5400)!.Folder);
        Assert.Equal("dotnet run", Finding(5400)!.StartCommand);
        var results = Json(r.Data).GetProperty("results");
        Assert.Contains("harness itself", results[2].GetProperty("reason").GetString());
        Assert.Contains("leaves your repo", results[3].GetProperty("reason").GetString());
        Assert.Equal("Import · local apps (agent)", Assert.Single(_events).Title);
        Assert.Equal("launched", t.MyLocalApps(_prgId, "start", "api").Status);

        // Second import of the same file: nothing changes, no console line.
        _events.Clear();
        var again = t.ImportLocalApps(_prgId, null, false, false);
        Assert.Contains("0 added, 0 updated, 2 unchanged", again.Detail);
        Assert.Empty(_events);

        // The file moves api to :5410 and drops admin; replace prunes admin, the Operator's extra app too.
        _registry.AddLocalApp(_prgId, "Extra", 5700, "repo", RepositoryRegistry.OperatorActor);
        File.WriteAllText(Path.Combine(_prgPath, "local-apps.json"), """
        { "format": "claude-web/local-apps@1", "apps": [ { "id": "api", "name": "Public API v2", "port": 5410, "folder": "apps/api", "startCommand": "dotnet run" } ] }
        """);
        var rep = t.ImportLocalApps(_prgId, null, true, false);
        Assert.Contains("0 added, 1 updated, 0 unchanged, 0 skipped, 2 removed", rep.Detail);
        var api = Assert.Single(PrgApps, a => a.Kind == "repo");
        Assert.Equal(("api", "Public API v2", 5410), (api.Id, api.Name, api.Port));
        Assert.Null(Finding(5400)); Assert.NotNull(Finding(5410)); Assert.Null(Finding(5300));
    }

    [Fact]
    public void Import_refuses_a_missing_file_a_wrong_format_and_a_path_outside_the_repo()
    {
        var t = Toolbox();
        Assert.Equal("not-found", t.ImportLocalApps(_prgId, null, false, false).Status);
        File.WriteAllText(Path.Combine(_prgPath, "bad.json"), """{ "format": "something-else", "apps": [] }""");
        var bad = t.ImportLocalApps(_prgId, "bad.json", false, false);
        Assert.Equal("invalid", bad.Status); Assert.Contains("unknown format", bad.Detail);
        File.WriteAllText(Path.Combine(_prgPath, "dup.json"), """{ "format": "claude-web/local-apps@1", "apps": [ { "name": "a", "port": 5300 }, { "name": "b", "port": 5300 } ] }""");
        Assert.Contains("one app per port", t.ImportLocalApps(_prgId, "dup.json", false, false).Detail);
        File.WriteAllText(Path.Combine(_dir, "outside.json"), """{ "format": "claude-web/local-apps@1", "apps": [] }""");
        Assert.Equal("error", t.ImportLocalApps(_prgId, "../outside.json", false, false).Status);
        Assert.DoesNotContain(PrgApps, a => a.Kind == "repo");
    }

    [Fact]
    public void Export_then_import_round_trips_on_a_second_checkout()
    {
        var t = Toolbox();
        t.RegisterLocalApp(_prgId, "Admin console", 5300, "apps/admin", "npm run dev", "npm run build", null);
        t.ExportLocalApps(_prgId, null, false);
        // "another machine": a different repo id, the file copied into its checkout.
        var clonePath = Path.Combine(_dir, "prg-clone");
        Directory.CreateDirectory(Path.Combine(clonePath, "apps", "admin"));
        File.Copy(Path.Combine(_prgPath, "local-apps.json"), Path.Combine(clonePath, "local-apps.json"));
        var cloneId = _registry.Add(clonePath, "prg-clone").Id;

        var r = t.ImportLocalApps(cloneId, null, false, false);
        Assert.True(r.Ok, r.Detail);
        var app = Assert.Single(_registry.GetAll().First(x => x.Id == cloneId).LocalApps, a => a.Kind == "repo");
        Assert.Equal(("admin-console", "Admin console", 5300, "agent:prg-clone"), (app.Id, app.Name, app.Port, app.UpdatedBy));
        var f = _cache.Load(cloneId)!.Report.Apps.Single();
        Assert.Equal(("apps/admin", "npm run dev", "npm run build"), (f.Folder, f.StartCommand, f.BuildCommand));
        Assert.Equal(Path.Combine(clonePath, "apps", "admin"), Json(t.MyLocalApps(cloneId, "list", "5300").Data).GetProperty("apps")[0].GetProperty("folder").GetString());
    }

    // ---- the pure pieces --------------------------------------------------------------------------

    [Fact]
    public void The_export_model_parses_a_bare_array_and_names_every_defect()
    {
        Assert.NotNull(LocalAppExport.Parse("""[ { "name": "a", "port": 1 } ]""").File);
        Assert.Contains("empty", LocalAppExport.Parse("  ").Error);
        Assert.Contains("not valid JSON", LocalAppExport.Parse("{").Error);
        Assert.Contains("has no name", LocalAppExport.Parse("""{ "format": "claude-web/local-apps@1", "apps": [ { "port": 5 } ] }""").Error);
        Assert.Contains("1..65535", LocalAppExport.Parse("""{ "format": "claude-web/local-apps@1", "apps": [ { "name": "a", "port": 0 } ] }""").Error);
        Assert.Contains("unknown format", LocalAppExport.Parse("""{ "format": "x", "apps": [] }""").Error);
        var (full, rel, err) = LocalAppExport.PathUnder(_prgPath, "ops/../local-apps.json");
        Assert.Null(err); Assert.Equal("local-apps.json", rel); Assert.Equal(Path.Combine(_prgPath, "local-apps.json"), full);
        Assert.Contains("relative", LocalAppExport.PathUnder(_prgPath, Path.Combine(_dir, "x.json")).Error);
        Assert.Equal("", LocalAppExport.Relative(_prgPath, _prgPath + Path.DirectorySeparatorChar));
    }

    [Fact]
    public void The_cache_upsert_replaces_one_port_and_leaves_the_rest()
    {
        _cache.Save(_prgId, LocalAppExposureReport.Parse("""{"apps":[{"name":"a","port":1,"folder":"a","evidence":"","startCommand":"x","buildCommand":""},{"name":"b","port":2,"folder":"b","evidence":"","startCommand":"y","buildCommand":""}]}"""), new DateTimeOffset(2026, 1, 1, 0, 0, 0, TimeSpan.Zero));
        var at = new DateTimeOffset(2026, 12, 18, 0, 0, 0, TimeSpan.Zero);
        var rec = _cache.Upsert(_prgId, new LocalAppFinding { Name = "a2", Port = 1, Folder = "a2", StartCommand = "z" }, at);
        Assert.Equal(2, rec.Report.Apps.Count);
        Assert.Equal("a2", rec.Report.Apps.First(x => x.Port == 1).Folder);
        Assert.Equal("y", rec.Report.Apps.First(x => x.Port == 2).StartCommand);
        Assert.Equal(at, rec.DiscoveredAtByPort![1]);
        Assert.Equal(new DateTimeOffset(2026, 1, 1, 0, 0, 0, TimeSpan.Zero), rec.DiscoveredAtByPort[2]);
        Assert.Equal(new DateTimeOffset(2026, 1, 1, 0, 0, 0, TimeSpan.Zero), rec.CachedAt);
        var reloaded = _cache.Load(_prgId)!;
        Assert.Equal("z", reloaded.Report.Apps.First(x => x.Port == 1).StartCommand);
    }

    // ---- the server -------------------------------------------------------------------------------

    [Fact]
    public void The_server_lists_the_five_tools_and_dispatches_register_with_the_url_s_repo_only()
    {
        var tools = RepoAgentMcpServer.ToolsList();
        foreach (var name in new[] { "register_local_app", "update_local_app", "remove_local_app", "export_local_apps", "import_local_apps" })
            Assert.Contains(tools, t => t!["name"]!.GetValue<string>() == name);
        var reg = tools.First(t => t!["name"]!.GetValue<string>() == "register_local_app")!;
        Assert.Equal(new[] { "name", "port" }, reg["inputSchema"]!["required"]!.AsArray().Select(x => x!.GetValue<string>()));
        Assert.Contains("no Operator, no password", reg["description"]!.GetValue<string>());

        var server = new RepoAgentMcpServer(Toolbox());
        var call = server.Handle(JsonNode.Parse("""{"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"register_local_app","arguments":{"name":"Admin console","port":"5300","folder":"apps/admin","startCommand":"npm run dev"}}}"""), _prgId);
        var outcome = JsonDocument.Parse(call.Body!["result"]!["content"]![0]!["text"]!.GetValue<string>()).RootElement;
        Assert.True(outcome.GetProperty("ok").GetBoolean(), outcome.ToString());
        Assert.Equal("registered", outcome.GetProperty("status").GetString());
        Assert.Single(PrgApps, a => a.Id == "admin-console");
        Assert.DoesNotContain(OtherApps, a => a.Id == "admin-console");
        var init = server.Handle(JsonNode.Parse("""{"jsonrpc":"2.0","id":1,"method":"initialize","params":{}}"""), _prgId);
        Assert.Contains("register_local_app", init.Body!["result"]!["instructions"]!.GetValue<string>());
    }
}
