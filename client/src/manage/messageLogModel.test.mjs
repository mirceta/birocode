import test from 'node:test';
import assert from 'node:assert/strict';
import { filterMessages, summarize, stateTone, pairs } from './messageLogModel.js';

const NOW = 100 * 3600 * 1000;
const M = [
  { id: '1', at: NOW - 1000, kind: 'brief', from: 'HUB/prg', to: 'MONSTER/web', state: 'delivered', reply: 'replied' },
  { id: '2', at: NOW - 2000, kind: 'answer', from: 'MONSTER/web', to: 'HUB/prg', state: 'delivered' },
  { id: '3', at: NOW - 3000, kind: 'brief', from: 'HUB/prg', to: 'MONSTER/web', state: 'waiting for the agent' },
  { id: '4', at: NOW - 30 * 3600 * 1000, kind: 'arch-task', from: 'HUB/arch', to: 'HUB/api', state: 'delivered' },
  { id: '5', at: NOW - 4000, kind: 'brief', from: 'HUB/api', to: 'HUB/prg', state: 'failed' },
  { id: '6', at: NOW - 5000, kind: 'request', from: 'HUB/api', to: 'HUB/arch', state: 'waiting for approval' },
];

test('filter by kind and by an agent on either end', () => {
  assert.deepEqual(filterMessages(M, { kinds: ['brief'] }).map((m) => m.id), ['1', '3', '5']);
  assert.deepEqual(filterMessages(M, { agent: 'monster' }).map((m) => m.id), ['1', '2', '3']);
  assert.deepEqual(filterMessages(M.map((m, i) => ({ ...m, requestId: i === 3 ? 'ABC' : null })), { agent: 'abc' }).map((m) => m.id), ['4']);   // a request id narrows to its rows
  assert.deepEqual(filterMessages(M, { kinds: ['brief', 'answer'], agent: 'api' }).map((m) => m.id), ['5']);
  assert.equal(filterMessages(M).length, 6);
  assert.deepEqual(filterMessages(null), []);
});

test('the tiles count the last day, what waits, what failed and how many briefs were answered', () => {
  assert.deepEqual(summarize(M, NOW), { last24h: 5, waiting: 2, failed: 1, delivered: 1, replied: 1 });
});

test('state tones and the busiest pairs', () => {
  assert.equal(stateTone('delivered'), 'ok');
  assert.equal(stateTone('failed'), 'bad');
  assert.equal(stateTone('cancelled'), 'off');
  assert.equal(stateTone('waiting for approval'), 'wait');
  assert.deepEqual(pairs(M, 2), [{ pair: 'HUB/prg → MONSTER/web', n: 2 }, { pair: 'MONSTER/web → HUB/prg', n: 1 }]);
});
