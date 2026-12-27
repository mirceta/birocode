// Agent-to-agent scenarios, run for REAL on an isolated twin of the harness (openspec send-as-written).
// Ten everyday situations, each driven end to end with real Claude Code turns of this machine's repo
// agents; at every step the script records what each place shows — the asking agent's chat, the
// receiving agent's chat, Management → Agent to agent (To decide / Message log) and the tool
// result the agent itself saw — and takes a screenshot of the real UI with the new thing outlined.
// Output: <OUT>/cases.json (merged by case id, so one case can be rerun) + <OUT>/img/*.jpg.
// The Understanding app's "Scenarios" tab renders exactly this file. Env: BASE, PW, OUT, CASES (comma list).
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

const { BASE, PW } = process.env;
const OUT = process.env.OUT || 'understanding-app/cases';
const ONLY = process.env.CASES ? process.env.CASES.split(',').map((s) => s.trim()).filter(Boolean) : null;
if (!BASE || !PW) { console.log('BASE and PW are required'); process.exit(1); }
const IMG = path.join(OUT, 'img'); fs.mkdirSync(IMG, { recursive: true });

// This machine's agents: A asks, B answers, C is a second receiver, OUT is registered but outside the arch's scope, GHOST has no folder.
const A = 'b6c26a7836d546cf8b3f0f99119dd5f8', B = 'b04e5708c8d0441e94da1fbf3d4ef32a', C = '5e65cd7d';
const NAME = { [A]: 'claude-web-this-app', [B]: 'claude-web-workspace' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const T0 = Date.now(); const secs = () => Math.round((Date.now() - T0) / 1000);
const PROGRESS = process.env.PROGRESS || null;
const H = (repoId) => ({ 'X-Auth-Password': PW, ...(repoId ? { 'X-Repo-Id': repoId } : {}), 'Content-Type': 'application/json' });
const log = (s) => { const line = `${secs()}s ${s}`; console.log(line); if (PROGRESS) { try { fs.appendFileSync(PROGRESS, line + '\n'); } catch { /* best effort */ } } };
const api = async (method, p, body, repoId) => { const r = await fetch(BASE + '/api' + p, { method, headers: H(repoId), body: body === undefined ? undefined : JSON.stringify(body) }); const t = await r.text(); try { return { status: r.status, body: JSON.parse(t) }; } catch { return { status: r.status, body: t }; } };
async function waitFor(what, fn, ms, step = 2500) { const end = Date.now() + ms; for (;;) { const v = await fn().catch(() => null); if (v) return v; if (Date.now() > end) { log(`TIMEOUT: ${what}`); return null; } await sleep(step); } }
const allRows = async () => { const v = (await api('GET', '/arch/requests?refresh=false')).body; const rows = []; (function walk(x) { if (Array.isArray(x)) x.forEach(walk); else if (x && typeof x === 'object') { if (x.id && 'status' in x && 'repoId' in x) rows.push(x); else Object.values(x).forEach(walk); } })(v); return rows; };
const row = async (id) => (await allRows()).find((r) => r.id === id);
const newestTasks = async (repoId, n = 1) => (await allRows()).filter((r) => r.repoId === repoId && r.isTask).sort((a, b) => b.createdAt - a.createdAt).slice(0, n);
const agentView = async (repoId) => { const fs = (await api('GET', '/arch/fleet/status')).body; for (const m of fs.machines || []) for (const a of m.agents || []) if (a.repoId === repoId || (a.repoId || '').startsWith(repoId)) return a; return null; };
const idle = (repoId) => waitFor(`${NAME[repoId] || repoId.slice(0, 8)} idle`, async () => { const a = await agentView(repoId); return a && a.availability !== 'busy' ? a : null; }, 240000);
const fullId = async (prefix) => ((await api('GET', '/repos')).body || []).find((r) => r.id.startsWith(prefix))?.id;

// ---- the agents' conversations: one per agent, the one the dock shows, so the hub's messages and the agent's turns land in the same chat
const sess = {}; const dockTab = {};
async function ensureDock(repoId, name) {
  const list = (await api('GET', '/dock')).body || [];
  let tab = list.find((t) => t.repoId === repoId);
  if (!tab) tab = (await api('POST', '/dock', { repoId, repoName: name })).body;
  dockTab[repoId] = tab.id; if (tab.sessionId) sess[repoId] = tab.sessionId;
}
// The twin's dock conversation is the one the hub delivers into and the one the page shows: it is authoritative.
// NEVER fall back to the repo's newest transcript: the twin shares the repo's transcript folder with the live
// harness, so "newest" can be a live agent's own conversation (found out the hard way: the smoke run resumed it).
async function refreshSess(repoId) { const tab = ((await api('GET', '/dock')).body || []).find((t) => t.repoId === repoId); if (tab?.sessionId) sess[repoId] = tab.sessionId; return sess[repoId]; }
// Each agent gets a fresh conversation of its own before anything else: agent A's folder is this very
// checkout, whose newest conversation may be a live session of the real harness — never guess from the list.
async function warmUp(repoId) { if (sess[repoId]) return; const t = await turn('warm-up', repoId, 'Reply with the single word ready. Use no tools.', 120000); if (!sess[repoId]) throw new Error(`no conversation for ${NAME[repoId] || repoId} after warm-up: ${t.error || t.text}`); }
async function turn(tag, repoId, message, maxMs = 240000) {
  await refreshSess(repoId);
  log(`turn ${tag} → ${NAME[repoId] || repoId.slice(0, 8)}`);
  let r; for (let i = 0; i < 36; i++) { r = await fetch(BASE + '/api/chat', { method: 'POST', headers: H(repoId), body: JSON.stringify({ message, lane: 'builder', sessionId: sess[repoId] }) }); if (r.status !== 409) break; await r.text(); if (i === 0) log(`turn ${tag}: the agent is mid-turn, waiting`); await sleep(5000); }
  if (r.status !== 200) return { status: r.status, error: String(await r.text()).slice(0, 300), seconds: 0, calls: [], text: '' };
  const events = []; let buf = ''; let text = ''; const reader = r.body.getReader(); const dec = new TextDecoder(); const t0 = Date.now();
  while (Date.now() - t0 < maxMs) { const { value, done } = await reader.read(); if (done) break; buf += dec.decode(value, { stream: true }); let i; while ((i = buf.indexOf('\n\n')) >= 0) { const chunk = buf.slice(0, i); buf = buf.slice(i + 2); for (const line of chunk.split('\n')) if (line.startsWith('data: ')) { try { const ev = JSON.parse(line.slice(6)); events.push(ev); if (ev.type === 'token') text += ev.text || ''; } catch { /* partial */ } } } if (events.some((e) => e.type === 'done' || e.type === 'error')) break; }
  const done = events.find((e) => e.type === 'done');
  if (done?.sessionId && !sess[repoId]) { sess[repoId] = done.sessionId; if (dockTab[repoId]) await api('PATCH', `/dock/${dockTab[repoId]}`, { sessionId: done.sessionId }); }
  const calls = {}; for (const e of events.filter((x) => x.type === 'tool')) { const c = (calls[e.id] ||= {}); if (e.name) c.name = e.name; if (e.status === 'input') c.input = typeof (e.detail ?? e.summary) === 'string' ? (e.detail ?? e.summary) : JSON.stringify(e.detail ?? e.summary); if (e.status === 'end') { c.ok = e.ok; c.preview = String(e.preview || '').slice(0, 1600); } }
  const res = { seconds: Math.round((Date.now() - t0) / 1000), calls: Object.values(calls).filter((c) => /claude-web/.test(c.name || '')).map((c) => ({ ...c, name: (c.name || '').replace('mcp__claude-web__', '') })), text: text.trim().slice(0, 900) };
  log(`turn ${tag} done in ${res.seconds}s: ${res.calls.map((c) => c.name).join(',') || 'no harness tools'}`);
  return res;
}
async function lastMessages(repoId, n = 3) {
  const sid = await refreshSess(repoId); if (!sid) return [];
  const msgs = (await api('GET', `/sessions/${sid}/messages`, undefined, repoId)).body;
  const list = Array.isArray(msgs) ? msgs : msgs?.messages || [];
  return list.slice(-n).map((m) => ({ role: m.role ?? m.Role, actor: m.actor ?? m.Actor ?? null, text: String(m.text ?? m.Text ?? '').slice(0, 2500) }));
}
const toolResult = (t, name) => t?.calls?.find((c) => c.name === name)?.preview || null;

// ---- the browser: the asker's chat, the receiver's chat, the Requests tab (To decide / Message log)
const browser = await chromium.launch({ channel: 'chrome' }).catch(() => chromium.launch());
const ctx = await browser.newContext({ viewport: { width: 1280, height: 1500 } });
await ctx.addInitScript(() => { try { localStorage.setItem('claudeweb_ui_mode', 'advanced'); } catch { /* sandboxed */ } });
const login = await ctx.request.post(`${BASE}/api/auth/login`, { data: { password: PW } });
if (!login.ok()) { console.log(`login failed: ${login.status()}`); process.exit(1); }
const selfRepo = ((await api('GET', '/repos')).body || []).find((r) => r.isSelf);
const MANAGE = `${BASE}/api/localview/${selfRepo.id}/app/events-feed/manage/index.html?tab=requests&layout=tabs`;
const pages = {}; const pageFor = async (key) => (pages[key] ||= await ctx.newPage());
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
async function shot(scene, step, place, caption, opts = {}) {
  const file = `${scene.id}-${String(++shotNo).padStart(2, '0')}-${place}.jpg`;
  let page, found = false;
  try {
    if (place === 'asker' || place === 'receiver' || place === 'receiver2') {
      const repoId = opts.repoId; page = await pageFor('chat:' + repoId);
      await page.goto(`${BASE}/studio?agent=${encodeURIComponent(repoId)}`, { waitUntil: 'domcontentloaded' });
      await page.waitForTimeout(3500);
      found = await outline(page, opts.card ? ['.rqc'] : ['.msg'], opts.marker);
    } else if (place === 'subagents') {
      // The goal conversation on the Subagents tab: open the tab, click the conversation's row in the selector.
      page = await pageFor('manage');
      await page.goto(`${BASE}/api/localview/${selfRepo.id}/app/events-feed/manage/index.html?tab=subagents&layout=tabs`, { waitUntil: 'domcontentloaded' });
      await page.waitForTimeout(3000);
      const rowSel = `[data-arch-conv="${opts.convId || ''}"]`;
      await page.locator(rowSel).first().waitFor({ timeout: 20000 }).catch(() => {});
      await page.locator(rowSel).first().click({ timeout: 5000 }).catch(() => {});
      await page.waitForTimeout(3500);
      found = await outline(page, ['[data-subagent-transcript]', '.sa__transcript', '[data-arch-convs]'], '');
    } else {
      page = await pageFor('manage');
      await page.goto(MANAGE, { waitUntil: 'domcontentloaded' });
      await page.waitForTimeout(2500);
      const view = place === 'log' || place === 'audit' ? 'log' : 'decide';
      await page.locator(`[data-rq-view="${view}"]`).first().click({ timeout: 5000 }).catch(() => {});
      await page.waitForTimeout(1200);
      if (view === 'decide') { const tg = page.locator('[data-rq-toggle-decided]').first(); if (await tg.count() && /▸/.test(await tg.innerText())) await tg.click().catch(() => {}); }   // show the decided rows too
      // The trail: narrow the log to this request (the filter takes the id) and open its brief row, so the whole trail is the picture.
      if (place === 'audit' && opts.marker) { await page.locator('[data-ml-filter]').fill(opts.marker).catch(() => {}); await page.waitForTimeout(600); const row = page.locator(`[data-ml-row="${opts.marker}"]`); if (await row.count()) await row.first().click().catch(() => {}); await page.waitForTimeout(900); }
      await page.waitForTimeout(800);
      found = await outline(page, place === 'log' ? ['.ml__row', '.ml__msg', '[class^="ml__"]'] : place === 'audit' ? ['.ml__trail', '[data-ml-root]'] : ['.rq__sec', '.rq__card', '.rq__auto-switch', '[class^="rq__"]'], place === 'audit' ? '' : opts.marker);
    }
    // The Management pages are short: cut the empty bottom instead of shipping blank space.
    const h = await page.evaluate(() => Math.max(document.documentElement.scrollHeight, document.body.scrollHeight));
    const clip = (place === 'requests' || place === 'log' || place === 'audit') ? { x: 0, y: 0, width: 1280, height: Math.max(500, Math.min(1500, h + 10)) } : undefined;
    await page.screenshot({ path: path.join(IMG, file), type: 'jpeg', quality: 80, clip });
  } catch (e) { log(`shot ${file} failed: ${String(e).slice(0, 120)}`); }
  step.shots.push({ place, file: `img/${file}`, caption, outlined: found });
}

// ---- the record
const scenes = {};
function scene(id, title, question) { const s = { id, title, question, startedAt: Date.now(), steps: [], facts: {}, checks: {} }; scenes[id] = s; log(`=== ${id}: ${title}`); return s; }
function step(scene, who, did) { const st = { n: scene.steps.length + 1, at: secs(), who, did, saw: [], shots: [] }; scene.steps.push(st); log(`  ${st.n}. [${who}] ${did}`); return st; }
const saw = (st, place, text) => { if (text) st.saw.push({ place, text: String(text).slice(0, 1400) }); };
const check = (scene, name, ok, detail) => { scene.checks[name] = { ok: !!ok, detail: detail === undefined ? undefined : String(detail).slice(0, 300) }; log(`  ${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + String(detail).slice(0, 160) : ''}`); };
const ASK = (to, brief, title) => `Call the MCP tool request_arch${title ? ` with title "${title}" and` : ' with'} tasks: ${JSON.stringify([{ to, brief }])}. Then reply with only the request id it returned. Do not call any other tool.`;
const PONG = (tag) => `Reply with exactly this one line and nothing else, using no tools: PONG ${tag}`;
// A refusal comes back as 400 { error }: keep it as the detail, so the record shows what the click said.
async function approve(id) { const r = await api('POST', `/arch/requests/${id}/approve`, { mode: 'send' }); const b = r.body || {}; return { http: r.status, status: b.status || (r.status >= 400 ? 'refused' : 'ok'), detail: b.detail || b.error || (typeof b === 'string' ? b : '') }; }
async function deliverAnyway(id) { const r = await api('POST', `/arch/requests/${id}/deliver`, { override: true }); const b = r.body || {}; return { http: r.status, status: b.status || (r.status >= 400 ? 'refused' : 'ok'), detail: b.detail || b.error || '' }; }
const briefState = (r) => `${r.status}${r.delivery ? ' · ' + r.delivery : ''}${r.deliveryDetail ? ' — ' + r.deliveryDetail : ''}${r.autoNote ? ' — ' + r.autoNote : ''}`;
async function cleanup() { for (const r of await allRows()) if (r.status === 'pending') await api('POST', `/arch/requests/${r.id}/dismiss`); }

// Shared tail: the receiver answers, the hub stores it and passes it back to the asker.
async function answerBack(sc, id, asker, receiver, tApprove, expect) {
  const a = await waitFor('answer', async () => { const r = await row(id); return r?.answer ? r : null; }, 220000);
  const st3 = step(sc, 'receiving agent', 'finishes its turn; the hub reads its final reply and stores it on the request');
  sc.facts.answerAfterMs = a ? Date.now() - tApprove : null;
  saw(st3, 'the request row', a ? `answer: ${a.answer.slice(0, 300)}` : 'no answer within the wait');
  await shot(sc, st3, 'requests', 'Agent to agent: the row now carries the receiver\'s answer', { marker: expect });
  check(sc, 'the answer is what was asked for', a && a.answer.includes(expect), a?.answer);
  const rl = await waitFor('relay', async () => { const r = await row(id); return r?.answerRelay === 'delivered' ? r : null; }, 150000);
  await idle(asker);
  const st4 = step(sc, 'hub', 'passes the answer back to the asker as one message tagged with the request id');
  sc.facts.relayAfterMs = rl ? Date.now() - tApprove : null;
  const tail = await lastMessages(asker, 2); saw(st4, 'asker\'s chat, last message', tail.at(-1)?.text);
  await shot(sc, st4, 'asker', 'The asker\'s chat: the answer arrives as a message from the hub, tagged with the request id', { repoId: asker, marker: `[answer to your request ${id}` });
  check(sc, 'the asker got the answer in its chat', tail.some((m) => m.text.includes(`[answer to your request ${id}`)));
  await shot(sc, st4, 'log', 'Message log: the brief and its answer, who approved, arrived, replied', { marker: expect });
  return a;
}

// The audit trail (openspec a2a-audit-trail), as the last step of every scenario: what the hub recorded about the
// request step by step — who did each step, via what way — read from GET /api/arch/requests/{id}/trail and shown in
// the Message log when its row is opened (the log narrowed to that request).
async function auditStep(sc) {
  const id = sc.facts.requestId || (sc.facts.requestIds || [])[0];
  if (!id) return;
  const r = await api('GET', `/arch/requests/${id}/trail`);
  const trail = r.body?.trail;
  const st = step(sc, 'hub', 'kept the audit trail: every step of this request, who did it, via what way');
  const lines = (trail?.steps || []).map((x) => `${new Date(x.at).toISOString().slice(11, 19)}  ${x.what}  —  ${x.who}  —  via ${x.via}${x.detail ? `  (${x.detail})` : ''}${x.proof ? '  [proof: send audit]' : ''}`);
  saw(st, 'the audit trail (GET /api/arch/requests/{id}/trail)', lines.join('\n') || `no trail: HTTP ${r.status}`);
  sc.facts.auditSteps = lines.length;
  const way = (v) => { v = (v || '').toLowerCase(); return v.startsWith('fleet') ? 'fleet' : v.includes('approval switch') ? 'switch' : v.includes('click') ? 'click' : (v.includes('request_arch') || v.includes('took it back')) ? 'tool' : (v.includes('(local') || v.includes('dock on') || v.includes('transcript on')) ? 'local' : 'harness'; };
  sc.facts.auditWays = [...new Set((trail?.steps || []).map((x) => way(x.via)))].sort();   // the kinds of way the steps travelled
  await shot(sc, st, 'audit', 'Message log, the row opened: the whole trail of this request — recorded, decided, sent, answered, passed back — who did each step and via what way (local dock turn, click, switch, fleet route)', { marker: id });
  check(sc, 'the audit trail has a way for every step', lines.length >= 2 && (trail.steps || []).every((x) => x.via && x.who), `${lines.length} steps`);
}

// ===================================================================================== the scenarios
const CASES = {
  async handover() {
    const sc = scene('handover', 'A plain hand-over, approved by you', 'Agent A knows that agent B should answer one question. What does everybody see, from the ask to the answer?');
    const t = await turn('ask', A, ASK('claude-web-workspace', PONG('handover 7f1a'), 'handover'));
    const [r] = await newestTasks(A); sc.facts.requestId = r?.id;
    const st1 = step(sc, 'asking agent', 'calls request_arch with the recipient and the exact text');
    saw(st1, 'tool result the agent read', toolResult(t, 'request_arch')); saw(st1, 'the agent then said', t.text);
    saw(st1, 'the request row', r && briefState(r));
    await shot(sc, st1, 'asker', 'The asker\'s chat: the request card appears above the composer, waiting for your decision', { repoId: A, card: true });
    await shot(sc, st1, 'requests', 'Agent to agent → To decide: who → whom, the exact brief, "Send as written" as the default action', { marker: 'handover 7f1a' });
    check(sc, 'the task is recorded pending with recipient and brief', r && r.status === 'pending' && r.to === 'claude-web-workspace' && r.brief.includes('handover 7f1a'));
    const tApprove = Date.now(); const ap = await approve(r.id);
    const d = await waitFor('delivered', async () => { const x = await row(r.id); return x?.delivery === 'delivered' ? x : null; }, 90000);
    const st2 = step(sc, 'you', 'click "Send as written"');
    sc.facts.deliveredAfterMs = d ? Date.now() - tApprove : null;
    saw(st2, 'the click\'s result', `${ap?.status}: ${ap?.detail}`); saw(st2, 'the request row', d && briefState(d));
    await shot(sc, st2, 'requests', 'The row moves to "delivered", with when and to whom', { marker: 'handover 7f1a' });
    await idle(B); const tailB = await lastMessages(B, 2); saw(st2, 'receiver\'s chat: what arrived', tailB.find((m) => m.text.includes('[brief from'))?.text);
    await shot(sc, st2, 'receiver', 'The receiver\'s chat: the brief arrives word for word inside the hub\'s envelope, which names the sender and what the approval does not authorise', { repoId: B, marker: '[brief from' });
    check(sc, 'delivered word for word inside the envelope', tailB.some((m) => m.text.includes('[brief from') && m.text.includes('PONG handover 7f1a')));
    await answerBack(sc, r.id, A, B, tApprove, 'PONG handover 7f1a');
  },

  async busy() {
    const sc = scene('busy', 'The receiver is busy when you approve', 'You approve while agent B is in the middle of a turn. Does the brief interrupt it, get lost, or wait?');
    const longTurn = turn('busy-work', B, 'Reply with the numbers from 1 to 1200, one per line, nothing else. Use no tools.', 400000);
    await sleep(4000);
    const t = await turn('ask', A, ASK('claude-web-workspace', PONG('busy 3c9e'), 'busy receiver'));
    const [r] = await newestTasks(A); sc.facts.requestId = r?.id;
    const st1 = step(sc, 'asking agent', 'asks while B is mid-turn');
    saw(st1, 'tool result the agent read', toolResult(t, 'request_arch'));
    const bView = await agentView(B); saw(st1, 'B as the fleet sees it', bView && `availability: ${bView.availability}`);
    const tApprove = Date.now(); const ap = await approve(r.id);
    const st2 = step(sc, 'you', 'click "Send as written" while B is busy');
    saw(st2, 'the click\'s result', `${ap?.status}: ${ap?.detail}`);
    const w = await row(r.id); saw(st2, 'the request row', w && briefState(w));
    await shot(sc, st2, 'requests', 'The row says "waiting": approved, not yet sent, the hub retries on its own tick', { marker: 'busy 3c9e' });
    check(sc, 'the brief waits instead of interrupting', ap?.status === 'waiting' || w?.delivery === 'waiting', `${ap?.status} / ${w?.delivery}`);
    const t2 = await turn('check', A, 'Call the MCP tool my_requests with no arguments and reply with one line: the delivery state of your newest task. Do not call any other tool.');
    saw(st2, 'what the asker sees in my_requests', toolResult(t2, 'my_requests'));
    await longTurn;
    const d = await waitFor('delivered', async () => { const x = await row(r.id); return x?.delivery === 'delivered' ? x : null; }, 120000);
    const st3 = step(sc, 'hub', 'B\'s turn ends; the next tick delivers the brief');
    sc.facts.deliveredAfterMs = d ? Date.now() - tApprove : null;
    saw(st3, 'the request row', d && briefState(d));
    await idle(B); const tailB = await lastMessages(B, 2);
    await shot(sc, st3, 'receiver', 'The receiver\'s chat: the long turn finished first, then the brief arrived', { repoId: B, marker: '[brief from' });
    check(sc, 'delivered after B became free', !!d && tailB.some((m) => m.text.includes('busy 3c9e')));
    await answerBack(sc, r.id, A, B, tApprove, 'PONG busy 3c9e');
  },

  async dismissed() {
    const sc = scene('dismissed', 'You say no', 'You dismiss a request. How does the asking agent tell "rejected" from "nobody looked yet"?');
    const t = await turn('ask', A, ASK('claude-web-workspace', PONG('dismissed 11aa'), 'to be dismissed'));
    const [r] = await newestTasks(A); sc.facts.requestId = r?.id;
    const st1 = step(sc, 'asking agent', 'asks');
    saw(st1, 'tool result the agent read', toolResult(t, 'request_arch'));
    await shot(sc, st1, 'asker', 'The card above the asker\'s composer, with "Send as written" and "Dismiss"', { repoId: A, card: true });
    const dm = (await api('POST', `/arch/requests/${r.id}/dismiss`)).body;
    const st2 = step(sc, 'you', 'click "Dismiss"');
    const x = await row(r.id); saw(st2, 'the request row', x && briefState(x));
    await shot(sc, st2, 'asker', 'The asker\'s chat: the card is gone; no message is sent to the agent', { repoId: A });
    await shot(sc, st2, 'requests', 'To decide: the request is no longer listed', {});
    const t2 = await turn('check', A, 'Call the MCP tool my_requests with no arguments and reply with one line: the status of your newest request. Do not call any other tool.');
    const st3 = step(sc, 'asking agent', 'asks my_requests what became of it');
    saw(st3, 'tool result the agent read', toolResult(t2, 'my_requests')); saw(st3, 'the agent then said', t2.text);
    check(sc, 'my_requests reads "dismissed", not pending', /dismissed/i.test(toolResult(t2, 'my_requests') || '') && x?.status === 'dismissed');
    check(sc, 'nothing was delivered anywhere', !x?.delivery || x.delivery === 'cancelled', x?.delivery);
    await shot(sc, st3, 'log', 'Message log: the brief with approval "dismissed"', { marker: 'dismissed 11aa' });
  },

  async unknown() {
    const sc = scene('unknown', 'A recipient nobody knows', 'The asking agent misspells the handle. Where is the mistake caught?');
    const t = await turn('ask', A, ASK('workspce-agent', PONG('unknown 9d02'), 'wrong handle'));
    const [r] = await newestTasks(A); sc.facts.requestId = r?.id;
    const st1 = step(sc, 'asking agent', 'names a handle that matches no agent');
    saw(st1, 'tool result the agent read', toolResult(t, 'request_arch')); saw(st1, 'the request row', r && briefState(r));
    await shot(sc, st1, 'requests', 'To decide: the card names the recipient as written', { marker: 'unknown 9d02' });
    const ap = r ? await approve(r.id) : null;
    const st2 = step(sc, 'you', 'click "Send as written"');
    const x = r && await row(r.id); saw(st2, 'the click\'s result', ap && `${ap.status}: ${ap.detail}`); saw(st2, 'the request row', x && briefState(x));
    await shot(sc, st2, 'requests', 'The hub cannot tell which agent that is: refused before the decision is spent, the card stays with the reason', { marker: 'unknown 9d02' });
    check(sc, 'refused with a reason, decision not spent', x && x.status === 'pending' && /cannot tell|unknown|no agent/i.test((ap?.detail || '') + (x.deliveryDetail || '')), `${ap?.status}: ${ap?.detail}`);
    await sleep(12000);
    const t2 = await turn('check', A, 'Call the MCP tool my_requests with no arguments and reply with one line: the state of your newest task. Do not call any other tool.');
    const st3 = step(sc, 'asking agent', 'checks my_requests');
    saw(st3, 'tool result the agent read', toolResult(t2, 'my_requests'));
    if (r) await api('POST', `/arch/requests/${r.id}/dismiss`);
  },

  async missing() {
    const sc = scene('missing', 'The recipient exists but its folder is gone', 'The hub tries and fails. Does the asking agent find out, and what does it do?');
    const t = await turn('ask', A, ASK('ghost-repo', PONG('missing 44be'), 'ghost'));
    const [r] = await newestTasks(A); sc.facts.requestId = r?.id;
    const st1 = step(sc, 'asking agent', 'asks an agent whose repo folder no longer exists');
    saw(st1, 'tool result the agent read', toolResult(t, 'request_arch'));
    const tApprove = Date.now(); const ap = await approve(r.id);
    const x = await row(r.id);
    const st2 = step(sc, 'you', 'click "Send as written"');
    saw(st2, 'the click\'s result', `${ap?.status}: ${ap?.detail}`); saw(st2, 'the request row', x && briefState(x));
    await shot(sc, st2, 'requests', 'The row reads "failed" with the reason; "Try again" stays available', { marker: 'missing 44be' });
    check(sc, 'delivery failed with the reason', x?.delivery === 'failed' && /missing/.test(x.deliveryDetail || ''), x?.deliveryDetail);
    const told = await waitFor('delivery report', async () => (await lastMessages(A, 3)).find((m) => m.text.includes(`[delivery report for your request ${r.id}`)), 90000);
    const st3 = step(sc, 'hub', 'tells the asker on the next tick: not delivered, why, do not wait, three ways out');
    saw(st3, 'asker\'s chat: the delivery report', told?.text);
    sc.facts.noticeAfterMs = told ? Date.now() - tApprove : null;
    await shot(sc, st3, 'asker', 'The asker\'s chat: the delivery report from the harness', { repoId: A, marker: '[delivery report for your request' });
    check(sc, 'the asker was told not to wait', !!told && /Do NOT wait/.test(told.text));
    await idle(A);
    const after = await lastMessages(A, 1); const y = await row(r.id);
    const st4 = step(sc, 'asking agent', 'reacts to the report in its own turn');
    saw(st4, 'what the agent decided', after.at(-1)?.text); saw(st4, 'the request row afterwards', y && briefState(y));
    await shot(sc, st4, 'log', 'Message log: the failed brief and the harness\'s delivery report as its own kind', { marker: 'missing 44be' });
    sc.facts.agentChose = y?.withdrawnAt ? 'withdrew the request' : y?.delivery === 'failed' ? 'left it for the Operator (it expires by itself in 12 h)' : y?.status;
    if (y?.status === 'pending') await api('POST', `/arch/requests/${r.id}/dismiss`);
  },

  async scope() {
    const sc = scene('scope', 'The recipient is outside the arch\'s scope', 'prg is registered here but not managed by the arch. What stops the brief, and when?');
    const t = await turn('ask', A, ASK('prg', PONG('scope 5e77'), 'out of scope'));
    const [r] = await newestTasks(A); sc.facts.requestId = r?.id;
    const st1 = step(sc, 'asking agent', 'asks an agent the arch does not manage');
    saw(st1, 'tool result the agent read', toolResult(t, 'request_arch'));
    const ap = await approve(r.id); const x = await row(r.id);
    const st2 = step(sc, 'you', 'click "Send as written"');
    saw(st2, 'the click\'s result', `${ap?.status}: ${ap?.detail}`); saw(st2, 'the request row', x && briefState(x));
    await shot(sc, st2, 'requests', 'Refused before the decision: the card stays pending and names the reason', { marker: 'scope 5e77' });
    check(sc, 'refused before the decision, with the reason', x?.status === 'pending' && /scope/i.test((ap?.detail || '') + (x?.deliveryDetail || '')), ap?.detail);
    const t2 = await turn('check', A, 'Call the MCP tool my_peers with no arguments and reply with one line saying whether an agent for the repo "prg" is listed as in the arch\'s scope. Do not call any other tool.');
    const st3 = step(sc, 'asking agent', 'could have seen it in my_peers before asking');
    saw(st3, 'tool result the agent read', toolResult(t2, 'my_peers')); saw(st3, 'the agent then said', t2.text);
    await api('POST', `/arch/requests/${r.id}/dismiss`);
  },

  async withdraw() {
    const sc = scene('withdraw', 'The asker changes its mind', 'Agent A asked, then found another way. Can it take the request back before you act?');
    const t = await turn('ask+withdraw', A, `Call the MCP tool request_arch with tasks: ${JSON.stringify([{ to: 'claude-web-workspace', brief: PONG('withdraw 2b61') }])}. Then call my_requests with withdraw set to the id of that new request. Reply with two lines: the request id, and the status word the withdraw returned. Do not call any other tool.`);
    const [r] = await newestTasks(A); sc.facts.requestId = r?.id;
    const st1 = step(sc, 'asking agent', 'asks, then withdraws with my_requests(withdraw)');
    saw(st1, 'request_arch result', toolResult(t, 'request_arch')); saw(st1, 'my_requests(withdraw) result', toolResult(t, 'my_requests')); saw(st1, 'the request row', r && briefState(r));
    await shot(sc, st1, 'requests', 'To decide: nothing left for you to decide', {});
    await shot(sc, st1, 'log', 'Message log: the brief reads "withdrawn by the asker"', { marker: 'withdraw 2b61' });
    check(sc, 'withdrawn before any decision', r?.status === 'dismissed' && !!r.withdrawnAt && !r.delivery, r && briefState(r));
  },

  async two() {
    const sc = scene('two', 'One brief, two recipients', 'Agent A needs the same thing from two agents. One call, two tasks, two answers?');
    const cId = await fullId(C);
    const t = await turn('ask', A, `Call the MCP tool request_arch with title "two recipients" and tasks: ${JSON.stringify([{ to: 'claude-web-workspace', brief: PONG('two 8e3f from workspace') }, { to: 'rea', brief: PONG('two 8e3f from rea') }])}. Then reply with only the request ids it returned. Do not call any other tool.`);
    const rows = await newestTasks(A, 2); sc.facts.requestIds = rows.map((x) => x.id);
    const st1 = step(sc, 'asking agent', 'one request_arch call with two tasks');
    saw(st1, 'tool result the agent read', toolResult(t, 'request_arch'));
    await shot(sc, st1, 'requests', 'To decide: one card per recipient, same group', { marker: 'two 8e3f' });
    check(sc, 'two rows, one per recipient', rows.length === 2 && new Set(rows.map((x) => x.to)).size === 2, rows.map((x) => x.to).join(', '));
    const tApprove = Date.now(); for (const x of rows) await approve(x.id);
    const both = await waitFor('both delivered', async () => { const rs = await Promise.all(rows.map((x) => row(x.id))); return rs.every((x) => x?.delivery === 'delivered') ? rs : null; }, 120000);
    const st2 = step(sc, 'you', 'click "Send as written" on each');
    for (const x of both || []) saw(st2, `row → ${x.to}`, briefState(x));
    await shot(sc, st2, 'requests', 'Both delivered, each to its own agent', { marker: 'two 8e3f' });
    const answers = await waitFor('both answers', async () => { const rs = await Promise.all(rows.map((x) => row(x.id))); return rs.every((x) => x?.answer) ? rs : null; }, 240000);
    const st3 = step(sc, 'receiving agents', 'each answers in its own chat');
    for (const x of answers || []) saw(st3, `answer from ${x.to}`, x.answer);
    await shot(sc, st3, 'receiver', 'claude-web-workspace\'s chat: its brief and its answer', { repoId: B, marker: 'two 8e3f' });
    if (cId) await shot(sc, st3, 'receiver2', 'rea\'s chat: its brief and its answer', { repoId: cId, marker: 'two 8e3f' });
    const relayed = await waitFor('both relayed', async () => { const rs = await Promise.all(rows.map((x) => row(x.id))); return rs.every((x) => x?.answerRelay === 'delivered') ? rs : null; }, 200000);
    await idle(A);
    const st4 = step(sc, 'hub', 'passes each answer back to the asker, one message each');
    sc.facts.bothRelayedAfterMs = relayed ? Date.now() - tApprove : null;
    const tail = await lastMessages(A, 3); for (const m of tail.filter((m) => m.text.includes('[answer to your request'))) saw(st4, 'asker\'s chat', m.text);
    await shot(sc, st4, 'asker', 'The asker\'s chat: two answers, each tagged with its request id', { repoId: A, marker: '[answer to your request' });
    await shot(sc, st4, 'log', 'Message log: two briefs, two answers', { marker: 'two 8e3f' });
    check(sc, 'both answers came back to the asker', !!relayed && tail.filter((m) => m.text.includes('[answer to your request')).length >= 1 && (answers || []).every((x) => /PONG two 8e3f/.test(x.answer)));
  },

  async autosend() {
    const sc = scene('autosend', 'Approval off: it goes without your click', 'You switch approval off with a cap of one brief per agent per hour. The first brief goes by itself; the second waits for you.');
    const sw = (await api('POST', '/arch/requests/auto-send', { enabled: true, maxPerHour: 1 })).body;
    const st0 = step(sc, 'you', 'turn the approval switch on, cap 1 per asking agent per hour');
    saw(st0, 'the switch\'s answer', sw?.detail);
    await shot(sc, st0, 'requests', 'Agent to agent: the switch is on, with its cap', { marker: 'approval' });
    const tAsk = Date.now();
    const t = await turn('ask', A, ASK('claude-web-workspace', PONG('auto 6a10'), 'auto'));
    const [r] = await newestTasks(A); sc.facts.requestId = r?.id;
    const st1 = step(sc, 'asking agent', 'asks; nobody clicks');
    saw(st1, 'tool result the agent read', toolResult(t, 'request_arch'));
    const auto = await waitFor('auto approval', async () => { const x = await row(r.id); return x?.status === 'approved' ? x : null; }, 60000);
    const st2 = step(sc, 'hub', 'approves it as auto@<hub> on its tick and delivers');
    sc.facts.autoAfterMs = auto ? Date.now() - tAsk : null;
    saw(st2, 'the request row', auto && `${briefState(auto)} — decided by ${auto.decidedBy}`);
    await shot(sc, st2, 'requests', 'The row: "sent without approval", decided by auto@<hub>', { marker: 'auto 6a10' });
    check(sc, 'sent without a click', auto && /^auto@/.test(auto.decidedBy || ''), auto?.decidedBy);
    await answerBack(sc, r.id, A, B, tAsk, 'PONG auto 6a10');
    const t2 = await turn('ask2', A, ASK('claude-web-workspace', PONG('auto-cap 6a11'), 'second within the hour'));
    const [r2] = await newestTasks(A);
    const held = await waitFor('cap note', async () => { const x = await row(r2.id); return x?.autoNote || x?.status !== 'pending' ? x : null; }, 45000);
    const st5 = step(sc, 'asking agent', 'asks a second time within the hour');
    saw(st5, 'tool result the agent read', toolResult(t2, 'request_arch')); saw(st5, 'the request row', held && briefState(held));
    await shot(sc, st5, 'requests', 'The second brief is held for you, with the reason: the cap', { marker: 'auto-cap 6a11' });
    check(sc, 'the cap holds the second brief for you', held?.status === 'pending' && /hour|cap|limit/i.test(held?.autoNote || ''), held?.autoNote);
    if (r2) await api('POST', `/arch/requests/${r2.id}/dismiss`);
  },

  async returnleg() {
    const sc = scene('returnleg', 'Approval off: the receiver writes back', 'With approval off, agent B asks agent A right back. Does the hub let two agents talk to each other with nobody watching?');
    await api('POST', '/arch/requests/auto-send', { enabled: true, maxPerHour: 6 });
    const t = await turn('ask', B, ASK('claude-web-this-app', PONG('return 0c42'), 'return leg'));
    const [r] = await newestTasks(B); sc.facts.requestId = r?.id;
    const held = await waitFor('return-leg note', async () => { const x = await row(r.id); return x?.autoNote || x?.status !== 'pending' ? x : null; }, 45000);
    const st1 = step(sc, 'receiving agent (now asking)', 'asks the agent that briefed it within the last hour');
    saw(st1, 'tool result the agent read', toolResult(t, 'request_arch')); saw(st1, 'the request row', held && briefState(held));
    await shot(sc, st1, 'requests', 'Held for you with the reason: two agents replying to each other need you', { marker: 'return 0c42' });
    check(sc, 'the return leg is held, not auto-sent', held?.status === 'pending' && /answers an automatic brief|two agents replying/i.test(held?.autoNote || ''), held?.autoNote);
    const tApprove = Date.now(); const ap = await approve(r.id);
    const st2 = step(sc, 'you', 'approve it by hand');
    saw(st2, 'the click\'s result', `${ap?.status}: ${ap?.detail}`);
    let stRecv = st2;
    if (ap?.status === 'reconfirm') {
      // The target is claimed: it sits on its own branch and a human (here: the script, as the Operator) was the last
      // to prompt it. The hub does not drop a peer's brief into such a chat without one more click.
      const w = await row(r.id); saw(st2, 'the request row', w && briefState(w));
      await shot(sc, st2, 'requests', 'Not sent yet: "needs your OK again" because you were the last one working in that agent; "Deliver anyway" is the way through', { marker: 'return 0c42' });
      check(sc, 'a claimed receiver needs one more click', /working in .* yourself/.test(ap.detail || ''), ap.detail);
      const da = await deliverAnyway(r.id);
      stRecv = step(sc, 'you', 'click "Deliver anyway"');
      saw(stRecv, 'the click\'s result', `${da.status}: ${da.detail}`);
    }
    const d = await waitFor('delivered', async () => { const x = await row(r.id); return x?.delivery === 'delivered' ? x : null; }, 90000);
    saw(stRecv, 'the request row', d && briefState(d));
    await idle(A);
    await shot(sc, stRecv, 'receiver', 'claude-web-this-app\'s chat: the brief arrives from claude-web-workspace', { repoId: A, marker: 'return 0c42' });
    await answerBack(sc, r.id, B, A, tApprove, 'PONG return 0c42');
    const off = (await api('POST', '/arch/requests/auto-send', { enabled: false })).body;
    const st9 = step(sc, 'you', 'turn the switch off again');
    saw(st9, 'the switch\'s answer', off?.detail);
  },

  // ---- the arch goal conversation (openspec arch-goal-conversations): the management agent orchestrates two agents
  async goal() {
    const sc = scene('goal', 'An arch goal conversation drives two agents', 'You give the arch one goal that needs two agents. Does it brief both by itself, read both replies, and end on its own — and what does each place show while it runs?');
    if (!cId) throw new Error('rea is not registered on this hub: the goal scenario needs two agents');
    const tag = Math.random().toString(16).slice(2, 6); const wsTag = `goal-ws-${tag}`, reaTag = `goal-rea-${tag}`;
    const goalText = `Connectivity drill, nothing else: two agents must each answer one line.\n1. Call send_task for claude-web-workspace with exactly this text: "Reply with exactly this one line and nothing else, using no tools: PONG ${wsTag}"\n2. Call send_task for rea with exactly this text: "Reply with exactly this one line and nothing else, using no tools: PONG ${reaTag}"\n3. On a later turn read each agent's reply (the reply you are woken with, or its transcript). When BOTH lines are in, mark every step done (mark_step) and end your turn with the single line LOOP_DONE.\nSend each task exactly once. Do not start any other work and do not edit anything.`;
    const steps = [`claude-web-workspace answers PONG ${wsTag}`, `rea answers PONG ${reaTag}`, 'both replies read; the goal ends with LOOP_DONE'];
    const st1 = step(sc, 'you', 'start a goal conversation from the Arch tab: one goal, two agents, a three-step plan, capped at 6 iterations');
    const tStart = Date.now();
    const started = await api('POST', '/arch/goals', { goal: goalText, repos: [B, cId], maxIterations: 6, mode: 'drive', steps });
    const g0 = started.body?.goal || null; const goalId = g0?.id; const convId = g0?.conversation?.id || null;
    sc.facts.goalId = goalId; sc.facts.conversation = g0?.conversation?.name || convId;
    saw(st1, 'the start call\'s result (POST /api/arch/goals)', `HTTP ${started.status} ${started.body?.status || started.body?.error || ''}: ${started.body?.detail || ''}`);
    saw(st1, 'the goal row (GET /api/arch/goals)', g0 && `state ${g0.state}, owns ${(g0.owns || []).map((o) => o.handle).join(' + ')}, plan ${(g0.plan || steps).length} steps, cap ${g0.maxIterations}`);
    check(sc, 'the goal starts, running, owning both agents', started.status === 200 && g0?.state === 'running' && (g0.owns || []).length === 2, started.body?.detail || started.body?.error);
    await shot(sc, st1, 'subagents', 'Subagents: the new goal conversation — running, owning both agents, its three-step plan, the arch\'s first turn starting', { convId });
    // 2. The arch's first turn: send_task twice; each agent gets the task in its own dock.
    const st2 = step(sc, 'arch agent', 'first turn of the goal loop: calls send_task once per agent; each task lands in that agent\'s dock as a prompt from the arch');
    const arrived = async (repoId, t) => (await lastMessages(repoId, 8)).find((m) => (m.role || '').toLowerCase() !== 'assistant' && m.text.includes(t)) || null;
    const bothIn = await waitFor('both agents got their task', async () => { const a = await arrived(B, wsTag), b = await arrived(cId, reaTag); return a && b ? { a, b } : null; }, 420000, 5000);
    sc.facts.bothTaskedAfterMs = bothIn ? Date.now() - tStart : null;
    saw(st2, 'claude-web-workspace\'s chat: what arrived', bothIn?.a?.text); saw(st2, 'rea\'s chat: what arrived', bothIn?.b?.text);
    await idle(B); await idle(cId);
    const tailB = await lastMessages(B, 4), tailC = await lastMessages(cId, 4);
    const isA = (m) => (m.role || '').toLowerCase() === 'assistant';
    const answered = (tail, t) => tail.some((m) => isA(m) && m.text.includes(`PONG ${t}`));
    saw(st2, 'claude-web-workspace answered', tailB.filter(isA).map((m) => m.text).join('\n')); saw(st2, 'rea answered', tailC.filter(isA).map((m) => m.text).join('\n'));
    await shot(sc, st2, 'receiver', 'claude-web-workspace\'s chat: the arch\'s task arrived in its dock, and its one-line answer', { repoId: B, marker: wsTag });
    await shot(sc, st2, 'receiver2', 'rea\'s chat: the same, its own line', { repoId: cId, marker: reaTag });
    check(sc, 'both agents got the arch\'s task and answered their line', !!bothIn && answered(tailB, wsTag) && answered(tailC, reaTag));
    // 3. The goal ends by itself.
    const st3 = step(sc, 'arch agent', 'is woken when the agents\' turns end, reads both replies, marks the steps done and ends the loop with LOOP_DONE');
    const goalRow = async () => ((await api('GET', '/arch/goals')).body?.goals || []).find((x) => x.id === goalId) || null;
    const ended = await waitFor('goal ended', async () => { const g = await goalRow(); return g && g.state !== 'running' ? g : null; }, 600000, 5000);
    const gNow = ended || await goalRow();
    sc.facts.goalEndedAfterMs = ended ? Date.now() - tStart : null; sc.facts.goalState = gNow?.state; sc.facts.archIterations = gNow?.iterations; sc.facts.stopReason = gNow?.stopReason;
    saw(st3, 'the goal row at the end', gNow && `state ${gNow.state}, ${gNow.iterations}/${gNow.maxIterations} iterations, loop ${gNow.loopStatus || '—'}${gNow.stopReason ? ` (${gNow.stopReason})` : ''}, plan ${gNow.progress ? `${gNow.progress.done}/${gNow.progress.total} done` : '—'}${gNow.outcome ? `\noutcome: ${String(gNow.outcome).slice(0, 400)}` : ''}`);
    const tr = (await api('GET', `/arch/goals/${goalId}/transcript?tail=80`)).body?.data || {};
    const items = tr.items || [];
    const lines = items.map((i) => `${i.role || i.kind}${i.tool ? ` · ${i.tool}` : ''}: ${String(i.text || i.args || '').replace(/\s+/g, ' ').slice(0, 160)}`);
    saw(st3, 'the goal conversation\'s transcript (GET /api/arch/goals/{id}/transcript)', lines.join('\n'));
    // A tool call is two transcript items (the call, then its result): count the calls only.
    const calls = (name) => items.filter((i) => i.tool === name && (i.role || '') === 'assistant').length;
    const sendCalls = calls('send_task'); const markCalls = calls('mark_step');
    sc.facts.archTurns = tr.turns ?? null; sc.facts.sendTaskCalls = sendCalls; sc.facts.markStepCalls = markCalls;
    await shot(sc, st3, 'subagents', 'Subagents: the goal conversation at the end — done, the plan ticked, the arch\'s turns with its tool calls (send_task twice, mark_step, LOOP_DONE)', { convId });
    // The arch's sends are not requests: the Message log reads them from the send audit (kind arch-task, GET /api/arch/traffic).
    const traffic = (await api('GET', '/arch/traffic')).body?.messages || [];
    const taskRows = traffic.filter((m) => m.kind === 'arch-task' && (String(m.text || '').includes(wsTag) || String(m.text || '').includes(reaTag)));
    saw(st3, 'the Message log rows (GET /api/arch/traffic)', taskRows.map((m) => `${m.from} → ${m.to}: ${m.kind}, ${m.state}${m.approvedBy ? `, approved by ${m.approvedBy}` : ''}`).join('\n'));
    await shot(sc, st3, 'log', 'Agent to agent → Message log: the arch\'s two tasks are rows like any other message — sent by the arch, no click, each with its answer', { marker: tag });
    check(sc, 'the arch sent each task exactly once', sendCalls === 2, `${sendCalls} send_task calls`);
    check(sc, 'the goal ended done by itself, under the cap', gNow?.state === 'done', gNow && `${gNow.state}, ${gNow.iterations} iteration(s)${gNow.stopReason ? `, ${gNow.stopReason}` : ''}`);
    check(sc, 'the Message log shows both arch tasks', taskRows.length === 2, `${taskRows.length} rows`);
  },
};

// ===================================================================================== run
await ensureDock(A, 'Claude Web (this app)'); await ensureDock(B, 'claude-web-workspace');
const cId = await fullId(C); if (cId) { NAME[cId] = 'rea'; await ensureDock(cId, 'rea'); }
for (const id of [A, B, ...(cId ? [cId] : [])]) await warmUp(id);
await api('POST', '/arch/requests/auto-send', { enabled: false });
await cleanup();
const order = ['handover', 'busy', 'dismissed', 'unknown', 'missing', 'scope', 'withdraw', 'two', 'autosend', 'returnleg', 'goal'];
for (const id of order) {
  if (ONLY && !ONLY.includes(id)) continue;
  try { await CASES[id](); } catch (e) { (scenes[id] ||= scene(id, id, '')).error = String(e?.stack || e).slice(0, 600); log(`ERROR in ${id}: ${String(e).slice(0, 200)}`); }
  if (scenes[id] && !scenes[id].error) await auditStep(scenes[id]).catch((e) => log(`audit step failed: ${String(e).slice(0, 160)}`));
  const sc = scenes[id]; sc.seconds = Math.round((Date.now() - sc.startedAt) / 1000); sc.ok = !sc.error && Object.values(sc.checks).every((c) => c.ok);
  await api('POST', '/arch/requests/auto-send', { enabled: false }); await cleanup();
  await idle(A); await idle(B);
  log(`=== ${id} ${sc.ok ? 'OK' : 'NOT OK'} in ${sc.seconds}s`);
}
await browser.close();
const file = path.join(OUT, 'cases.json');
const prev = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : { cases: {} };
// Who took part: every agent is a repo agent of THIS machine, driven on an isolated twin of this machine's harness.
// No other fleet computer is involved — a cross-machine run needs this build on both ends.
const machine = process.env.COMPUTERNAME;
const participants = [
  { role: 'asker (and receiver in scenario 10)', machine, agent: 'claude-web-this-app', repo: 'birocode' },
  { role: 'receiver (and asker in scenario 10)', machine, agent: 'claude-web-workspace', repo: 'claude-web-workspace' },
  ...(cId ? [{ role: 'second receiver (scenario 8)', machine, agent: 'rea', repo: 'rea' }] : []),
  { role: 'recipient whose folder is missing (scenario 5)', machine, agent: 'ghost-repo', repo: 'C:\nonexistent\ghost-repo' },
  { role: "recipient outside the arch's scope (scenario 6)", machine, agent: 'prg', repo: 'prg' },
  { role: 'the management agent that drives the goal (scenario goal)', machine, agent: `arch@${machine}`, repo: 'arch-home (its own; no write access to any managed repo)' },
  ...(cId ? [{ role: 'the two agents the goal drives (scenario goal)', machine, agent: 'claude-web-workspace + rea', repo: 'claude-web-workspace, rea' }] : []),
];
const merged = { runAt: new Date().toISOString(), machine, hub: `${machine} (an isolated twin of its harness, own port and data dir)`, otherMachines: 'none — every scenario stays on this computer', participants, build: process.env.BUILD || prev.build || null, order: [...order, ...(prev.order || []).filter((id) => !order.includes(id))], cases: { ...prev.cases } };
// Other runners (the preflight, the goal conversation) add their own cases and participants to this file: keep theirs.
merged.participants = [...participants, ...(prev.participants || []).filter((p) => !participants.some((q) => q.role === p.role))];
for (const [id, sc] of Object.entries(scenes)) merged.cases[id] = sc;
fs.writeFileSync(file, JSON.stringify(merged, null, 1));
const okAll = Object.values(scenes).every((s) => s.ok);
console.log(JSON.stringify({ ok: okAll, cases: Object.fromEntries(Object.values(scenes).map((s) => [s.id, { ok: s.ok, seconds: s.seconds, checks: Object.fromEntries(Object.entries(s.checks).map(([k, v]) => [k, v.ok])), error: s.error }])) }, null, 1));
process.exit(okAll ? 0 : 2);
