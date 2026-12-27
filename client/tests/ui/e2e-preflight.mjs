// The Preflight scenario, run for REAL on two isolated twins of the harness (openspec a2a-preflight):
// a HUB and a PEER, each its own process, port, data dir and password. The peer opts in to fleet
// sends; the hub registers it as a fleet source (and two that cannot work: a dead address and the
// peer's address with a wrong credential), scopes the peer's claude-web-workspace, runs the Preflight
// view and then PINGS that agent — one real one-line task over the fleet route, its reply read back
// through the peer's transcript. Every step is recorded as the other scenarios are (steps, what each
// place showed, screenshots with the new thing outlined) and merged into <OUT>/cases.json as case
// "preflight". Env: BASE, PW (hub), HUB_DATA (hub data dir, for arch.json), PEER_BASE, PEER_PW, OUT, BUILD, PROGRESS.
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

const { BASE, PW, PEER_BASE, PEER_PW, HUB_DATA } = process.env;
const OUT = process.env.OUT || 'understanding-app/cases';
if (!BASE || !PW || !PEER_BASE || !PEER_PW) { console.log('BASE, PW, PEER_BASE and PEER_PW are required'); process.exit(1); }
const IMG = path.join(OUT, 'img'); fs.mkdirSync(IMG, { recursive: true });
const t0 = Date.now(); const secs = () => Math.round((Date.now() - t0) / 1000);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const PROGRESS = process.env.PROGRESS || null;
const log = (s) => { const line = `${secs()}s ${s}`; console.log(line); if (PROGRESS) { try { fs.appendFileSync(PROGRESS, line + '\n'); } catch { /* best effort */ } } };
const mk = (base, pw) => async (method, p, body, repoId) => { const r = await fetch(base + '/api' + p, { method, headers: { 'X-Auth-Password': pw, ...(repoId ? { 'X-Repo-Id': repoId } : {}), 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) }); const t = await r.text(); try { return { status: r.status, body: JSON.parse(t) }; } catch { return { status: r.status, body: t }; } };
const hub = mk(BASE, PW), peer = mk(PEER_BASE, PEER_PW);
async function waitFor(what, fn, ms, step = 2500) { const end = Date.now() + ms; for (;;) { const v = await fn().catch(() => null); if (v) return v; if (Date.now() > end) { log(`TIMEOUT: ${what}`); return null; } await sleep(step); } }

// ---- the record (same shape as e2e-a2a-cases.mjs, so the Scenarios tab renders it)
const sc = { id: 'preflight', title: 'Preflight: are the tunnels open between two hubs?', question: 'Before anyone sends a brief to an agent on another computer: which machines can this hub reach, trust and send to — and does a real round trip come back? Two harnesses, each its own process and data, one registered at the other.', startedAt: Date.now(), steps: [], facts: {}, checks: {} };
const step = (who, did) => { const st = { n: sc.steps.length + 1, at: secs(), who, did, saw: [], shots: [] }; sc.steps.push(st); log(`  ${st.n}. [${who}] ${did}`); return st; };
const saw = (st, place, text) => { if (text) st.saw.push({ place, text: String(text).slice(0, 1400) }); };
const check = (name, ok, detail) => { sc.checks[name] = { ok: !!ok, detail: detail === undefined ? undefined : String(detail).slice(0, 300) }; log(`  ${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + String(detail).slice(0, 160) : ''}`); };

// ---- the browser: one context per twin (each has its own login)
const browser = await chromium.launch({ channel: 'chrome' }).catch(() => chromium.launch());
const ctxs = {};
async function ctxFor(base, pw) {
  if (ctxs[base]) return ctxs[base];
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 1500 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('claudeweb_ui_mode', 'advanced'); } catch { /* sandboxed */ } });
  const login = await ctx.request.post(`${base}/api/auth/login`, { data: { password: pw } });
  if (!login.ok()) throw new Error(`login failed at ${base}: ${login.status()}`);
  return (ctxs[base] = ctx);
}
async function outline(page, selectors, marker) {
  return page.evaluate(([sels, mark]) => {
    const vis = (el) => el && el.getClientRects().length > 0;
    let el = null;
    for (const s of sels) { const cands = [...document.querySelectorAll(s)].filter(vis).filter((e) => !mark || (e.innerText || '').includes(mark)); if (cands.length) { el = cands[cands.length - 1]; break; } }
    if (!el) return false;
    el.style.outline = '3px solid #ff7a1a'; el.style.outlineOffset = '3px'; el.style.borderRadius = '8px';
    el.scrollIntoView({ block: 'center' }); return true;
  }, [selectors, marker || '']);
}
let shotNo = 0;
const manageUrl = async (api, base, view) => { const self = ((await api('GET', '/repos')).body || []).find((r) => r.isSelf); return `${base}/api/localview/${self.id}/app/events-feed/manage/index.html?tab=requests&layout=tabs&v=${view}`; };
// place: preflight (hub) | log (hub) | peerchat | peerlog
async function shot(st, place, caption, opts = {}) {
  const file = `${sc.id}-${String(++shotNo).padStart(2, '0')}-${place}.jpg`;
  let page, found = false;
  try {
    const onPeer = place.startsWith('peer');
    const ctx = onPeer ? await ctxFor(PEER_BASE, PEER_PW) : await ctxFor(BASE, PW);
    page = await ctx.newPage();
    if (place === 'peerchat') {
      await page.goto(`${PEER_BASE}/studio?agent=${encodeURIComponent(opts.repoId)}`, { waitUntil: 'domcontentloaded' });
      await page.waitForTimeout(3500);
      found = await outline(page, ['.msg'], opts.marker);
    } else {
      const view = place === 'preflight' ? 'preflight' : 'log';
      await page.goto(await manageUrl(onPeer ? peer : hub, onPeer ? PEER_BASE : BASE, view), { waitUntil: 'domcontentloaded' });
      await page.waitForTimeout(2500);
      await page.locator(`[data-rq-view="${view}"]`).first().click({ timeout: 5000 }).catch(() => {});
      if (view === 'preflight') await page.locator('[data-pf-table]').waitFor({ timeout: 30000 }).catch(() => {});
      await page.waitForTimeout(view === 'preflight' ? 3000 : 1500);
      if (opts.click) { await page.locator(opts.click).first().click({ timeout: 5000 }).catch(() => {}); await page.waitForTimeout(1500); }
      found = await outline(page, opts.selectors || (view === 'preflight' ? ['[data-pf-table]'] : ['.ml__row', '[class^="ml__"]']), opts.marker);
    }
    const h = await page.evaluate(() => { const el = document.querySelector('.ml__foot') || document.querySelector('[data-rq-root]'); return el ? Math.ceil(el.getBoundingClientRect().bottom + window.scrollY) : Math.max(document.documentElement.scrollHeight, document.body.scrollHeight); });
    const clip = place === 'peerchat' ? undefined : { x: 0, y: 0, width: 1280, height: Math.max(500, Math.min(1500, h + 10)) };
    await page.screenshot({ path: path.join(IMG, file), type: 'jpeg', quality: 80, clip });
    await page.close();
  } catch (e) { log(`shot ${file} failed: ${String(e).slice(0, 120)}`); }
  st.shots.push({ place, file: `img/${file}`, caption, outlined: found });
}

// ===================================================================================== the scenario
log(`=== preflight: hub ${BASE}, peer ${PEER_BASE}`);
try {
  // Log in to both twins first: the wrong-credential source registered below makes the peer rate-limit failed logins from this address (HTTP 429), as it should.
  await ctxFor(BASE, PW); await ctxFor(PEER_BASE, PEER_PW);
  const repos = (await hub('GET', '/repos')).body || [];
  const ws = repos.find((r) => r.name === 'claude-web-workspace' || (r.path || '').endsWith('claude-web-workspace'));
  if (!ws) throw new Error('claude-web-workspace is not registered on the hub twin');
  const peerInfo = (await peer('GET', '/arch')).body?.fleet || {};

  // 1. The peer's Operator opts in.
  const st1 = step('you (on the peer)', 'switch on "accept fleet sends" on the peer hub, so another hub may send to agents there');
  const optIn = await peer('POST', '/arch/fleet', { acceptSends: true });
  const peerFleet = optIn.body?.fleet || (await peer('GET', '/arch')).body?.fleet || {};   // the switch answers with the arch state; its fleet block carries the opt-in
  saw(st1, "the peer hub's fleet switch (POST /api/arch/fleet, then GET)", `HTTP ${optIn.status}; the peer now reports acceptSends=${peerFleet.acceptSends}`);
  sc.facts.peerMachine = peerFleet.selfLabel || peerInfo.selfLabel || null;
  check('the peer opted in to fleet sends', optIn.status === 200 && peerFleet.acceptSends === true);

  // 2. The hub's Operator registers three sources and allows sends to each.
  const st2 = step('you (on the hub)', 'register the peer as a fleet source with its credential, allow sends to it — plus a dead address and the peer\'s address with a wrong credential, to see those fail');
  const add = async (address, label, credential) => { const r = await hub('POST', '/collector/sources', { address, label, credential }); const id = r.body?.id || null; if (id) await hub('POST', `/collector/sources/${id}/sends`, { allow: true }); saw(st2, `register ${label} (POST /api/collector/sources)`, `HTTP ${r.status}: ${id ? `id ${id}, status ${r.body?.status || '?'}` : JSON.stringify(r.body).slice(0, 200)}`); return id; };
  const peerSrc = await add(PEER_BASE, 'PEER-TWIN', PEER_PW);
  const deadSrc = await add('http://127.0.0.1:9', 'DEAD-BOX', 'anything');
  const wrongSrc = await add(PEER_BASE, 'WRONG-KEY', 'not-the-right-password');
  sc.facts.sources = { peer: peerSrc, dead: deadSrc, wrong: wrongSrc };
  check('the peer is registered as a fleet source', !!peerSrc);

  // 3. Scope: the peer's claude-web-workspace joins this hub's arch scope.
  const st3 = step('you (on the hub)', 'put the peer\'s claude-web-workspace agent into this hub\'s arch scope (Arch tab → scope), keeping the local agents');
  const archJson = HUB_DATA ? JSON.parse(fs.readFileSync(path.join(HUB_DATA, 'arch.json'), 'utf8')) : {};
  const fleetKey = `${peerSrc}/${ws.id}`;
  const scope = await hub('POST', '/arch/scope', { repoIds: archJson.ManagedRepoIds || [], fleet: [fleetKey] });
  saw(st3, 'the scope call (POST /api/arch/scope)', `HTTP ${scope.status}: fleet key ${fleetKey}`);
  check('the peer agent is in scope', scope.status === 200);

  // 4. The Preflight view.
  const st4 = step('hub', 'runs the preflight: dials every machine, walks the checks a brief would meet, gives each a verdict');
  const pf = (await hub('GET', '/arch/requests/preflight?refresh=true')).body || {};
  const rowOf = (id) => (pf.rows || []).find((r) => r.sourceId === id);
  const self = (pf.rows || []).find((r) => r.self), rPeer = rowOf(peerSrc), rDead = rowOf(deadSrc), rWrong = rowOf(wrongSrc);
  const fmt = (r) => r ? `${r.machine}: ${r.verdict}${r.why ? ' — ' + r.why : ''}\n  ${(r.checks || []).map((c) => `${c.ok === true ? '✓' : c.ok === false ? '✗' : '–'} ${c.id}${c.ms != null ? ` ${c.ms} ms` : ''}${c.detail ? ` (${c.detail})` : ''}`).join('\n  ')}` : 'no row';
  saw(st4, 'the preflight (GET /api/arch/requests/preflight)', [self, rPeer, rDead, rWrong].map(fmt).join('\n'));
  sc.facts.verdicts = Object.fromEntries((pf.rows || []).map((r) => [r.machine, r.verdict]));
  sc.facts.peerChecks = (rPeer?.checks || []).filter((c) => c.ok === true).length;
  sc.facts.peerProbeMs = (rPeer?.checks || []).reduce((a, c) => a + (c.ms || 0), 0);
  await shot(st4, 'preflight', 'Agent to agent → Preflight: one row per machine, the checks along the way a brief travels, a verdict per machine. The live peer is open on every check; the dead address fails at "answers", the wrong credential at "credential"', { selectors: [`[data-pf-row="${peerSrc}"]`, '[data-pf-table]'] });
  check('this hub itself would send (gate open, something in scope)', self?.verdict === 'open', self?.why);
  check('the live peer is open on every check, pull and push included', rPeer?.verdict === 'open' && (rPeer.checks || []).every((c) => c.ok === true), rPeer?.why);
  check('a dead address is blocked at "answers"', rDead?.verdict === 'blocked' && rDead.checks?.find((c) => c.id === 'answers')?.ok === false, rDead?.why);
  check('a wrong credential is blocked at "credential"', rWrong?.verdict === 'blocked' && rWrong.checks?.find((c) => c.id === 'credential')?.ok === false, rWrong?.why);

  // 5. The ping: one real round trip to the peer's agent, clicked in the UI.
  const st5 = step('you (on the hub)', 'click Ping on the peer\'s row: one real one-line task goes to its claude-web-workspace agent over the fleet route');
  const tPing = Date.now();
  const ctx = await ctxFor(BASE, PW); const page = await ctx.newPage();
  await page.goto(await manageUrl(hub, BASE, 'preflight'), { waitUntil: 'domcontentloaded' });
  await page.locator('[data-rq-view="preflight"]').first().click({ timeout: 10000 }).catch(() => {});
  await page.locator(`[data-pf-ping="${peerSrc}"]`).waitFor({ timeout: 40000 });
  await page.locator(`[data-pf-ping-pick="${peerSrc}"]`).selectOption(ws.id).catch(() => {});
  await page.locator(`[data-pf-ping="${peerSrc}"]`).click();
  await page.waitForTimeout(2500);
  const started = (await hub('GET', '/arch/requests/preflight?refresh=false')).body?.pings?.[0] || null;
  saw(st5, 'the ping as sent (POST /api/arch/requests/preflight/ping)', started && `${started.label}: ${started.sendStatus} — ${started.sendDetail}\nvia ${started.via}`);
  sc.facts.pingNonce = started?.nonce || null;
  await outline(page, [`[data-pf-ping-row="${started?.nonce}"]`, '[data-pf-pings]']);
  const h5 = await page.evaluate(() => { const el = document.querySelector('.ml__foot') || document.querySelector('[data-rq-root]'); return el ? Math.ceil(el.getBoundingClientRect().bottom + window.scrollY) : 1500; });
  await page.screenshot({ path: path.join(IMG, `${sc.id}-${String(++shotNo).padStart(2, '0')}-preflight.jpg`), type: 'jpeg', quality: 80, clip: { x: 0, y: 0, width: 1280, height: Math.max(500, Math.min(1500, h5 + 10)) } });
  st5.shots.push({ place: 'preflight', file: `img/${sc.id}-${String(shotNo).padStart(2, '0')}-preflight.jpg`, caption: 'The ping row appears under the table: sent over the fleet route, waiting for the reply', outlined: true });
  await page.close();
  check('the ping left over the fleet route', started && (started.sendStatus === 'sent' || started.sendStatus === 'unconfirmed') && /^fleet route/.test(started.via || ''), started && `${started.sendStatus}: ${started.sendDetail}`);

  // 6. The reply comes back.
  const st6 = step('receiving agent (on the peer)', 'gets the ping in its dock as a turn from the hub and answers the one line; the hub reads the reply through the peer\'s transcript');
  const done = started ? await waitFor('ping replied', async () => { const v = (await hub('GET', `/arch/requests/preflight/ping/${started.nonce}`)).body; return v?.replied ? v : null; }, 360000, 4000) : null;
  sc.facts.pingMs = done?.ms ?? null; sc.facts.pingVia = done?.via || started?.via || null;
  saw(st6, 'the ping\'s state (GET /api/arch/requests/preflight/ping/{nonce})', done ? `replied after ${done.ms} ms: "${done.reply}"\nvia ${done.via}` : 'no reply within the wait');
  await shot(st6, 'peerchat', 'The agent\'s chat on the peer machine: the ping arrived as a prompt from the other hub, and the one-line answer', { repoId: ws.id, marker: 'PONG' });
  await shot(st6, 'peerlog', 'Agent to agent → Message log on the peer machine: the ping is an arch task that came in from the other hub', { marker: 'preflight ping' });
  await shot(st6, 'preflight', 'Back on the hub: the ping row reads "replied", with the round-trip time and the way — the fleet route to the peer, the reply read from its transcript', { selectors: [`[data-pf-ping-row="${started?.nonce}"]`, '[data-pf-pings]'] });
  check('the reply came back through the fleet route', !!done && /^fleet route/.test(done.via || ''), done && `${(done.ms / 1000).toFixed(1)} s`);
  sc.facts.roundTripMs = done ? Date.now() - tPing : null;
} catch (e) { sc.error = String(e?.stack || e).slice(0, 600); log(`ERROR: ${String(e).slice(0, 200)}`); }
await browser.close();
sc.seconds = Math.round((Date.now() - sc.startedAt) / 1000); sc.ok = !sc.error && Object.values(sc.checks).every((c) => c.ok);
log(`=== preflight ${sc.ok ? 'OK' : 'NOT OK'} in ${sc.seconds}s`);

// ---- merge into cases.json: this case joins the others, in order, with its own participants
const file = path.join(OUT, 'cases.json');
const prev = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : { cases: {}, order: [], participants: [] };
const machine = process.env.COMPUTERNAME;
const mine = [
  { role: 'hub (scenario preflight)', machine, agent: 'HUB-TWIN — an isolated twin, its own process, port and data', repo: '—' },
  { role: 'peer hub (scenario preflight)', machine, agent: 'PEER-TWIN — a second isolated twin, registered at the hub with its own credential', repo: '—' },
  { role: 'pinged agent on the peer (scenario preflight)', machine, agent: 'claude-web-workspace (on the peer twin)', repo: 'claude-web-workspace' },
  { role: 'a dead address (scenario preflight)', machine, agent: 'DEAD-BOX — 127.0.0.1:9, nothing listens', repo: '—' },
  { role: 'a wrong credential (scenario preflight)', machine, agent: 'WRONG-KEY — the peer\'s address, the wrong password', repo: '—' },
];
const merged = { ...prev, runAt: prev.runAt || new Date().toISOString(), machine: prev.machine || machine, build: process.env.BUILD || prev.build || null,
  otherMachines: 'none as separate computers — the preflight scenario runs two harness processes on this one computer, each with its own port, data and credential',
  participants: [...(prev.participants || []).filter((p) => !mine.some((q) => q.role === p.role)), ...mine],
  order: [...(prev.order || []).filter((id) => id !== 'preflight'), 'preflight'], cases: { ...(prev.cases || {}), preflight: sc } };
fs.writeFileSync(file, JSON.stringify(merged, null, 1));
console.log(JSON.stringify({ ok: sc.ok, seconds: sc.seconds, checks: Object.fromEntries(Object.entries(sc.checks).map(([k, v]) => [k, v.ok])), error: sc.error }, null, 1));
process.exit(sc.ok ? 0 : 2);
