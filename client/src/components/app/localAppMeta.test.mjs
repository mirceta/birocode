// openspec agent-local-apps-self-service: the Operator sees WHO registered a local app —
// an agent's tool call or their own Local-tab form — on the dock tile and the Local tab's
// switcher. This pins the pure rule behind the badge and the tooltip.
import test from 'node:test';
import assert from 'node:assert/strict';
import { isAgentSet, actorLabel, formatAgo, appTooltip } from './localAppMeta.js';

const NOW = Date.parse('2026-12-18T12:00:00Z');

test('an agent-stamped app is recognised by its "agent:" prefix; the Operator and legacy rows are not', () => {
  assert.equal(isAgentSet({ updatedBy: 'agent:prg' }), true);
  assert.equal(isAgentSet({ updatedBy: 'operator' }), false);
  assert.equal(isAgentSet({}), false);
  assert.equal(isAgentSet(null), false);
});

test('the actor label is the handle, the raw actor, or null', () => {
  assert.equal(actorLabel({ updatedBy: 'agent:biro-accounts' }), 'biro-accounts');
  assert.equal(actorLabel({ updatedBy: 'operator' }), 'operator');
  assert.equal(actorLabel({ updatedBy: '' }), null);
  assert.equal(actorLabel({}), null);
});

test('formatAgo is coarse and never negative', () => {
  assert.equal(formatAgo('2026-12-18T11:59:50Z', NOW), 'just now');
  assert.equal(formatAgo('2026-12-18T11:55:00Z', NOW), '5 min ago');
  assert.equal(formatAgo('2026-12-18T09:00:00Z', NOW), '3 h ago');
  assert.equal(formatAgo('2026-12-15T12:00:00Z', NOW), '3 d ago');
  assert.equal(formatAgo('2026-12-19T12:00:00Z', NOW), 'just now');
  assert.equal(formatAgo('nope', NOW), '');
});

test('the tooltip names the port, then who set it and when; harness and legacy rows keep the old form', () => {
  assert.equal(appTooltip({ port: 5300, kind: 'repo' }), ':5300');
  assert.equal(appTooltip({ port: 0, kind: 'harness', updatedBy: 'agent:x' }), ':0 · harness');
  assert.equal(appTooltip({ port: 5300, kind: 'repo', updatedBy: 'agent:prg', updatedAt: '2026-12-18T11:55:00Z' }, NOW), ':5300 · set by agent prg · 5 min ago');
  assert.equal(appTooltip({ port: 5300, kind: 'repo', updatedBy: 'operator', updatedAt: '2026-12-16T12:00:00Z' }, NOW), ':5300 · set by the Operator · 2 d ago');
  assert.equal(appTooltip({ port: 5300, kind: 'repo', updatedBy: 'operator' }, NOW), ':5300 · set by the Operator');
});
