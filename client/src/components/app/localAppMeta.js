// Who registered a local app, and when (openspec agent-local-apps-self-service). The
// registry stamps every app the Local tab's form or a repo agent's tool writes with
// updatedBy ("operator" | "agent:<handle>") and updatedAt; the dock's app tiles and the
// Local tab's switcher show it, so the Operator can tell an agent's registration from
// their own at a glance. Pure, so the rule is unit-tested without React.

/** True when a repo agent (not the Operator) made the last change to this app. */
export function isAgentSet(app) {
  return typeof app?.updatedBy === 'string' && app.updatedBy.startsWith('agent:');
}

/** The handle after "agent:", or the raw actor ("operator"), or null for legacy entries. */
export function actorLabel(app) {
  const by = app?.updatedBy;
  if (typeof by !== 'string' || by.length === 0) return null;
  return by.startsWith('agent:') ? by.slice('agent:'.length) : by;
}

/** "just now" | "5 min ago" | "3 h ago" | "2 d ago" — coarse, for a tooltip. */
export function formatAgo(iso, now = Date.now()) {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return '';
  const s = Math.max(0, Math.round((now - t) / 1000));
  if (s < 60) return 'just now';
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 48) return `${h} h ago`;
  return `${Math.round(h / 24)} d ago`;
}

/**
 * The tile tooltip: ":5300" for a legacy entry, ":5300 · harness" for a harness app,
 * ":5300 · set by agent prg · 5 min ago" / "· set by the Operator · 2 d ago" otherwise.
 */
export function appTooltip(app, now = Date.now()) {
  const base = `:${app?.port ?? ''}${app?.kind === 'harness' ? ' · harness' : ''}`;
  const actor = actorLabel(app);
  if (!actor || app?.kind === 'harness') return base;
  const who = isAgentSet(app) ? `agent ${actor}` : actor === 'operator' ? 'the Operator' : actor;
  const when = app?.updatedAt ? formatAgo(app.updatedAt, now) : '';
  return `${base} · set by ${who}${when ? ` · ${when}` : ''}`;
}
