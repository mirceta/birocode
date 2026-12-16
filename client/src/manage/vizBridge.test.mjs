// The Visualizations bridge model (openspec visualizations-tab): handle and card resolution the
// sandboxed page is answered with, message trust, and the page src. Run: npm --prefix client test.
import test from 'node:test';
import assert from 'node:assert/strict';
import { MSG, SANDBOX, isTrustedMessage, resolveHandles, resolveCards, stateMessage, targetOfHandle, agentRowOf, pageSrc, sortItems } from './vizBridge.js';

const fleet = {
  machines: [
    { machine: 'DESKTOP-Q8AV62S', sourceId: 'self', self: true, reachable: true, agents: [
      { handle: 'DESKTOP-Q8AV62S/web-flow-autodev', name: 'web-flow-autodev', repoId: 'r1', branch: 'bironext-local', availability: 'available', runningSince: null, remoteUrl: 'https://github.com/x/web-flow-autodev.git' },
      { handle: 'DESKTOP-Q8AV62S/prg', name: 'prg', repoId: 'r2', branch: 'feature/install', availability: 'busy', runningSince: 1700000000000 },
    ] },
    { machine: 'laptop_pisarna', sourceId: 'src-lap', self: false, reachable: false, agents: [
      { handle: 'laptop_pisarna/prg', name: 'prg', repoId: 'r9', branch: 'unknown', availability: 'unknown' },
    ] },
  ],
};

test('a full handle resolves case-insensitively to the Kanban legs\' button facts', () => {
  const rows = resolveHandles(fleet, ['desktop-q8av62s/WEB-FLOW-AUTODEV']);
  const row = rows['desktop-q8av62s/web-flow-autodev'];
  assert.equal(row.handle, 'DESKTOP-Q8AV62S/web-flow-autodev');
  assert.equal(row.name, 'web-flow-autodev');
  assert.equal(row.machine, 'DESKTOP-Q8AV62S');
  assert.equal(row.sourceId, null, 'this machine → null sourceId, what openAgentHarness expects for self');
  assert.equal(row.repoId, 'r1');
  assert.equal(row.branch, 'bironext-local');
  assert.equal(row.availability, 'available');
  assert.equal(row.running, false);
});

test('a running agent is marked running; an unknown branch is null; a peer keeps its sourceId', () => {
  const rows = resolveHandles(fleet, ['DESKTOP-Q8AV62S/prg', 'laptop_pisarna/prg']);
  assert.equal(rows['desktop-q8av62s/prg'].running, true);
  assert.equal(rows['desktop-q8av62s/prg'].availability, 'busy');
  assert.equal(rows['laptop_pisarna/prg'].branch, null);
  assert.equal(rows['laptop_pisarna/prg'].sourceId, 'src-lap');
  assert.equal(rows['laptop_pisarna/prg'].reachable, false);
});

test('an unknown handle resolves to null — the dead button — never to a guess', () => {
  const rows = resolveHandles(fleet, ['DESKTOP-POAPPP3/web-flow-autodev#2', 'nope/x']);
  assert.equal(rows['desktop-poappp3/web-flow-autodev#2'], null);
  assert.equal(rows['nope/x'], null);
  assert.equal(targetOfHandle(fleet, 'DESKTOP-POAPPP3/web-flow-autodev#2'), null);
});

test('a bare handle resolves only when exactly one machine has it', () => {
  const rows = resolveHandles(fleet, ['web-flow-autodev', 'prg']);
  assert.equal(rows['web-flow-autodev'].repoId, 'r1');
  assert.equal(rows['prg'], null, 'two machines have prg → ambiguous → dead');
});

test('the opener target is { sourceId, repoId, label } — the Kanban legs\' call', () => {
  assert.deepEqual(targetOfHandle(fleet, 'laptop_pisarna/prg'), { sourceId: 'src-lap', repoId: 'r9', label: 'laptop_pisarna/prg' });
});

test('an app on the open request rides the target; none means none', () => {
  assert.deepEqual(targetOfHandle(fleet, 'laptop_pisarna/prg', ' admin '), { sourceId: 'src-lap', repoId: 'r9', label: 'laptop_pisarna/prg', app: 'admin' });
  assert.equal('app' in targetOfHandle(fleet, 'laptop_pisarna/prg', ''), false);
  assert.equal('app' in targetOfHandle(fleet, 'laptop_pisarna/prg', null), false);
  assert.equal('app' in targetOfHandle(fleet, 'laptop_pisarna/prg', { evil: 1 }), false, 'only a string names an app');
  assert.equal(targetOfHandle(fleet, 'nobody/none', 'admin'), null, 'an unknown agent stays unopenable');
});

test('a row lists the agent\'s local apps, or null when its machine does not report them', () => {
  const m = fleet.machines[0];
  assert.equal(agentRowOf(m, m.agents[0]).apps, null);
  const withApps = { ...m.agents[0], apps: [{ id: 'admin', name: 'Admin' }, { id: 'web' }, null, { name: 'no id' }] };
  assert.deepEqual(agentRowOf(m, withApps).apps, [{ id: 'admin', name: 'Admin' }, { id: 'web', name: 'web' }]);
  assert.deepEqual(agentRowOf(m, { ...m.agents[0], apps: [] }).apps, []);
});

test('colours and the mark come from the shared palette when it is given', () => {
  const colors = { machineHue: (mk) => (mk === 'self' ? 212 : 28), repoHue: () => 140, mark: () => ({ glyph: '●', monogram: 'DQ·wfa' }) };
  const row = agentRowOf(fleet.machines[0], fleet.machines[0].agents[0], colors);
  assert.equal(row.machineHue, 212);
  assert.equal(row.repoHue, 140);
  assert.equal(row.glyph, '●');
  assert.equal(row.monogram, 'DQ·wfa');
});

const board = { nodes: [
  { id: 'f743bdac11112222', title: 'bironext local installer work', status: 'committed' },
  { id: '4202fce633334444', title: 'bironext local idle', status: 'committed' },
  { id: '4202aaaa55556666', title: 'another', status: 'todo' },
] };
const columns = [{ key: 'todo', label: 'To do', statuses: ['todo'] }, { key: 'committed', label: 'Committed', statuses: ['committed'] }];

test('card refs resolve by id, by #ref and by unique prefix; ambiguous or unknown → null', () => {
  const rows = resolveCards(board, ['#f743bdac', 'f743bdac11112222', '4202', 'deadbeef'], columns);
  assert.equal(rows['f743bdac'].id, 'f743bdac11112222');
  assert.equal(rows['f743bdac'].ref, '#f743bdac');
  assert.equal(rows['f743bdac'].column, 'Committed');
  assert.equal(rows['f743bdac11112222'].title, 'bironext local installer work');
  assert.equal(rows['4202'], null, 'two cards start with 4202');
  assert.equal(rows['deadbeef'], null);
});

test('the state message carries both maps under the documented type', () => {
  const m = stateMessage(fleet, board, { handles: ['DESKTOP-Q8AV62S/prg'], cards: ['f743bdac'] }, null, columns);
  assert.equal(m.type, MSG.state);
  assert.equal(m.agents['desktop-q8av62s/prg'].repoId, 'r2');
  assert.equal(m.cards['f743bdac'].column, 'Committed');
});

test('only a message from the tab\'s own iframe with a known type is trusted', () => {
  const frame = {};
  assert.equal(isTrustedMessage({ source: frame, data: { type: MSG.resolve } }, frame), true);
  assert.equal(isTrustedMessage({ source: frame, data: { type: MSG.openAgent } }, frame), true);
  assert.equal(isTrustedMessage({ source: {}, data: { type: MSG.resolve } }, frame), false, 'another window');
  assert.equal(isTrustedMessage({ source: frame, data: { type: 'viz:state' } }, frame), false, 'the tab\'s own outbound type is not accepted inbound');
  assert.equal(isTrustedMessage({ source: frame, data: 'viz:resolve' }, frame), false);
  assert.equal(SANDBOX, 'allow-scripts', 'never allow-same-origin');
});

test('page src is the no-store page endpoint, cache-busted by the edit stamp; list is newest first', () => {
  assert.equal(pageSrc({ id: 'abc', updatedAt: 42 }), '/api/visualizations/abc/page?v=42');
  assert.deepEqual(sortItems([{ id: 'a', updatedAt: 1 }, { id: 'b', updatedAt: 3 }]).map((i) => i.id), ['b', 'a']);
});
