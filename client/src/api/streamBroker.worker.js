// The stream broker (openspec one-connection-per-browser): a SharedWorker that every harness tab
// of this browser connects to. It holds ONE GET /api/chat/stream-multi for all of them and fans
// each run's events out to the tabs that asked. Before it, every tab held its own stream, and a
// browser's 6 connections per origin are shared by ALL tabs — a few running agents in a few tabs
// left no connection for a click.
//
// It lives in no tab, so closing any tab interrupts nothing. It is not throttled like a hidden
// tab. If it cannot do its job it says so and the tabs fall back to their own stream
// (chatStreamHub.js keeps that path); it never leaves a tab waiting in silence.
//
// Messages from a tab: hello · attach {id, repoId, lane, after} · detach {id} ·
//   ping {subs:[…]} (the tab's full list — the broker reconciles) · bye
// Messages to a tab:   ready · pong · evt {id, evt} · done {id, outcome} · off {permanent}
import { createSseParser } from '../components/chat/sseParser';
import { buildGroups, wirePayload, routeEvent, reconcile, staleClients, normLane } from './brokerModel';

const REOPEN_DEBOUNCE_MS = 60;
const RETRY_MS = 2000;
const MAX_FAILURES = 5;
const COOL_OFF_MS = 60_000;        // after giving up, try the shared stream again for new attaches
const MAX_SILENCE_MS = 150_000;    // a hidden tab's timers may fire once a minute; two misses is not death
const SWEEP_MS = 30_000;

const clients = new Map(); // clientId -> { port, lastSeen, subs: Map<subId, {repoId, lane, after}> }
let nextClientId = 0;
let controller = null;
let reopenTimer = null;
let generation = 0;
let failures = 0;
let offUntil = 0;          // while now < offUntil the broker refuses attaches (tabs use their own stream)
let permanentOff = false;  // the server has no stream-multi (404) or rejects our payload (400)

const post = (clientId, msg) => { try { clients.get(clientId)?.port.postMessage(msg); } catch { /* the tab is gone */ } };
const refusing = () => permanentOff || Date.now() < offUntil;

function scheduleReopen(delay = REOPEN_DEBOUNCE_MS) {
  clearTimeout(reopenTimer);
  reopenTimer = setTimeout(openNow, delay);
}

/** Hand every subscription back to its tab: the shared stream is not available. */
function giveUp(permanent) {
  permanentOff = permanentOff || permanent;
  if (!permanent) offUntil = Date.now() + COOL_OFF_MS;
  failures = 0;
  for (const [clientId, c] of clients) {
    for (const subId of c.subs.keys()) post(clientId, { t: 'done', id: subId, outcome: 'unsupported' });
    c.subs.clear();
    post(clientId, { t: 'off', permanent });
  }
}

async function openNow() {
  const gen = ++generation;
  if (controller) controller.abort(); // supersede the current connection
  const { wire, overflow } = buildGroups(clients);
  for (const m of overflow) { // beyond the server's cap: those tabs stream that run themselves
    clients.get(m.clientId)?.subs.delete(m.subId);
    post(m.clientId, { t: 'done', id: m.subId, outcome: 'unsupported' });
  }
  if (wire.length === 0) { controller = null; return; }

  const c = new AbortController();
  controller = c;
  const parse = createSseParser((env) => {
    const group = wire[env.id - 1];
    if (!group) return;
    if (env.ctl === 'none' || env.ctl === 'end') {
      const outcome = env.ctl === 'end' ? 'ended' : 'none';
      for (const m of group.members) {
        if (clients.get(m.clientId)?.subs.delete(m.subId)) post(m.clientId, { t: 'done', id: m.subId, outcome });
      }
      group.members = [];
      return; // the other groups keep riding this connection
    }
    if (env.evt) for (const m of routeEvent(clients, group, env.evt)) post(m.clientId, { t: 'evt', id: m.subId, evt: env.evt });
  });

  try {
    const res = await fetch(`/api/chat/stream-multi?subs=${encodeURIComponent(JSON.stringify(wirePayload(wire)))}`, { signal: c.signal, credentials: 'same-origin' });
    if (!res.ok || !res.body) { const e = new Error(`stream-multi ${res.status}`); e.status = res.status; throw e; }
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      const chunk = decoder.decode(value, { stream: true });
      if (chunk) { failures = 0; parse(chunk); }
    }
    // The server closed cleanly: every run it knew of ended. A sub that raced in after the
    // request was built is still registered — reconnect for it.
    failures = 0;
    if (gen === generation && buildGroups(clients).wire.length > 0) scheduleReopen();
  } catch (err) {
    if (err.name === 'AbortError') return; // superseded by a newer openNow
    if (err.status === 404 || err.status === 400) return giveUp(true);
    failures += 1;
    if (failures >= MAX_FAILURES) return giveUp(false);
    if (gen === generation) scheduleReopen(RETRY_MS);
  } finally {
    if (controller === c) controller = null;
  }
}

function dropClient(clientId) {
  const c = clients.get(clientId);
  if (!c) return;
  clients.delete(clientId);
  if (c.subs.size > 0) scheduleReopen();
}

function onMessage(clientId, msg) {
  const c = clients.get(clientId);
  if (!c || !msg) return;
  c.lastSeen = Date.now();
  switch (msg.t) {
    case 'hello':
      c.port.postMessage({ t: 'ready', permanentOff });
      break;
    case 'attach':
      if (refusing()) { post(clientId, { t: 'done', id: msg.id, outcome: 'unsupported' }); break; }
      c.subs.set(msg.id, { repoId: msg.repoId, lane: normLane(msg.lane), after: msg.after || 0 });
      scheduleReopen();
      break;
    case 'detach':
      if (c.subs.delete(msg.id)) scheduleReopen();
      break;
    case 'ping':
      if (!refusing() && reconcile(c, msg.subs)) scheduleReopen();
      c.port.postMessage({ t: 'pong' });
      break;
    case 'bye':
      dropClient(clientId);
      break;
    default:
  }
}

// eslint-disable-next-line no-restricted-globals
self.onconnect = (e) => {
  const port = e.ports[0];
  const clientId = ++nextClientId;
  clients.set(clientId, { port, lastSeen: Date.now(), subs: new Map() });
  port.onmessage = (m) => onMessage(clientId, m.data);
  port.start();
};

// A port has no close event: a tab that vanished without a goodbye is found by its silence.
setInterval(() => { for (const id of staleClients(clients, Date.now(), MAX_SILENCE_MS)) dropClient(id); }, SWEEP_MS);
