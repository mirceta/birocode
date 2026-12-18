namespace ClaudeWeb.Models;

/// <summary>
/// One repository the operator has made available. Clients reference a repo by
/// its stable <see cref="Id"/> (sent in the X-Repo-Id header); the server maps
/// that id to a trusted <see cref="Path"/> on disk. Clients never send paths,
/// so a client cannot point Claude or the file browser at an arbitrary folder.
/// </summary>
public class RepositoryConfig
{
    /// <summary>Stable identifier (GUID string). Survives renames and path moves.</summary>
    public string Id { get; set; } = "";

    /// <summary>Friendly name shown in the picker. Defaults to the folder name.</summary>
    public string Name { get; set; } = "";

    /// <summary>Absolute path to the repository folder Claude operates in.</summary>
    public string Path { get; set; } = "";

    /// <summary>Short stable handle (openspec stable-handles): a slug of the name, with
    /// "#2", "#3"… when the slug repeats on this machine. Assigned once (on add or by
    /// the one-time backfill) and never changed; null only in stores that predate it.</summary>
    public string? Handle { get; set; }

    /// <summary>
    /// True for the harness's own source repository (pinned at startup). It is
    /// non-removable and serves as the default project, so "improve this app" is
    /// always one selection away.
    /// </summary>
    public bool IsSelf { get; set; }

    /// <summary>
    /// Per-project UI-mode visibility (plans/project-visibility.md):
    /// "basic" = listed in both Basic and Advanced mode, "advanced" = listed in
    /// Advanced mode only. Defaults to "advanced", so entries predating this
    /// field (absent in repositories.json) load as advanced-only.
    /// </summary>
    public string Visibility { get; set; } = "advanced";

    /// <summary>
    /// Per-repo auto-understanding mode (openspec auto-understanding-after-turn):
    /// when true, every builder-lane chat turn that completes as "done" also
    /// starts the same understanding run the dock's "Ask for understanding"
    /// button starts. Defaults to false — every turn spawns a paid agentic run,
    /// so enabling is an explicit choice — and entries predating this field
    /// (absent in repositories.json) load as false.
    /// </summary>
    public bool AutoUnderstanding { get; set; }

    /// <summary>
    /// Per-repo auto-goal mode (openspec goal-app): the Goal app's twin of
    /// <see cref="AutoUnderstanding"/> — when true, every builder-lane turn that
    /// completes as "done" also starts the "Update goal" run the dock's 🎯 button
    /// starts. Independent of AutoUnderstanding; same default (off) and same
    /// back-compat (absent in repositories.json → false).
    /// </summary>
    public bool AutoGoal { get; set; }

    /// <summary>
    /// LEGACY single Local-tab port (plans/local-app-tab.md). Superseded by
    /// <see cref="LocalApps"/> (plans/multiple-local-apps.md): a repo may now
    /// expose several local apps. Kept for back-compat — when LocalApps is empty
    /// but this is set, the registry reads it as one app, and mutating the app
    /// list migrates it into LocalApps and clears this. Null = not set.
    /// </summary>
    public int? LocalPort { get; set; }

    /// <summary>
    /// The local apps this repo exposes on the Local tab, each on its own port
    /// (plans/multiple-local-apps.md). The first is the default (what the bare
    /// <c>/api/localview/{repoId}/</c> proxy and the Exposure check target).
    /// Empty = none (or, for an un-migrated entry, see <see cref="LocalPort"/>).
    /// </summary>
    public List<LocalAppConfig> LocalApps { get; set; } = new();

    /// <summary>
    /// Which engine runs this repo's agent turns (openspec provider-agnostic-runner):
    /// "claude" (default) or "codex". Null/absent — including every entry that
    /// predates the field — reads as claude.
    /// </summary>
    public string? Provider { get; set; }
    /// <summary>Shared default for composer, loop and dispatched turns.</summary>
    public string? Model { get; set; }

    // The per-project permission preset (PermissionPolicy) was removed
    // (openspec add-resilient-auth): the two auth gates are the whole
    // authorization model, so chat runs unrestricted. Any stale field in an
    // existing repositories.json is ignored on load.
}

/// <summary>
/// One local app a repo exposes on the Local tab (plans/multiple-local-apps.md).
/// </summary>
public class LocalAppConfig
{
    /// <summary>Stable, URL-safe id; appears in the proxy path
    /// <c>/api/localview/{repoId}/app/{Id}/</c>.</summary>
    public string Id { get; set; } = "";

    /// <summary>Friendly label shown in the Local-tab app switcher.</summary>
    public string Name { get; set; } = "";

    /// <summary>Loopback port the harness proxy dials for this app.</summary>
    public int Port { get; set; }

    /// <summary>
    /// "repo" = a product the repo serves (started on demand); "harness" = a
    /// harness-provided, always-on app (e.g. the future Understanding app).
    /// </summary>
    public string Kind { get; set; } = "repo";

    /// <summary>Who last registered or changed this app (openspec
    /// agent-local-apps-self-service): <c>operator</c> for the Local tab's form, the
    /// agent's handle (e.g. <c>agent:prg</c>) for a repo agent's tool call. Null on
    /// entries written before attribution existed.</summary>
    public string? UpdatedBy { get; set; }

    /// <summary>When <see cref="UpdatedBy"/> made the change. Null on legacy entries.</summary>
    public DateTimeOffset? UpdatedAt { get; set; }
}
