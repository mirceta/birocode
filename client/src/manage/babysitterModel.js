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

/** The exact date and time, for a tooltip: "Mon 21 Dec 2026, 16:01". */
export const exact = (ms) => (ms ? new Date(ms).toLocaleString([], { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—');

/** 0 = working (asleep for no time), 1 = asleep with a known time, 2 = no asleep time (idle, unknown). */
const group = (r) => (r.state === 'working' ? 0 : isAsleep(r.state) && r.since ? 1 : 2);
/** Shortest time asleep first (openspec babysitter-cards-and-order): working agents, then the most
 *  recent stop down to the oldest, then idle / unknown by their last turn, newest first; ties by machine and name. */
export function orderRows(rows) {
  return [...(rows || [])].sort((a, b) =>
    group(a) - group(b)
    || (group(a) === 1 ? b.since - a.since : group(a) === 2 ? (b.lastTurnAt || 0) - (a.lastTurnAt || 0) : 0)
    || `${a.machine}/${a.name}`.localeCompare(`${b.machine}/${b.name}`));
}

/** The board's column words, as the Kanban shows them. */
export const COLUMN = { todo: 'To do', doing: 'Doing', committed: 'Committed', 'pr-opened': 'PR open', 'pr-merged': 'Merged', done: 'Done' };
const COLUMN_ORDER = ['doing', 'committed', 'pr-opened', 'pr-merged', 'todo'];
/** The agent key a board assignee and a Babysitter row share: this harness is "self". */
export const agentKey = (sourceId, repoId) => `${!sourceId || sourceId === 'self' ? 'self' : sourceId}|${repoId}`;
/**
 * agent key → its OPEN Kanban cards (every column but Done), most advanced-in-flight first.
 * A node's assignees are its `assignees` list, else the legacy single repoId/sourceId.
 */
export function cardsByAgent(nodes) {
  const map = {};
  for (const n of nodes || []) {
    if (!n || !n.id) continue;
    const list = Array.isArray(n.assignees) && n.assignees.length ? n.assignees : (n.repoId ? [{ sourceId: n.sourceId, repoId: n.repoId, status: n.status }] : []);
    for (const a of list) {
      if (!a || !a.repoId || String(a.repoId).startsWith('path:')) continue;
      const status = n.status || a.status || 'todo';
      if (status === 'done') continue;
      (map[agentKey(a.sourceId, a.repoId)] ||= []).push({
        id: n.id, ref: `#${String(n.id).slice(0, 8)}`, title: n.title || '(untitled)', status, column: COLUMN[status] || status,
        boss: !!a.boss, needsHuman: !!n.needsHuman,
      });
    }
  }
  for (const k of Object.keys(map)) map[k].sort((x, y) => COLUMN_ORDER.indexOf(x.status) - COLUMN_ORDER.indexOf(y.status) || x.title.localeCompare(y.title));
  return map;
}

/**
 * "What is going on" as ONE icon (openspec babysitter-cards-and-order): the server's note is a
 * sentence, and a sentence per row made the table tall. First matching pattern wins; a note no
 * pattern knows falls back to the state's own icon, so a new server wording still shows something.
 * Returns [icon, short label]; the full note stays the tooltip and the row's detail.
 */
const NOTE_ICONS = [
  [/^mid-task/, '⚙️', 'mid-task'],
  [/^between turns/, '⏳', 'between two turns of its loop'],
  [/^a prompt was just sent/, '📨', 'a prompt was just sent'],
  [/^a turn is running/, '⚙️', 'a turn is running'],
  [/^asks:|^asked for a human/, '❓', 'asks you a question'],
  [/^unfinished: stopped at its turn limit/, '🔚', 'hit its turn limit, unfinished'],
  [/waits for you to send/, '✋', 'waits for you to press send'],
  [/^the loop says it is running/, '🧊', 'loop says running, nothing happens'],
  [/^the last prompt got no reply/, '📭', 'the last prompt got no reply'],
  [/finished and verified its goal/, '✅', 'loop finished and verified its goal'],
  [/ask for a human/, '🙋', 'its last words ask for a human'],
  [/end with a question/, '❔', 'its last words end with a question'],
  [/nothing is lined up next/, '💤', 'replied, nothing lined up next'],
  [/^no conversation yet/, '➖', 'no conversation yet'],
  [/^conversation not readable/, '🚫', 'conversation not readable'],
  [/^finished more than a day ago/, '🌙', 'finished more than a day ago'],
  [/more than a week ago/, '🗄️', 'its loop stopped more than a week ago'],
  [/too old to say more/, '👻', 'older harness, cannot say'],
];
const STATE_ICONS = { working: '⚙️', question: '❓', error: '⚠️', capped: '🔚', 'waiting-send': '✋', stuck: '🧊', finished: '💤', idle: '🌙', dark: '🔌', unknown: '👻' };
export function noteIcon(r) {
  const note = String(r?.note || '');
  if (r?.state === 'error') return ['⚠️', 'the loop errored'];
  if (r?.state === 'dark') return ['🔌', 'the machine does not answer'];
  for (const [re, icon, label] of NOTE_ICONS) if (re.test(note)) return [icon, label];
  return [STATE_ICONS[r?.state] || '•', note || stateOf(r?.state)[1]];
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

/** Only repo agents are rows (the Operator's rule): the server also reports a machine it could not
 *  reach or read as a row with no repo; those stay out of the table and out of the tiles. */
export const agentRows = (rows) => (rows || []).filter((r) => r && r.repoId);

/**
 * agent key → the titles of the recurring cards that agent carries (openspec
 * babysitter-recurring-warning). Such an agent looks after a long-running job, so its row in the
 * running section is marked: do not casually start feature work on it.
 */
export function recurringByAgent(tasks) {
  const map = {};
  for (const t of tasks || []) {
    if (!t || !t.repoId) continue;
    (map[agentKey(t.sourceId, t.repoId)] ||= []).push(t.title || '(untitled)');
  }
  return map;
}
/** The recurring titles of one report row ([] when it carries none). */
export const recurringOf = (map, r) => (r && r.repoId && map ? map[agentKey(r.sourceId, r.repoId)] || [] : []);

// ---- history mode (openspec babysitter-history) ---------------------------------------------
/** The windows the history toggle offers, in hours. */
export const HISTORY_HOURS = [6, 12, 24, 72, 168];
export const hoursWord = (h) => (h < 48 ? `last ${h} h` : `last ${h / 24} days`);
/** agent key → its history row ({spans, workedMs}); machine source id → its status. */
export function historyIndex(report) {
  const rows = {};
  for (const r of report?.rows || []) rows[agentKey(r.sourceId, r.repoId)] = r;
  const machines = {};
  for (const m of report?.machines || []) machines[!m.sourceId || m.sourceId === 'self' ? 'self' : m.sourceId] = m;
  return { rows, machines, from: report?.from || 0, to: report?.to || 0 };
}
/**
 * The black parts of one agent's timeline: each span as a left offset and a width in percent of
 * the window, with the words for its tooltip. A span is never drawn thinner than `minPct`, so a
 * two-minute turn stays visible in a week.
 */
export function timelineSegments(spans, from, to, minPct = 0.25) {
  const total = Math.max(1, to - from);
  return (spans || []).filter((s) => Array.isArray(s) && s[1] > from && s[0] < to).map(([a, b]) => {
    const start = Math.max(a, from), end = Math.min(b, to);
    const left = ((start - from) / total) * 100;
    const width = Math.min(100 - left, Math.max(minPct, ((end - start) / total) * 100));
    return { left, width, title: `working ${when(start, to)} – ${when(end, to)} (${dur(end - start)})` };
  });
}
/** Evenly spaced labels for the time axis: [{left, label}], the first and last included. */
export function axisTicks(from, to, n = 6) {
  const out = [];
  const longer = to - from > 36 * 3600000;
  for (let i = 0; i <= n; i++) {
    const at = from + ((to - from) * i) / n;
    const d = new Date(at);
    out.push({ left: (i / n) * 100, label: longer ? `${d.toLocaleDateString([], { day: 'numeric', month: 'short' })} ${clock(at)}` : clock(at) });
  }
  return out;
}
/** "3 h 12 min" and its share of the window in percent. */
export function workedWords(workedMs, from, to) {
  const share = Math.round(((workedMs || 0) / Math.max(1, to - from)) * 100);
  return { text: workedMs ? dur(workedMs) : 'not used', share };
}

export const rowKey = (r) => `${r.sourceId}|${r.repoId}`;
/** The cards of one report row. */
export const cardsOf = (map, r) => (r && r.repoId && map ? map[agentKey(r.sourceId, r.repoId)] || [] : []);
