// The stream broker's pure rules (openspec one-connection-per-browser). The broker is a
// SharedWorker that holds ONE /api/chat/stream-multi connection for every harness tab of this
// browser; this module is the part of it that needs no worker, no network and no clock, so it is
// unit-tested with node --test. Vocabulary:
//   client — one tab's message port, with the subscriptions that tab asked for
//   sub    — one tab's interest in one run: { id (unique within the tab), repoId, lane, after }
//   group  — every sub of one (repoId, lane), across tabs: ONE entry on the wire

export const MAX_WIRE_SUBS = 32; // the server's cap on subs per stream-multi request
export const normLane = (lane) => (lane === 'ask' ? 'ask' : 'builder'); // as ChatController.NormalizeLane
export const groupKey = (repoId, lane) => `${repoId}|${normLane(lane)}`;

/**
 * clients: Map<clientId, { subs: Map<subId, {repoId, lane, after}> }>.
 * Returns { wire, overflow }: `wire` = the groups that go on the connection, each with the LOWEST
 * watermark of its members (a member further along just sees replays, which routeEvent drops);
 * `overflow` = members of groups beyond the server's cap, to be told to use their own stream.
 */
export function buildGroups(clients, max = MAX_WIRE_SUBS) {
  const byKey = new Map();
  for (const [clientId, c] of clients) {
    for (const [subId, s] of c.subs) {
      const key = groupKey(s.repoId, s.lane);
      let g = byKey.get(key);
      if (!g) { g = { key, repoId: s.repoId, lane: normLane(s.lane), after: Infinity, members: [] }; byKey.set(key, g); }
      g.after = Math.min(g.after, s.after || 0);
      g.members.push({ clientId, subId });
    }
  }
  const all = [...byKey.values()];
  return { wire: all.slice(0, max), overflow: all.slice(max).flatMap((g) => g.members) };
}

/** The `subs` query value for a set of groups: wire id = the group's position + 1. */
export const wirePayload = (groups) => groups.map((g, i) => ({ id: i + 1, repoId: g.repoId, lane: g.lane, after: g.after }));

/**
 * One event of a group → the members that should receive it. A member that already saw this seq
 * (it was ahead of the group's watermark) is skipped; a delivered event advances that member's
 * own watermark, so the next reconnect replays only what somebody still needs.
 */
export function routeEvent(clients, group, evt) {
  const out = [];
  const seq = evt && evt.seq != null ? evt.seq : null;
  for (const m of group.members) {
    const sub = clients.get(m.clientId)?.subs.get(m.subId);
    if (!sub) continue; // detached, or its tab is gone
    if (seq != null) {
      if (seq <= (sub.after || 0)) continue;
      sub.after = seq;
    }
    out.push(m);
  }
  return out;
}

/**
 * A tab's ping carries every sub it believes it has. Bring the broker's view of that tab in line:
 * add what the broker lost (it had dropped a tab that was only throttled), drop what the tab no
 * longer has. Returns true when the set of subs changed, i.e. the connection must be reopened.
 */
export function reconcile(client, pingSubs) {
  let changed = false;
  const want = new Map((pingSubs || []).map((s) => [s.id, s]));
  for (const id of [...client.subs.keys()]) if (!want.has(id)) { client.subs.delete(id); changed = true; }
  for (const [id, s] of want) {
    if (!client.subs.has(id)) { client.subs.set(id, { repoId: s.repoId, lane: normLane(s.lane), after: s.after || 0 }); changed = true; }
  }
  return changed;
}

/** Tabs not heard from for longer than `maxSilenceMs` (closed without a goodbye). */
export const staleClients = (clients, now, maxSilenceMs) => [...clients].filter(([, c]) => now - c.lastSeen > maxSilenceMs).map(([id]) => id);
