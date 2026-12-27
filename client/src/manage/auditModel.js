// The Audit view of the Agent to agent tab (openspec a2a-audit-trail): pure helpers over the
// trails GET /api/arch/requests/audit returns — one trail per request, each a list of steps
// { at, what, who, via, detail, proof }.

// The colour class of a step: by its state word.
export function stepTone(what) {
  if (!what) return 'info';
  if (what === 'recorded' || what === 'posted-to-arch' || what === 'pushed' || what.startsWith('audit:')) return 'info';
  if (what === 'approved' || what === 'answered' || what.endsWith(':delivered')) return 'ok';
  if (what === 'dismissed' || what.endsWith(':cancelled')) return 'off';
  if (what.endsWith(':failed')) return 'bad';
  return 'wait';   // sending, confirmed-again, delivery:waiting, delivery:reconfirm, relay:waiting, asker-told
}

// The way a step travelled, read off the via sentence: what the Operator wants to see at a glance.
export function viaKind(via) {
  const v = (via || '').toLowerCase();
  if (v.startsWith('fleet')) return 'fleet';
  if (v.includes('approval switch')) return 'switch';
  if (v.includes('click')) return 'click';
  if (v.includes('request_arch') || v.includes('took it back')) return 'tool';
  if (v.includes('(local')) return 'local';
  if (v.includes('expiry') || v.includes('arch\'s conversation')) return 'harness';
  return 'other';
}

// Narrow trails by a piece of an agent's or machine's name, the title or the request id.
export function filterTrails(trails, q = '') {
  const s = (q || '').trim().toLowerCase();
  if (!s) return trails || [];
  return (trails || []).filter((t) => [t.asker, t.to, t.title, t.id].some((x) => (x || '').toLowerCase().includes(s)));
}

// The tiles above the trails: how the steps travelled.
export function summarizeWays(trails) {
  const n = { steps: 0, local: 0, fleet: 0, click: 0, switch: 0, proof: 0 };
  for (const t of trails || []) for (const s of t.steps || []) {
    n.steps++;
    const k = viaKind(s.via);
    if (k in n) n[k]++;
    if (s.proof) n.proof++;
  }
  return n;
}
