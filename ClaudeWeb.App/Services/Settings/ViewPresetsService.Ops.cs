namespace ClaudeWeb.Services.Settings;

/// <summary>
/// The hub as the ONLY store of the dashboard's view presets (fleet task 0ae3e593, openspec backend-view-presets):
/// one operation per call — create, update, delete, reorder, set default, import — each applied to the current list
/// under the lock, so two browsers editing different presets never overwrite each other (the whole-list PUT of
/// d6e499cd stays only for older bundles). Every call answers the new snapshot.
/// </summary>
public partial class ViewPresetsService
{
    public sealed record OpResult(Snapshot Snapshot, string? Error = null, int Added = 0, int Skipped = 0);

    private OpResult Mutate(long now, Func<List<Preset>, string?, (List<Preset> List, string? DefaultId, string? Error)> change)
    {
        lock (_gate)
        {
            EnsureLoaded();
            var cur = _snap ?? new Snapshot(new List<Preset>(), 0, null);
            var (list, def, error) = change(cur.Presets.ToList(), cur.DefaultId);
            if (error is not null) return new OpResult(cur, error);
            var clean = Normalize(list);
            var snap = new Snapshot(clean, now, def is not null && clean.Any(p => p.Id == def) ? def : null);
            _snap = snap;
            Persist();
            return new OpResult(snap);
        }
    }

    /// <summary>Add one preset at the end. Refused when the list is full or the id is taken.</summary>
    public OpResult Create(Preset? preset, long now) => Mutate(now, (list, def) =>
    {
        var one = Normalize(new[] { preset });
        if (one.Count == 0) return (list, def, "a preset needs an id, a name and at least one pane");
        if (list.Any(p => p.Id == one[0].Id)) return (list, def, $"a preset with id {one[0].Id} already exists");
        if (list.Count >= MaxPresets) return (list, def, $"at most {MaxPresets} presets — delete one first");
        list.Add(one[0] with { Created = one[0].Created > 0 ? one[0].Created : now, Updated = now });
        return (list, def, null);
    });

    /// <summary>Replace one preset's content (name, auto, panes, fractions, icon) — its id, position and creation time stay.</summary>
    public OpResult Update(string id, Preset? preset, long now) => Mutate(now, (list, def) =>
    {
        var at = list.FindIndex(p => p.Id == id);
        if (at < 0) return (list, def, $"no preset {id}");
        var one = Normalize(new[] { preset is null ? null : preset with { Id = id } });
        if (one.Count == 0) return (list, def, "a preset needs a name and at least one pane");
        list[at] = one[0] with { Created = list[at].Created, Updated = now };
        return (list, def, null);
    });

    /// <summary>Delete one preset (already gone = unchanged); a deleted default clears the default.</summary>
    public OpResult Delete(string id, long now) => Mutate(now, (list, def) =>
    {
        list.RemoveAll(p => p.Id == id);
        return (list, def == id ? null : def, null);
    });

    /// <summary>The named ids first, in that order; the rest keep their relative order after them.</summary>
    public OpResult Reorder(IEnumerable<string>? ids, long now) => Mutate(now, (list, def) =>
    {
        var want = (ids ?? Array.Empty<string>()).Distinct().ToList();
        var ordered = want.Select(i => list.FirstOrDefault(p => p.Id == i)).Where(p => p is not null).Select(p => p!).ToList();
        ordered.AddRange(list.Where(p => !want.Contains(p.Id)));
        return (ordered, def, null);
    });

    /// <summary>Set (or with null clear) the harness's default preset.</summary>
    public OpResult SetDefault(string? id, long now) => Mutate(now, (list, def) =>
        string.IsNullOrWhiteSpace(id) ? (list, null, null)
        : list.Any(p => p.Id == id) ? (list, id, null) : (list, def, $"no preset {id}"));

    /// <summary>
    /// The one-time migration of a browser's old local presets. <paramref name="onlyIfEmpty"/>: upload only when the hub
    /// has none (the automatic first-load path) — otherwise nothing changes and the browser keeps its copy. Without it
    /// (the Operator's explicit "add them"): append the ones whose id the hub does not have, up to the cap; the hub's
    /// version wins every id both have. Added / Skipped say what happened — nothing is dropped silently.
    /// </summary>
    public OpResult Import(IEnumerable<Preset?>? presets, bool onlyIfEmpty, long now)
    {
        var incoming = Normalize(presets);
        int added = 0, skipped = 0;
        var r = Mutate(now, (list, def) =>
        {
            if (onlyIfEmpty && list.Count > 0) { skipped = incoming.Count; return (list, def, "the hub already has presets"); }
            foreach (var p in incoming)
            {
                if (list.Any(x => x.Id == p.Id) || list.Count >= MaxPresets) { skipped++; continue; }
                list.Add(p); added++;
            }
            return (list, def, null);
        });
        return r with { Added = added, Skipped = r.Error is null ? skipped : incoming.Count };
    }
}
