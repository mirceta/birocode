// The Babysitter tab's pure wording and ordering (openspec babysitter-report). Framework-free
// (node --test), like recurringCards.js: the tab renders only what these return.

/** state → [tone, word, meaning]. Tones: ok | bad | warn | dim. */
export const STATES = {
  working: ['ok', 'Working', 'a turn is running, or the loop is between two turns'],
  question: ['bad', 'Needs you', 'the loop stopped because the agent asked for a human'],
  error: ['bad', 'Errored', 'the loop stopped on an error'],
  capped: ['bad', 'Turn limit', 'the loop used every turn it was given; the work is not marked done'],
  'waiting-send': ['bad', 'Waits for send', 'the loop prepared the next prompt and waits for you to send it'],
  stuck: ['bad', 'Stuck', 'something should be running and nothing is: a cut turn or a hung loop'],
  finished: ['warn', 'Finished', 'the agent replied and nothing is lined up next'],
  idle: ['dim', 'Idle', 'no conversation, or finished more than a day ago'],
  dark: ['bad', 'Machine dark', 'the hub could not reach this machine'],
  unknown: ['dim', 'Unknown', 'this machine could not say (older harness, or an error)'],
};
export const stateOf = (s) => STATES[s] || ['dim', s || '?', ''];
export const isAsleep = (s) => ['question', 'error', 'capped', 'waiting-send', 'stuck', 'finished', 'dark'].includes(s);
export const needsAttention = (s) => isAsleep(s) && s !== 'finished';

/** "7 min", "2 h 5 min", "3 d 4 h" — the server's wording. */
export function dur(ms) {
  const m = Math.max(0, Math.floor((ms || 0) / 60000));
  if (m < 60) return `${m} min`;
  if (m < 60 * 48) return `${Math.floor(m / 60)} h ${m % 60} min`;
  return `${Math.floor(m / 1440)} d ${Math.floor((m % 1440) / 60)} h`;
}
export const clock = (ms) => (ms ? new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '—');
/** A time with its date when it is not today. */
export function when(ms, now = Date.now()) {
  if (!ms) return '—';
  const d = new Date(ms);
  return new Date(now).toDateString() === d.toDateString() ? clock(ms) : `${d.toLocaleDateString([], { day: 'numeric', month: 'short' })} ${clock(ms)}`;
}

const TONE_ORDER = { bad: 0, warn: 1, ok: 2, dim: 3 };
/** Worst first; within a tone, the longest asleep first; then by machine and name. */
export function orderRows(rows) {
  return [...(rows || [])].sort((a, b) =>
    TONE_ORDER[stateOf(a.state)[0]] - TONE_ORDER[stateOf(b.state)[0]]
    || (a.since || Infinity) - (b.since || Infinity)
    || `${a.machine}/${a.name}`.localeCompare(`${b.machine}/${b.name}`));
}

/** The four tiles: working, need attention, finished, agent-hours asleep. */
export function summary(rows, now = Date.now()) {
  const list = rows || [];
  const asleep = list.filter((r) => isAsleep(r.state));
  const lostMs = asleep.reduce((n, r) => n + (r.since ? Math.max(0, now - r.since) : 0), 0);
  return {
    working: list.filter((r) => r.state === 'working').length,
    attention: asleep.filter((r) => needsAttention(r.state)).length,
    finished: asleep.filter((r) => r.state === 'finished').length,
    idle: list.filter((r) => r.state === 'idle' || r.state === 'unknown').length,
    lostHours: Math.round(lostMs / 360000) / 10,
  };
}

/** The loop cell: "goal · capped", "10 of 10 turns", percent — or null when no loop. */
export function loopLine(loop) {
  if (!loop) return null;
  const pct = loop.max > 0 ? Math.min(100, Math.round((loop.done / loop.max) * 100)) : 0;
  return { head: `${loop.kind} · ${loop.status}`, turns: `${loop.done} of ${loop.max} turns`, pct };
}

export const rowKey = (r) => `${r.sourceId}|${r.repoId}`;
