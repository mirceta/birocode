import test from 'node:test';
import assert from 'node:assert/strict';
import { CHECKS, mark, markTone, pingState, summarize, verdictTone } from './preflightModel.js';

test('the checks run in the order a brief meets them', () => {
  assert.deepEqual(CHECKS.slice(0, 3), ['answers', 'credential', 'protocol']);
  assert.equal(CHECKS.at(-1), 'push');
});

test('marks and tones follow the check', () => {
  assert.equal(mark({ ok: true }), '✓'); assert.equal(markTone({ ok: true }), 'ok');
  assert.equal(mark({ ok: false }), '✗'); assert.equal(markTone({ ok: false }), 'bad');
  assert.equal(mark({ ok: null }), '–'); assert.equal(mark(undefined), '–');
  assert.equal(verdictTone('open'), 'ok'); assert.equal(verdictTone('partly'), 'wait'); assert.equal(verdictTone('blocked'), 'bad');
});

test('the tiles count the peers by verdict', () => {
  const rows = [{ self: true, verdict: 'open' }, { verdict: 'open' }, { verdict: 'blocked' }, { verdict: 'partly' }, { verdict: 'blocked' }];
  assert.deepEqual(summarize(rows), { peers: 4, open: 1, partly: 1, blocked: 2, selfOpen: true });
});

test('a ping is waiting until it is replied', () => {
  assert.equal(pingState({ sendStatus: 'sent', replied: false }), 'wait');
  assert.equal(pingState({ sendStatus: 'sent', replied: true }), 'ok');
  assert.equal(pingState({ sendStatus: 'unreachable', replied: false }), 'bad');
});
