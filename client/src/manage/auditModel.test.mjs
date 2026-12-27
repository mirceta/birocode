import test from 'node:test';
import assert from 'node:assert/strict';
import { filterTrails, stepTone, summarizeWays, viaKind } from './auditModel.js';

test('a step is coloured by its state word', () => {
  assert.equal(stepTone('recorded'), 'info');
  assert.equal(stepTone('approved'), 'ok');
  assert.equal(stepTone('delivery:delivered'), 'ok');
  assert.equal(stepTone('relay:failed'), 'bad');
  assert.equal(stepTone('delivery:cancelled'), 'off');
  assert.equal(stepTone('dismissed'), 'off');
  assert.equal(stepTone('sending'), 'wait');
  assert.equal(stepTone('audit:brief-turn'), 'info');
});

test('the way is read off the via sentence', () => {
  assert.equal(viaKind('fleet route: POST /api/arch/peer/send to MONSTER (attempt x)'), 'fleet');
  assert.equal(viaKind('fleet channel: HUB pulled it from SPACEX (GET /api/arch/peer/requests)'), 'fleet');
  assert.equal(viaKind("a builder-lane turn in HUB/prg#1's dock on HUB (local, no network)"), 'local');
  assert.equal(viaKind("the Operator's click on HUB (Agents → Agent to agent → To decide)"), 'click');
  assert.equal(viaKind('the approval switch on HUB — no click'), 'switch');
  assert.equal(viaKind('request_arch, the MCP tool of HUB/web#1, on HUB (local, no network)'), 'tool');
  assert.equal(viaKind("the harness's expiry sweep on HUB"), 'harness');
});

test('trails are narrowed by agent, machine, title or id', () => {
  const trails = [
    { id: 'abc', asker: 'HUB/web#1', to: 'HUB/prg#1', title: 'census', steps: [] },
    { id: 'def', asker: 'SPACEX/x#1', to: 'MONSTER/y#1', title: null, steps: [] },
  ];
  assert.equal(filterTrails(trails, '').length, 2);
  assert.deepEqual(filterTrails(trails, 'monster').map((t) => t.id), ['def']);
  assert.deepEqual(filterTrails(trails, 'cens').map((t) => t.id), ['abc']);
  assert.deepEqual(filterTrails(trails, 'de').map((t) => t.id), ['def']);
});

test('the tiles count how the steps travelled', () => {
  const trails = [{ steps: [
    { via: 'request_arch, the MCP tool of HUB/web#1, on HUB (local, no network)' },
    { via: "the Operator's click on HUB (Agents → Agent to agent → To decide)" },
    { via: "a builder-lane turn in HUB/prg#1's dock on HUB (local, no network)" },
    { via: 'fleet route: POST /api/arch/peer/send to MONSTER', proof: true },
  ] }];
  assert.deepEqual(summarizeWays(trails), { steps: 4, local: 1, fleet: 1, click: 1, switch: 0, proof: 1 });
});
