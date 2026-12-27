// The message log of the Agent to agent tab (openspec send-as-written): pure helpers.

export const KINDS = ['brief', 'answer', 'notice', 'arch-task', 'request'];

// Narrow by kind (a set of kinds; empty = all) and by a piece of an agent's name, on either end — or by the request id.
export function filterMessages(messages, { kinds = [], agent = '' } = {}) {
  const q = agent.trim().toLowerCase();
  return (messages || []).filter((m) =>
    (kinds.length === 0 || kinds.includes(m.kind))
    && (!q || (m.from || '').toLowerCase().includes(q) || (m.to || '').toLowerCase().includes(q) || (m.requestId || '').toLowerCase() === q));
}

// The tiles above the log: what went through in the last 24 hours and what is stuck now.
export function summarize(messages, now) {
  const day = (messages || []).filter((m) => now - m.at < 24 * 3600 * 1000);
  const briefs = (messages || []).filter((m) => m.kind === 'brief');
  return {
    last24h: day.length,
    waiting: (messages || []).filter((m) => /^waiting|needs/.test(m.state || '')).length,
    failed: (messages || []).filter((m) => m.state === 'failed').length,
    delivered: briefs.filter((m) => m.state === 'delivered').length,
    replied: briefs.filter((m) => m.reply === 'replied').length,
  };
}

// The colour class of a state word.
export function stateTone(state) {
  if (state === 'delivered' || state === 'driven as a goal') return 'ok';
  if (state === 'failed') return 'bad';
  if (state === 'dismissed' || state === 'cancelled' || state === 'withdrawn by the asker') return 'off';
  return 'wait';
}

// Who talks to whom most: pairs with their counts, biggest first.
export function pairs(messages, top = 6) {
  const count = new Map();
  for (const m of messages || []) {
    const k = `${m.from} → ${m.to}`;
    count.set(k, (count.get(k) || 0) + 1);
  }
  return [...count.entries()].map(([pair, n]) => ({ pair, n })).sort((a, b) => b.n - a.n).slice(0, top);
}
