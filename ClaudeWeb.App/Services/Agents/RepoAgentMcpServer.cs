using System.Text.Json;
using System.Text.Json.Nodes;

namespace ClaudeWeb.Services.Agents;

/// <summary>
/// The harness's MCP server for REPO AGENTS (openspec cross-repo-effort-legs; the
/// <c>repo-agent-tools</c> server human-delegation-watchers planned): the tools over
/// Streamable HTTP, JSON-RPC 2.0, served by <c>POST /api/agents/mcp?repo=&lt;id&gt;</c>. Same
/// contract as the arch and Tasks servers — stateless, every request carries the bearer
/// token, <c>initialize</c> answers with the tool capability, notifications get 202, no
/// server-to-client stream (GET is 405). The repo the call speaks for comes from the URL the
/// harness itself wrote into the run's config, never from the model.
/// </summary>
public class RepoAgentMcpServer
{
    public const string ProtocolVersion = "2025-03-26";
    public const string ServerName = "claude-web";
    private readonly RepoAgentToolbox _tools;
    private readonly RepoTools.RepoToolsCatalog? _repoTools;

    public RepoAgentMcpServer(RepoAgentToolbox tools, RepoTools.RepoToolsCatalog? repoTools = null)
    {
        _tools = tools;
        _repoTools = repoTools;
    }

    /// <summary>The list ONE repo's agent sees: the common tools plus that repository's own
    /// callable command / http tools from its repo-tools.json (openspec repo-agent-tools).</summary>
    public JsonArray ToolsListFor(string? repoId)
    {
        var list = ToolsList();
        if (_repoTools is null || string.IsNullOrWhiteSpace(repoId)) return list;
        foreach (var t in _repoTools.McpTools(repoId)) list.Add(t!.DeepClone());
        return list;
    }

    /// <summary>The common tools' names — a repo tool may not shadow one.</summary>
    public static IEnumerable<string> CommonToolNames() => ToolsList().Select(t => t!["name"]!.GetValue<string>());

    public sealed record Reply(int Status, JsonNode? Body);

    /// <summary>Handles one JSON-RPC message (or batch) on behalf of <paramref name="repoId"/>.</summary>
    public Reply Handle(JsonNode? request, string? repoId, string? subagentId = null)
    {
        if (request is JsonArray batch)
        {
            var out_ = new JsonArray();
            foreach (var item in batch)
            {
                var r = HandleOne(item as JsonObject, repoId, subagentId);
                if (r is not null) out_.Add(r);
            }
            return out_.Count == 0 ? new Reply(202, null) : new Reply(200, out_);
        }
        var one = HandleOne(request as JsonObject, repoId, subagentId);
        return one is null ? new Reply(202, null) : new Reply(200, one);
    }

    private JsonObject? HandleOne(JsonObject? msg, string? repoId, string? subagentId)
    {
        if (msg is null) return Error(null, -32600, "invalid request");
        var method = msg["method"]?.GetValue<string>();
        var id = msg["id"]?.DeepClone();
        var hasId = msg.ContainsKey("id") && msg["id"] is not null;
        if (method is null) return Error(id, -32600, "missing method");
        if (!hasId && method.StartsWith("notifications/", StringComparison.Ordinal)) return null;

        switch (method)
        {
            case "initialize":
            {
                var requested = msg["params"]?["protocolVersion"]?.GetValue<string>();
                return Result(id, new JsonObject
                {
                    ["protocolVersion"] = string.IsNullOrWhiteSpace(requested) ? ProtocolVersion : requested,
                    ["capabilities"] = new JsonObject { ["tools"] = new JsonObject() },
                    ["serverInfo"] = new JsonObject { ["name"] = ServerName, ["version"] = "1.0" },
                    ["instructions"] = ArchPicture + " " + "Claude Web harness tools for this repo agent. my_effort tells you which board effort you are in (your role, what you drive or who drives you, the shared goal, every leg's PR / merge state) — call it when asked what you are doing. report_leg records a leg's branch / PR so the harness can verify it; the card is done only when every leg is merged. harness_help answers 'what is harness feature X and how do I use / update it here' from the harness's own docs (no arguments = the topic index) — call it before guessing how the Understanding app, the Local tab or a loop works. stash_prompt adds a prompt to your own queue (the dock's stash a queue loop drains, head first) — split a long instruction into one prompt per task with it. arm_my_loop arms / updates / stops / reads your own loop with the Loop panel's parameters (kind suggestion | recipe | goal | queue). my_local_apps lists YOUR OWN local apps — name, folder, port, URLs, how to run and stop each, whether it is listening now — and starts, stops or restarts one; call it before hunting the disk for where a local app lives. register_local_app / update_local_app / remove_local_app change that list yourself — no Operator, no password: an app you built is on the Local tab and the dock the moment you register it (name, port, folder, start command), stamped as yours; export_local_apps writes the list to a committable local-apps.json under your repo and import_local_apps registers the same apps from it on a fresh checkout or another machine. Only your own repo's apps — never another repo's. hub_upload / hub_download / hub_files are the hub file system: a sandboxed store on this machine's harness that other agents reach through the arch — upload a file from your repo (or a text) under a hub path, download a hub file into your repo, list what is there. request_arch sends a request UP to the arch (see the picture above): it is only RECORDED until the Operator approves it, the arch is never woken by it, and any answer arrives later as an arch@ prompt in this dock — never as a tool result. my_requests shows your requests' status (pending | approved | dismissed | answered), so silence and rejection read apart. my_peers shows the fleet the arch sees: every machine (reachable, accepts sends, gate, the repos registered there) and every agent (repo, handle, branch, availability), with the agents of YOUR repo marked. A peer is an agent bound to one repo on one machine. A branch or PR can only be handed to an agent of the same repo; a question about a machine can go to any agent on it. Read my_peers before writing a request, and name the recipient when you can. GOAL CONVERSATIONS (this harness's word — when the Operator asks for a \"goal conversation\", this is it; it is NOT Claude Code's built-in subagent / Agent tool, which runs a hidden helper inside your own turn with no plan, no lane and no summary: never use that for this): start_goal_conversation opens a goal-driven conversation of YOUR OWN in this same checkout — for a self-contained, bounded side job (a verification run, a migration, a docs sweep, a read-only review of your change) that would otherwise block you; not for a two-minute edit, not to parallelise writes to the same files, not to reach other machines (that is request_arch). It runs when you are idle (one writer at a time in the checkout; readOnly: true makes a helper that runs alongside), stays on your branch, marks its step plan, and its summary arrives in THIS conversation as a turn tagged goal conversation. list_goal_conversations / stop_goal_conversation / message_goal_conversation (queued for its next turn; the answer when it is held on NEEDS_HUMAN) manage them; the Operator sees them on the dock's Goal conversations lane. A goal conversation cannot start one (no nesting). harness_help topic goal-conversations-convention has the rules. Every result is data.",
                });
            }
            case "ping":
                return Result(id, new JsonObject());
            case "tools/list":
                return Result(id, new JsonObject { ["tools"] = ToolsListFor(repoId) });
            case "tools/call":
            {
                var name = msg["params"]?["name"]?.GetValue<string>() ?? "";
                var args = msg["params"]?["arguments"] as JsonObject ?? new JsonObject();
                // A name that is not a common tool may be one of the repository's own (openspec repo-agent-tools).
                var outcome = Call(name, args, repoId, subagentId) ?? _repoTools?.Call(repoId, name, args);
                if (outcome is null) return Error(id, -32602, $"unknown tool \"{name}\"");
                var text = JsonSerializer.Serialize(new { ok = outcome.Ok, status = outcome.Status, detail = outcome.Detail, data = outcome.Data });
                return Result(id, new JsonObject
                {
                    ["content"] = new JsonArray(new JsonObject { ["type"] = "text", ["text"] = text }),
                    ["isError"] = !outcome.Ok && outcome.Status == "error",
                });
            }
            case "resources/list":
                return Result(id, new JsonObject { ["resources"] = new JsonArray() });
            case "prompts/list":
                return Result(id, new JsonObject { ["prompts"] = new JsonArray() });
            default:
                return hasId ? Error(id, -32601, $"method not found: {method}") : null;
        }
    }

    private RepoAgentToolbox.ToolOutcome? Call(string name, JsonObject args, string? repoId, string? subagentId = null)
    {
        var sub = string.IsNullOrWhiteSpace(subagentId) ? null : subagentId.Trim();
        string? S(string k) => args[k]?.GetValue<string>();
        bool B(string k)
        {
            var n = args[k];
            if (n is null) return false;
            try { return n.GetValue<bool>(); } catch { return string.Equals(n.ToString(), "true", StringComparison.OrdinalIgnoreCase); }
        }
        int? I(string k)
        {
            var n = args[k];
            if (n is null) return null;
            try { return n.GetValue<int>(); } catch { return int.TryParse(n.ToString(), out var v) ? v : null; }
        }
        return name switch
        {
            "my_effort" => _tools.MyEffort(repoId, B("includeDelivered")),
            "report_leg" => _tools.ReportLeg(repoId, S("task"), S("leg"), S("branch"), S("commit"), S("pr")),
            "harness_help" => _tools.HarnessHelp(repoId, S("topic"), S("query")),
            "hub_upload" => _tools.HubUpload(repoId, S("path"), S("localPath"), S("text"), S("note"), B("overwrite")),
            "hub_download" => _tools.HubDownload(repoId, S("path"), S("localPath"), B("overwrite")),
            "hub_files" => _tools.HubFilesList(repoId, S("prefix")),
            "my_local_apps" => _tools.MyLocalApps(repoId, S("action"), S("app")),
            // The agent's own registrations (openspec agent-local-apps-self-service).
            "register_local_app" => _tools.RegisterLocalApp(repoId, S("name"), I("port"), S("folder"), S("startCommand"), S("buildCommand"), S("id")),
            "update_local_app" => _tools.UpdateLocalApp(repoId, S("app"), S("name"), I("port"), S("folder"), S("startCommand"), S("buildCommand")),
            "remove_local_app" => _tools.RemoveLocalApp(repoId, S("app"), B("keepDiscovery")),
            "export_local_apps" => _tools.ExportLocalApps(repoId, S("path"), B("overwrite")),
            "import_local_apps" => _tools.ImportLocalApps(repoId, S("path"), B("replace"), B("dryRun")),
            // tasks (openspec send-as-written): work for named agents, delivered word for word once approved.
            "request_arch" => TaskList(args["tasks"]) is { } taskList
                ? _tools.RequestArchTasks(repoId, S("title"), taskList.Select(t => (t?["to"]?.ToString(), t?["brief"]?.ToString())).ToList())
                : _tools.RequestArch(repoId, S("text"), S("title"), S("probe"), S("ifFits"), S("ifNone"), S("meanwhile")),
            "my_peers" => _tools.MyPeers(repoId, S("repo"), B("sameRepoOnly")),
            "my_requests" => S("withdraw") is { Length: > 0 } wid ? _tools.WithdrawRequest(repoId, wid) : _tools.MyRequests(repoId, args.ContainsKey("includeDecided") ? B("includeDecided") : true),
            "stash_prompt" => _tools.StashPrompt(repoId, S("text"), B("first")),
            "arm_my_loop" => _tools.ArmMyLoop(repoId, S("action"), new ClaudeWeb.Services.Arch.ArchLoopTools.LoopParams(
                S("kind"), S("mode"), S("goal"), S("prompt"), S("sentinel"), I("maxIterations"), S("recipe"), null,
                args.ContainsKey("verifyEnabled") ? B("verifyEnabled") : null, args.ContainsKey("includeFooterClauses") ? B("includeFooterClauses") : null), B("rearm")),
            // Subagents (openspec repo-agent-subagents): the parent's four, the subagent's two.
            "start_goal_conversation" => _tools.StartSubagent(repoId, sub, S("goal"), args["steps"], I("maxIterations"), S("name"), B("readOnly"), S("model"), B("concurrent")),
            "list_goal_conversations" => _tools.ListSubagents(repoId, !args.ContainsKey("includeEnded") || B("includeEnded")),
            "stop_goal_conversation" => _tools.StopSubagent(repoId, S("id")),
            "message_goal_conversation" => _tools.MessageSubagent(repoId, S("id"), S("text")),
            "mark_step" => _tools.MarkSubagentStep(repoId, sub, S("id"), S("step"), S("state"), S("note"), args["evidence"], I("counter")),
            "edit_goal_plan" => _tools.EditSubagentPlan(repoId, sub, S("id"), S("action"), S("step"), S("title"), S("done"), S("kind"), I("to"), args["steps"]),
            _ => null,
        };
    }

    /// <summary>The picture of the arch every repo agent must hold (openspec repo-agent-arch-picture) —
    /// the first thing the preamble says, so a request fits what the arch is.</summary>
    public const string ArchPicture =
        "THE ARCH AGENT, so your requests fit it: the arch is the fleet's management agent and it has NO HANDS — no files, no shell, no machines, no credentials. It cannot provision anything, run anything, move files itself, or answer within your turn. Its whole power set: list the fleet's repo agents (machine, repo, branch, availability), read their transcripts, send a task to one agent, keep its own memory. Two roles: (1) it takes tasks from the Operator and dispatches them, so you may receive work from it unasked; (2) it is the switchboard between agents on different machines — you ask, the arch puts the question to peers, reads their answers and brings back who fits. Peers are agents like you with full control of their own machine: \"do you have SQL Server with these databases, and is it safe to change C:\\Birokrat there?\" is answered by checking — and you will receive such probes too. A prompt in this dock tagged arch@<machine> is the arch talking: a task, or a PROBE about this machine. Answer a probe short, factual, checked now (run the check), with the risk named; do not execute what the probe only asks about. So never ask the arch FOR a machine or a resource — ask it to find and brief the peer that has it, and leave your work where a peer can pick it up.";

    public static JsonArray ToolsList() => new(
        Tool("my_effort",
            "Which board effort am I in? For every card you are a leg of: your role (driver = the orchestrator; driven = a product repo the driver drives), the legs you drive or the driver you answer to, the shared goal (the card's title + note), every leg's branch / PR / verified merge state, how many legs are merged, and whether the card is PARTIALLY merged (some legs merged, not all — the card is NOT done until every leg is). Call it when the policeman or the Operator asks what you are doing, so you answer from the board instead of looking idle.",
            Schema(("includeDelivered", "boolean", "also list cards already merged / done (default false)", false))),
        Tool("report_leg",
            "Record where a leg's work lives — branch, commit and/or the pull request URL — so the harness verifies that leg on GitHub. Your own leg by default; as the DRIVER you also report the legs you drive (an agentless checkout like prgcopies\\copy1\\prg cannot report for itself). Never moves the column: the verifier does, from the facts, and the card is done only when EVERY leg's PR is merged. task = the card (#ref / id; omitted = your one in-flight card); leg = the leg (its path, path tail, handle; omitted = yours).",
            Schema(("task", "string", "the card: #ref, full id or unique prefix (omit when you are on exactly one in-flight card)", false),
                ("leg", "string", "which leg: its checkout path, path tail (copy1/prg), agent handle, or \"me\" (default)", false),
                ("branch", "string", "the branch the leg's work is on", false),
                ("commit", "string", "the head commit", false),
                ("pr", "string", "the pull request URL (https://github.com/<owner>/<repo>/pull/<n>)", false))),
        Tool("harness_help",
            "What a harness (Claude Web) feature is and how YOU use or update it in this repo — the Understanding app, the Goal app, the Local tab (local exposure), the loop markers (LOOP_DONE / NEEDS_HUMAN / FLAG), detached verification, the agent concept map, networking. Read from the harness's own convention docs on every call (never stale) and prefixed with this repo's concrete paths and URLs. No arguments = the index of topics with their sections; topic = an id from the index (or id#section) for its text; query = a question (\"how do I update the understanding app\") for the best match.",
            Schema(("topic", "string", "a topic id from the index, optionally #section (e.g. understanding-app-convention#the-four-line-contract)", false),
                ("query", "string", "a question in words; the best-matching topic or section answers", false))),
        Tool("stash_prompt",
            "Add a prompt to YOUR OWN queue: the stash of your dock tab, which a queue loop drains head first, one prompt per turn. Use it to split one long instruction into one prompt per task, then arm_my_loop with kind queue. Add only — the Operator sees and curates the stash on the dock; you never remove items. Returns the queue as it stands.",
            Schema(("text", "string", "the prompt to queue (as you would type it in the composer)", true),
                ("first", "boolean", "put it at the head of the queue instead of the end (default false)", false))),
        Tool("arm_my_loop",
            "Arm, update, stop or read YOUR OWN loop with the Loop panel's parameters — the same loop the Operator or the arch could arm on you, armed by \"agent\" and visible on the dock's Loop panel. action = start (default) | update | stop | status. start: kind suggestion | recipe | goal | queue (or inferred: a goal → goal; a recipe / prompt → recipe), mode suggest | drive (drive sends when you are idle after each turn; suggest only pends the next prompt for the Operator), maxIterations 1–100, goal (what done looks like; ends on LOOP_DONE then a verification turn), recipe (id or name) or a raw prompt + sentinel, verifyEnabled (queue: verify each step, default on), includeFooterClauses. The queue kind drains your own stash (stash_prompt first; empty = refused). A closed autopilot gate refuses everything but status.",
            Schema(("action", "string", "start | update | stop | status (default start)", false),
                ("kind", "string", "suggestion | recipe | goal | queue", false),
                ("mode", "string", "suggest | drive", false),
                ("goal", "string", "goal kind: what done looks like", false),
                ("prompt", "string", "recipe kind without a recipe: the prompt to resend each iteration", false),
                ("sentinel", "string", "recipe kind: the final-line word that ends the loop (default LOOP_DONE)", false),
                ("maxIterations", "integer", "the iteration cap, 1–100", false),
                ("recipe", "string", "recipe kind: a stored recipe's id or name", false),
                ("verifyEnabled", "boolean", "queue kind: verify each step before the next (default true)", false),
                ("includeFooterClauses", "boolean", "append the chat footer clauses to driven sends (default false)", false),
                ("rearm", "boolean", "update: re-arm a stopped loop (default false)", false))),
        Tool("hub_upload",
            "Upload a file to the hub file system — the sandboxed store on this machine's harness that the arch can move to other machines and the Operator sees on the File System tab. Give localPath (a file under YOUR repo folder) or text (content to store), and a hub path: short, forward-slash, plain segments, namespaced by you or by purpose (prg/fixtures/customers.json). An existing hub path is replaced only with overwrite (version + 1). One file at a time, ANY size — streamed to disk, a multi-GB database dump is fine (it takes as long as a disk copy). Reply with the hub path so the arch / the Operator can name it.",
            Schema(("path", "string", "the hub path to store it under (e.g. prg/fixtures/customers.json)", true),
                ("localPath", "string", "a file under your repo folder to upload (relative path)", false),
                ("text", "string", "the content to store instead of a file", false),
                ("note", "string", "what the file is, for the listing (≤ 300 chars)", false),
                ("overwrite", "boolean", "replace an existing hub file (default false)", false))),
        Tool("hub_download",
            "Download a hub file into YOUR repo folder: hub-downloads/<hub path> unless localPath (a relative path, file or folder) says where; an existing local file is replaced only with overwrite. Only this machine's hub store is visible here — a file uploaded on another machine gets here when the arch hub_transfers it (hub_files shows what is here).",
            Schema(("path", "string", "the hub path to download", true),
                ("localPath", "string", "where to write it, relative to your repo folder (default hub-downloads/<hub path>)", false),
                ("overwrite", "boolean", "replace an existing local file (default false)", false))),
        Tool("hub_files",
            "List the hub file system on this machine: path, size, who uploaded it, from where, when, version, note — optionally under a prefix.",
            Schema(("prefix", "string", "only files under this hub path prefix", false))),
        Tool("my_local_apps",
            "YOUR OWN local apps, instantly: what they are, where they live, how to run them. Every app the Operator registered for this repo on the Local tab (kind repo = a product on a loopback port, proxied at /api/localview/<repo>/app/<id>/; kind harness = always-on apps the harness serves itself: Understanding, Goal) plus every app the Local Apps panel's discovery found in this repo (folder, start command, build command) — joined by port, with whether each is listening RIGHT NOW. action = list (default: all, or one with app) | status (the same, live) | start (launch the cached start command detached in the app's folder) | stop (end whatever listens on its port — never the harness itself) | restart. app = its id, its name or its port. Call this before hunting the disk for where a local app is.",
            Schema(("action", "string", "list | status | start | stop | restart (default list)", false),
                ("app", "string", "one app: its id, its name, or its port (required for start / stop / restart)", false))),
        Tool("register_local_app",
            "Register a local app of YOUR OWN repo yourself — no Operator, no password: the same registration the Local tab's form makes (name + loopback port, kind repo), plus what the Local tab cannot record: the app's folder under your repo and its start / build commands, so my_local_apps action start can launch it and the Operator sees it on the Local tab and the dock at once, stamped as yours (agent:<handle>, when). Refuses a port already registered for this repo (update_local_app changes it), the harness's own port, and a folder outside your repo. One app per port; the id (URL segment of /api/localview/<repo>/app/<id>/) derives from the name unless you give one.",
            Schema(("name", "string", "the label the Local tab and the dock show", true),
                ("port", "integer", "the loopback port the app listens on (1..65535)", true),
                ("folder", "string", "the app's folder, relative to your repo (default: the repo root); it must exist", false),
                ("startCommand", "string", "how to launch it, run from its folder (e.g. npm run dev, node serve.mjs, powershell -File serve.ps1) — the harness runs it detached in that folder", false),
                ("buildCommand", "string", "how to build it first, run from its folder (e.g. npm run build); empty for build-less", false),
                ("id", "string", "a URL-safe id to keep (default: derived from the name)", false))),
        Tool("update_local_app",
            "Change a registered local app of YOUR repo: its name, port, folder, start or build command — only the fields you give change, the id (and so its Local-tab URL) stays. A registered-but-never-discovered app gets its folder and start command this way, so my_local_apps action start works. Harness apps (Understanding, Goal) cannot be changed; a discovered-but-unregistered app is registered with register_local_app instead.",
            Schema(("app", "string", "the app: its id, its name or its port", true),
                ("name", "string", "a new label", false),
                ("port", "integer", "a new loopback port (1..65535, not registered to another app of this repo)", false),
                ("folder", "string", "a new folder, relative to your repo; it must exist", false),
                ("startCommand", "string", "a new start command (run from the folder)", false),
                ("buildCommand", "string", "a new build command (run from the folder); \"\" clears it", false))),
        Tool("remove_local_app",
            "Unregister a local app of YOUR repo: it leaves the Local tab and the dock; its cached folder / commands are dropped too unless keepDiscovery is true (then my_local_apps still lists it as unregistered). Removing a registration stops nothing — stop a listening app first (my_local_apps action stop). Harness apps cannot be removed.",
            Schema(("app", "string", "the app: its id, its name or its port", true),
                ("keepDiscovery", "boolean", "keep the discovery row (folder, commands) so the app stays listed as unregistered (default false)", false))),
        Tool("export_local_apps",
            "Write YOUR repo's registered local apps — id, name, port, repo-relative folder, start and build commands — to a JSON file under your repo (default local-apps.json at the repo root; format claude-web/local-apps@1) so it can be committed. On a fresh checkout or another machine, import_local_apps on that file registers the same apps in one call. An existing file is replaced only with overwrite: true. Harness apps are not in the file (every repo has them).",
            Schema(("path", "string", "where to write, relative to your repo (default local-apps.json)", false),
                ("overwrite", "boolean", "replace an existing file (default false)", false))),
        Tool("import_local_apps",
            "Register YOUR repo's local apps from an exported file (default local-apps.json at the repo root): each app is matched by id, else by port — missing ones are added, differing ones updated (name, port, folder, commands), identical ones left alone; apps whose port is the harness's or whose folder is outside your repo are skipped and named. replace: true also unregisters this repo's apps that are not in the file. dryRun: true reports what would happen and changes nothing. Every change is stamped as yours and shows on the Local tab and the dock at once.",
            Schema(("path", "string", "the file to read, relative to your repo (default local-apps.json)", false),
                ("replace", "boolean", "also remove registered apps the file does not list (default false)", false),
                ("dryRun", "boolean", "report only, change nothing (default false)", false))),
        Tool("request_arch",
            "Send a request UP to the arch agent. KNOW WHOM YOU ASK: the arch has no hands — no files, no shell, no machines, no credentials; it cannot provision a machine, run anything, move files itself, or answer within this turn. It CAN list the fleet's agents (machine, repo, branch, availability), read transcripts, send a task to one agent, and remember. So do not ask it FOR things — ask it to find and brief the peer that has them: a peer is an agent like you with full control of its own machine (it checks its disk, services and databases itself). A peer is an agent bound to one repo on one machine. A branch or PR can only be handed to an agent of the same repo; a question about a machine can go to any agent on it. Read my_peers before writing a request, and name the recipient when you can. Fill the structured fields when the request needs a peer: probe = the question for peers, phrased for an agent with a disk and a shell (\"do you have SQL Server with these databases, and is it safe to change C:\\Birokrat on your machine?\"); ifFits = the task for a fitting peer (branch, steps, what done looks like); ifNone = what to send back if nobody fits; meanwhile = what you do now. text stays the free-form request. This only RECORDS the request: the Operator reads it on the Agent to agent tab (Management → Agents) and approves (the arch then sees it, probes, dispatches) or dismisses it; the arch is NOT woken and nothing comes back in this turn. Any answer arrives later as a prompt tagged arch@<machine> in this dock — never as a tool result — so leave your work in a state a peer can pick up (branch pushed, notes in the repo) and carry on. One request per matter; an identical pending text is not recorded twice; my_requests shows pending | approved | dismissed | answered.",
            Schema(("text", "string", "the request, in words the arch can act on (≤ 4000 chars). Not needed when you give tasks", false),
                ("tasks", "array", "USE THIS when you already know WHICH agent should do WHAT: up to 5 items {to, brief}. to = the agent (a handle from my_peers, e.g. SPACEX4/prg#2); brief = the exact text that agent will receive, incl. what done looks like and where to leave the result (≤ 3000 chars). Once the Operator approves, the harness delivers each brief to its agent WORD FOR WORD — no arch rewrite, no goal conversation. For a job that needs someone to decide the next step along the way, use text instead and ask for a goal", false),
                ("title", "string", "a one-line headline for the Operator's list (≤ 120 chars)", false),
                ("probe", "string", "the question for peers, for an agent with a disk and a shell: what to check and how to tell it fits", false),
                ("ifFits", "string", "the task for a fitting peer: branch to take, steps, what done looks like", false),
                ("ifNone", "string", "what the arch should send back to you if no peer fits", false),
                ("meanwhile", "string", "what you do now, while the request waits", false))),
        Tool("my_peers",
            "The fleet as the arch sees it, read-only and answered in this turn (never wakes the arch): per MACHINE its label, whether its harness answers, whether it accepts fleet sends and this hub may send to it, whether its autopilot gate is open, its build, and every repo registered there (name, handle, docked) — so 'no prg agent on that machine' reads apart from 'no agent there at all'; per AGENT its machine, repo name and handle, branch, dirty flag, availability (available | busy | claimed | claimed (operator-occupied) | unmanaged | unreachable), last actor, running since. The agents of YOUR OWN repo (same remote URL, else same handle) are marked sameRepo — the only valid targets for a branch or PR handoff — and handoffTarget when the arch can actually reach them; a question about a machine can go to any agent on it. A dark peer or an older build is shown as such, never dropped. Source: the arch's own list_agents view and each peer's last describe (GET /api/arch/peer) — no second directory. Read it before a request_arch and name the recipient; if no same-repo agent exists elsewhere, ask the Operator to register your repo on a named machine instead of asking the arch to search.",
            Schema(("repo", "string", "only agents / repos whose name or handle contains this (default all)", false),
                ("sameRepoOnly", "boolean", "only agents of your own repo (default false)", false))),
        Tool("my_requests",
            "Your own requests to the arch, newest first, each with its status: pending (the Operator has not decided — silence, not rejection), approved (the arch has it; its answer, if any, arrives as an arch@ prompt here), dismissed (the Operator declined — do not resend the same text), answered (the arch has sent you a prompt since the approval — read your transcript). Includes the fields you gave (probe / ifFits / ifNone / meanwhile).",
            Schema(("includeDecided", "boolean", "also list approved / dismissed / answered requests (default true)", false),
                ("withdraw", "string", "the id of ONE of your own requests to take back: a pending one, or an approved brief that was not delivered (delivery waiting / failed / needs re-confirm). It is closed and can never be sent late. Use it when you no longer need the request or go another way; a delivered brief cannot be taken back", false))),
        Tool("start_goal_conversation",
            "Open a GOAL CONVERSATION (what the Operator means by \"goal conversation\"; not Claude Code's built-in subagent / Agent tool): a goal-driven conversation of your own in THIS checkout — the repo-agent twin of the arch's goal conversations. Use it for a self-contained, bounded side job that would block your own turn for long (a verification run, a migration script, a docs sweep, a research pass, a read-only review of your change); never for a two-minute edit, to parallelise writes to the same files, or to reach other machines (request_arch). The harness arms a goal loop on it (cap maxIterations, default 10, max 30) and runs its turns when you are idle: a WRITER waits for your builder slot and for sibling writers, and while its turn runs your own builder turn is refused; readOnly: true makes a helper that may not modify anything and runs alongside you; concurrent: true makes a writer that runs alongside you too — only when you are sure its files do not overlap yours. It stays on your current branch (no switch / merge / push / deploy unless the goal says so), marks its step plan (steps, or \"STEP n —\" lines in the goal), ends with LOOP_DONE + a verification turn, or NEEDS_HUMAN: <question> (held until you answer with message_goal_conversation or the Operator answers in the dock's Goal conversations lane). When it ends its SUMMARY arrives in this conversation as a turn tagged goal conversation. At most 3 running per repo; a goal conversation cannot start one; a closed autopilot gate refuses. Returns started with the goal conversation's id, name, plan and state.",
            WithSteps(Schema(("goal", "string", "what done looks like, specific and self-contained (the goal conversation knows only this and the repo)", true),
                ("maxIterations", "integer", "the turn cap, 1–30 (default 10)", false),
                ("name", "string", "a short name for the lane (default: the goal's first line)", false),
                ("readOnly", "boolean", "a read-only helper: investigates and reports, never modifies (default false = a writer)", false),
                ("concurrent", "boolean", "a writer that runs AT THE SAME TIME as you, with no lock — set it ONLY when you are sure its files do not overlap yours (it is told to touch only its own files and commit only those); default false = one writer at a time", false),
                ("model", "string", "optional model override (default: this repo agent's model)", false)),
                "optional STEP PLAN: [{ title, done: \"one line: what proves it\", kind: send | wait | transfer | verify | relay-loop | human | other }, …]; omitted = derived from numbered / \"STEP n —\" lines in the goal")),
        Tool("list_goal_conversations",
            "Your goal conversations, running first: id, name, goal, state (running | done | stopped | capped | error), busy (its loop is armed), running (a turn runs now), held (waiting on an answer after NEEDS_HUMAN, with the question on the blocked step), readOnly, branch, turns and cap, the STEP PLAN with states and evidence, progress, outcome, whether its summary was delivered. Read-only.",
            Schema(("includeEnded", "boolean", "also list ended goal conversations (default true)", false))),
        Tool("stop_goal_conversation",
            "Stop one of your goal conversations: its loop stops and its running turn is killed; its summary still arrives here. An ended one is reported, not changed.",
            Schema(("id", "string", "the goal conversation id from list_goal_conversations", true))),
        Tool("message_goal_conversation",
            "Tell one of your goal conversations something: queued and carried by its next turn while it runs; when it is HELD on NEEDS_HUMAN this is the ANSWER — the blocked step clears and its loop resumes; when it has ended, a follow-up turn in its own session (its loop is not re-armed).",
            Schema(("id", "string", "the goal conversation id", true), ("text", "string", "the message / the answer", true))),
        Tool("mark_step",
            "For a GOAL CONVERSATION: mark one step of YOUR OWN step plan (the parent passes id to mark a goal conversation's step). state: pending | active | done | blocked | skipped — one step active at a time; give evidence with done (the test output line, the commit, the file path). Blocked on a person: mark the step blocked with the question as note and end your reply with NEEDS_HUMAN: <the question>.",
            WithEvidence(Schema(("id", "string", "parent only: the goal conversation id (a goal conversation omits it)", false),
                ("step", "string", "the step: its 1-based number, or its title (a unique prefix is enough)", true),
                ("state", "string", "pending | active | done | blocked | skipped", true),
                ("note", "string", "optional one line: what happened, or the question when blocked", false),
                ("counter", "integer", "relay-loop steps: the count outright", false)))),
        Tool("edit_goal_plan",
            "Change a goal conversation's step plan: a goal conversation edits its own (omit id), the parent passes id. action: set (replace with steps: [{ title, done, kind }, …]; matching titles keep state and evidence), add (title, done, kind, to), rename (step + title / done / kind), remove (step), move (step, to).",
            WithSteps(Schema(("id", "string", "parent only: the goal conversation id", false),
                ("action", "string", "set | add | rename | remove | move", true),
                ("step", "string", "rename / remove / move: the step's number or title", false),
                ("title", "string", "add / rename: the step title", false),
                ("done", "string", "add / rename: what proves the step", false),
                ("kind", "string", "add / rename: send | wait | transfer | verify | relay-loop | human | other", false),
                ("to", "integer", "add / move: the 1-based position", false)),
                "set: the whole plan, an ordered list of { title, done, kind }")));

    /// <summary>The step-plan array property (shape of the arch's start_arch_goal steps).</summary>
    private static JsonObject WithSteps(JsonObject schema, string description)
    {
        schema["properties"]!["steps"] = new JsonObject
        {
            ["type"] = new JsonArray("array", "string"),
            ["description"] = description,
            ["items"] = new JsonObject
            {
                ["type"] = "object",
                ["properties"] = new JsonObject
                {
                    ["title"] = new JsonObject { ["type"] = "string" },
                    ["done"] = new JsonObject { ["type"] = "string" },
                    ["kind"] = new JsonObject { ["type"] = "string" },
                },
                ["required"] = new JsonArray("title"),
            },
        };
        return schema;
    }

    private static JsonObject WithEvidence(JsonObject schema)
    {
        schema["properties"]!["evidence"] = new JsonObject
        {
            ["type"] = new JsonArray("string", "object"),
            ["description"] = "what proves the step: free text, or { text, url, hubPath, size, jobId, closingLine, commit }",
        };
        return schema;
    }

    private static JsonObject Tool(string name, string description, JsonObject schema) => new()
    {
        ["name"] = name,
        ["description"] = description,
        ["inputSchema"] = schema,
    };

    /// <summary>The <c>tasks</c> argument as an array; a model that sent it as a JSON string is read too.</summary>
    private static JsonArray? TaskList(JsonNode? node)
    {
        if (node is JsonArray a) return a;
        if (node is JsonValue v && v.TryGetValue<string>(out var s) && s.TrimStart().StartsWith('['))
        {
            try { return JsonNode.Parse(s) as JsonArray; } catch { return null; }
        }
        return null;
    }

    private static JsonObject TaskItemSchema() => new()
    {
        ["type"] = "object",
        ["properties"] = new JsonObject
        {
            ["to"] = new JsonObject { ["type"] = "string", ["description"] = "the agent that should do it: a handle from my_peers" },
            ["brief"] = new JsonObject { ["type"] = "string", ["description"] = "the exact text that agent receives" },
        },
        ["required"] = new JsonArray("to", "brief"),
    };

    private static JsonObject Schema(params (string Name, string Type, string Desc, bool Required)[] props)
    {
        var properties = new JsonObject();
        var required = new JsonArray();
        foreach (var (name, type, desc, req) in props)
        {
            properties[name] = new JsonObject { ["type"] = type, ["description"] = desc };
            if (type == "array") properties[name]!["items"] = TaskItemSchema();   // the one array parameter: request_arch(tasks)
            if (req) required.Add(name);
        }
        var schema = new JsonObject { ["type"] = "object", ["properties"] = properties, ["additionalProperties"] = false };
        if (required.Count > 0) schema["required"] = required;
        return schema;
    }

    private static JsonObject Result(JsonNode? id, JsonNode result) => new() { ["jsonrpc"] = "2.0", ["id"] = id, ["result"] = result };
    private static JsonObject Error(JsonNode? id, int code, string message) => new() { ["jsonrpc"] = "2.0", ["id"] = id, ["error"] = new JsonObject { ["code"] = code, ["message"] = message } };
}
