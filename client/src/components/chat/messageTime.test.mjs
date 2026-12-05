// node --test — per-message time helpers (fleet task 1169c526): real stored time, the corner
// clock, the hover tooltip, the gap badge, the day divider and the first→last total elapsed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { messageTimeMs, clock, fullStamp, dayStamp, sameDay, duration, gapLabel, dayChanged, totalElapsed, GAP_THRESHOLD_MS } from './messageTime.js';

const at = (s) => Date.parse(s);

test('messageTimeMs reads the stored time, aliases, and is null when absent/invalid', () => {
  assert.equal(messageTimeMs({ timestamp: '2026-12-05T14:07:33Z' }), at('2026-12-05T14:07:33Z'));
  assert.equal(messageTimeMs({ ts: 1700000000000 }), 1700000000000);
  assert.equal(messageTimeMs({ at: '2026-12-05T00:00:00Z' }), at('2026-12-05T00:00:00Z'));
  assert.equal(messageTimeMs({}), null);          // no time → null (never a wrong value)
  assert.equal(messageTimeMs({ timestamp: 'not a date' }), null);
  assert.equal(messageTimeMs(null), null);
});

test('clock is local HH:mm; empty for no time', () => {
  const ms = new Date(2026, 11, 5, 9, 4, 0).getTime(); // local 09:04
  assert.equal(clock(ms), '09:04');
  assert.equal(clock(null), '');
});

test('fullStamp has the date and seconds; dayStamp is the day label', () => {
  const ms = new Date(2026, 11, 5, 14, 7, 33).getTime();
  assert.match(fullStamp(ms), /5 Dec 2026, 14:07:33$/);
  assert.match(dayStamp(ms), /5 Dec 2026$/);
  assert.equal(fullStamp(null), '');
});

test('sameDay / dayChanged across a midnight boundary', () => {
  const a = new Date(2026, 11, 5, 23, 59).getTime();
  const b = new Date(2026, 11, 6, 0, 1).getTime();
  const c = new Date(2026, 11, 5, 8, 0).getTime();
  assert.equal(sameDay(a, c), true);
  assert.equal(sameDay(a, b), false);
  assert.equal(dayChanged(a, b), true);   // day changed
  assert.equal(dayChanged(a, c), false);  // same day
  assert.equal(dayChanged(null, b), true); // first dated message labels its day
  assert.equal(dayChanged(a, null), false);
});

test('duration is compact across scales', () => {
  assert.equal(duration(45 * 1000), '45 s');
  assert.equal(duration(14 * 60 * 1000), '14 min');
  assert.equal(duration(2 * 3600 * 1000 + 5 * 60 * 1000), '2 h 05 min');
  assert.equal(duration(3 * 3600 * 1000), '3 h');
  assert.equal(duration(27 * 3600 * 1000), '1 d 3 h');
  assert.equal(duration(-1), '');
  assert.equal(duration(null), '');
});

test('gapLabel only when the gap exceeds the threshold; quiet otherwise', () => {
  const t0 = at('2026-12-05T10:00:00Z');
  assert.equal(gapLabel(t0, t0 + 30 * 1000), null);            // 30 s — quiet
  assert.equal(gapLabel(t0, t0 + GAP_THRESHOLD_MS - 1), null); // just under
  assert.equal(gapLabel(t0, t0 + 14 * 60 * 1000), '+14 min');  // long gap
  assert.equal(gapLabel(null, t0), null);
  assert.equal(gapLabel(t0, null), null);
});

test('totalElapsed is first→last, or null with fewer than two timed messages', () => {
  const msgs = [
    { role: 'user', timestamp: '2026-12-05T10:00:00Z' },
    { role: 'assistant', text: 'no time here' },
    { role: 'user', timestamp: '2026-12-05T11:23:00Z' },
  ];
  const e = totalElapsed(msgs);
  assert.equal(e.label, '1 h 23 min');
  assert.equal(e.from, at('2026-12-05T10:00:00Z'));
  assert.equal(e.to, at('2026-12-05T11:23:00Z'));
  assert.equal(totalElapsed([{ timestamp: '2026-12-05T10:00:00Z' }]), null); // one timed msg
  assert.equal(totalElapsed([]), null);
});
