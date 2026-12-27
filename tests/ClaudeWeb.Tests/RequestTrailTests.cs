using ClaudeWeb.Services.Agents;
using ClaudeWeb.Services.Arch;
using ClaudeWeb.Services.Autopilot;
using ClaudeWeb.Services.Logging;
using Xunit;

namespace ClaudeWeb.Tests;

/// <summary>
/// openspec a2a-audit-trail — the request store appends one event per change, the events survive
/// a reload, and <see cref="RequestTrail"/> turns them into steps that say who did what via what
/// way: the MCP tool, the Operator's click, the switch, a local dock turn, the fleet route to a
/// machine, a peer transcript read, the fleet channel for a pushed decision. A row older than the
/// trail still gets a derived trail.
/// </summary>
public sealed class RequestTrailTests : IDisposable
{
    private readonly string _dir = Path.Combine(Path.GetTempPath(), "cw-trail-" + Guid.NewGuid().ToString("N"));
    private long _now = 1_700_000_000_000;

    public RequestTrailTests() { Directory.CreateDirectory(_dir); }
    public void Dispose() { try { Directory.Delete(_dir, true); } catch { /* best effort */ } }

    private AgentRequestStore Store() => new(new Logger(), _dir, () => _now);

    [Fact]
    public void A_local_brief_leaves_a_trail_of_events_that_survives_a_reload()
    {
        var store = Store();
        var (row, _, _) = store.Record("r-web", "web#1", "HUB", "please", "do A", to: "prg#1", brief: "do A");
        _now += 1000;
        store.Decide(row!.Id, AgentRequestStore.Approved, "HUB", mode: AgentRequestStore.ModeSend);
        _now += 10;
        store.Change(row.Id, r => r with { TargetSourceId = "self", TargetRepoId = "r-prg", TargetLabel = "HUB/prg#1", Delivery = AgentRequestStore.DeliveryWaiting, DeliveryDetail = "approved; not sent yet", DeliveryAt = _now, ConfirmedAt = _now });
        _now += 10;
        store.Change(row.Id, r => r with { Delivery = AgentRequestStore.DeliveryReconfirm, DeliveryDetail = AgentRequestStore.InFlightDetailPrefix + " this to HUB/prg#1", DeliveryAt = _now });
        _now += 900;
        store.Change(row.Id, r => r with { Delivery = AgentRequestStore.DeliveryDelivered, DeliveryDetail = "delivered to HUB/prg#1", DeliveryAt = _now });
        _now += 5000;
        store.Change(row.Id, r => r with { Answer = "done A", AnswerAt = _now, AnswerRelay = AgentRequestStore.RelayWaiting, AnswerRelayDetail = "not sent yet", AnswerRelayAt = _now });
        _now += 100;
        store.Change(row.Id, r => r with { AnswerRelay = AgentRequestStore.RelayDelivered, AnswerRelayDetail = "passed back to HUB/web#1", AnswerRelayAt = _now });

        var whats = store.TrailOf(row.Id).Select(e => e.What).ToList();
        Assert.Equal(new[] { "recorded", "approved", "delivery:waiting", "sending", "delivery:delivered", "answered", "relay:waiting", "relay:delivered" }, whats);

        var again = Store();   // the events are persisted beside the rows
        Assert.Equal(whats, again.TrailOf(row.Id).Select(e => e.What).ToList());
        Assert.Equal("HUB", again.TrailOf(row.Id).Single(e => e.What == "approved").By);
    }

    [Fact]
    public void The_trail_says_who_and_via_what_way_for_a_local_target()
    {
        var store = Store();
        var (row, _, _) = store.Record("r-web", "web#1", "HUB", null, "do A", to: "prg#1", brief: "do A");
        _now += 1000;
        store.Decide(row!.Id, AgentRequestStore.Approved, "HUB", mode: AgentRequestStore.ModeSend);
        store.Change(row.Id, r => r with { TargetSourceId = "self", TargetRepoId = "r-prg", TargetLabel = "HUB/prg#1", Delivery = AgentRequestStore.DeliveryDelivered, DeliveryDetail = "delivered to HUB/prg#1", DeliveryAt = _now, ConfirmedAt = _now });
        _now += 500;
        store.Change(row.Id, r => r with { Answer = "done", AnswerAt = _now, AnswerRelay = AgentRequestStore.RelayDelivered, AnswerRelayDetail = "passed back to HUB/web#1", AnswerRelayAt = _now });
        var r = store.Get(row.Id)!;
        var audit = new[]
        {
            new AutopilotAuditLog.Entry(_now - 400, "r-prg", "prg", TrafficLog.BriefPrefix + "HUB/web#1 — approved by the Operator as request " + r.Id + ", delivered word for word by the harness]\ndo A", 1.0, "", ArchAgentService.AuditOutcomeSend, false, 0, ArchAgentService.AuditKind, "work"),
            new AutopilotAuditLog.Entry(_now + 1, "r-web", "web", TrafficLog.AnswerPrefix + r.Id + " — from HUB/prg#1]\ndone", 1.0, "", ArchAgentService.AuditOutcomeSend, false, 0, ArchAgentService.AuditKind, "work"),
            new AutopilotAuditLog.Entry(_now + 2, "r-web", "web", TrafficLog.BriefPrefix + "X — approved by the Operator as request other, delivered]\nnot mine", 1.0, "", ArchAgentService.AuditOutcomeSend, false, 0, ArchAgentService.AuditKind, "work"),
        };

        var t = RequestTrail.Build(r, store.TrailOf(r.Id), audit, "HUB");
        Assert.False(t.Derived);
        Assert.Equal(("HUB/web#1", "HUB/prg#1"), (t.Asker, t.To));
        var recorded = t.Steps.Single(s => s.What == "recorded");
        Assert.Equal("HUB/web#1", recorded.Who);
        Assert.Contains("request_arch", recorded.Via);
        Assert.Contains("local", recorded.Via);
        var approved = t.Steps.Single(s => s.What == "approved");
        Assert.Equal("HUB", approved.Who);
        Assert.Contains("Operator's click on HUB", approved.Via);
        Assert.Equal("send as written", approved.Detail);
        var delivered = t.Steps.Single(s => s.What == "delivery:delivered");
        Assert.Equal("HUB/harness", delivered.Who);
        Assert.Contains("HUB/prg#1's dock on HUB (local", delivered.Via);
        var answered = t.Steps.Single(s => s.What == "answered");
        Assert.Equal("HUB/prg#1", answered.Who);
        Assert.Contains("transcript on HUB", answered.Via);
        var relayed = t.Steps.Single(s => s.What == "relay:delivered");
        Assert.Contains("HUB/web#1's dock on HUB", relayed.Via);
        // The send audit proves both turns, and the other request's brief is not mixed in.
        var proofs = t.Steps.Where(s => s.Proof).Select(s => s.What).ToList();
        Assert.Equal(new[] { RequestTrail.WhatAuditBrief, RequestTrail.WhatAuditAnswer }, proofs);
        Assert.Equal(t.Steps.OrderBy(s => s.At).Select(s => s.At), t.Steps.Select(s => s.At));
    }

    [Fact]
    public void A_fleet_target_and_a_pulled_row_name_the_fleet_route_and_the_switch()
    {
        var store = Store();
        var pulled = new AgentRequestStore.AgentRequest("p1", null, "", "r-x", "x#1", null, "do B", _now, AgentRequestStore.Pending, To: "MONSTER/y#1", Brief: "do B");
        store.MergePulled("src-1", "SPACEX", new[] { pulled });
        _now += 1000;
        store.Decide("p1", AgentRequestStore.Approved, AgentRequestStore.AutoPrefix + "HUB", mode: AgentRequestStore.ModeSend);
        store.Change("p1", r => r with { TargetSourceId = "src-2", TargetRepoId = "r-y", TargetLabel = "MONSTER/y#1", Delivery = AgentRequestStore.DeliveryDelivered, DeliveryDetail = "delivered to MONSTER/y#1", DeliveryAt = _now, ConfirmedAt = _now });
        store.MarkDecisionSynced("p1");
        var r = store.Get("p1")!;
        var audit = new[]
        {
            new AutopilotAuditLog.Entry(_now + 1, "src-2/r-y", "MONSTER/y#1", TrafficLog.BriefPrefix + "SPACEX/x#1 — approved by the Operator as request p1, delivered word for word by the harness]\ndo B", 1.0, "", ArchAgentService.AuditOutcomeSend, false, 0, ArchAgentService.AuditKind, "fleet:MONSTER"),
        };

        var t = RequestTrail.Build(r, store.TrailOf("p1"), audit, "HUB");
        Assert.Equal("SPACEX/x#1", t.Asker);
        Assert.Contains("pulled it from SPACEX", t.Steps.Single(s => s.What == "recorded").Via);
        var approved = t.Steps.Single(s => s.What == "approved");
        Assert.Contains("approval switch on HUB", approved.Via);
        Assert.Contains("POST /api/arch/peer/send to MONSTER", t.Steps.Single(s => s.What == "delivery:delivered").Via);
        Assert.Contains("sent to MONSTER", t.Steps.Single(s => s.What == RequestTrail.WhatAuditBrief).Via);
        Assert.Contains("requests/decision to SPACEX", t.Steps.Single(s => s.What == "pushed").Via);
    }

    [Fact]
    public void The_asker_side_sees_the_hub_s_pushed_decision_as_coming_over_the_fleet_channel()
    {
        var store = Store();
        var (row, _, _) = store.Record("r-x", "x#1", "SPACEX", null, "do B", to: "MONSTER/y#1", brief: "do B");
        _now += 1000;
        store.ApplyPushedDecision(row!.Id, AgentRequestStore.Approved, "HUB", _now, new AgentRequestStore.Progress(AgentRequestStore.ModeSend, AgentRequestStore.DeliveryDelivered, "delivered to MONSTER/y#1", "MONSTER/y#1", null, null));
        var t = RequestTrail.Build(store.Get(row.Id)!, store.TrailOf(row.Id), Array.Empty<AutopilotAuditLog.Entry>(), "SPACEX");
        Assert.Contains("hub HUB pushed", t.Steps.Single(s => s.What == "approved").Via);
        Assert.Contains("hub HUB reported", t.Steps.Single(s => s.What == "delivery:delivered").Via);
    }

    [Fact]
    public void A_row_without_events_gets_a_derived_trail()
    {
        var r = new AgentRequestStore.AgentRequest("old", null, "HUB", "r-web", "web#1", "t", "do A", 100, AgentRequestStore.Approved, DecidedAt: 200, DecidedBy: "HUB", Mode: AgentRequestStore.ModeSend,
            To: "prg#1", Brief: "do A", TargetSourceId: "self", TargetRepoId: "r-prg", TargetLabel: "HUB/prg#1", Delivery: AgentRequestStore.DeliveryDelivered, DeliveryDetail: "delivered to HUB/prg#1", DeliveryAt: 300, ConfirmedAt: 200,
            Answer: "ok", AnswerAt: 400, AnswerRelay: AgentRequestStore.RelayDelivered, AnswerRelayDetail: "passed back", AnswerRelayAt: 450);
        var t = RequestTrail.Build(r, Array.Empty<AgentRequestStore.TrailEvent>(), Array.Empty<AutopilotAuditLog.Entry>(), "HUB");
        Assert.True(t.Derived);
        Assert.Equal(new[] { "recorded", "approved", "delivery:delivered", "answered", "relay:delivered" }, t.Steps.Select(s => s.What));
        Assert.Equal(new long[] { 100, 200, 300, 400, 450 }, t.Steps.Select(s => s.At));
    }

    [Fact]
    public void A_withdrawn_and_an_expired_brief_name_who_closed_them()
    {
        var store = Store();
        var (a, _, _) = store.Record("r-web", "web#1", "HUB", null, "do A", to: "prg#1", brief: "do A");
        var (b, _, _) = store.Record("r-web", "web#1", "HUB", null, "do B", to: "prg#1", brief: "do B");
        _now += 10;
        store.Withdraw("r-web", a!.Id, "HUB/web#1");
        store.Decide(b!.Id, AgentRequestStore.Approved, "HUB", mode: AgentRequestStore.ModeSend);
        store.Change(b.Id, r => r with { TargetSourceId = "self", TargetRepoId = "r-prg", TargetLabel = "HUB/prg#1", Delivery = AgentRequestStore.DeliveryFailed, DeliveryDetail = "error: no", DeliveryAt = _now, ConfirmedAt = _now });
        _now += 100 * 3_600_000;
        store.ExpireUndelivered(72 * 3_600_000);
        var ta = RequestTrail.Build(store.Get(a.Id)!, store.TrailOf(a.Id), Array.Empty<AutopilotAuditLog.Entry>(), "HUB");
        Assert.Contains("took it back", ta.Steps.Single(s => s.What == "dismissed").Via);
        var tb = RequestTrail.Build(store.Get(b.Id)!, store.TrailOf(b.Id), Array.Empty<AutopilotAuditLog.Entry>(), "HUB");
        Assert.Contains("expiry sweep", tb.Steps.Single(s => s.What == "delivery:cancelled").Via);
        var all = RequestTrail.BuildAll(store.All(), store.Trail(), Array.Empty<AutopilotAuditLog.Entry>(), "HUB");
        Assert.Equal(new[] { b.Id, a.Id }, all.Select(t => t.Id));   // most recently changed first
    }
}
