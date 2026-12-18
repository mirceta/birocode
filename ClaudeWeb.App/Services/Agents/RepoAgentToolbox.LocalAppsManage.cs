using ClaudeWeb.Services.Repositories;
using ClaudeWeb.Services.StructuredAsk;

namespace ClaudeWeb.Services.Agents;

/// <summary>
/// A repo agent manages its OWN local apps (openspec agent-local-apps-self-service): register,
/// update, remove, export to a committable file, import from one. Everything here writes the
/// same two records the Operator's Local tab writes — the repository registry (id, name, port,
/// kind) and the discovery cache (folder, start and build commands) — so the Local tab, the
/// dock's app tiles and <c>my_local_apps</c> show the result with no further step, stamped
/// with who made the change and when. Scope is structural: the repo id comes from the URL the
/// harness wrote into the agent's MCP config, there is no repo argument, and the folders and
/// files named must sit under the agent's own checkout.
/// </summary>
public sealed partial class RepoAgentToolbox
{
    private const string NoRegistry = "is not available on this harness (no registry wired)";

    /// <summary><c>register_local_app</c>: a new kind-repo app on a loopback port, with its folder and commands.</summary>
    public ToolOutcome RegisterLocalApp(string? repoId, string? name, int? port, string? folder, string? startCommand, string? buildCommand, string? id)
    {
        var (env, repo, fail) = Scope(repoId, "register_local_app");
        if (fail is not null) return fail;
        if (string.IsNullOrWhiteSpace(name)) return new ToolOutcome(false, "error", "name is required: the label the Local tab and the dock show");
        if (port is null) return new ToolOutcome(false, "error", "port is required: the loopback port the app listens on (1..65535)");
        if (PortError(env!, port.Value) is { } pe) return new ToolOutcome(false, "error", pe);
        var apps = Catalog(env!, repo!);
        if (apps.FirstOrDefault(a => a.Registered && a.Port == port) is { } taken)
            return new ToolOutcome(false, "conflict", $"port {port} is already registered for {repo!.Name} as {taken.Id} ({taken.Name}) — update_local_app app={taken.Id} changes it, remove_local_app frees it", View(taken));
        if (!string.IsNullOrWhiteSpace(id) && apps.FirstOrDefault(a => a.Registered && string.Equals(a.Id, id.Trim(), StringComparison.OrdinalIgnoreCase)) is { } idTaken)
            return new ToolOutcome(false, "conflict", $"id \"{id.Trim()}\" is already registered for {repo!.Name} (:{idTaken.Port}) — pick another id or update_local_app app={idTaken.Id}", View(idTaken));
        var (abs, rel, ferr) = FolderUnder(repo!, folder);
        if (ferr is not null) return new ToolOutcome(false, "error", ferr);

        var by = Actor(repo!);
        var added = env!.AppRegistry!.AddLocalApp(repo!.Id, name.Trim(), port.Value, LocalAppCatalog.KindRepo, by, id);
        if (added is null) return new ToolOutcome(false, "error", $"the registry refused the registration for {repo.Name} (unknown repo or bad port)");
        string? cacheNote = null;
        try { env.Discovery?.Upsert(repo.Id, Finding(added.Name, added.Port, rel!, startCommand, buildCommand, null, by), DateTimeOffset.UtcNow); }
        catch (Exception ex) { cacheNote = $"registered, but the folder / commands could not be cached: {ex.Message}"; }
        var title = $"Register · {added.Name} (agent)";
        var detail = $"{added.Name} (:{added.Port}, id {added.Id}) registered by {by} — folder {abs}{(string.IsNullOrWhiteSpace(startCommand) ? ", no start command" : $", start: {startCommand.Trim()}")}";
        env.Events?.Invoke(repo.Id, "register", cacheNote is null ? "done" : "error", title, cacheNote ?? detail);
        env.Audit?.Invoke("register_local_app", repo.Id, repo.Name, $"register {added.Id} :{added.Port}");
        var row = Row(env, repo, added.Id);
        return new ToolOutcome(true, cacheNote is null ? "registered" : "registered-uncached",
            $"{detail}. It is on the Local tab and the dock now (served at {row?.ServedAt}); my_local_apps action start app={added.Id} launches it{(string.IsNullOrWhiteSpace(startCommand) ? " once a start command is set (update_local_app)" : "")}.{(cacheNote is null ? "" : " " + cacheNote)}",
            row is null ? null : View(row));
    }

    /// <summary><c>update_local_app</c>: change a registered kind-repo app's name, port, folder or commands; the id stays.</summary>
    public ToolOutcome UpdateLocalApp(string? repoId, string? app, string? name, int? port, string? folder, string? startCommand, string? buildCommand)
    {
        var (env, repo, fail) = Scope(repoId, "update_local_app");
        if (fail is not null) return fail;
        var apps = Catalog(env!, repo!);
        var (target, candidates) = LocalAppCatalog.Resolve(apps, app);
        if (target is null)
            return new ToolOutcome(false, string.IsNullOrWhiteSpace(app) ? "error" : "not-found", string.IsNullOrWhiteSpace(app) ? $"app is required: an id, a name or a port — {candidates}" : $"no local app \"{app.Trim()}\" for {repo!.Name}; the apps: {candidates}");
        if (target.Kind == LocalAppCatalog.KindHarness)
            return new ToolOutcome(false, "always-on", $"{target.Name} is served by the harness itself and cannot be changed here", View(target));
        if (!target.Registered)
            return new ToolOutcome(false, "unregistered", $"{target.Name} (:{target.Port}) was discovered but never registered — register_local_app registers it (name, port {target.Port}, folder, commands)", View(target));
        if (name is null && port is null && folder is null && startCommand is null && buildCommand is null)
            return new ToolOutcome(false, "error", "nothing to change: give at least one of name, port, folder, startCommand, buildCommand");
        if (name is not null && string.IsNullOrWhiteSpace(name)) return new ToolOutcome(false, "error", "name cannot be blank");
        if (port is int np && np != target.Port)
        {
            if (PortError(env!, np) is { } pe) return new ToolOutcome(false, "error", pe);
            if (apps.FirstOrDefault(a => a.Registered && a.Port == np) is { } taken)
                return new ToolOutcome(false, "conflict", $"port {np} is already registered for {repo!.Name} as {taken.Id} ({taken.Name})", View(taken));
        }
        string? abs = null, rel = null;
        if (folder is not null)
        {
            string? ferr;
            (abs, rel, ferr) = FolderUnder(repo!, folder);
            if (ferr is not null) return new ToolOutcome(false, "error", ferr);
        }

        var by = Actor(repo!);
        var updated = env!.AppRegistry!.UpdateLocalApp(repo!.Id, target.Id, name?.Trim(), port is int p && p != target.Port ? p : null, by);
        if (updated is null) return new ToolOutcome(false, "error", $"the registry refused the update of {target.Id} for {repo.Name}");
        string? cacheNote = null;
        if (env.Discovery is not null)
        {
            try
            {
                var existing = env.Discovery.Load(repo.Id)?.Report.Apps.FirstOrDefault(f => f.Port == target.Port);
                if (updated.Port != target.Port) env.Discovery.Delete(repo.Id, target.Port);
                var finding = Finding(updated.Name, updated.Port,
                    rel ?? existing?.Folder ?? (target.Folder is null ? "" : LocalAppExport.Relative(repo.Path, target.Folder)),
                    startCommand ?? existing?.StartCommand, buildCommand ?? existing?.BuildCommand, existing?.Evidence, by);
                env.Discovery.Upsert(repo.Id, finding, DateTimeOffset.UtcNow);
            }
            catch (Exception ex) { cacheNote = $"updated, but the folder / commands could not be cached: {ex.Message}"; }
        }
        var changes = new List<string>();
        if (name is not null) changes.Add($"name → {updated.Name}");
        if (port is int pp && pp != target.Port) changes.Add($"port {target.Port} → {pp}");
        if (folder is not null) changes.Add($"folder → {abs}");
        if (startCommand is not null) changes.Add($"start → \"{startCommand.Trim()}\"");
        if (buildCommand is not null) changes.Add($"build → \"{buildCommand.Trim()}\"");
        var title = $"Update · {updated.Name} (agent)";
        var detail = $"{updated.Id} changed by {by}: {string.Join(", ", changes)}";
        env.Events?.Invoke(repo.Id, "update", cacheNote is null ? "done" : "error", title, cacheNote ?? detail);
        env.Audit?.Invoke("update_local_app", repo.Id, repo.Name, $"update {updated.Id} :{updated.Port}");
        var row = Row(env, repo, updated.Id);
        var liveNote = target.Running == true && port is int p2 && p2 != target.Port ? $" The old port :{target.Port} is still listening — my_local_apps action stop app={updated.Id} will not reach it; stop it the way the project documents." : "";
        return new ToolOutcome(true, cacheNote is null ? "updated" : "updated-uncached", $"{detail}.{liveNote}{(cacheNote is null ? "" : " " + cacheNote)}", row is null ? null : View(row));
    }

    /// <summary><c>remove_local_app</c>: drop a registered kind-repo app (and its cached folder / commands unless kept).</summary>
    public ToolOutcome RemoveLocalApp(string? repoId, string? app, bool keepDiscovery)
    {
        var (env, repo, fail) = Scope(repoId, "remove_local_app");
        if (fail is not null) return fail;
        var apps = Catalog(env!, repo!);
        var (target, candidates) = LocalAppCatalog.Resolve(apps, app);
        if (target is null)
            return new ToolOutcome(false, string.IsNullOrWhiteSpace(app) ? "error" : "not-found", string.IsNullOrWhiteSpace(app) ? $"app is required: an id, a name or a port — {candidates}" : $"no local app \"{app.Trim()}\" for {repo!.Name}; the apps: {candidates}");
        if (target.Kind == LocalAppCatalog.KindHarness)
            return new ToolOutcome(false, "always-on", $"{target.Name} is served by the harness itself and cannot be removed", View(target));
        var by = Actor(repo!);
        var removedReg = target.Registered && env!.AppRegistry!.RemoveLocalApp(repo!.Id, target.Id);
        if (target.Registered && !removedReg) return new ToolOutcome(false, "error", $"the registry did not remove {target.Id} for {repo!.Name}");
        var cacheDropped = false;
        if (!keepDiscovery && target.Discovered && env!.Discovery is not null)
        {
            try { cacheDropped = env.Discovery.Delete(repo!.Id, target.Port).Outcome == CacheDeleteOutcome.Deleted; }
            catch (Exception ex) { return new ToolOutcome(removedReg, removedReg ? "removed-uncached" : "error", $"{(removedReg ? $"{target.Name} unregistered, but" : "")} its cached folder / commands could not be dropped: {ex.Message}"); }
        }
        if (!removedReg && !cacheDropped)
            return new ToolOutcome(true, "unchanged", $"{target.Name} (:{target.Port}) was not registered{(keepDiscovery ? " and its discovery row was kept" : "")}; nothing changed", View(target));
        var title = $"Remove · {target.Name} (agent)";
        var what = removedReg ? $"unregistered (id {target.Id}, :{target.Port})" : $"discovery row for :{target.Port} dropped";
        var detail = $"{target.Name} {what} by {by}{(cacheDropped && removedReg ? "; its cached folder / commands dropped too" : keepDiscovery && target.Discovered ? "; its discovery row kept (my_local_apps still lists it, unregistered)" : "")}";
        env!.Events?.Invoke(repo!.Id, "remove", "done", title, detail);
        env.Audit?.Invoke("remove_local_app", repo.Id, repo.Name, $"remove {target.Id} :{target.Port}");
        var running = target.Running == true ? $" It is still listening on :{target.Port} — removing a registration stops nothing; my_local_apps action stop app={target.Port} ends it while the discovery row exists." : "";
        return new ToolOutcome(true, "removed", $"{detail}. The Local tab and the dock no longer show it.{running}", View(target with { Registered = false, Discovered = keepDiscovery && target.Discovered, ServedAt = null }));
    }

    /// <summary><c>export_local_apps</c>: write the repo's registered apps (with folders and commands) to a file under the repo.</summary>
    public ToolOutcome ExportLocalApps(string? repoId, string? path, bool overwrite)
    {
        if (string.IsNullOrWhiteSpace(repoId)) return new ToolOutcome(false, "error", NoIdentity);
        var env = Environment;
        if (env is null) return new ToolOutcome(false, "unavailable", "export_local_apps is not available on this harness (no environment wired)");
        var repo = env.Repo(repoId);
        if (repo is null) return new ToolOutcome(false, "error", $"unknown repo {repoId}");
        var (full, rel, perr) = LocalAppExport.PathUnder(repo.Path, path);
        if (perr is not null) return new ToolOutcome(false, "error", perr);
        if (System.IO.File.Exists(full!) && !overwrite)
            return new ToolOutcome(false, "exists", $"{rel} already exists in {repo.Name} — pass overwrite: true to replace it, or another path");
        var apps = Catalog(env, repo);
        var file = LocalAppExport.Build(repo.Name, Actor(repo), DateTimeOffset.UtcNow, apps, repo.Path);
        try
        {
            Directory.CreateDirectory(Path.GetDirectoryName(full!)!);
            System.IO.File.WriteAllText(full!, LocalAppExport.Serialize(file) + "\n");
        }
        catch (Exception ex) { return new ToolOutcome(false, "write-failed", $"could not write {rel}: {ex.Message}"); }
        var missing = file.Apps.Where(a => string.IsNullOrWhiteSpace(a.StartCommand)).Select(a => a.Name).ToList();
        env.Audit?.Invoke("export_local_apps", repo.Id, repo.Name, $"export {file.Apps.Count} → {rel}");
        return new ToolOutcome(true, "exported",
            $"{file.Apps.Count} app{(file.Apps.Count == 1 ? "" : "s")} of {repo.Name} written to {rel} ({LocalAppExport.Format}){(missing.Count > 0 ? $"; no start command recorded for {string.Join(", ", missing)} — update_local_app sets one before you commit" : "")}. Commit the file; import_local_apps path={rel} on a fresh checkout or another machine registers the same apps.",
            new { path = rel, fullPath = full, count = file.Apps.Count, apps = file.Apps });
    }

    /// <summary><c>import_local_apps</c>: register / update the repo's apps from an exported file (optionally removing registered apps the file lacks).</summary>
    public ToolOutcome ImportLocalApps(string? repoId, string? path, bool replace, bool dryRun)
    {
        var (env, repo, fail) = Scope(repoId, "import_local_apps");
        if (fail is not null) return fail;
        var (full, rel, perr) = LocalAppExport.PathUnder(repo!.Path, path);
        if (perr is not null) return new ToolOutcome(false, "error", perr);
        if (!System.IO.File.Exists(full!)) return new ToolOutcome(false, "not-found", $"{rel} does not exist in {repo.Name} — export_local_apps writes one; the default path is {LocalAppExport.DefaultPath}");
        string text;
        try { text = System.IO.File.ReadAllText(full!); } catch (Exception ex) { return new ToolOutcome(false, "read-failed", $"could not read {rel}: {ex.Message}"); }
        var (file, ferr) = LocalAppExport.Parse(text);
        if (ferr is not null) return new ToolOutcome(false, "invalid", $"{rel} is not a local-apps file: {ferr}");

        var apps = Catalog(env!, repo);
        var by = Actor(repo);
        var now = DateTimeOffset.UtcNow;
        var results = new List<object>();
        int added = 0, updated = 0, unchanged = 0, skipped = 0, removed = 0;
        var keptIds = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (var e in file!.Apps)
        {
            if (PortError(env!, e.Port) is { } pe) { results.Add(new { e.Name, e.Port, outcome = "skipped", reason = pe }); skipped++; continue; }
            var (abs, folderRel, folderErr) = FolderUnder(repo, e.Folder);
            if (folderErr is not null) { results.Add(new { e.Name, e.Port, outcome = "skipped", reason = folderErr }); skipped++; continue; }
            var match = (e.Id is null ? null : apps.FirstOrDefault(a => a.Registered && string.Equals(a.Id, e.Id, StringComparison.OrdinalIgnoreCase)))
                     ?? apps.FirstOrDefault(a => a.Registered && a.Port == e.Port);
            if (match is not null && match.Kind == LocalAppCatalog.KindHarness) { results.Add(new { e.Name, e.Port, outcome = "skipped", reason = $"{e.Id} is a harness app" }); skipped++; continue; }
            if (match is not null && apps.Any(a => a.Registered && a.Port == e.Port && a.Id != match.Id))
            { results.Add(new { e.Name, e.Port, outcome = "skipped", reason = $"port {e.Port} is registered as another app" }); skipped++; continue; }
            var sameReg = match is not null && match.Name == e.Name && match.Port == e.Port;
            var sameCache = match is not null && string.Equals(match.Folder ?? "", abs ?? "", StringComparison.OrdinalIgnoreCase)
                && (match.StartCommand ?? "") == (e.StartCommand ?? "").Trim() && (match.BuildCommand ?? "") == (e.BuildCommand ?? "").Trim();
            string outcome;
            string appId;
            if (match is null) { outcome = "added"; appId = e.Id ?? ""; added++; }
            else if (sameReg && sameCache) { outcome = "unchanged"; appId = match.Id; unchanged++; }
            else { outcome = "updated"; appId = match.Id; updated++; }
            if (!dryRun)
            {
                if (match is null)
                {
                    var a = env!.AppRegistry!.AddLocalApp(repo.Id, e.Name, e.Port, LocalAppCatalog.KindRepo, by, e.Id);
                    if (a is null) { results.Add(new { e.Name, e.Port, outcome = "skipped", reason = "the registry refused it" }); skipped++; added--; continue; }
                    appId = a.Id;
                }
                else if (!sameReg)
                {
                    env!.AppRegistry!.UpdateLocalApp(repo.Id, match.Id, e.Name, e.Port == match.Port ? null : e.Port, by);
                }
                if (outcome != "unchanged" && env!.Discovery is not null)
                {
                    try
                    {
                        if (match is not null && match.Port != e.Port) env.Discovery.Delete(repo.Id, match.Port);
                        env.Discovery.Upsert(repo.Id, Finding(e.Name, e.Port, folderRel!, e.StartCommand, e.BuildCommand, e.Evidence, by), now);
                    }
                    catch (Exception ex) { results.Add(new { e.Name, e.Port, outcome, id = appId, cacheError = ex.Message }); keptIds.Add(appId); continue; }
                }
            }
            keptIds.Add(appId);
            results.Add(new { e.Name, e.Port, outcome, id = appId });
        }
        if (replace)
        {
            foreach (var a in apps.Where(a => a.Registered && a.Kind == LocalAppCatalog.KindRepo && !keptIds.Contains(a.Id)))
            {
                if (!dryRun)
                {
                    env!.AppRegistry!.RemoveLocalApp(repo.Id, a.Id);
                    try { env.Discovery?.Delete(repo.Id, a.Port); } catch { /* the registration is gone; the row is only a stale cache line */ }
                }
                removed++;
                results.Add(new { a.Name, a.Port, outcome = "removed", id = a.Id, reason = "not in the file (replace)" });
            }
        }
        var summary = $"{(dryRun ? "would import" : "imported")} {rel} into {repo.Name}: {added} added, {updated} updated, {unchanged} unchanged, {skipped} skipped{(replace ? $", {removed} removed" : "")}";
        if (!dryRun && (added + updated + removed) > 0)
        {
            env!.Events?.Invoke(repo.Id, "import", "done", "Import · local apps (agent)", $"{summary} by {by}");
            env.Audit?.Invoke("import_local_apps", repo.Id, repo.Name, $"import {rel}: +{added} ~{updated} -{removed}");
        }
        var after = dryRun ? null : Catalog(env!, repo).Where(a => a.Registered && a.Kind == LocalAppCatalog.KindRepo).Select(View).ToList();
        return new ToolOutcome(true, dryRun ? "dry-run" : "imported", $"{summary}.{(dryRun ? " Call again with dryRun: false to apply." : " The Local tab and the dock show the result; my_local_apps lists it.")}",
            new { path = rel, dryRun, added, updated, unchanged, skipped, removed, results, apps = after });
    }

    // ---- shared -----------------------------------------------------------------------------------

    /// <summary>The agent's identity for a write: the repo id must be there and known, and the registry wired.</summary>
    private (RepoAgentEnvironment? Env, RepoFacts? Repo, ToolOutcome? Fail) Scope(string? repoId, string tool)
    {
        if (string.IsNullOrWhiteSpace(repoId)) return (null, null, new ToolOutcome(false, "error", NoIdentity));
        var env = Environment;
        if (env is null) return (null, null, new ToolOutcome(false, "unavailable", $"{tool} is not available on this harness (no environment wired)"));
        var repo = env.Repo(repoId);
        if (repo is null) return (null, null, new ToolOutcome(false, "error", $"unknown repo {repoId}"));
        if (env.AppRegistry is null) return (null, null, new ToolOutcome(false, "unavailable", $"{tool} {NoRegistry}"));
        return (env, repo, null);
    }

    private static IReadOnlyList<LocalAppCatalog.App> Catalog(RepoAgentEnvironment env, RepoFacts repo) =>
        LocalAppCatalog.Build(repo, env.RegisteredApps(repo.Id), env.Discovery?.Load(repo.Id), env.LocalAppOps is null ? null : env.LocalAppOps.IsListening, env.HarnessPort);

    private static LocalAppCatalog.App? Row(RepoAgentEnvironment env, RepoFacts repo, string appId) =>
        Catalog(env, repo).FirstOrDefault(a => string.Equals(a.Id, appId, StringComparison.OrdinalIgnoreCase));

    /// <summary>The attribution the registry stores and the Local tab shows: <c>agent:&lt;handle&gt;</c>.</summary>
    private static string Actor(RepoFacts repo) => $"agent:{(string.IsNullOrWhiteSpace(repo.Handle) ? repo.Name : repo.Handle)}";

    private static string? PortError(RepoAgentEnvironment env, int port)
    {
        if (port is < 1 or > 65535) return $"port {port} is not in 1..65535";
        if (port == env.HarnessPort) return $"port {port} is the harness itself — a local app cannot be registered on it";
        return null;
    }

    /// <summary>A folder the agent names, under its repo: absolute + repo-relative, or the refusal. Blank = the repo root.</summary>
    private static (string? Abs, string? Rel, string? Error) FolderUnder(RepoFacts repo, string? folder)
    {
        var abs = LocalAppCatalog.FolderOf(repo, folder);
        if (abs is null) return (null, null, $"folder {folder} leaves your repo folder — an app's folder must be under {repo.Path}");
        if (!Directory.Exists(abs)) return (null, null, $"folder {abs} does not exist — create it first (the start command runs there)");
        return (abs, LocalAppExport.Relative(repo.Path, abs), null);
    }

    private static LocalAppFinding Finding(string name, int port, string folderRel, string? start, string? build, string? evidence, string by) => new()
    {
        Name = name, Port = port, Folder = folderRel, StartCommand = (start ?? "").Trim(), BuildCommand = (build ?? "").Trim(),
        Evidence = string.IsNullOrWhiteSpace(evidence) ? $"registered by {by}" : evidence.Trim(),
    };
}
