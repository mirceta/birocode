// openspec repo-agent-tools: the Tools tab's repo-tools view model.
import test from 'node:test';
import assert from 'node:assert/strict';
import { describeRun, stateBadge, summarize, envWords, FILE } from './repoTools.js';

test('describeRun names what runs per kind', () => {
  assert.equal(describeRun({ kind: 'command', command: 'node', args: ['tools/x.mjs', '{q}'], cwd: 'client' }), 'node tools/x.mjs {q}  (in client)');
  assert.equal(describeRun({ kind: 'http', method: 'GET', app: 'docs-api', path: '/search?q={q}' }), 'GET http://127.0.0.1:<docs-api>/search?q={q}');
  assert.equal(describeRun({ kind: 'mcp', server: { name: 'repo:db', command: 'node', args: ['db.mjs'] } }), 'MCP server repo:db ← node db.mjs');
  assert.equal(describeRun({ kind: 'mcp', server: { name: 'repo:db', url: 'http://127.0.0.1:7000/mcp' } }), 'MCP server repo:db → http://127.0.0.1:7000/mcp');
});

test('stateBadge: invalid beats approval beats new / changed; acknowledged callable has none', () => {
  assert.deepEqual(stateBadge({ problem: 'bad', callable: false, state: 'new' }), { word: 'INVALID', tone: 'bad' });
  assert.deepEqual(stateBadge({ callable: false, state: 'changed' }), { word: 'AWAITING APPROVAL', tone: 'warn' });
  assert.deepEqual(stateBadge({ callable: true, state: 'new' }), { word: 'NEW', tone: 'new' });
  assert.deepEqual(stateBadge({ callable: true, state: 'changed' }), { word: 'CHANGED', tone: 'warn' });
  assert.equal(stateBadge({ callable: true, state: 'acknowledged' }), null);
});

test('summarize counts valid / invalid / callable / pending and carries the file problem', () => {
  const s = summarize({ exists: true, problem: null, tools: [
    { callable: true, state: 'acknowledged' }, { callable: true, state: 'new' }, { callable: false, state: 'changed' }, { problem: 'x', callable: false, state: 'new' },
  ] });
  assert.deepEqual(s, { total: 4, valid: 3, invalid: 1, callable: 2, pending: 2, exists: true, problem: null });
  assert.equal(summarize(null).exists, false);
  assert.equal(summarize({ exists: true, problem: 'not valid JSON', tools: [] }).problem, 'not valid JSON');
  assert.equal(FILE, 'repo-tools.json');
});

test('envWords never shows a value: a $NAME is a pass-through, anything else is "(literal)"', () => {
  assert.deepEqual(envWords({ GH_TOKEN: '$GH_TOKEN', MODE: 'fast' }), ['GH_TOKEN ← $GH_TOKEN', 'MODE = (literal)']);
});
