import test from 'node:test';
import assert from 'node:assert/strict';
import { agentOptions, filterAgents, wrapPrompt, composeMessage, splitPrompts, BUILT_IN_WRAPS } from './unsentModel.js';

const fleet = { machines: [
  { self: false, sourceId: 's1', machine: 'spacex', agents: [{ repoId: 'p1', name: 'prg', branch: 'feature/x' }, { repoId: 'w1', name: 'web-flow-autodev' }] },
  { self: true, machine: 'HUB', agents: [{ repoId: 'p0', name: 'Prg' }, { repoId: 'c0', name: 'Claude Web' }] },
] };

test('agents: flat, this machine first, keyed by machine and repo', () => {
  const o = agentOptions(fleet);
  assert.equal(o.length, 4);
  assert.equal(o[0].sourceId, 'self');
  assert.equal(o.find((x) => x.repoId === 'p1').key, 's1|p1');
  assert.equal(o.find((x) => x.repoId === 'p1').label, 'prg @ spacex');
});

test('filter: every word must appear, in name, machine or branch', () => {
  const o = agentOptions(fleet);
  assert.deepEqual(filterAgents(o, 'prg').map((x) => x.repoId).sort(), ['p0', 'p1']);
  assert.deepEqual(filterAgents(o, 'prg spacex').map((x) => x.repoId), ['p1']);
  assert.equal(filterAgents(o, '').length, 4);
  assert.equal(filterAgents(o, 'nothing-like-this').length, 0);
});

test('wrap: placeholder replaced, or wrapper put in front, or none', () => {
  assert.equal(wrapPrompt('', ' do it '), 'do it');
  assert.equal(wrapPrompt('First A. {prompt} Then B.', 'do it'), 'First A. do it Then B.');
  assert.equal(wrapPrompt('Careful.', 'do it'), 'Careful.\n\ndo it');
  assert.ok(wrapPrompt(BUILT_IN_WRAPS.find((w) => w.id === 'branch').text, 'X').endsWith('X'));
});

test('message: needs are added only when asked', () => {
  assert.equal(composeMessage({ text: 'do', needs: 'a prg agent', wrapText: '', withNeeds: false }), 'do');
  assert.ok(composeMessage({ text: 'do', needs: 'a prg agent', wrapText: '', withNeeds: true }).includes('a prg agent'));
});

test('split: a prompt with a send is history; unsent by priority then newest', () => {
  const notes = [
    { id: 'a', text: 'one', priority: 0, updatedAt: 5 },
    { id: 'b', text: 'two', priority: 3, updatedAt: 1 },
    { id: 'c', text: 'three', sends: [{ at: 9, target: 'prg' }] },
  ];
  const s = splitPrompts(notes, '');
  assert.deepEqual(s.unsent.map((n) => n.id), ['b', 'a']);
  assert.deepEqual(s.sent.map((n) => n.id), ['c']);
  assert.deepEqual(splitPrompts(notes, 'thr').sent.map((n) => n.id), ['c']);
  assert.equal(splitPrompts(notes, 'thr').unsent.length, 0);
});
