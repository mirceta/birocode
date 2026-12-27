// openspec agent-view-compact-header (fleet task e9e24b52): six header layouts for the agent
// view, "columns" the default (the Operator's pick), "classic" today's stack. The plan is the contract between the picker and the JSX, so
// this pins: every layout places EVERY present section exactly once (nothing is lost, nothing
// doubled), the layouts really differ, the choice round-trips through storage with columns
// as the fallback for anything unknown, and the summary / chip texts.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  HEADER_LAYOUTS, HEADER_SECTIONS, DEFAULT_HEADER_LAYOUT, HEADER_LAYOUT_KEY,
  isHeaderLayout, readHeaderLayout, writeHeaderLayout, presentSections, planHeader, placedSections,
  summaryParts, gitChipText,
  foldsTopRows,
} from './headerLayout.js';

const ALL = presentSections({ hasApps: true, canDiscover: true, hasUnderstanding: true, showProvider: true, hasGit: true });

test('there are six layouts, classic first, columns the default', () => {
  assert.equal(HEADER_LAYOUTS.length, 6);
  assert.equal(HEADER_LAYOUTS[0], 'classic');
  assert.equal(DEFAULT_HEADER_LAYOUT, 'columns');
  assert.deepEqual(ALL, HEADER_SECTIONS);
});

for (const layout of HEADER_LAYOUTS) {
  test(`${layout}: every section is placed exactly once`, () => {
    const placed = placedSections(planHeader(layout, ALL));
    assert.deepEqual([...placed].sort(), [...HEADER_SECTIONS].sort(), `${layout} placed ${placed}`);
  });
  test(`${layout}: an absent section is not placed, the rest still are`, () => {
    const some = presentSections({ hasApps: false, canDiscover: true, hasUnderstanding: false, showProvider: true, hasGit: false });
    const placed = placedSections(planHeader(layout, some));
    assert.deepEqual([...placed].sort(), ['discover', 'lanes', 'provider']);
  });
}

test('classic is today\'s stack: everything in the top slot, in order', () => {
  assert.deepEqual(planHeader('classic', ALL).slots, { top: HEADER_SECTIONS });
});

test('the five candidates really differ from classic and from each other', () => {
  const shapes = HEADER_LAYOUTS.map((l) => JSON.stringify(planHeader(l, ALL).slots));
  assert.equal(new Set(shapes).size, HEADER_LAYOUTS.length);
  assert.ok(planHeader('columns', ALL).slots.left.includes('apps') && planHeader('columns', ALL).slots.right.includes('git'));
  assert.deepEqual(planHeader('toolbar', ALL).slots.bar, ['lanes', 'apps', 'git']);
  assert.equal(planHeader('collapsible', ALL).collapsible, true);
  assert.deepEqual(planHeader('rail', ALL).slots.top, ['lanes']);
  assert.ok(planHeader('merged', ALL).slots.menu.includes('git'));
});

test('an unknown layout plans as the default (columns)', () => {
  assert.equal(planHeader('nope', ALL).layout, 'columns');
  assert.equal(isHeaderLayout('nope'), false);
});

test('the choice round-trips through storage; the default (columns) clears the key; classic is stored; junk reads as the default', () => {
  const store = new Map();
  const storage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) };
  assert.equal(readHeaderLayout(storage), 'columns');
  assert.equal(writeHeaderLayout('rail', storage), 'rail');
  assert.equal(store.get(HEADER_LAYOUT_KEY), 'rail');
  assert.equal(readHeaderLayout(storage), 'rail');
  assert.equal(writeHeaderLayout('classic', storage), 'classic');
  assert.equal(store.get(HEADER_LAYOUT_KEY), 'classic');
  assert.equal(readHeaderLayout(storage), 'classic');
  store.set(HEADER_LAYOUT_KEY, 'bogus');
  assert.equal(readHeaderLayout(storage), 'columns');
  assert.equal(writeHeaderLayout('columns', storage), 'columns');
  assert.equal(store.has(HEADER_LAYOUT_KEY), false);
  assert.equal(writeHeaderLayout('nonsense', storage), 'columns');
  assert.equal(readHeaderLayout({ getItem() { throw new Error('blocked'); } }), 'columns');
});

test('the collapsible summary names the lane, the apps, the branch with position and dirt, the engine', () => {
  assert.deepEqual(
    summaryParts({ laneLabel: 'Builder', appCount: 3, openAppName: 'Admin', git: { branch: 'main', ahead: 1, behind: 0, dirty: true }, provider: 'claude' }),
    ['Builder', '3 apps · Admin', '⎇ main 1↑0↓ ●', 'claude'],
  );
  assert.deepEqual(summaryParts({ laneLabel: 'Ask', appCount: 1, git: null }), ['Ask', '1 app']);
  assert.deepEqual(summaryParts({ laneLabel: 'Builder', appCount: 0, git: { branch: 'x' } }), ['Builder', '⎇ x']);
});

test('the git chip text', () => {
  assert.equal(gitChipText({ branch: 'feat/x', ahead: 2, behind: 1 }), '⎇ feat/x 2↑1↓');
  assert.equal(gitChipText({ branch: 'main', dirty: true }), '⎇ main ●');
  assert.equal(gitChipText(null), '');
});

test('every compact layout folds the bar, loop and briefing rows; Classic and unknown values do not', () => {
  for (const l of HEADER_LAYOUTS) assert.equal(foldsTopRows(l), l !== 'classic', l);
  assert.equal(foldsTopRows('nonsense'), false);
  assert.equal(foldsTopRows(undefined), false);
});
