import test from 'node:test';
import assert from 'node:assert/strict';
import { stateOf, isAsleep, needsAttention, dur, orderRows, summary, loopLine, rowKey, cardsByAgent, cardsOf, noteIcon, agentRows, recurringByAgent, recurringOf, historyIndex, timelineSegments, axisTicks, workedWords, hoursWord } from './babysitterModel.js';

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

test('rows are ordered by time asleep, shortest first: working, most recent stop, oldest, then idle', () => {
  const out = orderRows([row('i', 'idle', null), row('e', 'error', 3 * 1440), row('f', 'finished', 50), row('w', 'working', null), row('q', 'question', 2), row('u', 'unknown', null)]);
  assert.deepEqual(out.map((r) => r.name), ['w', 'q', 'f', 'e', 'i', 'u']);
  const idle = orderRows([{ ...row('old', 'idle', null), lastTurnAt: NOW - 9 * 1440 * MIN }, row('never', 'idle', null), { ...row('recent', 'idle', null), lastTurnAt: NOW - 2 * 1440 * MIN }]);
  assert.deepEqual(idle.map((r) => r.name), ['recent', 'old', 'never']);
});

test('open cards are mapped to their assignees; done cards and agentless legs are left out', () => {
  const nodes = [
    { id: 'aaaaaaaa1111', title: 'Ship the tab', status: 'doing', assignees: [{ sourceId: null, repoId: 'r1', boss: true }, { sourceId: 's9', repoId: 'r2' }] },
    { id: 'bbbbbbbb2222', title: 'Old work', status: 'done', assignees: [{ sourceId: null, repoId: 'r1' }] },
    { id: 'cccccccc3333', title: 'A todo', status: 'todo', repoId: 'r1', sourceId: '' },
    { id: 'dddddddd4444', title: 'Loose leg', status: 'doing', assignees: [{ sourceId: 's9', repoId: 'path:C:/x' }] },
  ];
  const map = cardsByAgent(nodes);
  const mine = cardsOf(map, { sourceId: 'self', repoId: 'r1' });
  assert.deepEqual(mine.map((c) => [c.ref, c.column, c.boss]), [['#aaaaaaaa', 'Doing', true], ['#cccccccc', 'To do', false]]);
  assert.deepEqual(cardsOf(map, { sourceId: 's9', repoId: 'r2' }).map((c) => c.title), ['Ship the tab']);
  assert.deepEqual(cardsOf(map, { sourceId: 's9', repoId: 'nope' }), []);
  assert.deepEqual(cardsOf(map, { sourceId: 's9', repoId: '' }), []);
});

test('the note becomes one icon; an unknown wording falls back to the state icon and keeps its text', () => {
  assert.deepEqual(noteIcon({ state: 'working', note: 'mid-task' }), ['⚙️', 'mid-task']);
  assert.equal(noteIcon({ state: 'question', note: 'asks: may I delete it?' })[0], '❓');
  assert.equal(noteIcon({ state: 'capped', note: 'unfinished: stopped at its turn limit (10 of 10 turns)' })[0], '🔚');
  assert.equal(noteIcon({ state: 'finished', note: 'its last words end with a question' })[0], '❔');
  assert.equal(noteIcon({ state: 'finished', note: 'replied, and nothing is lined up next' })[0], '💤');
  assert.equal(noteIcon({ state: 'error', note: "the agent's run errored" })[0], '⚠️');
  assert.equal(noteIcon({ state: 'dark', note: 'connection refused' })[0], '🔌');
  assert.deepEqual(noteIcon({ state: 'stuck', note: 'some new server wording' }), ['🧊', 'some new server wording']);
});

test('a machine that did not answer is not a row and is not counted', () => {
  const rows = [row('a', 'working', null), { sourceId: 's2', repoId: '', name: 'fvm1', machine: 'fvm1', state: 'dark', since: NOW - 600 * MIN }, { sourceId: 's3', repoId: '', name: 'x', machine: 'x', state: 'unknown', since: null }];
  assert.deepEqual(agentRows(rows).map((r) => r.name), ['a']);
  assert.deepEqual(summary(agentRows(rows), NOW), { working: 1, attention: 0, finished: 0, idle: 0, lostHours: 0 });
});

test('an agent that carries recurring cards is found by its row, on this machine or another', () => {
  const map = recurringByAgent([
    { title: 'Reservations', sourceId: null, repoId: 'r1' }, { title: 'Sentry', sourceId: 's9', repoId: 'r2' }, { title: 'Second job', sourceId: '', repoId: 'r1' }, { title: 'broken' },
  ]);
  assert.deepEqual(recurringOf(map, { sourceId: 'self', repoId: 'r1' }), ['Reservations', 'Second job']);
  assert.deepEqual(recurringOf(map, { sourceId: 's9', repoId: 'r2' }), ['Sentry']);
  assert.deepEqual(recurringOf(map, { sourceId: 's9', repoId: 'r1' }), []);
  assert.deepEqual(recurringOf(map, { sourceId: 'self', repoId: '' }), []);
});

test('history: spans become segments in percent of the window, clipped, never invisibly thin', () => {
  const from = NOW - 100 * MIN, to = NOW;
  const segs = timelineSegments([[NOW - 150 * MIN, NOW - 90 * MIN], [NOW - 50 * MIN, NOW - 25 * MIN], [NOW - 10 * MIN, NOW - 10 * MIN + 1000], [NOW - 500 * MIN, NOW - 400 * MIN]], from, to);
  assert.equal(segs.length, 3);
  assert.deepEqual([segs[0].left, segs[0].width], [0, 10]);        // clipped at the window's start
  assert.deepEqual([segs[1].left, segs[1].width], [50, 25]);
  assert.equal(segs[2].width, 0.25);                               // a one-second turn is still drawn
  assert.match(segs[1].title, /25 min/);
  assert.deepEqual(timelineSegments(null, from, to), []);
});

test('history: the index is keyed like the rows, the axis runs end to end, and worked time has a share', () => {
  const idx = historyIndex({ from: 1, to: 2, rows: [{ sourceId: 'self', repoId: 'r1', spans: [], workedMs: 0 }, { sourceId: 's9', repoId: 'r2', spans: [[1, 2]], workedMs: 1 }], machines: [{ sourceId: 'self', status: 'ok' }, { sourceId: 's9', status: 'old' }] });
  assert.ok(idx.rows['self|r1'] && idx.rows['s9|r2']);
  assert.equal(idx.machines.s9.status, 'old');
  const ticks = axisTicks(NOW - 24 * 60 * MIN, NOW, 4);
  assert.deepEqual(ticks.map((t) => t.left), [0, 25, 50, 75, 100]);
  assert.deepEqual(workedWords(6 * 60 * MIN, NOW - 24 * 60 * MIN, NOW), { text: '6 h 0 min', share: 25 });
  assert.deepEqual(workedWords(0, 0, 100), { text: 'not used', share: 0 });
  assert.equal(hoursWord(24), 'last 24 h'); assert.equal(hoursWord(168), 'last 7 days');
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
