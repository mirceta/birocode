using ClaudeWeb.Services.Logging;
using ClaudeWeb.Services.TaskGraph;
using Xunit;

namespace ClaudeWeb.Tests;

/// <summary>Boss leg + card↔conversation association (fleet task d59a8068): a boss is a LABEL,
/// at most one per card, set/changed/cleared; the arch-conversation and goal associations set,
/// change and clear, and the auto-link never overwrites a human's choice.</summary>
public sealed class KanbanBossAndAssociationTests : IDisposable
{
    private readonly string _dir = Path.Combine(Path.GetTempPath(), "cwtest-boss-" + Guid.NewGuid().ToString("N"));
    public KanbanBossAndAssociationTests() => Directory.CreateDirectory(_dir);
    public void Dispose() { try { Directory.Delete(_dir, true); } catch { } }

    private TaskGraphService Graph() => new(new Logger(), _dir);
    private const long T = 1000;

    // A card with two agent legs.
    private (TaskGraphService g, string id, string keyA, string keyB) TwoLegCard()
    {
        var g = Graph();
        var n = g.AddNode("effort", null, null, null, 0, 0, T)!;
        g.AddLeg(n.Id, null, "repoA", null, "driver", null, null, "human", T);
        g.AddLeg(n.Id, "src2", "repoB", null, "driven", null, null, "human", T);
        return (g, n.Id, TaskGraphService.AssigneeKey(null, "repoA"), TaskGraphService.AssigneeKey("src2", "repoB"));
    }

    private static bool BossOf(TaskGraphService g, string id, string key) =>
        TaskGraphService.AssigneesOf(g.Find(id)!).First(a => a.Key == key).Boss;

    [Fact]
    public void Boss_is_at_most_one_per_card_and_changes_and_clears()
    {
        var (g, id, keyA, keyB) = TwoLegCard();
        Assert.False(BossOf(g, id, keyA));

        g.SetBoss(id, keyA, true, 2);
        Assert.True(BossOf(g, id, keyA));
        Assert.False(BossOf(g, id, keyB));

        // Marking the other leg boss clears the first — at most one.
        g.SetBoss(id, keyB, true, 3);
        Assert.False(BossOf(g, id, keyA));
        Assert.True(BossOf(g, id, keyB));

        // Clearing the boss.
        g.SetBoss(id, keyB, false, 4);
        Assert.False(BossOf(g, id, keyA));
        Assert.False(BossOf(g, id, keyB));
    }

    [Fact]
    public void SetBoss_is_a_label_only_and_leaves_roles_untouched()
    {
        var (g, id, keyA, keyB) = TwoLegCard();
        g.SetBoss(id, keyA, true, 2);
        var legs = TaskGraphService.AssigneesOf(g.Find(id)!);
        Assert.Equal("driver", legs.First(a => a.Key == keyA).Role);
        Assert.Equal("driven", legs.First(a => a.Key == keyB).Role);
    }

    [Fact]
    public void SetBoss_returns_null_for_unknown_card_or_leg()
    {
        var (g, id, keyA, _) = TwoLegCard();
        Assert.Null(g.SetBoss("no-such-card", keyA, true, 2));
        Assert.Null(g.SetBoss(id, "src9|repoZ", true, 2));
    }

    [Fact]
    public void Association_sets_changes_and_clears_each_side()
    {
        var g = Graph();
        var id = g.AddNode("c", null, null, null, 0, 0, T)!.Id;
        Assert.Null(g.Find(id)!.ArchConversationId);
        Assert.Null(g.Find(id)!.GoalId);

        g.SetGoalAssociation(id, "@arch:1a2b3c4d", "g7", 2);
        Assert.Equal("@arch:1a2b3c4d", g.Find(id)!.ArchConversationId);
        Assert.Equal("g7", g.Find(id)!.GoalId);

        // Change one side, clear the other (null clears).
        g.SetGoalAssociation(id, "@arch:9999", null, 3);
        Assert.Equal("@arch:9999", g.Find(id)!.ArchConversationId);
        Assert.Null(g.Find(id)!.GoalId);

        // Clear both.
        g.SetGoalAssociation(id, null, null, 4);
        Assert.Null(g.Find(id)!.ArchConversationId);
        Assert.Null(g.Find(id)!.GoalId);
    }

    [Fact]
    public void AssociateGoalIfUnset_never_overwrites_a_human_choice()
    {
        var g = Graph();
        var id = g.AddNode("c", null, null, null, 0, 0, T)!.Id;

        // No association yet → the auto-link sets it.
        g.AssociateGoalIfUnset(id, "@arch:auto", "gAuto", 2);
        Assert.Equal("@arch:auto", g.Find(id)!.ArchConversationId);
        Assert.Equal("gAuto", g.Find(id)!.GoalId);

        // A second goal starting on the same card does NOT clobber the first association.
        g.AssociateGoalIfUnset(id, "@arch:second", "gSecond", 3);
        Assert.Equal("@arch:auto", g.Find(id)!.ArchConversationId);
        Assert.Equal("gAuto", g.Find(id)!.GoalId);

        // A human can still change it explicitly.
        g.SetGoalAssociation(id, "@arch:human", "gHuman", 4);
        Assert.Equal("gHuman", g.Find(id)!.GoalId);
    }

    [Fact]
    public void Boss_and_association_survive_a_reload()
    {
        string id, keyA;
        {
            var (g, nid, a, _) = TwoLegCard();
            id = nid; keyA = a;
            g.SetBoss(id, keyA, true, 2);
            g.SetGoalAssociation(id, "@arch:xy", "g9", 3);
        }
        var g2 = Graph(); // same dir → reload from taskgraph.json
        Assert.True(BossOf(g2, id, keyA));
        Assert.Equal("@arch:xy", g2.Find(id)!.ArchConversationId);
        Assert.Equal("g9", g2.Find(id)!.GoalId);
    }
}
