// Fleet task ac87c895: the agent-drop model behind "drag a Status chip onto the Kanban".
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AGENT_MIME, DEFAULT_TITLE, agentDragPayload, hasAgentDrag, readAgentDrop, planAgentDrop, doneMessage,
  beginAgentDrag, endAgentDrag, currentAgentDrag, legKeyOf,
} from './kanbanDrop.js';

const dt = (items) => ({ types: Object.keys(items), getData: (t) => items[t] ?? '' });
const self = { self: true, sourceId: null, machine: 'DESKTOP-A' };
const peer = { self: false, sourceId: 'src-laptop', machine: 'laptop' };
const web = { repoId: 'r-web', handle: 'DESKTOP-A/web#1', name: 'web' };

test('payload: a self agent carries sourceId null, a peer agent carries its machine source', () => {
  assert.deepEqual(agentDragPayload(self, web), { sourceId: null, repoId: 'r-web', handle: 'DESKTOP-A/web#1', name: 'web', machine: 'DESKTOP-A' });
  assert.equal(agentDragPayload(peer, web).sourceId, 'src-laptop');
  assert.equal(agentDragPayload(peer, web).machine, 'laptop');
  assert.equal(agentDragPayload(self, { name: 'no repo' }), null);
});

test('transport: types tell an agent drag apart from a card move; the payload reads back on drop', () => {
  assert.equal(hasAgentDrag(dt({ 'text/task-id': 'abc' })), false);
  assert.equal(hasAgentDrag(dt({ [AGENT_MIME]: '{}' })), true);
  assert.equal(hasAgentDrag(null), false);
  const p = agentDragPayload(peer, web);
  assert.deepEqual(readAgentDrop(dt({ [AGENT_MIME]: JSON.stringify(p) })), p);
  assert.equal(readAgentDrop(dt({ [AGENT_MIME]: 'not json' })), null);
  assert.equal(readAgentDrop(dt({ [AGENT_MIME]: '{"handle":"x"}' })), null); // no repoId → not a leg
  assert.equal(readAgentDrop(dt({ 'text/task-id': 'abc' })), null);
});

test('register: the in-page drag is readable during hover and cleared at the end', () => {
  assert.equal(currentAgentDrag(), null);
  beginAgentDrag(agentDragPayload(self, web));
  assert.equal(currentAgentDrag().repoId, 'r-web');
  endAgentDrag();
  assert.equal(currentAgentDrag(), null);
});

test('register: a drop or dragend anywhere in the document clears a register whose chip lost its dragend', () => {
  const handlers = {};
  globalThis.document = {
    addEventListener: (type, fn) => { handlers[type] = fn; },
    removeEventListener: (type) => { delete handlers[type]; },
  };
  try {
    beginAgentDrag(agentDragPayload(self, web));
    assert.ok(handlers.drop && handlers.dragend);
    handlers.drop();
    assert.equal(currentAgentDrag(), null);
    assert.deepEqual(Object.keys(handlers), []); // listeners removed with the register
    beginAgentDrag(agentDragPayload(peer, web));
    handlers.dragend();
    assert.equal(currentAgentDrag(), null);
  } finally {
    delete globalThis.document;
  }
});

test('onto a card: adds the agent as a leg; the leg records machine + repo', () => {
  const card = { id: 'f743bdac0000', title: 'T', status: 'doing', assignees: [{ sourceId: null, repoId: 'r-other' }] };
  const plan = planAgentDrop({ agent: agentDragPayload(peer, web), card, column: 'doing', columnLabel: 'In progress' });
  assert.equal(plan.kind, 'add-leg');
  assert.equal(plan.cardId, card.id);
  assert.deepEqual(plan.leg, { sourceId: 'src-laptop', repoId: 'r-web' });
  assert.match(plan.message, /Add DESKTOP-A\/web#1 as a leg of #f743bdac/);
});

test('onto a card that already has the agent as a leg: no change, and it says so', () => {
  const card = { id: 'f743bdac0000', status: 'todo', assignees: [{ sourceId: 'src-laptop', repoId: 'r-web' }] };
  const plan = planAgentDrop({ agent: agentDragPayload(peer, web), card, column: 'todo' });
  assert.equal(plan.kind, 'noop');
  assert.match(plan.message, /already a leg of #f743bdac — nothing changed/);
  // The same repo on ANOTHER machine is a different leg.
  const other = planAgentDrop({ agent: agentDragPayload(self, web), card, column: 'todo' });
  assert.equal(other.kind, 'add-leg');
  assert.deepEqual(other.leg, { sourceId: null, repoId: 'r-web' });
  assert.equal(legKeyOf({ sourceId: null, repoId: 'r-web' }), '|r-web');
});

test('legacy single-assignee cards count their repoId as a leg', () => {
  const card = { id: 'aaaabbbbcccc', status: 'todo', repoId: 'r-web', sourceId: null };
  assert.equal(planAgentDrop({ agent: agentDragPayload(self, web), card, column: 'todo' }).kind, 'noop');
});

test('manual and external-owner cards refuse the drop with a visible reason', () => {
  const agent = agentDragPayload(self, web);
  const manual = planAgentDrop({ agent, card: { id: 'ffff00001111', status: 'doing', manual: true }, column: 'doing' });
  assert.equal(manual.kind, 'refuse');
  assert.match(manual.reason, /#ffff0000 is manual/);
  assert.match(manual.reason, /nothing changed/);
  const external = planAgentDrop({ agent, card: { id: 'ffff00001111', status: 'doing', externalOwner: 'Peter' }, column: 'doing' });
  assert.equal(external.kind, 'refuse');
  assert.match(external.reason, /owned by Peter \(external\)/);
  // External wins over manual when both are set: the stronger "not ours" reason.
  const both = planAgentDrop({ agent, card: { id: 'ffff00001111', status: 'doing', manual: true, externalOwner: 'Peter' }, column: 'doing' });
  assert.match(both.reason, /external/);
});

test('onto a column (not a card): a DEFAULT card in that column with the agent as its leg', () => {
  const plan = planAgentDrop({ agent: agentDragPayload(peer, web), card: null, column: 'pr-opened', columnLabel: 'PR opened' });
  assert.equal(plan.kind, 'create-card');
  assert.equal(plan.title, DEFAULT_TITLE);
  assert.equal(plan.title, 'DEFAULT');
  assert.equal(plan.status, 'pr-opened');
  assert.deepEqual(plan.leg, { sourceId: 'src-laptop', repoId: 'r-web' });
  assert.match(plan.message, /Create a DEFAULT card in PR opened with DESKTOP-A\/web#1 as its leg/);
});

test('hover without a readable payload (foreign window) still names the target', () => {
  const onCard = planAgentDrop({ agent: null, card: { id: 'f743bdac0000', status: 'todo' }, column: 'todo' });
  assert.equal(onCard.kind, 'add-leg');
  assert.equal(onCard.leg, null);
  assert.match(onCard.message, /this agent as a leg of #f743bdac/);
  const onColumn = planAgentDrop({ agent: null, card: null, column: 'done', columnLabel: 'Done' });
  assert.equal(onColumn.kind, 'create-card');
  assert.match(onColumn.message, /DEFAULT card in Done/);
  // Manual still refuses before the payload is known — the feedback is honest during hover.
  assert.equal(planAgentDrop({ agent: null, card: { id: 'x1', manual: true }, column: 'todo' }).kind, 'refuse');
});

test('nowhere to drop: refused with the how-to', () => {
  const plan = planAgentDrop({ agent: agentDragPayload(self, web), card: null, column: null });
  assert.equal(plan.kind, 'refuse');
  assert.match(plan.reason, /onto a card .* onto a column/);
});

test('done messages: past tense, and they say no ping was sent', () => {
  const agent = agentDragPayload(self, web);
  const card = { id: 'f743bdac0000' };
  assert.match(doneMessage({ kind: 'add-leg', cardId: card.id }, agent, card), /^Added DESKTOP-A\/web#1 as a leg of #f743bdac — no ping was sent$/);
  assert.match(doneMessage({ kind: 'create-card', status: 'doing', statusLabel: 'In progress' }, agent, { id: '1234567890ab' }), /Created #12345678 “DEFAULT” in In progress with DESKTOP-A\/web#1 as its leg — no ping was sent/);
  assert.equal(doneMessage({ kind: 'noop', message: 'm' }, agent, card), 'm');
  assert.equal(doneMessage({ kind: 'refuse', reason: 'r' }, agent, card), 'r');
});
