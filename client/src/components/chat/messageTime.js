// Per-message time for chat transcripts (fleet task 1169c526): read the REAL stored time off a
// message (the transcript/session .jsonl line time the backend already serialises as
// `timestamp`), and format it for the corner stamp, the hover tooltip, the between-messages gap
// badge and the first→last total elapsed. Pure, so it unit-tests under `node --test` and every
// render site shares one source of truth.

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const pad = (n) => String(n).padStart(2, '0');

/** The gap (ms) above which the between-messages badge shows — the Operator's actual problem is
 * long quiet stretches, so fast back-and-forth stays uncluttered. */
export const GAP_THRESHOLD_MS = 2 * 60 * 1000;

/** The stored time of a message as unix ms, or null when it has none (show nothing, never a
 * wrong value). Accepts the backend's `timestamp` (ISO string or epoch) and a few aliases so
 * every render site's message shape works without each threading its own field. */
export function messageTimeMs(m) {
  if (!m || typeof m !== 'object') return null;
  const raw = m.timestamp ?? m.ts ?? m.at ?? m.time ?? m.createdAt ?? null;
  if (raw == null) return null;
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : null;
  const t = Date.parse(raw);
  return Number.isNaN(t) ? null : t;
}

/** "HH:mm" in local time, or '' for no time. */
export function clock(ms) {
  if (ms == null) return '';
  const d = new Date(ms);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** The full date-time with seconds for the hover tooltip, e.g. "Fri 5 Dec 2026, 14:07:33". */
export function fullStamp(ms) {
  if (ms == null) return '';
  const d = new Date(ms);
  return `${DAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}, ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

/** The day label for a day-divider, e.g. "Fri 5 Dec 2026". */
export function dayStamp(ms) {
  if (ms == null) return '';
  const d = new Date(ms);
  return `${DAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

/** Whether two instants fall on the same local calendar day. */
export function sameDay(a, b) {
  if (a == null || b == null) return false;
  const da = new Date(a); const db = new Date(b);
  return da.getFullYear() === db.getFullYear() && da.getMonth() === db.getMonth() && da.getDate() === db.getDate();
}

/** A compact duration: "45 s", "14 min", "2 h 05 min", "1 d 3 h". Null/negative → ''. */
export function duration(ms) {
  if (ms == null || ms < 0) return '';
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s} s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  if (h < 24) return m % 60 === 0 ? `${h} h` : `${h} h ${pad(m % 60)} min`;
  const d = Math.floor(h / 24);
  return h % 24 === 0 ? `${d} d` : `${d} d ${h % 24} h`;
}

/** The gap badge BEFORE a message given the previous message's time: "+14 min" when the gap
 * exceeds the threshold, else null (fast exchanges stay quiet). */
export function gapLabel(prevMs, ms, threshold = GAP_THRESHOLD_MS) {
  if (prevMs == null || ms == null) return null;
  const gap = ms - prevMs;
  if (gap < threshold) return null;
  return `+${duration(gap)}`;
}

/** Whether a day-divider should show before a message (the day changed from the previous one). */
export function dayChanged(prevMs, ms) {
  if (ms == null) return false;
  if (prevMs == null) return true; // first dated message labels its day
  return !sameDay(prevMs, ms);
}

/** The first→last elapsed of a transcript, for the one header/footer total. Returns
 * { ms, label, from, to } or null when fewer than two messages carry a time. */
export function totalElapsed(messages) {
  const times = (messages || []).map(messageTimeMs).filter((t) => t != null);
  if (times.length < 2) return null;
  const from = Math.min(...times);
  const to = Math.max(...times);
  if (to <= from) return null;
  return { ms: to - from, label: duration(to - from), from, to };
}
