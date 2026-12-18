// Fleet task ac87c895 (openspec kanban-drop-agent-leg): drag a repo agent button off the Fleet
// Status view and drop it on the Kanban board — onto a CARD to add that agent as a leg, onto a
// COLUMN (not a card) to create a card titled exactly DEFAULT_TITLE in that column with the
// agent as its one leg. Pure — no DOM, no fetch. The board executes the plan this module
// returns; Fleet Status writes the payload this module shapes. Run: `npm --prefix client test`.
//
// Two transports, both this module:
//  - the dataTransfer item (AGENT_MIME, JSON payload) — the browser's own channel, so the drag
//    also works between two browser windows (Status in one, Kanban in another);
//  - the in-page register (beginAgentDrag / currentAgentDrag) — because Chrome hides
//    dataTransfer.getData() during dragover (protected mode), the hover feedback needs the
//    payload another way when both views sit in the same document (the management app's
//    side-by-side panes, openspec management-app-panes).

export const AGENT_MIME = 'application/x-birocode-agent';
export const DEFAULT_TITLE = 'DEFAULT';

let current = null;
let cleanup = null;
export const endAgentDrag = () => {
  current = null;
  if (cleanup) { cleanup(); cleanup = null; }
};
// The register is cleared by the chip's dragend — and, because a chip that re-renders during the
// drag (the fleet poll) loses its dragend, also by the NEXT drop or dragend anywhere in the
// document. The board additionally never trusts the register unless the dataTransfer carries
// AGENT_MIME, so a stale register can never turn a card move into an agent drop.
export const beginAgentDrag = (payload) => {
  endAgentDrag();
  current = payload || null;
  if (current && typeof document !== 'undefined' && document.addEventListener) {
    const done = () => endAgentDrag();
    document.addEventListener('drop', done, true);
    document.addEventListener('dragend', done, true);
    cleanup = () => { document.removeEventListener('drop', done, true); document.removeEventListener('dragend', done, true); };
  }
  return current;
};
export const currentAgentDrag = () => current;

/** The payload a Fleet Status chip carries: the leg's coordinates (machine + repo) plus labels. */
export function agentDragPayload(machineInfo, a) {
  if (!a || !a.repoId) return null;
  const self = !!machineInfo?.self;
  return {
    sourceId: self ? null : (machineInfo?.sourceId || null),
    repoId: a.repoId,
    handle: a.handle || a.name || a.repoId,
    name: a.name || a.handle || a.repoId,
    machine: machineInfo?.machine || null,
  };
}

export const legKeyOf = (a) => `${a?.sourceId || ''}|${a?.repoId || ''}`;

/** Is an agent being dragged over? (types is readable during dragover; data is not). */
export function hasAgentDrag(dataTransfer) {
  const types = dataTransfer?.types;
  if (!types) return false;
  return Array.from(types).includes(AGENT_MIME);
}

/** Parse the dropped payload (drop time only); null when the drop is not an agent. */
export function readAgentDrop(dataTransfer) {
  if (!hasAgentDrag(dataTransfer)) return null;
  try {
    const p = JSON.parse(dataTransfer.getData(AGENT_MIME) || 'null');
    if (!p || !p.repoId) return null;
    return { sourceId: p.sourceId || null, repoId: p.repoId, handle: p.handle || p.name || p.repoId, name: p.name || p.handle || p.repoId, machine: p.machine || null };
  } catch {
    return null;
  }
}

const legsOf = (card) => (Array.isArray(card?.assignees) && card.assignees.length ? card.assignees : card?.repoId ? [{ sourceId: card.sourceId || null, repoId: card.repoId }] : []);
const refOf = (card) => `#${String(card.id).slice(0, 8)}`;
const who = (agent) => agent?.handle || agent?.name || agent?.repoId || 'agent';

/**
 * Decide what a drop does. `card` is the card under the pointer (or null), `column` the column
 * key under the pointer, `columnLabel` its label. Returns one of:
 *   { kind: 'refuse',      reason }                       — manual / external-owner card, no target
 *   { kind: 'noop',        cardId, message }              — the agent is already a leg
 *   { kind: 'add-leg',     cardId, leg, message }         — add the agent as a leg of the card
 *   { kind: 'create-card', title, status, leg, message }  — new DEFAULT card in the column + leg
 * `agent` may be null during hover in a foreign window; the plan then speaks generically.
 */
export function planAgentDrop({ agent, card, column, columnLabel }) {
  const label = columnLabel || column;
  if (card) {
    if (card.externalOwner) return { kind: 'refuse', cardId: card.id, reason: `${refOf(card)} is owned by ${card.externalOwner} (external) — not ours to assign; nothing changed` };
    if (card.manual) return { kind: 'refuse', cardId: card.id, reason: `${refOf(card)} is manual — you drive it by hand, the board does not add legs to it; nothing changed` };
    if (!agent) return { kind: 'add-leg', cardId: card.id, leg: null, message: `Drop to add this agent as a leg of ${refOf(card)}` };
    const leg = { sourceId: agent.sourceId || null, repoId: agent.repoId };
    const key = legKeyOf(leg);
    if (legsOf(card).some((a) => legKeyOf(a) === key)) return { kind: 'noop', cardId: card.id, message: `${who(agent)} is already a leg of ${refOf(card)} — nothing changed` };
    return { kind: 'add-leg', cardId: card.id, leg, message: `Add ${who(agent)} as a leg of ${refOf(card)}` };
  }
  if (column) {
    if (!agent) return { kind: 'create-card', title: DEFAULT_TITLE, status: column, leg: null, message: `Drop to create a ${DEFAULT_TITLE} card in ${label} with this agent as its leg` };
    return { kind: 'create-card', title: DEFAULT_TITLE, status: column, leg: { sourceId: agent.sourceId || null, repoId: agent.repoId }, message: `Create a ${DEFAULT_TITLE} card in ${label} with ${who(agent)} as its leg` };
  }
  return { kind: 'refuse', reason: 'Drop onto a card (adds a leg) or onto a column (creates a DEFAULT card)' };
}

/** The sentence the board shows once a plan ran (past tense). */
export function doneMessage(plan, agent, card) {
  const ref = card ? refOf(card) : plan.cardId ? `#${String(plan.cardId).slice(0, 8)}` : '';
  switch (plan.kind) {
    case 'add-leg': return `Added ${who(agent)} as a leg of ${ref} — no ping was sent`;
    case 'create-card': return `Created ${ref} “${DEFAULT_TITLE}” in ${plan.statusLabel || plan.status} with ${who(agent)} as its leg — no ping was sent`;
    case 'noop': return plan.message;
    case 'refuse': return plan.reason;
    default: return '';
  }
}
