// Two-tier Management navigation (openspec manage-tab-groups): the 18 tabs sit in four groups, chosen
// by the Operator on 2026-12-27 — Agents / Work / Watch / Environment. A group button on top, that
// group's tabs below; each group remembers the tab last open in it. Tab KEYS never change, so every
// `?tab=` link, saved preset and pane arrangement keeps working: the group is derived from the key.
// Pure helpers, so the shell stays thin and the mapping is unit-tested.

export const GROUPS = [
  // id, tab keys in display order, the tab a first visit lands on
  { id: 'agents', tabs: ['arch', 'subagents', 'requests'], home: 'arch' },
  { id: 'work', tabs: ['tasks', 'ideas', 'elaborate', 'graph', 'kanban'], home: 'kanban' },
  { id: 'watch', tabs: ['babysitter', 'events', 'status', 'topology', 'visualizations'], home: 'babysitter' },
  { id: 'environment', tabs: ['prompts', 'examples', 'memory', 'files', 'settings'], home: 'settings' },
];

export const GROUP_IDS = GROUPS.map((g) => g.id);
const BY_TAB = new Map(GROUPS.flatMap((g) => g.tabs.map((k) => [k, g.id])));

/** The group a tab key belongs to; a conversation key ("arch:<id>") is an Agents tab; unknown keys fall into Agents. */
export function groupOf(tabKey) {
  if (typeof tabKey === 'string' && tabKey.startsWith('arch:')) return 'agents';
  return BY_TAB.get(tabKey) || 'agents';
}

/** The group's tabs in the Operator's own strip order (a drag in panes mode reorders within the group too). */
export function tabsOf(groupId, order = []) {
  const g = GROUPS.find((x) => x.id === groupId);
  if (!g) return [];
  const mine = new Set(g.tabs);
  const ordered = order.filter((k) => mine.has(k));
  for (const k of g.tabs) if (!ordered.includes(k)) ordered.push(k);
  return ordered;
}

/** The tab to open when a group is clicked: the one last open there, else the group's home tab. */
export function tabForGroup(groupId, last = {}) {
  const g = GROUPS.find((x) => x.id === groupId);
  if (!g) return 'arch';
  const l = last?.[groupId];
  return l && g.tabs.includes(l) ? l : g.home;
}

/** Remember the tab last open in its group (returns the new map; the caller persists it). */
export function rememberTab(last, tabKey) {
  if (typeof tabKey !== 'string' || tabKey.startsWith('arch:')) return last || {};
  const g = groupOf(tabKey);
  if (last?.[g] === tabKey) return last;
  return { ...(last || {}), [g]: tabKey };
}

/** Sanitise a stored last-tab map: only known groups, only tabs of that group. */
export function cleanLast(v) {
  const out = {};
  if (!v || typeof v !== 'object') return out;
  for (const g of GROUPS) if (typeof v[g.id] === 'string' && g.tabs.includes(v[g.id])) out[g.id] = v[g.id];
  return out;
}

/** The number shown on a group button: what waits for the Operator inside it. */
export function groupBadge(groupId, counts = {}) {
  if (groupId === 'agents') return (counts.openRequests || 0) + (counts.subagents || 0);
  if (groupId === 'watch') return counts.attention || 0;
  return 0;
}
