using System.Text.Json;
using ClaudeWeb.Services.Agents;
using ClaudeWeb.Services.Arch;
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
}
