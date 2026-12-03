import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  sortItems, filterItems, formatAgo, saveLabel, isDocEmpty, initialPane, insideManageApp,
  requestOpen, takePendingOpen, manageUrlFor, OPEN_TAB_EVENT, PENDING_OPEN_KEY,
} from './elaborateModel.js';

test('sortItems: newest edited first, ties by title', () => {
  const s = sortItems([{ title: 'b', updatedAt: 1 }, { title: 'a', updatedAt: 1 }, { title: 'z', updatedAt: 9 }]);
  assert.deepEqual(s.map((i) => i.title), ['z', 'a', 'b']);
  assert.deepEqual(sortItems(null), []);
});

test('filterItems matches title, excerpt and the origin handle', () => {
  const items = [{ title: 'Phone forms', excerpt: 'expose a form', originHandle: '#12' }, { title: 'Other', excerpt: '', originHandle: null }];
  assert.equal(filterItems(items, '').length, 2);
  assert.equal(filterItems(items, 'FORM')[0].title, 'Phone forms');
  assert.equal(filterItems(items, '#12').length, 1);
  assert.equal(filterItems(items, 'nothing').length, 0);
});

test('formatAgo buckets', () => {
  const now = 10_000_000_000;
  assert.equal(formatAgo(0), '');
  assert.equal(formatAgo(now - 10_000, now), 'just now');
  assert.equal(formatAgo(now - 5 * 60_000, now), '5 min ago');
  assert.equal(formatAgo(now - 3 * 3_600_000, now), '3 h ago');
  assert.equal(formatAgo(now - 2 * 86_400_000, now), '2 d ago');
  assert.ok(/\d/.test(formatAgo(now - 30 * 86_400_000, now)));
});

test('saveLabel', () => {
  assert.equal(saveLabel('saving'), 'Saving…');
  assert.equal(saveLabel('dirty'), 'Unsaved changes');
  assert.equal(saveLabel('error', 0, 'HTTP 500'), 'Not saved — HTTP 500');
  assert.equal(saveLabel('saved'), 'Saved');
  assert.match(saveLabel('saved', new Date(2026, 0, 1, 9, 5).getTime()), /^Saved · 09:05$/);
});

test('isDocEmpty and initialPane', () => {
  assert.ok(isDocEmpty(null));
  assert.ok(isDocEmpty({ type: 'doc', content: [{ type: 'paragraph' }] }));
  assert.ok(isDocEmpty({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: '   ' }] }] }));
  assert.ok(!isDocEmpty({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'hi' }] }] }));
  assert.ok(!isDocEmpty({ type: 'doc', content: [{ type: 'image', attrs: { src: 'x' } }] }));
  assert.equal(initialPane({ doc: null, scene: { shapes: [{ type: 'rect' }] } }), 'board');
  assert.equal(initialPane({ doc: null, scene: { shapes: [] } }), 'doc');
  assert.equal(initialPane({ doc: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'x' }] }] }, scene: { shapes: [{ type: 'rect' }] } }), 'doc');
});

test('insideManageApp recognises the Management App path only', () => {
  assert.ok(insideManageApp('/api/localview/abc/app/events-feed/manage/index.html'));
  assert.ok(insideManageApp('/x/api/localview/abc/app/events-feed/manage/'));
  assert.ok(!insideManageApp('/studio'));
  assert.ok(!insideManageApp(''));
});

test('requestOpen parks the id and fires the manage open-tab event; takePendingOpen collects it once', () => {
  const store = new Map();
  const events = [];
  const win = {
    sessionStorage: { setItem: (k, v) => store.set(k, v), getItem: (k) => store.get(k) ?? null, removeItem: (k) => store.delete(k) },
    dispatchEvent: (e) => events.push(e),
    CustomEvent: class { constructor(type, init) { this.type = type; this.detail = init?.detail; } },
    location: { href: 'http://h/api/localview/r/app/events-feed/manage/index.html?tab=elaborate' },
    URL,
  };
  requestOpen('e1', win);
  assert.equal(store.get(PENDING_OPEN_KEY), 'e1');
  assert.equal(events.length, 1);
  assert.equal(events[0].type, OPEN_TAB_EVENT);
  assert.deepEqual(events[0].detail, { tab: 'elaborate', elaborateId: 'e1' });
  assert.equal(takePendingOpen(win), 'e1');
  assert.equal(takePendingOpen(win), null);            // consumed
  win.location.href = 'http://h/api/localview/r/app/events-feed/manage/index.html?tab=elaborate&elaborate=e9';
  assert.equal(takePendingOpen(win), 'e9');            // the URL form, for a link from outside the app
  requestOpen('', win);
  assert.equal(events.length, 1);                      // no id, no event
});

test('manageUrlFor builds the Management App deep link', () => {
  assert.equal(manageUrlFor('e1', 'repo 1', '/pfx'), '/pfx/api/localview/repo%201/app/events-feed/manage/index.html?tab=elaborate&elaborate=e1');
});
