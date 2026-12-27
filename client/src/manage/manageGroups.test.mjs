import test from 'node:test';
import assert from 'node:assert/strict';
import { GROUPS, GROUP_IDS, groupOf, tabsOf, tabForGroup, rememberTab, cleanLast, groupBadge } from './manageGroups.js';

const ALL_TABS = ['arch', 'subagents', 'tasks', 'ideas', 'elaborate', 'graph', 'kanban', 'visualizations', 'babysitter', 'events', 'status', 'topology', 'files', 'requests', 'examples', 'prompts', 'memory', 'settings'];

test('the four groups are the Operator\'s, and together they cover every tab exactly once', () => {
  assert.deepEqual(GROUP_IDS, ['agents', 'work', 'watch', 'environment']);
  const all = GROUPS.flatMap((g) => g.tabs);
  assert.equal(all.length, ALL_TABS.length);
  assert.deepEqual([...all].sort(), [...ALL_TABS].sort());
  assert.deepEqual(GROUPS[0].tabs, ['arch', 'subagents', 'requests']);          // Agents: arch, subagents, agent to agent
  assert.deepEqual(GROUPS[3].tabs, ['prompts', 'examples', 'memory', 'files', 'settings']);
});

test('a tab key maps to its group; conversation keys and strangers land in Agents', () => {
  assert.equal(groupOf('requests'), 'agents');
  assert.equal(groupOf('kanban'), 'work');
  assert.equal(groupOf('topology'), 'watch');
  assert.equal(groupOf('files'), 'environment');
  assert.equal(groupOf('arch:@arch:1234'), 'agents');
  assert.equal(groupOf('nope'), 'agents');
});

test('a group\'s tabs follow the Operator\'s strip order, and forgotten ones are appended', () => {
  assert.deepEqual(tabsOf('work', ['kanban', 'arch', 'tasks', 'settings']), ['kanban', 'tasks', 'ideas', 'elaborate', 'graph']);
  assert.deepEqual(tabsOf('agents', []), ['arch', 'subagents', 'requests']);
  assert.deepEqual(tabsOf('unknown', ALL_TABS), []);
});

test('clicking a group returns to the tab last open there, else its home tab', () => {
  assert.equal(tabForGroup('work'), 'kanban');
  assert.equal(tabForGroup('work', { work: 'graph' }), 'graph');
  assert.equal(tabForGroup('work', { work: 'settings' }), 'kanban');             // a stale value of another group is ignored
  assert.equal(tabForGroup('environment', {}), 'settings');
  assert.equal(tabForGroup('watch', {}), 'babysitter');
});

test('the last-tab memory is per group, ignores conversation keys, and is cleaned on read', () => {
  let last = {};
  last = rememberTab(last, 'graph'); last = rememberTab(last, 'status'); last = rememberTab(last, 'arch:@arch:1');
  assert.deepEqual(last, { work: 'graph', watch: 'status' });
  assert.equal(rememberTab(last, 'graph'), last);                                // unchanged → same object
  assert.deepEqual(cleanLast({ work: 'graph', watch: 'files', bogus: 'x', agents: 7 }), { work: 'graph' });
  assert.deepEqual(cleanLast(null), {});
});

test('the badges: Agents counts what waits for you, Watch counts the cards needing eyes', () => {
  assert.equal(groupBadge('agents', { openRequests: 2, subagents: 1 }), 3);
  assert.equal(groupBadge('watch', { attention: 4 }), 4);
  assert.equal(groupBadge('work', { openRequests: 2, attention: 4 }), 0);
  assert.equal(groupBadge('environment', {}), 0);
});
