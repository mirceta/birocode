// The Visualizations tab's bridge model (openspec visualizations-tab, D4/D5) — pure, so the
// resolution a page gets is unit-tested without a browser. A visualization page runs in a
// sandboxed iframe (an opaque origin) and talks to the tab over postMessage with exactly three
// message types; the tab answers handle / card look-ups from the fleet status and the board it
// already polls, and acts on open requests through the SAME opener the Kanban legs use.
import { repoKey } from '../components/taskgraph/graphColors.js';

export const MSG = Object.freeze({
  resolve: 'viz:resolve',      // page → tab: { handles: [...], cards: [...] }
  state: 'viz:state',          // tab → page: { agents: { [handle]: row|null }, cards: { [ref]: row|null } }
  openAgent: 'viz:open-agent', // page → tab: { handle, app? } — app = one of the agent's local apps (id or name)
  openCard: 'viz:open-card',   // page → tab: { id }
});

/** The iframe's sandbox: scripts only — never same-origin (the page must not see the dashboard or the API). */
export const SANDBOX = 'allow-scripts';

export const normHandle = (h) => String(h ?? '').trim().toLowerCase();
export const normRef = (r) => String(r ?? '').trim().replace(/^#/, '').toLowerCase();

/** A message the tab may act on: from its own iframe, with a known type. */
export function isTrustedMessage(ev, frameWindow) {
  if (!ev || !frameWindow || ev.source !== frameWindow) return false;
  const t = ev.data && typeof ev.data === 'object' ? ev.data.type : null;
  return t === MSG.resolve || t === MSG.openAgent || t === MSG.openCard;
}

/** Fleet status → every agent with its machine, keyed by the full handle (lower-cased). */
export function indexFleet(fleet) {
  const byHandle = new Map();
  const byBare = new Map(); // "repo#n" (no machine) → [{ machine, agent }]
  for (const m of fleet?.machines || []) {
    for (const a of m.agents || []) {
      const full = normHandle(a.handle || `${m.machine}/${a.name}`);
      if (full && !byHandle.has(full)) byHandle.set(full, { machine: m, agent: a });
      const bare = full.includes('/') ? full.slice(full.indexOf('/') + 1) : full;
      if (bare) { if (!byBare.has(bare)) byBare.set(bare, []); byBare.get(bare).push({ machine: m, agent: a }); }
    }
  }
  return { byHandle, byBare };
}

/** The colour keys the shared palette wants for a fleet agent (the Fleet Status derivation). */
export const machineKeyOf = (m) => (m?.self ? 'self' : m?.sourceId || null);
export const repoKeyOf = (a) => repoKey({ repoId: a?.repoId }, () => a?.remoteUrl);

/**
 * One agent row as the page renders it: the Kanban legs' button facts. `colors` is the
 * `useTaskColors` result (machineHue / repoHue / mark); optional so the model stays pure.
 */
export function agentRowOf(machine, agent, colors = null) {
  if (!machine || !agent) return null;
  const mk = machineKeyOf(machine);
  const rk = repoKeyOf(agent);
  const mark = colors?.mark ? colors.mark(mk, rk, machine.machine, agent.handle || agent.name) : null;
  return {
    handle: agent.handle || `${machine.machine}/${agent.name}`,
    name: agent.name || agent.handle,
    machine: machine.machine,
    sourceId: machine.self ? null : machine.sourceId || null,
    repoId: agent.repoId,
    branch: agent.branch && agent.branch !== 'unknown' ? agent.branch : null,
    availability: agent.availability || 'unknown',
    running: !!agent.runningSince,
    runningSince: agent.runningSince || null,
    reachable: machine.reachable !== false,
    machineHue: colors?.machineHue ? colors.machineHue(mk) : null,
    repoHue: colors?.repoHue ? colors.repoHue(rk) : null,
    glyph: mark?.glyph || null,
    monogram: mark?.monogram || null,
    // The agent's local apps, so a button that names one can show it (openspec viz-local-app-badges).
    // null = this machine's build does not report apps — the page then shows the app as written.
    apps: Array.isArray(agent.apps) ? agent.apps.filter((x) => x && x.id).map((x) => ({ id: String(x.id), name: String(x.name || x.id) })) : null,
  };
}

/**
 * Resolve the handles a page asked for: `{ [requestedHandleLower]: row | null }`. A full
 * `MACHINE/repo#n` matches the fleet row's handle case-insensitively; a bare `repo#n` resolves
 * only when exactly one machine has it. null = no fleet machine lists it → the dead button.
 */
export function resolveHandles(fleet, handles, colors = null) {
  const idx = indexFleet(fleet);
  const out = {};
  for (const raw of handles || []) {
    const h = normHandle(raw);
    if (!h) continue;
    let hit = idx.byHandle.get(h) || null;
    if (!hit && !h.includes('/')) { const list = idx.byBare.get(h) || []; hit = list.length === 1 ? list[0] : null; }
    out[h] = hit ? agentRowOf(hit.machine, hit.agent, colors) : null;
  }
  return out;
}

/**
 * The fleet agent a handle names (for the opener): `{ sourceId, repoId, label }` or null. With an
 * `app` (a local app's id or name) the target carries it, so the shared opener lands the agent ON
 * that app — the Recurring tab's "Open harness" (openspec viz-local-app-badges). The opener does
 * the matching and the "app is missing" notice; an empty app is simply no app.
 */
export function targetOfHandle(fleet, handle, app = null) {
  const row = resolveHandles(fleet, [handle])[normHandle(handle)];
  if (!row) return null;
  const target = { sourceId: row.sourceId, repoId: row.repoId, label: row.handle };
  const want = typeof app === 'string' ? app.trim().slice(0, 200) : '';
  if (want) target.app = want;
  return target;
}

/** A card's column label from its status, the Kanban's own names. */
export function columnOf(status, columns) {
  const s = String(status || '').toLowerCase();
  const col = (columns || []).find((c) => (c.statuses || [c.key]).includes(s));
  return col ? col.label || col.title || col.key : s || '?';
}

/**
 * Resolve the card refs a page asked for: `{ [refLower]: { id, ref, title, status, column } | null }`.
 * A ref is a card id or its `#ref` (the first 8 chars); a prefix that names exactly one card matches.
 */
export function resolveCards(board, refs, columns = null) {
  const nodes = board?.nodes || [];
  const out = {};
  for (const raw of refs || []) {
    const r = normRef(raw);
    if (!r) continue;
    const exact = nodes.find((n) => String(n.id).toLowerCase() === r);
    const prefixed = exact ? [exact] : nodes.filter((n) => String(n.id).toLowerCase().startsWith(r));
    const n = prefixed.length === 1 ? prefixed[0] : null;
    out[r] = n ? { id: n.id, ref: `#${String(n.id).slice(0, 8)}`, title: n.title || '(untitled)', status: n.status || 'todo', column: columnOf(n.status, columns) } : null;
  }
  return out;
}

/** The message the tab posts back for a resolve request. */
export function stateMessage(fleet, board, request, colors = null, columns = null) {
  return {
    type: MSG.state,
    agents: resolveHandles(fleet, request?.handles || [], colors),
    cards: resolveCards(board, request?.cards || [], columns),
  };
}

/** The list order: newest edited first. */
export function sortItems(items) {
  return [...(items || [])].sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
}

/** The iframe's src for an item: the page endpoint, cache-busted by the edit stamp. */
export function pageSrc(item) {
  return item ? `/api/visualizations/${encodeURIComponent(item.id)}/page?v=${item.updatedAt || 0}` : '';
}

/** The event the tab fires to show a card on the Kanban (KanbanBoard listens; openspec visualizations-tab D8). */
export const OPEN_CARD_EVENT = 'manage:open-card';
