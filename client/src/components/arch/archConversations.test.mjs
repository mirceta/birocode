import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  archConversationList, goalConversationList, tabOfConversation, isActiveConversation, filterConversations,
  conversationCounts, sortConversations, conversationDot, conversationBadge, canArchive, readFilter, saveFilter,
} from './archConversations.js';

const NOW = 10_000_000;
const HOUR = 60 * 60 * 1000;
const def = { id: '@arch', name: 'Arch agent', isDefault: true, createdAt: 1 };
const plain = (id, extra = {}) => ({ id, name: id, isDefault: false, createdAt: NOW - 5 * HOUR, lastActiveAt: 0, archived: false, running: false, busy: false, goal: null, ...extra });
const goal = (id, extra = {}) => plain(id, { goal: { id: 'g-' + id, state: 'done' }, ...extra });

test('the Arch tab lists the default and plain conversations; goal conversations go to Subagents', () => {
  const convs = [def, plain('a'), goal('g1'), plain('b')];
  assert.deepEqual(archConversationList(convs).map((c) => c.id), ['@arch', 'a', 'b']);
  assert.deepEqual(goalConversationList(convs).map((c) => c.id), ['g1']);
  // The two lists never overlap and together cover everything.
  assert.equal(archConversationList(convs).length + goalConversationList(convs).length, convs.length);
});

test('a conversation id routes to the tab that lists it', () => {
  const convs = [def, plain('a'), goal('g1')];
  assert.equal(tabOfConversation(convs, '@arch'), 'arch');
  assert.equal(tabOfConversation(convs, 'a'), 'arch');
  assert.equal(tabOfConversation(convs, 'g1'), 'subagents');
  assert.equal(tabOfConversation(convs, 'gone'), 'subagents'); // unknown: the old home
  assert.equal(tabOfConversation(null, '@arch'), 'arch');
});

test('Active = the default, anything live, and anything with a turn in the last hour', () => {
  assert.equal(isActiveConversation(def, NOW), true); // however old
  assert.equal(isActiveConversation(plain('old'), NOW), false);
  assert.equal(isActiveConversation(plain('recent', { lastActiveAt: NOW - 10 * 60 * 1000 }), NOW), true);
  assert.equal(isActiveConversation(plain('new', { createdAt: NOW - 1000 }), NOW), true);
  assert.equal(isActiveConversation(plain('run', { running: true }), NOW), true);
  assert.equal(isActiveConversation(plain('armed', { busy: true }), NOW), true);
  assert.equal(isActiveConversation(plain('filed', { archived: true, lastActiveAt: NOW - 1000 }), NOW), false);
});

test('the three filters and their counts: Active, All · n more, Archived · n', () => {
  const rows = [def, plain('old'), plain('recent', { lastActiveAt: NOW - 1000 }), plain('filed', { archived: true })];
  assert.deepEqual(filterConversations(rows, 'active', NOW).map((c) => c.id), ['@arch', 'recent']);
  assert.deepEqual(filterConversations(rows, 'all', NOW).map((c) => c.id), ['@arch', 'old', 'recent']);
  assert.deepEqual(filterConversations(rows, 'archived', NOW).map((c) => c.id), ['filed']);
  assert.deepEqual(conversationCounts(rows, NOW), { active: 2, more: 1, archived: 1 });
});

test('the default conversation is never archived, even if the flag says so', () => {
  const odd = { ...def, archived: true };
  assert.deepEqual(filterConversations([odd], 'archived', NOW), []);
  assert.equal(filterConversations([odd], 'active', NOW).length, 1);
  assert.equal(canArchive(odd), false);
});

test('sorted: the default first, then live, then newest activity', () => {
  const rows = [plain('b', { lastActiveAt: 200 }), plain('live', { running: true }), plain('a', { lastActiveAt: 900 }), def];
  assert.deepEqual(sortConversations(rows).map((c) => c.id), ['@arch', 'live', 'a', 'b']);
});

test('dot and badge name the state; archive is offered only for an idle plain conversation', () => {
  assert.equal(conversationDot(plain('r', { running: true })).state, 'running');
  assert.equal(conversationDot(plain('l', { busy: true })).state, 'free');
  assert.equal(conversationDot(plain('i')).state, 'idle');
  assert.equal(conversationBadge(plain('r', { running: true })), 'busy');
  assert.equal(conversationBadge(plain('l', { busy: true })), 'armed');
  assert.equal(conversationBadge(plain('f', { archived: true })), 'archived');
  assert.equal(conversationBadge(def), 'main');
  assert.equal(conversationBadge(plain('i')), 'idle');
  assert.equal(canArchive(plain('i')), true);
  assert.equal(canArchive(plain('r', { running: true })), false);
  assert.equal(canArchive(def), false);
  assert.equal(canArchive(goal('g')), false);
});

test('the filter is remembered per browser; junk reads as active', () => {
  const store = new Map();
  const storage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
  assert.equal(readFilter(storage), 'active');
  assert.equal(saveFilter('archived', storage), 'archived');
  assert.equal(readFilter(storage), 'archived');
  assert.equal(saveFilter('nonsense', storage), 'active');
});
