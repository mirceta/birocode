// The Arch tab's conversation list, pure half (openspec arch-tab-conversation-list): the
// Operator's own arch conversations — the default "Arch agent" plus every plain (non-goal)
// conversation — as rows of a vertical selector on the left of the Arch tab, the selected one
// rendered on the right. Goal conversations stay in the Subagents tab; the two lists never
// overlap. Rows, sorting, the Active | All | Archived filter and the tab routing live here so
// `node --test` covers them without a DOM.

/** A row as /api/arch/conversations reports it: { id, name, isDefault, createdAt,
 * lastActiveAt, archived, archivedAt, running, busy, goal }. */

/** The Arch tab's rows: the default conversation and every conversation without a goal. */
export const archConversationList = (convs) => (convs || []).filter((c) => c && (c.isDefault || !c.goal));

/** The Subagents tab's rows from the same answer: non-default conversations that run a goal. */
export const goalConversationList = (convs) => (convs || []).filter((c) => c && !c.isDefault && c.goal);

/** Which Management tab shows a conversation: 'arch' for the default and plain ones,
 * 'subagents' for a goal conversation (and for an id nobody knows — its old home). */
export function tabOfConversation(convs, id) {
  const c = (convs || []).find((x) => x && x.id === id);
  if (!c) return id === '@arch' ? 'arch' : 'subagents';
  return c.isDefault || !c.goal ? 'arch' : 'subagents';
}

/** A turn is running, or a loop/goal keeps it busy. */
export const isLive = (c) => !!(c && (c.running || c.busy));

/** Filed away by the Operator. The default conversation never is. */
export const isArchivedConversation = (c) => !!c && !c.isDefault && !!c.archived;

/** The newest sign of life: the last turn started, else the creation. */
export const lastActiveAt = (c) => Math.max(c?.lastActiveAt || 0, c?.createdAt || 0);

export const ACTIVE_WINDOW_MS = 60 * 60 * 1000;

/** Active = the default conversation (always), anything live, and anything with a turn (or
 * its creation) in the last hour. Archived conversations are never active. */
export function isActiveConversation(c, now = Date.now(), windowMs = ACTIVE_WINDOW_MS) {
  if (!c || isArchivedConversation(c)) return false;
  if (c.isDefault || isLive(c)) return true;
  return now - lastActiveAt(c) < windowMs;
}

export const FILTERS = ['active', 'all', 'archived'];
export const FILTER_KEY = 'manageapp.archConvFilter';

/** 'active' | 'all' (everything not archived) | 'archived' (only archived). */
export function filterConversations(rows, mode, now = Date.now()) {
  const list = rows || [];
  if (mode === 'archived') return list.filter(isArchivedConversation);
  if (mode === 'all') return list.filter((c) => !isArchivedConversation(c));
  return list.filter((c) => isActiveConversation(c, now));
}

/** The counts the filter buttons carry: shown under Active, the extra ones under All, archived. */
export function conversationCounts(rows, now = Date.now()) {
  const active = filterConversations(rows, 'active', now).length;
  const all = filterConversations(rows, 'all', now).length;
  return { active, more: all - active, archived: filterConversations(rows, 'archived', now).length };
}

/** The default first, then live ones, then by last activity (newest first); ties keep id order. */
export function sortConversations(rows) {
  const rank = (c) => (c.isDefault ? 0 : isLive(c) ? 1 : 2);
  return [...(rows || [])].sort((a, b) =>
    rank(a) - rank(b) || lastActiveAt(b) - lastActiveAt(a) || String(a.id).localeCompare(String(b.id)));
}

/** The AgentStatusDot state + label (the repo agents' palette: pulsing = a turn runs now). */
export function conversationDot(c) {
  if (!c) return { state: 'unknown', label: 'unknown' };
  if (c.running) return { state: 'running', label: 'busy — a turn is running' };
  if (c.busy) return { state: 'free', label: 'a loop is armed here — idle between wakes' };
  return { state: 'idle', label: isArchivedConversation(c) ? 'archived' : 'idle' };
}

/** The badge word: always names the exact state, so nothing rides on colour alone. */
export function conversationBadge(c) {
  if (c?.running) return 'busy';
  if (c?.busy) return 'armed';
  if (isArchivedConversation(c)) return 'archived';
  return c?.isDefault ? 'main' : 'idle';
}

/** Archiving is offered for a plain conversation that is not the default and not live. */
export const canArchive = (c) => !!c && !c.isDefault && !isLive(c) && !c.goal;

export const conversationTitle = (c, max = 80) => {
  const src = String(c?.name || c?.id || '').trim();
  return src.length > max ? src.slice(0, max - 1).trimEnd() + '…' : src;
};

export function readFilter(storage = typeof localStorage !== 'undefined' ? localStorage : null) {
  try { const v = storage?.getItem(FILTER_KEY); return FILTERS.includes(v) ? v : 'active'; } catch { return 'active'; }
}
export function saveFilter(mode, storage = typeof localStorage !== 'undefined' ? localStorage : null) {
  const m = FILTERS.includes(mode) ? mode : 'active';
  try { storage?.setItem(FILTER_KEY, m); } catch { /* private mode */ }
  return m;
}
