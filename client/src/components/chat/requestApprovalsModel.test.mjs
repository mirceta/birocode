import test from 'node:test';
import assert from 'node:assert/strict';
import { requestsFor, kindOf, createSharedPoller } from './requestApprovalsModel.js';

test('only this agent\'s own local requests, oldest first', () => {
  const rows = [
    { id: 'b', repoId: 'r1', createdAt: 2 },
    { id: 'x', repoId: 'r2', createdAt: 1 },
    { id: 'p', repoId: 'r1', createdAt: 0, sourceId: 'src-1' },   // same repo id on another machine
    { id: 'a', repoId: 'r1', createdAt: 1 },
  ];
  assert.deepEqual(requestsFor(rows, 'r1').map((r) => r.id), ['a', 'b']);
  assert.deepEqual(requestsFor(rows, null), []);
  assert.deepEqual(requestsFor(null, 'r1'), []);
});

test('the kind of a row decides its buttons', () => {
  assert.equal(kindOf({ status: 'pending', isTask: true }), 'task');
  assert.equal(kindOf({ status: 'pending' }), 'plain');
  assert.equal(kindOf({ status: 'approved', mode: 'send', delivery: 'waiting' }), 'waiting');
  assert.equal(kindOf({ status: 'approved', mode: 'send', delivery: 'reconfirm' }), 'reconfirm');
  assert.equal(kindOf({ status: 'approved', mode: 'send', delivery: 'failed' }), 'failed');
  assert.equal(kindOf({ status: 'approved', mode: 'send', delivery: 'delivered', answer: 'x', answerRelay: 'failed' }), 'answer');
  assert.equal(kindOf({ status: 'approved', mode: 'send', delivery: 'delivered', answer: 'x', answerRelay: 'delivered' }), null);
  assert.equal(kindOf({ status: 'approved', mode: 'goal' }), null);
  assert.equal(kindOf({ status: 'dismissed' }), null);
});

test('many chats share one request, none while hidden, and it stops with the last chat', async () => {
  let calls = 0; let hidden = false; let tick = null; let cleared = 0;
  const poller = createSharedPoller(async () => { calls++; return [{ id: `r${calls}` }]; },
    { isHidden: () => hidden, setTimer: (fn) => { tick = fn; return 7; }, clearTimer: () => { cleared++; } });
  const seenA = []; const seenB = [];
  const offA = poller.subscribe((rows) => seenA.push(rows.map((r) => r.id)));
  const offB = poller.subscribe((rows) => seenB.push(rows.map((r) => r.id)));
  await poller.refresh();
  assert.equal(calls, 1);                                  // two chats, one request
  assert.deepEqual(seenA.at(-1), ['r1']);
  assert.deepEqual(seenB.at(-1), ['r1']);
  tick(); await poller.refresh();
  assert.equal(calls, 2);
  hidden = true; tick(); await Promise.resolve();
  assert.equal(calls, 2);                                  // page hidden: no request
  offA(); assert.equal(cleared, 0);
  offB(); assert.equal(cleared, 1);                        // last chat gone: the timer stops
  tick(); await Promise.resolve();
  assert.equal(calls, 2);
});
