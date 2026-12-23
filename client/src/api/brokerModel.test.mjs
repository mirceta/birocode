import test from 'node:test';
import assert from 'node:assert/strict';
import { buildGroups, wirePayload, routeEvent, reconcile, staleClients, groupKey } from './brokerModel.js';

const client = (subs, lastSeen = 0) => ({ lastSeen, subs: new Map(subs.map(([id, repoId, lane, after]) => [id, { repoId, lane, after }])) });

test('subs of the same run from different tabs share ONE wire entry, at the lowest watermark', () => {
  const clients = new Map([[1, client([[1, 'r1', 'builder', 40], [2, 'r2', 'ask', 0]])], [2, client([[1, 'r1', 'builder', 12]])], [3, client([[7, 'r1', undefined, 90]])]]);
  const { wire, overflow } = buildGroups(clients);
  assert.equal(wire.length, 2);
  assert.deepEqual(overflow, []);
  const g = wire.find((x) => x.key === groupKey('r1', 'builder'));
  assert.equal(g.after, 12);
  assert.equal(g.members.length, 3);
  assert.deepEqual(wirePayload(wire).map((w) => [w.id, w.repoId, w.lane, w.after]), [[1, 'r1', 'builder', 12], [2, 'r2', 'ask', 0]]);
});

test('an event reaches only the members that have not seen it, and advances their watermark', () => {
  const clients = new Map([[1, client([[1, 'r1', 'builder', 40]])], [2, client([[1, 'r1', 'builder', 12]])]]);
  const g = buildGroups(clients).wire[0];
  assert.deepEqual(routeEvent(clients, g, { seq: 30, type: 'text' }), [{ clientId: 2, subId: 1 }]);   // tab 1 is already past 30
  assert.deepEqual(routeEvent(clients, g, { seq: 41 }).length, 2);
  assert.deepEqual(routeEvent(clients, g, { seq: 41 }), []);                                          // a replay reaches nobody
  assert.equal(clients.get(2).subs.get(1).after, 41);
  assert.equal(routeEvent(clients, g, { type: 'no-seq' }).length, 2);                                 // an unsequenced event goes to all
  clients.get(1).subs.delete(1);
  assert.deepEqual(routeEvent(clients, g, { seq: 50 }), [{ clientId: 2, subId: 1 }]);                 // a detached member gets nothing
});

test('groups beyond the server cap are handed back, not dropped silently', () => {
  const clients = new Map([[1, client([[1, 'a', 'builder', 0], [2, 'b', 'builder', 0], [3, 'c', 'builder', 0]])]]);
  const { wire, overflow } = buildGroups(clients, 2);
  assert.equal(wire.length, 2);
  assert.deepEqual(overflow, [{ clientId: 1, subId: 3 }]);
});

test('a ping restores what the broker lost and drops what the tab no longer has', () => {
  const c = client([[1, 'r1', 'builder', 5], [2, 'r2', 'builder', 0]]);
  assert.equal(reconcile(c, [{ id: 1, repoId: 'r1', lane: 'builder', after: 9 }, { id: 3, repoId: 'r3', lane: 'ask', after: 4 }]), true);
  assert.deepEqual([...c.subs.keys()].sort(), [1, 3]);
  assert.equal(c.subs.get(1).after, 5);            // the broker's own watermark for a known sub is kept
  assert.deepEqual(c.subs.get(3), { repoId: 'r3', lane: 'ask', after: 4 });
  assert.equal(reconcile(c, [{ id: 1, repoId: 'r1', lane: 'builder', after: 9 }, { id: 3, repoId: 'r3', lane: 'ask', after: 4 }]), false);
});

test('a tab that went silent is found; one that pinged is not', () => {
  const clients = new Map([[1, client([], 1000)], [2, client([], 170000)]]);
  assert.deepEqual(staleClients(clients, 200000, 150000), [1]);
});
