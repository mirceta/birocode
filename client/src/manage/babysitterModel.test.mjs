import test from 'node:test';
import assert from 'node:assert/strict';
import { stateOf, isAsleep, needsAttention, dur, orderRows, summary, loopLine, rowKey } from './babysitterModel.js';

const MIN = 60000;
const NOW = 1_800_000_000_000;
const row = (name, state, sinceMinAgo, machine = 'hub') => ({ sourceId: 'self', repoId: name, name, machine, state, since: sinceMinAgo == null ? null : NOW - sinceMinAgo * MIN });

test('every state has a tone and a word; an unknown one falls back', () => {
  for (const s of ['working', 'question', 'error', 'capped', 'waiting-send', 'stuck', 'finished', 'idle', 'dark', 'unknown']) assert.ok(stateOf(s)[1]);
  assert.deepEqual(stateOf('nope').slice(0, 2), ['dim', 'nope']);
});

test('asleep and attention: finished is asleep but not urgent; working and idle are neither', () => {
  assert.ok(isAsleep('finished') && !needsAttention('finished'));
  assert.ok(isAsleep('stuck') && needsAttention('stuck'));
  assert.ok(!isAsleep('working') && !isAsleep('idle'));
});

test('durations read like the server writes them', () => {
  assert.equal(dur(7 * MIN), '7 min');
  assert.equal(dur(125 * MIN), '2 h 5 min');
  assert.equal(dur((3 * 1440 + 4 * 60) * MIN), '3 d 4 h');
});

test('rows are ordered worst first, then longest asleep', () => {
  const out = orderRows([row('w', 'working', null), row('f', 'finished', 50), row('q', 'question', 10), row('e', 'error', 90), row('i', 'idle', null)]);
  assert.deepEqual(out.map((r) => r.name), ['e', 'q', 'f', 'w', 'i']);
});

test('the summary counts each group and the agent-hours asleep', () => {
  const s = summary([row('w', 'working', null), row('q', 'question', 60), row('f', 'finished', 30), row('i', 'idle', null)], NOW);
  assert.deepEqual(s, { working: 1, attention: 1, finished: 1, idle: 1, lostHours: 1.5 });
});

test('the loop line shows turns used; no loop is null', () => {
  assert.deepEqual(loopLine({ kind: 'goal', status: 'capped', done: 10, max: 10 }), { head: 'goal · capped', turns: '10 of 10 turns', pct: 100 });
  assert.equal(loopLine(null), null);
  assert.equal(rowKey({ sourceId: 's1', repoId: 'r' }), 's1|r');
});
