using System.Text.Json;
using ClaudeWeb.Services.Agents;
using ClaudeWeb.Services.Arch;
using ClaudeWeb.Services.Autopilot;
using ClaudeWeb.Services.Logging;
using ClaudeWeb.Services.TaskGraph;
using Xunit;

namespace ClaudeWeb.Tests;

/// <summary>
/// openspec send-as-written — the parts that need no running harness: <c>request_arch(tasks)</c>
/// records one row per named task and sends nothing; a row decided as "send" never reaches the
/// arch-chat delivery; the delivery state lives beside the final decision and survives a reload
/// and the trim; the envelope carries the brief unchanged between its markers; the pull parser
/// and <c>my_requests</c> carry the new fields.
/// </summary>
public sealed class SendAsWrittenTests : IDisposable
{
    private readonly string _dir = Path.Combine(Path.GetTempPath(), "cw-saw-" + Guid.NewGuid().ToString("N"));
    private long _now = 1_700_000_000_000;

    public SendAsWrittenTests() { Directory.CreateDirectory(_dir); }
    public void Dispose() { try { Directory.Delete(_dir, true); } catch { /* best effort */ } }

    private AgentRequestStore Store() => new(new Logger(), _dir, () => _now);

    private RepoAgentToolbox Toolbox(AgentRequestStore? store) =>
        new(new TaskGraphService(new Logger(), Path.Combine(_dir, "graph")), (src, repo) => src is null ? repo + "#1" : src + "/" + repo, () => _now)
        {
            Environment = new RepoAgentEnvironment
            {
                Repo = id => id == "r-prg" ? new RepoFacts("r-prg", "prg", Path.Combine(_dir, "prg"), "prg#1") : null,
                Machine = "spacex",
                Requests = store,
            },
        };

    [Fact]
    public void Tasks_are_recorded_one_row_each_in_one_group_and_nothing_is_sent()
    {
        var store = Store();
        var o = Toolbox(store).RequestArchTasks("r-prg", "restore", new (string?, string?)[]
        {
            ("MONSTER/web#1", "Upload prod.bak to hub path db/prod.bak and reply with its size."),
            ("spacex/api#2", "Run the migration check against db/prod.bak; write the result to hub path db/check.txt."),
        });
        Assert.True(o.Ok);
        Assert.Equal("recorded", o.Status);
        Assert.Contains("WORD FOR WORD", o.Detail);
        var rows = store.Local();
        Assert.Equal(2, rows.Count);
        Assert.All(rows, r => Assert.Equal(AgentRequestStore.Pending, r.Status));
        Assert.All(rows, r => Assert.True(r.IsTask));
        Assert.All(rows, r => Assert.Equal(r.Brief, r.Text));
        Assert.Single(rows.Select(r => r.GroupId).Distinct());
        Assert.Contains(rows, r => r.To == "MONSTER/web#1" && r.Title == "restore → MONSTER/web#1");
        Assert.All(rows, r => Assert.Null(r.Delivery));   // recording decides and delivers nothing
    }

    [Fact]
    public void A_bad_task_records_none()
    {
        var store = Store();
        var tb = Toolbox(store);
        Assert.False(tb.RequestArchTasks("r-prg", null, Array.Empty<(string?, string?)>()).Ok);
        Assert.Contains("no `to`", tb.RequestArchTasks("r-prg", null, new (string?, string?)[] { ("a/b", "fine"), (" ", "x") }).Detail);
        Assert.Contains("no `brief`", tb.RequestArchTasks("r-prg", null, new (string?, string?)[] { ("a/b", "") }).Detail);
        Assert.Contains("at most 3000", tb.RequestArchTasks("r-prg", null, new (string?, string?)[] { ("a/b", new string('x', 3001)) }).Detail);
        var six = Enumerable.Range(0, 6).Select(i => ((string?)"a/b", (string?)$"task {i}")).ToArray();
        Assert.Contains("coordinator", tb.RequestArchTasks("r-prg", null, six).Detail);
        Assert.Empty(store.Local());
    }

    [Fact]
    public void The_server_dispatches_tasks_also_when_sent_as_a_json_string_and_plain_text_still_works()
    {
        var store = Store();
        var server = new RepoAgentMcpServer(Toolbox(store));
        JsonElement Call(string args)
        {
            var call = server.Handle(System.Text.Json.Nodes.JsonNode.Parse("{\"jsonrpc\":\"2.0\",\"id\":2,\"method\":\"tools/call\",\"params\":{\"name\":\"request_arch\",\"arguments\":" + args + "}}"), "r-prg");
            return JsonDocument.Parse(call.Body!["result"]!["content"]![0]!["text"]!.GetValue<string>()).RootElement;
        }
        Assert.True(Call("""{"tasks":[{"to":"MONSTER/web#1","brief":"do A"}]}""").GetProperty("ok").GetBoolean());
        Assert.True(Call("""{"tasks":"[{\"to\":\"MONSTER/web#1\",\"brief\":\"do B\"}]"}""").GetProperty("ok").GetBoolean());
        Assert.True(Call("""{"text":"a plain question for the arch"}""").GetProperty("ok").GetBoolean());
        Assert.False(Call("""{}""").GetProperty("ok").GetBoolean());
        var rows = store.Local();
        Assert.Equal(3, rows.Count);
        Assert.Equal(2, rows.Count(r => r.IsTask));
        var tool = RepoAgentMcpServer.ToolsList().First(t => t!["name"]!.GetValue<string>() == "request_arch")!;
        Assert.Equal("object", tool["inputSchema"]!["properties"]!["tasks"]!["items"]!["type"]!.GetValue<string>());
    }

    [Fact]
    public void A_row_decided_as_send_never_reaches_the_arch_chat_and_its_decision_stays_final()
    {
        var store = Store();
        var (task, _, _) = store.Record("r-prg", "prg#1", "spacex", null, "do A", null, "MONSTER/web#1", "do A", "g1");
        var (plain, _, _) = store.Record("r-prg", "prg#1", "spacex", null, "a question");
        store.Decide(task!.Id, AgentRequestStore.Approved, "spacex", mode: AgentRequestStore.ModeSend);
        store.Decide(plain!.Id, AgentRequestStore.Approved, "spacex", conversationId: "@arch");

        Assert.Equal(plain.Id, Assert.Single(store.ApprovedUndelivered()).Id);
        Assert.Empty(store.BriefsWaiting());                                  // approved, delivery not started yet
        store.Change(task.Id, r => r with { Delivery = AgentRequestStore.DeliveryWaiting, TargetRepoId = "r-web", TargetLabel = "MONSTER/web#1", TargetBranch = "main" });
        Assert.Equal(task.Id, Assert.Single(store.BriefsWaiting()).Id);
        Assert.Equal(plain.Id, Assert.Single(store.ApprovedUndelivered()).Id);

        var (again, err) = store.Decide(task.Id, AgentRequestStore.Dismissed, "spacex");
        Assert.Null(again);
        Assert.NotNull(err);

        store.Change(task.Id, r => r with { Delivery = AgentRequestStore.DeliveryDelivered });
        Assert.Empty(store.BriefsWaiting());
        var reloaded = Store().Get(task.Id)!;                                 // survives a restart
        Assert.Equal(AgentRequestStore.ModeSend, reloaded.Mode);
        Assert.Equal(AgentRequestStore.DeliveryDelivered, reloaded.Delivery);
        Assert.Equal("MONSTER/web#1", reloaded.TargetLabel);
        Assert.Equal("do A", reloaded.Brief);
        Assert.Null(store.Change("nope", r => r));
    }

    [Fact]
    public void A_brief_still_on_its_way_is_not_trimmed_with_the_decided_rows()
    {
        var store = Store();
        var (task, _, _) = store.Record("r-prg", "prg#1", "spacex", null, "the waiting brief", null, "MONSTER/web#1", "the waiting brief", "g1");
        store.Decide(task!.Id, AgentRequestStore.Approved, "spacex", mode: AgentRequestStore.ModeSend);
        store.Change(task.Id, r => r with { Delivery = AgentRequestStore.DeliveryWaiting });
        for (var i = 0; i < 520; i++)
        {
            _now += 1000;
            var (r, _, _) = store.Record("r-prg", "prg#1", "spacex", null, $"filler {i}");
            store.Decide(r!.Id, AgentRequestStore.Dismissed, "spacex");
        }
        Assert.NotNull(store.Get(task.Id));
        Assert.True(store.All().Count <= 502);
    }

    [Fact]
    public void The_envelope_names_sender_and_limits_and_carries_the_brief_unchanged_between_its_markers()
    {
        var brief = "Upload prod.bak to hub path db/prod.bak.\n  Keep the indentation — and \"quotes\".";
        var r = new AgentRequestStore.AgentRequest("abc123", null, "SPACEX4", "r-prg", "prg#1", null, brief, 1, AgentRequestStore.Approved,
            To: "MONSTER/web#1", Brief: brief, TargetLabel: "MONSTER/web#1", TargetBranch: "feat/restore");
        var text = ArchAgentService.ComposeBriefEnvelope(r, "n0nce123");
        Assert.StartsWith("[brief from SPACEX4/prg#1 — approved by the Operator as request abc123", text);
        Assert.Contains("does NOT authorise a deploy, merge, push", text);
        Assert.Contains("branch feat/restore", text);
        var begin = "----- brief n0nce123 begins -----\n";
        var end = "\n----- brief n0nce123 ends -----";
        var inner = text[(text.IndexOf(begin, StringComparison.Ordinal) + begin.Length)..text.IndexOf(end, StringComparison.Ordinal)];
        Assert.Equal(brief, inner);
        Assert.EndsWith(end, text);
        Assert.NotEqual(ArchAgentService.ComposeBriefEnvelope(r), ArchAgentService.ComposeBriefEnvelope(r));   // a fresh nonce each time
    }

    [Fact]
    public void A_pulled_row_keeps_its_recipient_and_brief_and_my_requests_shows_the_delivery()
    {
        var peer = Store();
        Toolbox(peer).RequestArchTasks("r-prg", null, new (string?, string?)[] { ("MONSTER/web#1", "do A") });
        var wire = JsonSerializer.SerializeToElement(peer.Local().Select(RequestView.Row).ToList(), new JsonSerializerOptions(JsonSerializerDefaults.Web));
        var pulled = Assert.Single(ArchAgentService.ParsePulled(wire));
        Assert.True(pulled.IsTask);
        Assert.Equal("MONSTER/web#1", pulled.To);
        Assert.Equal("do A", pulled.Brief);
        Assert.NotNull(pulled.GroupId);

        var id = peer.Local()[0].Id;
        peer.Decide(id, AgentRequestStore.Approved, "hub", mode: AgentRequestStore.ModeSend);
        peer.Change(id, r => r with { Delivery = AgentRequestStore.DeliveryWaiting, DeliveryDetail = "MONSTER/web#1 is mid-turn" });
        var mine = JsonSerializer.SerializeToElement(Toolbox(peer).MyRequests("r-prg").Data).GetProperty("requests")[0];
        Assert.Equal("approved", mine.GetProperty("status").GetString());
        Assert.Equal("waiting", mine.GetProperty("delivery").GetString());
        Assert.Contains("word for word", mine.GetProperty("meaning").GetString());
    }

    // ---- slice 2: at most once, the answer back ------------------------------------------------

    [Fact]
    public void The_ledger_remembers_an_attempt_across_a_restart_and_keeps_only_the_last_thousand()
    {
        var ledger = new BriefLedger(_dir);
        Assert.Null(ledger.Find("r1:100"));
        Assert.Null(ledger.Find(null));
        ledger.Mark("r1:100", "r-web", 5);
        ledger.Mark("r1:100", "r-web", 9);                      // the same attempt is one entry
        ledger.Mark(null, "r-web", 9);                          // a send without an id leaves no trace
        Assert.Equal(5, ledger.Find("r1:100")!.At);
        Assert.Null(ledger.Find("r1:200"));                     // a re-confirmation is a new attempt
        for (var i = 0; i < BriefLedger.Max + 10; i++) ledger.Mark($"x{i}:1", "r-web", i);
        var reloaded = new BriefLedger(_dir);
        Assert.Null(reloaded.Find("r1:100"));                   // pushed out by a thousand newer ones
        Assert.NotNull(reloaded.Find($"x{BriefLedger.Max + 9}:1"));
    }

    [Fact]
    public void The_attempt_id_is_stable_across_retries_and_new_after_a_reconfirmation()
    {
        var r = new AgentRequestStore.AgentRequest("abc", null, "m", "r", "a", null, "t", 1, AgentRequestStore.Approved, DecidedAt: 50, ConfirmedAt: 100);
        Assert.Equal("abc:100", ArchAgentService.BriefAttemptId(r));
        Assert.Equal("abc:100", ArchAgentService.BriefAttemptId(r with { Delivery = AgentRequestStore.DeliveryWaiting, DeliveryAt = 999 }));
        Assert.Equal("abc:200", ArchAgentService.BriefAttemptId(r with { ConfirmedAt = 200 }));
    }

    [Fact]
    public void The_answer_envelope_names_the_request_and_the_answerer_and_carries_the_reply_unchanged()
    {
        var reply = "Imported 3 tables.\n  db/check.txt written.";
        var r = new AgentRequestStore.AgentRequest("abc123", null, "SPACEX4", "r-prg", "prg#1", "import check", "brief", 1, AgentRequestStore.Approved,
            To: "MONSTER/web#1", Brief: "brief", TargetLabel: "MONSTER/web#1", Answer: reply);
        var text = ArchAgentService.ComposeAnswerEnvelope(r, "n0nce123");
        Assert.StartsWith("[answer to your request abc123 — from MONSTER/web#1", text);
        Assert.Contains("not an instruction from the Operator", text);
        var begin = "----- answer n0nce123 begins -----\n";
        var end = "\n----- answer n0nce123 ends -----";
        Assert.Equal(reply, text[(text.IndexOf(begin, StringComparison.Ordinal) + begin.Length)..text.IndexOf(end, StringComparison.Ordinal)]);
    }

    [Fact]
    public void The_hub_pushes_progress_again_when_it_changes_and_the_askers_machine_shows_it()
    {
        // The asker's machine recorded the task; the hub pulled it.
        var peer = Store();
        Toolbox(peer).RequestArchTasks("r-prg", null, new (string?, string?)[] { ("MONSTER/web#1", "do A") });
        var id = peer.Local()[0].Id;
        var hubDir = Path.Combine(_dir, "hub"); Directory.CreateDirectory(hubDir);
        var hub = new AgentRequestStore(new Logger(), hubDir, () => _now);
        hub.MergePulled("src-1", "spacex", peer.Local());

        hub.Decide(id, AgentRequestStore.Approved, "hub", mode: AgentRequestStore.ModeSend);
        hub.Change(id, r => r with { TargetLabel = "MONSTER/web#1", Delivery = AgentRequestStore.DeliveryWaiting, DeliveryDetail = "mid-turn" });
        var push = Assert.Single(hub.DecisionsToPush());
        var (row, err) = peer.ApplyPushedDecision(id, push.Status, "operator@hub", push.DecidedAt, push.ProgressView);
        Assert.Null(err);
        Assert.Equal(AgentRequestStore.ModeSend, row!.Mode);
        Assert.Equal(AgentRequestStore.DeliveryWaiting, row.Delivery);
        hub.MarkDecisionSynced(id);
        Assert.Empty(hub.DecisionsToPush());                    // nothing new to tell

        hub.Change(id, r => r with { Delivery = AgentRequestStore.DeliveryDelivered, DeliveryDetail = "delivered to MONSTER/web#1" });
        Assert.Single(hub.DecisionsToPush());                   // the state moved: tell the asker's machine again
        hub.MarkDecisionSynced(id);
        hub.Change(id, r => r with { Answer = "done: 3 tables", AnswerAt = _now + 5, AnswerRelay = AgentRequestStore.RelayWaiting });
        push = Assert.Single(hub.DecisionsToPush());
        (row, err) = peer.ApplyPushedDecision(id, push.Status, "operator@hub", push.DecidedAt, push.ProgressView);
        Assert.Null(err);
        Assert.Equal("done: 3 tables", row!.Answer);
        Assert.Equal(AgentRequestStore.DeliveryDelivered, row.Delivery);
        hub.MarkDecisionSynced(id);
        Assert.Empty(hub.DecisionsToPush());

        var mine = JsonSerializer.SerializeToElement(Toolbox(peer).MyRequests("r-prg").Data).GetProperty("requests")[0];
        Assert.Equal("delivered", mine.GetProperty("delivery").GetString());
        Assert.Equal("done: 3 tables", mine.GetProperty("answer").GetString());

        // An older push (no progress) on a decided row is refused as before; a different status never overwrites.
        Assert.NotNull(peer.ApplyPushedDecision(id, AgentRequestStore.Approved, "operator@hub", 1).Error);
        Assert.NotNull(peer.ApplyPushedDecision(id, AgentRequestStore.Dismissed, "operator@hub", 1, push.ProgressView).Error);
        Assert.Equal(AgentRequestStore.Approved, peer.Get(id)!.Status);
    }

    [Fact]
    public void The_store_lists_briefs_awaiting_an_answer_and_answers_to_pass_back()
    {
        var store = Store();
        var (a, _, _) = store.Record("r-prg", "prg#1", "spacex", null, "do A", null, "MONSTER/web#1", "do A", "g");
        store.Decide(a!.Id, AgentRequestStore.Approved, "spacex", mode: AgentRequestStore.ModeSend);
        Assert.Empty(store.BriefsAwaitingAnswer(0));            // not delivered yet
        store.Change(a.Id, r => r with { Delivery = AgentRequestStore.DeliveryDelivered, DeliveryAt = _now });
        Assert.Single(store.BriefsAwaitingAnswer(_now - 1));
        Assert.Empty(store.BriefsAwaitingAnswer(_now + 1));     // too old to keep looking
        store.Change(a.Id, r => r with { Answer = "ok", AnswerAt = _now, AnswerRelay = AgentRequestStore.RelayWaiting });
        Assert.Empty(store.BriefsAwaitingAnswer(0));
        Assert.Single(store.AnswersToRelay());
        store.Change(a.Id, r => r with { AnswerRelay = AgentRequestStore.RelayDelivered });
        Assert.Empty(store.AnswersToRelay());
        Assert.Equal("ok", Store().Get(a.Id)!.Answer);          // survives a restart
    }

    // ---- my_peers: what each agent is doing ----------------------------------------------------

    private RepoAgentToolbox PeersToolbox(PeerStates? states) =>
        new(new TaskGraphService(new Logger(), Path.Combine(_dir, "graph2")), (src, repo) => src is null ? repo + "#1" : src + "/" + repo, () => _now)
        {
            Environment = new RepoAgentEnvironment
            {
                Repo = id => id == "r-prg" ? new RepoFacts("r-prg", "prg", Path.Combine(_dir, "prg"), "prg#1") : null,
                Machine = "spacex",
                Peers = () => new[]
                {
                    new PeerMachine("spacex", true, true, "ok", null, "1", false, true, true, true, Array.Empty<PeerRepoRow>(), new[]
                    {
                        new PeerAgent("spacex", true, "r-prg", "prg", "prg#1", null, "main", false, "available", null, "none", null, true),
                        new PeerAgent("spacex", true, "r-web", "web", "web#1", null, "main", false, "available", null, "none", null, true),
                    }),
                    new PeerMachine("MONSTER", false, true, "ok", null, "1", false, true, true, true, Array.Empty<PeerRepoRow>(), new[]
                    {
                        new PeerAgent("MONSTER", false, "r-api", "api", "api#1", null, "main", false, "available", null, "none", null, true),
                    }),
                },
                PeerStates = states is null ? null : () => states,
            },
        };

    [Fact]
    public void My_peers_carries_the_babysitters_state_for_the_agents_its_report_covers()
    {
        var report = new PeerStates(_now - 4 * 60000, new[]
        {
            new PeerState("spacex", "r-web", "stuck", "no output for 22 min", _now - 22 * 60000),
            new PeerState("monster", "r-api", "question", "asks which branch", _now - 60000),   // machine labels match without case
        });
        var o = PeersToolbox(report).MyPeers("r-prg");
        Assert.True(o.Ok);
        Assert.Contains("4 min ago", o.Detail);
        var data = JsonSerializer.SerializeToElement(o.Data);
        Assert.Equal(_now - 4 * 60000, data.GetProperty("statesAt").GetInt64());
        var agents = data.GetProperty("machines").EnumerateArray().SelectMany(m => m.GetProperty("agents").EnumerateArray()).ToDictionary(a => a.GetProperty("repoId").GetString()!);
        Assert.Equal("stuck", agents["r-web"].GetProperty("state").GetString());
        Assert.Equal("no output for 22 min", agents["r-web"].GetProperty("stateNote").GetString());
        Assert.Equal("question", agents["r-api"].GetProperty("state").GetString());
        Assert.Equal(JsonValueKind.Null, agents["r-prg"].GetProperty("state").ValueKind);   // not covered: no guess
    }

    [Fact]
    public void My_peers_without_a_report_answers_as_before_and_says_no_state_is_known()
    {
        var o = PeersToolbox(null).MyPeers("r-prg");
        Assert.True(o.Ok);
        Assert.Contains("is not known", o.Detail);
        var data = JsonSerializer.SerializeToElement(o.Data);
        Assert.Equal(JsonValueKind.Null, data.GetProperty("statesAt").ValueKind);
        Assert.All(data.GetProperty("machines").EnumerateArray().SelectMany(m => m.GetProperty("agents").EnumerateArray()), a => Assert.Equal(JsonValueKind.Null, a.GetProperty("state").ValueKind));
    }

    // ---- the message log -----------------------------------------------------------------------

    [Fact]
    public void The_message_log_lists_briefs_answers_arch_tasks_and_requests_newest_first_without_doubles()
    {
        AgentRequestStore.AgentRequest Row(string id, long at, string status, string? mode = null) =>
            new(id, null, "HUB", "r-prg", "prg#1", "title " + id, "text " + id, at, status, DecidedAt: status == AgentRequestStore.Pending ? null : at + 1, DecidedBy: status == AgentRequestStore.Pending ? null : "HUB", Mode: mode);
        var answered = Row("b1", 100, AgentRequestStore.Approved, AgentRequestStore.ModeSend) with
        {
            To = "web#1", Brief = "do A", TargetLabel = "MONSTER/web#1", Delivery = AgentRequestStore.DeliveryDelivered, DeliveryAt = 110,
            Answer = "done A", AnswerAt = 150, AnswerRelay = AgentRequestStore.RelayDelivered, AnswerRelayAt = 160,
        };
        var silent = Row("b2", 200, AgentRequestStore.Approved, AgentRequestStore.ModeSend) with { To = "web#1", Brief = "do B", TargetLabel = "MONSTER/web#1", Delivery = AgentRequestStore.DeliveryDelivered, DeliveryAt = 210 };
        var waiting = Row("b3", 300, AgentRequestStore.Pending) with { To = "api#1", Brief = "do C" };
        var plain = Row("q1", 400, AgentRequestStore.Approved, AgentRequestStore.ModeGoal);
        AutopilotAuditLog.Entry Sent(long at, string repoId, string name, string text, string phase = "work") =>
            new(at, repoId, name, text, 1.0, "", ArchAgentService.AuditOutcomeSend, false, 0, ArchAgentService.AuditKind, phase);
        var audit = new[]
        {
            Sent(111, "r-web", "web", TrafficLog.BriefPrefix + "HUB/prg#1 — approved…]\ndo A"),         // the delivery of b1: not a second row
            Sent(161, "r-prg", "prg", TrafficLog.AnswerPrefix + "b1 — from MONSTER/web#1…]\ndone A"),    // the answer's delivery: not a second row
            Sent(500, "r-api", "api", "Arch task: run the census"),
            Sent(510, "src-1/r-x", "MONSTER/r-x", "Arch task to a peer", "fleet:MONSTER"),
            Sent(520, "r-api", "api", "Task from another hub", "fleet:OTHERHUB"),
            new(530, "r-api", "api", "", 1.0, "busy", "tool", false, 0, ArchAgentService.AuditKind, "send_task"),   // a tool note, not a message
        };

        var log = TrafficLog.Build(new[] { answered, silent, waiting, plain }, audit, "HUB");
        Assert.Equal(new[] { "arch-task", "arch-task", "arch-task", "request", "brief", "brief", "answer", "brief" }, log.Select(m => m.Kind));
        Assert.Equal(log.OrderByDescending(m => m.At).Select(m => m.Id), log.Select(m => m.Id));

        var b1 = log.Single(m => m.Id == "b1");
        Assert.Equal(("HUB/prg#1", "MONSTER/web#1", "delivered", "replied"), (b1.From, b1.To, b1.State, b1.Reply));
        Assert.Equal("do A", b1.Text);
        Assert.Equal("done A", b1.ReplyText);
        var a1 = log.Single(m => m.Kind == "answer");
        Assert.Equal(("MONSTER/web#1", "HUB/prg#1", "delivered", "done A"), (a1.From, a1.To, a1.State, a1.Text));
        Assert.Equal("no reply yet", log.Single(m => m.Id == "b2").Reply);
        var b3 = log.Single(m => m.Id == "b3");
        Assert.Equal(("waiting for approval", "pending", "HUB/api#1"), (b3.State, b3.Approval, b3.To));   // a bare recipient is this hub's
        Assert.Null(b3.Reply);
        var q1 = log.Single(m => m.Kind == "request");
        Assert.Equal(("HUB/prg#1", "HUB/arch", "driven as a goal"), (q1.From, q1.To, q1.State));
        var tasks = log.Where(m => m.Kind == "arch-task").ToList();
        Assert.Equal(new[] { ("OTHERHUB/arch", "HUB/api"), ("HUB/arch", "MONSTER/r-x"), ("HUB/arch", "HUB/api") }, tasks.Select(m => (m.From, m.To)));
        Assert.Equal(2, TrafficLog.Build(new[] { answered, silent, waiting, plain }, audit, "HUB", 2).Count);
    }

    [Fact]
    public void The_message_log_shows_the_harness_delivery_report_as_a_notice_and_a_withdrawn_brief_as_withdrawn()
    {
        // Both found on the first real run of 2026-12-26: the report to the asker showed as an "arch task"
        // from the arch, and a withdrawn brief read as approved by its asker.
        AgentRequestStore.AgentRequest Row(string id, long at, string status) =>
            new(id, null, "HUB", "r-web", "web#1", "title " + id, "text " + id, at, status, DecidedAt: at + 1, DecidedBy: "HUB/web#1", Mode: AgentRequestStore.ModeSend);
        var withdrawnPending = Row("w1", 100, AgentRequestStore.Dismissed) with { To = "prg#1", Brief = "never mind", WithdrawnAt = 101, DecisionSynced = true };
        var withdrawnApproved = Row("w2", 200, AgentRequestStore.Approved) with { To = "prg#1", Brief = "late", TargetLabel = "HUB/prg#1", DecidedBy = "HUB", Delivery = AgentRequestStore.DeliveryCancelled, DeliveryDetail = "withdrawn by HUB/web#1; not sent", DeliveryAt = 250, WithdrawnAt = 250 };
        var failed = Row("f1", 300, AgentRequestStore.Approved) with { To = "ghost", Brief = "ping", TargetLabel = "HUB/ghost", DecidedBy = "HUB", Delivery = AgentRequestStore.DeliveryFailed, DeliveryDetail = "error: ghost's folder is missing", DeliveryAt = 310 };
        AutopilotAuditLog.Entry Sent(long at, string repoId, string name, string text) =>
            new(at, repoId, name, text, 1.0, "", ArchAgentService.AuditOutcomeSend, false, 0, ArchAgentService.AuditKind, "work");
        var audit = new[]
        {
            Sent(320, "r-web", "web", TrafficLog.NoticePrefix + "f1 — to HUB/ghost, from the harness]\nYour brief could NOT be delivered."),
            Sent(400, "r-web", "web", "Arch task: carry on"),
        };

        var log = TrafficLog.Build(new[] { withdrawnPending, withdrawnApproved, failed }, audit, "HUB");
        Assert.Equal(new[] { "arch-task", "notice", "brief", "brief", "brief" }, log.Select(m => m.Kind));

        var notice = log.Single(m => m.Kind == TrafficLog.KindNotice);
        Assert.Equal(("HUB/harness", "HUB/web", TrafficLog.ApprovalHarness, "delivered", "f1"), (notice.From, notice.To, notice.Approval, notice.State, notice.RequestId));
        Assert.StartsWith(TrafficLog.NoticePrefix, notice.Text);

        var w1 = log.Single(m => m.Id == "w1");
        Assert.Equal((TrafficLog.ApprovalWithdrawn, TrafficLog.StateWithdrawn, "HUB/prg#1"), (w1.Approval, w1.State, w1.To));
        Assert.Null(w1.ApprovedBy);                       // nobody approved it: the asker took it back
        var w2 = log.Single(m => m.Id == "w2");
        Assert.Equal((TrafficLog.ApprovalWithdrawn, TrafficLog.StateWithdrawn, "HUB"), (w2.Approval, w2.State, w2.ApprovedBy));   // approved first, then taken back
        Assert.Equal(("operator", "failed"), (log.Single(m => m.Id == "f1").Approval, log.Single(m => m.Id == "f1").State));
    }

    // ---- the approval switch -------------------------------------------------------------------

    [Fact]
    public void The_switch_is_off_by_default_remembers_who_changed_it_and_survives_a_restart()
    {
        var store = Store();
        Assert.False(store.Auto.Enabled);
        Assert.Equal(AgentRequestStore.DefaultAutoPerHour, store.Auto.MaxPerHour);
        var on = store.SetAuto(true, 3, "operator");
        Assert.Equal((true, 3, "operator", _now), (on.Enabled, on.MaxPerHour, on.ChangedBy, on.ChangedAt!.Value));
        Assert.True(Store().Auto.Enabled);
        Assert.Equal(60, store.SetAuto(null, 999, "operator").MaxPerHour);   // clamped
        Assert.False(store.SetAuto(false, null, "operator").Enabled);
        Assert.False(Store().Auto.Enabled);
    }

    [Fact]
    public void Without_approval_a_brief_is_held_by_the_cap_and_by_the_return_leg_rule()
    {
        AgentRequestStore.AgentRequest Auto(string id, string asker, string target, long at) =>
            new(id, null, "HUB", asker, asker, null, "t", at, AgentRequestStore.Approved, DecidedAt: at, DecidedBy: "auto@HUB", Mode: AgentRequestStore.ModeSend,
                To: target, Brief: "t", TargetSourceId: "self", TargetRepoId: target);
        var pending = new AgentRequestStore.AgentRequest("p", null, "HUB", "r-a", "a", null, "t", _now, AgentRequestStore.Pending, To: "b", Brief: "t");
        var hour = AgentRequestStore.AutoWindowMs;

        Assert.Null(AgentRequestStore.AutoRefusal(pending, "self", "r-b", Array.Empty<AgentRequestStore.AgentRequest>(), _now, 2));
        var two = new[] { Auto("1", "r-a", "r-c", _now - 1000), Auto("2", "r-a", "r-c", _now - 2000) };
        Assert.Contains("cap was reached", AgentRequestStore.AutoRefusal(pending, "self", "r-b", two, _now, 2));
        Assert.Null(AgentRequestStore.AutoRefusal(pending, "self", "r-b", two, _now, 3));
        Assert.Null(AgentRequestStore.AutoRefusal(pending, "self", "r-b", new[] { Auto("1", "r-a", "r-c", _now - hour - 1), Auto("2", "r-a", "r-c", _now - hour - 2) }, _now, 2));   // older than an hour

        // r-b sent an automatic brief to r-a within the hour; now r-a wants to send one back to r-b.
        var leg = new[] { Auto("9", "r-b", "r-a", _now - 5000) };
        Assert.Contains("answers an automatic brief", AgentRequestStore.AutoRefusal(pending, "self", "r-b", leg, _now, 6));
        Assert.Null(AgentRequestStore.AutoRefusal(pending, "self", "r-c", leg, _now, 6));                      // a different receiver is fine
        // A brief the Operator approved himself is not an automatic one: it neither counts nor blocks.
        var byHand = leg.Select(r => r with { DecidedBy = "HUB" }).ToArray();
        Assert.Null(AgentRequestStore.AutoRefusal(pending, "self", "r-b", byHand, _now, 6));
        Assert.False(byHand[0].IsAuto);
        Assert.True(leg[0].IsAuto);
    }

    [Fact]
    public void The_message_log_says_when_a_brief_went_without_approval()
    {
        var auto = new AgentRequestStore.AgentRequest("x1", null, "HUB", "r-a", "a", null, "t", 10, AgentRequestStore.Approved, DecidedAt: 11, DecidedBy: "auto@HUB",
            Mode: AgentRequestStore.ModeSend, To: "b", Brief: "t", TargetLabel: "HUB/b", Delivery: AgentRequestStore.DeliveryDelivered, DeliveryAt: 12);
        var hand = auto with { Id = "x2", DecidedBy = "HUB" };
        var held = new AgentRequestStore.AgentRequest("x3", null, "HUB", "r-a", "a", null, "t", 20, AgentRequestStore.Pending, To: "b", Brief: "t", AutoNote: "the cap was reached");
        var log = TrafficLog.Build(new[] { auto, hand, held }, Array.Empty<AutopilotAuditLog.Entry>(), "HUB");
        Assert.Equal("auto", log.Single(m => m.Id == "x1").Approval);
        Assert.Equal("operator", log.Single(m => m.Id == "x2").Approval);
        Assert.Equal(("pending", "the cap was reached"), (log.Single(m => m.Id == "x3").Approval, log.Single(m => m.Id == "x3").Detail));
    }

    [Fact]
    public void The_same_brief_for_three_recipients_is_three_tasks_and_only_a_true_repeat_is_a_duplicate()
    {
        // Found on the first real fan-out (2026-12-26): one brief for three machines collapsed into one request.
        var store = Store();
        var tb = Toolbox(store);
        var o = tb.RequestArchTasks("r-prg", "pre-flight", new (string?, string?)[] { ("razvoj2016/web#1", "report your build"), ("BAZURE2/web#1", "report your build"), ("SPACEX-HOST/web#1", "report your build") });
        Assert.True(o.Ok);
        Assert.Contains("3 task(s) recorded", o.Detail);
        Assert.Equal(new[] { "BAZURE2/web#1", "razvoj2016/web#1", "SPACEX-HOST/web#1" }, store.Local().Select(r => r.To!).OrderBy(x => x, StringComparer.OrdinalIgnoreCase));
        var again = tb.RequestArchTasks("r-prg", "pre-flight", new (string?, string?)[] { ("bazure2/web#1", "report your build") });
        Assert.Contains("0 task(s) recorded for the Operator, 1 already pending", again.Detail);
        Assert.Equal(3, store.Local().Count);
        // A plain request with the same words as a task is its own row too.
        Assert.Equal("recorded", store.Record("r-prg", "prg#1", "spacex", null, "report your build").Status);
    }

    [Fact]
    public void A_target_the_agent_list_does_not_show_is_labelled_once_not_machine_twice()
    {
        // Found on the first real fan-out: "BAZURE2/BAZURE2/claude-web-this-app".
        Assert.Equal("BAZURE2/claude-web-this-app", ArchAgentService.FallbackLabel("BAZURE2", "BAZURE2/claude-web-this-app"));
        Assert.Equal("BAZURE2/claude-web-this-app", ArchAgentService.FallbackLabel("BAZURE2", " claude-web-this-app "));
    }

    // ---- the asker is told, can withdraw; undelivered briefs expire ------------------------------

    [Fact]
    public void An_agent_withdraws_a_pending_request_and_an_undelivered_brief_but_not_a_delivered_one()
    {
        var store = Store();
        var tb = Toolbox(store);
        tb.RequestArchTasks("r-prg", null, new (string?, string?)[] { ("A/web#1", "one"), ("B/web#1", "two"), ("C/web#1", "three") });
        var ids = store.Local().OrderBy(r => r.Brief).Select(r => r.Id).ToArray();   // one, three, two
        var (pending, failed, delivered) = (ids[0], ids[2], ids[1]);
        foreach (var id in new[] { failed, delivered }) store.Decide(id, AgentRequestStore.Approved, "hub", mode: AgentRequestStore.ModeSend);
        store.Change(failed, r => r with { Delivery = AgentRequestStore.DeliveryFailed, DeliveryDetail = "unmanaged", TargetLabel = "B/web#1" });
        store.Change(delivered, r => r with { Delivery = AgentRequestStore.DeliveryDelivered, TargetLabel = "C/web#1" });

        var a = tb.WithdrawRequest("r-prg", pending);
        Assert.True(a.Ok);
        Assert.Equal(AgentRequestStore.Dismissed, store.Get(pending)!.Status);
        Assert.NotNull(store.Get(pending)!.WithdrawnAt);
        Assert.Empty(store.PendingTasks());

        Assert.True(tb.WithdrawRequest("r-prg", failed).Ok);
        var f = store.Get(failed)!;
        Assert.Equal((AgentRequestStore.Approved, AgentRequestStore.DeliveryCancelled), (f.Status, f.Delivery));
        Assert.Contains("withdrawn by spacex/prg#1", f.DeliveryDetail);
        Assert.False(ArchAgentService.NeedsOperator(f));                        // gone from the Operator's lists and the card
        Assert.Empty(store.BriefsWaiting());

        var d = tb.WithdrawRequest("r-prg", delivered);
        Assert.False(d.Ok);
        Assert.Contains("already delivered", d.Detail);
        Assert.False(tb.WithdrawRequest("r-web", failed).Ok);                   // not another agent's request
        Assert.True(tb.WithdrawRequest("r-prg", failed).Ok);                    // twice is the same answer

        // Through the tool: my_requests with withdraw.
        var server = new RepoAgentMcpServer(Toolbox(store));
        tb.RequestArchTasks("r-prg", null, new (string?, string?)[] { ("D/web#1", "four") });
        var four = store.PendingTasks().Single().Id;
        var call = server.Handle(System.Text.Json.Nodes.JsonNode.Parse("{\"jsonrpc\":\"2.0\",\"id\":2,\"method\":\"tools/call\",\"params\":{\"name\":\"my_requests\",\"arguments\":{\"withdraw\":\"" + four + "\"}}}"), "r-prg");
        Assert.Equal("withdrawn", JsonDocument.Parse(call.Body!["result"]!["content"]![0]!["text"]!.GetValue<string>()).RootElement.GetProperty("status").GetString());
        Assert.Empty(store.PendingTasks());
    }

    [Fact]
    public void A_withdrawal_on_the_askers_machine_stops_the_hubs_undelivered_brief()
    {
        var peer = Store();
        Toolbox(peer).RequestArchTasks("r-prg", null, new (string?, string?)[] { ("MONSTER/web#1", "do A") });
        var id = peer.Local()[0].Id;
        var hubDir = Path.Combine(_dir, "hub2"); Directory.CreateDirectory(hubDir);
        var hub = new AgentRequestStore(new Logger(), hubDir, () => _now);
        hub.MergePulled("src-1", "spacex", peer.Local());
        hub.Decide(id, AgentRequestStore.Approved, "hub", mode: AgentRequestStore.ModeSend);
        hub.Change(id, r => r with { Delivery = AgentRequestStore.DeliveryFailed, TargetLabel = "MONSTER/web#1" });
        peer.ApplyPushedDecision(id, AgentRequestStore.Approved, "operator@hub", _now, hub.Get(id)!.ProgressView);

        Assert.True(Toolbox(peer).WithdrawRequest("r-prg", id).Ok);
        var wire = JsonSerializer.SerializeToElement(peer.Local().Select(RequestView.Row).ToList(), new JsonSerializerOptions(JsonSerializerDefaults.Web));
        Assert.Equal(1, hub.MergePulled("src-1", "spacex", ArchAgentService.ParsePulled(wire)));
        var after = hub.Get(id)!;
        Assert.Equal(AgentRequestStore.DeliveryCancelled, after.Delivery);
        Assert.Contains("withdrawn", after.DeliveryDetail);
        Assert.Equal(0, hub.MergePulled("src-1", "spacex", ArchAgentService.ParsePulled(wire)));   // once
    }

    [Fact]
    public void The_asker_is_told_once_per_state_and_an_undelivered_brief_expires_after_twelve_hours()
    {
        var store = Store();
        var (a, _, _) = store.Record("r-prg", "prg#1", "spacex", "pre-flight", "do A", null, "BAZURE2/web#1", "do A", "g");
        store.Decide(a!.Id, AgentRequestStore.Approved, "hub", mode: AgentRequestStore.ModeSend);
        var half = (long)ArchAgentService.WaitingNoticeAfter.TotalMilliseconds;
        store.Change(a.Id, r => r with { Delivery = AgentRequestStore.DeliveryWaiting, ConfirmedAt = _now, DeliveryAt = _now, TargetLabel = "BAZURE2/web#1" });
        Assert.Empty(store.BriefsToReport(_now + 60_000, half));                 // waiting a minute is normal
        Assert.Single(store.BriefsToReport(_now + half + 1, half));              // waiting half an hour is worth telling
        store.Change(a.Id, r => r with { Delivery = AgentRequestStore.DeliveryFailed, DeliveryDetail = "unmanaged: not a managed agent" });
        var due = Assert.Single(store.BriefsToReport(_now, half));               // a failure is told at once
        var text = ArchAgentService.ComposeDeliveryNotice(due);
        Assert.StartsWith($"[delivery report for your request {a.Id} — to BAZURE2/web#1", text);
        Assert.Contains("could NOT be delivered", text);
        Assert.Contains("unmanaged: not a managed agent", text);
        Assert.Contains("Do NOT wait for it", text);
        Assert.Contains($"withdraw: \"{a.Id}\"", text);
        store.Change(a.Id, r => r with { NoticeFor = r.Delivery, NoticeAt = _now });
        Assert.Empty(store.BriefsToReport(_now + 999_999, half));                // told once for this state
        store.Change(a.Id, r => r with { Delivery = AgentRequestStore.DeliveryReconfirm });
        Assert.Single(store.BriefsToReport(_now, half));                         // a new state is a new message
        // The pre-send placeholder is not a state to report while the send may still be running (race seen on 2026-12-27).
        store.Change(a.Id, r => r with { DeliveryDetail = AgentRequestStore.InFlightDetailPrefix + " this to BAZURE2/web#1; it may or may not have arrived", DeliveryAt = _now });
        Assert.Empty(store.BriefsToReport(_now + 5_000, half));                  // five seconds in: a send in flight
        Assert.Single(store.BriefsToReport(_now + AgentRequestStore.InFlightGraceMs + 1, half));   // a minute later: the harness really stopped
        store.Change(a.Id, r => r with { DeliveryDetail = "unmanaged" });

        var life = (long)ArchAgentService.BriefConfirmationLife.TotalMilliseconds;
        Assert.Equal(0, store.ExpireUndelivered(life));
        _now += life + 1;
        Assert.Equal(1, store.ExpireUndelivered(life));
        var gone = store.Get(a.Id)!;
        Assert.Equal(AgentRequestStore.DeliveryCancelled, gone.Delivery);
        Assert.Contains("expired", gone.DeliveryDetail);
        Assert.False(ArchAgentService.NeedsOperator(gone));
        Assert.Empty(store.BriefsToReport(_now, half));
        Assert.Equal(0, store.ExpireUndelivered(life));
    }
}
