// The approve card above an agent's composer (openspec send-as-written): pure helpers.

// The requests of ONE local agent that wait for the Operator, oldest first.
// A row pulled from another machine (sourceId set) belongs to that machine's chat, not this one.
export function requestsFor(rows, repoId) {
  if (!repoId || !Array.isArray(rows)) return [];
  return rows
    .filter((r) => r && r.repoId === repoId && !r.sourceId)
    .sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
}

// What the Operator can do with one row. `kind` drives the buttons:
//   task      pending, names a recipient   → send as written | dismiss
//   plain     pending, for the arch        → approve to arch chat | dismiss
//   waiting   approved, target busy        → try now | cancel
//   reconfirm approved, needs an OK again  → deliver anyway | cancel
//   failed    approved, delivery failed    → try again | cancel
//   answer    delivered, answer not passed → pass it back again
export function kindOf(r) {
  if (!r) return null;
  if (r.status === 'pending') return r.isTask ? 'task' : 'plain';
  if (r.status !== 'approved' || r.mode !== 'send') return null;
  if (r.delivery === 'waiting' || r.delivery === 'reconfirm' || r.delivery === 'failed') return r.delivery;
  if (r.delivery === 'delivered' && r.answer && r.answerRelay === 'failed') return 'answer';
  return null;
}

// One poller for every chat on the page: N docks → one request, and none while the page is hidden.
export function createSharedPoller(fetchRows, { everyMs = 8000, isHidden = () => false, setTimer = setInterval, clearTimer = clearInterval } = {}) {
  const subs = new Set();
  let rows = [];
  let timer = null;
  let running = null;
  const publish = () => subs.forEach((fn) => { try { fn(rows); } catch { /* one subscriber never breaks the others */ } });
  const refresh = () => {
    if (running) return running;
    running = Promise.resolve()
      .then(fetchRows)
      .then((next) => { rows = Array.isArray(next) ? next : []; publish(); })
      .catch(() => { /* keep the last rows; the next tick tries again */ })
      .finally(() => { running = null; });
    return running;
  };
  const tick = () => { if (subs.size > 0 && !isHidden()) refresh(); };
  return {
    subscribe(fn) {
      subs.add(fn);
      fn(rows);
      if (subs.size === 1) { refresh(); timer = setTimer(tick, everyMs); }
      return () => {
        subs.delete(fn);
        if (subs.size === 0 && timer !== null) { clearTimer(timer); timer = null; }
      };
    },
    refresh,
    size: () => subs.size,
  };
}
