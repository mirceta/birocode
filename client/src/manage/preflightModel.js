// The Preflight view of the Agent to agent tab (openspec a2a-preflight): pure helpers over
// GET /api/arch/requests/preflight — one row per machine, each a list of checks { id, ok, detail, ms }
// and a verdict open | partly | blocked.

// The checks in the order a brief meets them; the self row shows a subset.
export const CHECKS = ['answers', 'credential', 'protocol', 'build', 'acceptsSends', 'sendsAllowed', 'gateOpen', 'scope', 'pull', 'push'];

export const verdictTone = (v) => (v === 'open' ? 'ok' : v === 'partly' ? 'wait' : v === 'blocked' ? 'bad' : 'off');

// ✓ passed · ✗ failed · – not applicable (an earlier check failed, or the row is this hub).
export const mark = (check) => (!check ? '–' : check.ok === true ? '✓' : check.ok === false ? '✗' : '–');
export const markTone = (check) => (!check ? 'off' : check.ok === true ? 'ok' : check.ok === false ? 'bad' : 'off');

// The tiles: how many machines are open, partly, blocked — and whether this hub itself would send.
export function summarize(rows) {
  const peers = (rows || []).filter((r) => !r.self);
  const self = (rows || []).find((r) => r.self);
  return {
    peers: peers.length,
    open: peers.filter((r) => r.verdict === 'open').length,
    partly: peers.filter((r) => r.verdict === 'partly').length,
    blocked: peers.filter((r) => r.verdict === 'blocked').length,
    selfOpen: !!self && self.verdict === 'open',
  };
}

// A ping's one-line state for the list.
export function pingState(p) {
  if (!p) return 'off';
  if (p.replied) return 'ok';
  if (p.sendStatus === 'sent' || p.sendStatus === 'unconfirmed' || p.sendStatus === 'busy') return 'wait';
  return 'bad';
}
