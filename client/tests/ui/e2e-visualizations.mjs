// REAL end-to-end for openspec visualizations-tab (fleet task 91029ef0) against a BUILT, isolated
// harness instance seeded with copies of this hub's registry, arch scope and board
// (.claudeweb-preview/viz-e2e.ps1 boots it and runs this). On the Management dashboard:
//   1. the arch is ASKED (a real turn) to create a visualization with write_visualization — one
//      live handle, one dead handle, one card chip; falls back to the REST API only if the turn
//      does not land, and says so;
//   2. the Visualizations tab lists it next to the seeded demo (screenshot: tab list);
//   3. the demo renders its lanes with the hub's handles DEAD on this fleet (screenshots: demo,
//      dead-handle state) — the honest state for handles this fleet does not list;
//   4. the E2E page's live button resolves (dot, name, machine, branch) and a DOUBLE-CLICK opens
//      the agent's harness tab at its dock deep link (screenshot: the opened tab);
//   5. inline fetch() to the API from inside the page is blocked (CSP + opaque origin);
//   5b. a Cytoscape graph page: the vendored library is inlined, nodes take live agent state via
//       vizEmbed (live = green, unknown = dashed red), a node's dbltap opens the agent;
//   6. the card chip opens the Kanban tab with the card expanded;
//   7. a reload still lists and renders the visualization (persistence); rename + delete work.
// Env: BASE, PW. Prints one JSON summary; exit 0 only when the must-pass checks hold.
import path from 'node:path';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const BASE = process.env.BASE; const PW = process.env.PW;
if (!BASE || !PW) { console.log(JSON.stringify({ error: 'BASE and PW are required' })); process.exit(1); }
const OUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'docs', 'screenshots');
mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);

const browser = await chromium.launch({ channel: 'chrome' }).catch(() => chromium.launch());
const errs = [];
const ctx = await browser.newContext({ viewport: { width: 1500, height: 950 }, deviceScaleFactor: 2 });
// try/catch: the init script also runs inside the sandboxed visualization iframe, where localStorage throws (as it should).
await ctx.addInitScript(() => { try { localStorage.setItem('claudeweb_ui_mode', 'advanced'); localStorage.setItem('manageapp.layout', 'tabs'); localStorage.setItem('manageapp.hidden', '[]'); localStorage.removeItem('manageapp.visualizations.picked'); } catch { /* sandboxed frame */ } });
const login = await ctx.request.post(`${BASE}/api/auth/login`, { data: { password: PW } });
if (!login.ok()) { console.log(JSON.stringify({ error: `login failed: ${login.status()}` })); process.exit(1); }
const api = async (method, p, data) => {
  const r = await ctx.request.fetch(`${BASE}/api${p}`, { method, data, headers: { 'X-Auth-Password': PW } });
  const text = await r.text();
  try { return { status: r.status(), body: JSON.parse(text) }; } catch { return { status: r.status(), body: text }; }
};
const assistantCount = async () => ((await api('GET', '/arch/messages?conv=@arch')).body?.messages || []).filter((x) => x.role === 'assistant' && x.text).length;
async function waitForReply(afterCount, maxMs = 300_000) {
  const t0 = Date.now();
  for (;;) {
    const m = (await api('GET', '/arch/messages?conv=@arch')).body?.messages || [];
    const assistants = m.filter((x) => x.role === 'assistant' && x.text);
    const running = (await api('GET', '/arch')).body?.session?.run?.status === 'running';
    if (assistants.length > afterCount && !running) return assistants[assistants.length - 1].text;
    if (Date.now() - t0 > maxMs) return null;
    await sleep(4000);
  }
}

const result = { shots: [], checks: {} };
const shot = async (target, file) => { await target.screenshot({ path: path.join(OUT, file) }); result.shots.push(file); };
try {
  const repos = (await api('GET', '/repos')).body;
  const self = (Array.isArray(repos) ? repos : repos.repos || []).find((r) => r.isSelf);
  const fleet = (await api('GET', '/arch/fleet/status')).body;
  const me = (fleet.machines || []).find((m) => m.self);
  const live = (me?.agents || []).find((a) => a.name === 'web-flow-autodev') || (me?.agents || []).find((a) => a.repoId !== self?.id) || me?.agents?.[0];
  if (!live) throw new Error('no fleet agent on this machine to embed');
  const board = (await api('GET', '/taskgraph')).body;
  const card = (board.nodes || []).find((n) => n.id.startsWith('f743bdac')) || (board.nodes || [])[0];
  const cardRef = card ? card.id.slice(0, 8) : 'deadbeef';
  result.live = { handle: live.handle, repoId: live.repoId, branch: live.branch, availability: live.availability };
  result.card = card ? { ref: cardRef, title: card.title, status: card.status } : null;

  // ---- 1. the arch creates it with write_visualization (a real turn) ----
  const stamp = new Date().toISOString().slice(11, 19).replace(/:/g, '');
  const title = `E2E live buttons ${stamp}`;
  const content = `<h2>E2E — live, dead, card</h2>\n<p>Live: <repo-agent handle="${live.handle}"></repo-agent></p>\n<p>Dead: <repo-agent handle="nowhere/ghost"></repo-agent></p>\n<p>Card: <board-card card="${cardRef}"></board-card></p>`;
  const before = await assistantCount();
  const ask = `Call write_visualization ONCE to create a visualization titled exactly "${title}" whose content is EXACTLY the following HTML, byte for byte, nothing added or removed:\n\n${content}\n\nDo not change the handles even if list_agents disagrees — the dead one is intentional. Then reply with just the id the tool returned.`;
  const sent = await api('POST', '/arch/send', { text: ask });
  result.archSend = { status: sent.status, body: typeof sent.body === 'object' ? { ok: sent.body.ok, status: sent.body.status, detail: sent.body.detail } : sent.body };
  log('asked the arch; waiting for the turn…');
  const reply = sent.status < 300 ? await waitForReply(before) : null;
  result.archReply = reply ? reply.slice(0, 300) : null;
  let list = (await api('GET', '/visualizations')).body.items || [];
  let mine = list.find((i) => i.title === title);
  result.checks.createdByArchTool = !!mine;
  if (!mine) {
    log('the arch turn did not land a visualization — falling back to POST /api/visualizations (reported as such)');
    const r = await api('POST', '/visualizations', { title, content });
    mine = r.body.item;
    result.fallbackRest = true;
    list = (await api('GET', '/visualizations')).body.items || [];
  }
  const full = (await api('GET', `/visualizations/${mine.id}`)).body.item;
  result.checks.contentStoredVerbatim = full.content.trim() === content.trim();
  result.checks.embedCounts = JSON.stringify(full.embeds) === JSON.stringify({ agents: 2, cards: 1 });
  const demo = list.find((i) => i.title.startsWith('Bironext local effort'));
  result.checks.demoSeeded = !!demo;
  const pageHead = await ctx.request.get(`${BASE}/api/visualizations/${mine.id}/page`, { headers: { 'X-Auth-Password': PW } });
  result.pageHeaders = { csp: pageHead.headers()['content-security-policy'], cache: pageHead.headers()['cache-control'], type: pageHead.headers()['content-type'] };
  result.checks.pageCsp = /connect-src 'none'/.test(result.pageHeaders.csp || '') && /no-store/.test(result.pageHeaders.cache || '');

  // ---- 2. the tab lists it ----
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errs.push(e.message));
  const dialogs = [];
  page.on('dialog', (d) => { dialogs.push({ type: d.type(), message: d.message() }); if (d.type() === 'prompt') d.accept(`${title} (renamed)`); else d.accept(); });
  const url = `${BASE}/api/localview/${self.id}/app/events-feed/manage/index.html?tab=visualizations&layout=tabs`;
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForSelector('[data-visualizations-tab]', { timeout: 60000 });
  await page.waitForFunction(() => document.querySelectorAll('[data-viz-item]').length >= 2, null, { timeout: 30000 });
  const titles = await page.$$eval('[data-viz-item] .viz__title', (els) => els.map((e) => e.textContent));
  result.listTitles = titles;
  result.checks.listedInTab = titles.includes(title) && titles.some((t) => t.startsWith('Bironext local effort'));

  // ---- 3. the demo: lanes, and the hub's handles dead on this fleet ----
  await page.click(`[data-viz-pick="${demo.id}"]`);
  const frame = () => page.frameLocator('[data-viz-frame]');
  await frame().locator('button.viz-agent[data-state="dead"]').first().waitFor({ timeout: 30000 });
  await sleep(800);
  const demoState = await frame().locator('body').evaluate((b) => ({
    agents: [...b.querySelectorAll('button.viz-agent')].map((x) => ({ handle: x.dataset.handle, state: x.dataset.state, text: x.textContent.trim() })),
    cards: [...b.querySelectorAll('button.viz-card')].map((x) => ({ card: x.dataset.card, state: x.dataset.state, text: x.textContent.trim() })),
    lanes: [...b.querySelectorAll('.lane h2')].map((x) => x.textContent),
  }));
  result.demo = { lanes: demoState.lanes, dead: demoState.agents.filter((a) => a.state === 'dead').length, agents: demoState.agents.length, cards: demoState.cards };
  result.checks.demoDeadMarked = demoState.agents.some((a) => a.state === 'dead' && /unknown agent/.test(a.text));
  await shot(page, 'visualizations-tab-list.png');
  await shot(page.locator('[data-viz-main]'), 'visualizations-demo.png');
  await shot(frame().locator('button.viz-agent[data-state="dead"]').first().locator('xpath=ancestor::section[1]'), 'visualizations-dead-handle.png');

  // ---- 4. the E2E page: the live button resolves; double-click opens the agent ----
  await page.click(`[data-viz-pick="${mine.id}"]`);
  const liveBtn = frame().locator(`button.viz-agent[data-handle="${live.handle}"]`);
  await liveBtn.waitFor({ timeout: 30000 });
  await page.waitForFunction(() => { const f = document.querySelector('[data-viz-frame]'); return !!f; }, null, { timeout: 10000 });
  await frame().locator(`button.viz-agent[data-handle="${live.handle}"]:not([data-state="pending"])`).waitFor({ timeout: 30000 });
  await sleep(600);
  const e2eState = await frame().locator('body').evaluate((b) => ({
    agents: [...b.querySelectorAll('button.viz-agent')].map((x) => ({ handle: x.dataset.handle, state: x.dataset.state, text: x.textContent.trim(), title: x.title, hue: x.style.getPropertyValue('--tg-machine-h') })),
    cards: [...b.querySelectorAll('button.viz-card')].map((x) => ({ card: x.dataset.card, state: x.dataset.state, text: x.textContent.trim() })),
  }));
  result.e2ePage = e2eState;
  const liveRow = e2eState.agents.find((a) => a.handle === live.handle);
  const deadRow = e2eState.agents.find((a) => a.handle === 'nowhere/ghost');
  result.checks.liveResolved = !!liveRow && ['idle', 'running', 'busy'].includes(liveRow.state) && liveRow.text.includes(live.name) && liveRow.text.includes(me.machine) && (live.branch === 'unknown' || liveRow.text.includes(live.branch));
  result.checks.deadMarked = !!deadRow && deadRow.state === 'dead' && /unknown agent/.test(deadRow.text);
  result.checks.bridgeCountShown = /2 agent buttons/.test(await page.locator('[data-viz-bridge]').textContent());
  // CSP: the page cannot reach the API.
  result.cspProbe = await frame().locator('body').evaluate(() => fetch('/api/repos').then((r) => `allowed:${r.status}`).catch((e) => `blocked:${e.name}`));
  result.checks.cspBlocksFetch = result.cspProbe.startsWith('blocked');
  await shot(page.locator('[data-viz-main]'), 'visualizations-e2e-page.png');

  // Double-click → the ONE shared opener. Its default placement (Settings: "left window") first opens
  // the harness HOST tab with the agent queued in its #open= hash, and the host opens the agent's tab in
  // its window; the "tabs" placement opens the agent's /studio?agent= tab directly. Both are exercised.
  // Every tab the opener creates, with every URL it visits (the studio consumes ?agent= into /studio/agent),
  // and what the opener ANNOUNCED on the dashboard (the same announcement a Kanban leg's open makes).
  const opened = []; const navs = new Map();
  ctx.on('page', (p) => { opened.push(p); navs.set(p, [p.url()]); p.on('framenavigated', (f) => { if (f === p.mainFrame()) navs.get(p).push(f.url()); }); });
  await page.evaluate(() => { window.__opens = []; window.addEventListener('birocode:agent-open', (e) => window.__opens.push(e.detail)); });
  const urlsOf = (p) => navs.get(p) || [p.url()];
  const isAgentTab = (p) => urlsOf(p).some((u) => u.includes(`/studio?agent=${live.repoId}`)) || (urlsOf(p).some((u) => u.includes('/studio')) && !urlsOf(p).some((u) => u.includes('launcher=1')));
  await liveBtn.dblclick();
  await sleep(12000);
  result.dblclickHostAnnounced = await page.evaluate(() => window.__opens);
  const hostPage = opened.find((p) => urlsOf(p).some((u) => u.includes('launcher=1')));
  let queued = null;
  for (const u of hostPage ? urlsOf(hostPage) : []) { const h = u.split('#open=')[1]; if (h) { try { queued = JSON.parse(decodeURIComponent(h)); } catch { /* not ours */ } } }
  const agentPage = opened.find((p) => p !== hostPage && isAgentTab(p));
  result.dblclickHost = { pages: opened.map((p) => urlsOf(p)), queuedUrl: queued?.url || null, queuedLabel: queued?.label || null, announced: result.dblclickHostAnnounced };
  result.checks.dblclickOpenedViaHost = !!agentPage || !!(queued?.url && queued.url.includes(`/studio?agent=${live.repoId}`)) || (result.dblclickHostAnnounced || []).some((a) => /^(host-created|left-opened|left-focused|left-queued|opened|focused)$/.test(a.result) && a.key?.endsWith(live.repoId));
  if (agentPage) { await agentPage.waitForLoadState('domcontentloaded').catch(() => {}); await sleep(4000); await shot(agentPage, 'visualizations-dblclick-opened.png'); }
  for (const p of opened.splice(0)) await p.close().catch(() => {});
  // The "tabs" placement (the Operator's Settings choice): the agent's own tab opens directly.
  await page.evaluate((k) => localStorage.setItem(k, JSON.stringify({ mode: 'tabs' })), 'manageapp.harnessPlacement.v2');
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForSelector('[data-visualizations-tab]', { timeout: 60000 });
  await page.click(`[data-viz-pick="${mine.id}"]`);
  await frame().locator(`button.viz-agent[data-handle="${live.handle}"]:not([data-state="pending"])`).waitFor({ timeout: 30000 });
  await page.evaluate(() => { window.__opens = []; window.addEventListener('birocode:agent-open', (e) => window.__opens.push(e.detail)); });
  await frame().locator(`button.viz-agent[data-handle="${live.handle}"]`).dblclick();
  await sleep(8000);
  const direct = opened.find((p) => isAgentTab(p));
  result.dblclickDirect = { pages: opened.map((p) => urlsOf(p)), announced: await page.evaluate(() => window.__opens) };
  result.checks.dblclickOpenedDirect = !!direct;
  if (direct) { await direct.waitForLoadState('domcontentloaded').catch(() => {}); await sleep(5000); result.popupUrl = direct.url(); await shot(direct, 'visualizations-dblclick-opened.png'); }
  for (const p of opened.splice(0)) await p.close().catch(() => {});
  result.checks.dblclickOpened = result.checks.dblclickOpenedViaHost && result.checks.dblclickOpenedDirect;

  // ---- 5b. a Cytoscape graph (D9): the vendored library is inlined, nodes take live agent state
  //          through vizEmbed, and a node's dbltap opens the agent (placement is "tabs" here) ----
  const cyTitle = `E2E cytoscape ${stamp}`;
  const cyContent = `<h2>Who drives whom — as a graph</h2>
<div id="g" style="width:100%;height:340px;border:1px solid #8884;border-radius:10px"></div>
<p>Legend: <repo-agent handle="${live.handle}"></repo-agent></p>
<script>
const HANDLES = ['${live.handle}', 'nowhere/ghost'];
const cy = cytoscape({
  container: document.getElementById('g'),
  elements: [
    { data: { id: 'a', handle: HANDLES[0], label: '${live.name}' } },
    { data: { id: 'b', handle: HANDLES[1], label: 'ghost' } },
    { data: { id: 'ab', source: 'a', target: 'b', label: 'orchestrates' } },
  ],
  layout: { name: 'grid', rows: 1 },
  style: [
    { selector: 'node', style: { label: 'data(label)', 'text-valign': 'bottom', 'text-margin-y': 6, 'background-color': '#8b949e', width: 46, height: 46, 'font-size': 13 } },
    { selector: 'edge', style: { label: 'data(label)', 'curve-style': 'bezier', 'target-arrow-shape': 'triangle', 'line-color': '#c96442', 'target-arrow-color': '#c96442', 'font-size': 11 } },
    { selector: '.live', style: { 'background-color': '#2f8a55' } },
    { selector: '.dead', style: { 'background-color': '#d64545', 'border-width': 3, 'border-style': 'dashed', 'border-color': '#d64545' } },
  ],
});
vizEmbed.watch(HANDLES);
vizEmbed.onState(({ agents }) => {
  cy.nodes().forEach((n) => { const row = agents[n.data('handle').toLowerCase()]; n.removeClass('live dead'); n.addClass(row ? 'live' : 'dead'); });
  window.__vizStates = (window.__vizStates || 0) + 1;
});
cy.on('dbltap', 'node', (e) => vizEmbed.openAgent(e.target.data('handle')));
window.cy = cy;
</script>`;
  const cyCreated = (await api('POST', '/visualizations', { title: cyTitle, content: cyContent })).body.item;
  result.cytoscape = { libraries: cyCreated.libraries, embeds: cyCreated.embeds };
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForSelector('[data-visualizations-tab]', { timeout: 60000 });
  await page.waitForSelector(`[data-viz-pick="${cyCreated.id}"]`, { timeout: 30000 });
  await page.click(`[data-viz-pick="${cyCreated.id}"]`);
  await frame().locator('#g canvas').first().waitFor({ timeout: 30000 });
  await frame().locator('body').evaluate(() => new Promise((res) => { const t0 = Date.now(); (function w() { if ((window.__vizStates || 0) > 0 || Date.now() - t0 > 20000) res(); else setTimeout(w, 100); })(); }));
  await sleep(800);
  const cyState = await frame().locator('body').evaluate(() => ({
    lib: typeof cytoscape === 'function', version: document.querySelector('script[data-viz-lib="cytoscape"]')?.dataset.vizLibVersion || null,
    nodes: window.cy ? window.cy.nodes().map((n) => ({ id: n.id(), handle: n.data('handle'), classes: n.classes() })) : null,
    states: window.__vizStates || 0,
    legend: document.querySelector('button.viz-agent')?.dataset.state || null,
  }));
  result.cytoscape = { ...result.cytoscape, ...cyState };
  result.checks.cytoscapeGraph = cyState.lib && Array.isArray(cyState.nodes) && cyState.nodes.length === 2
    && cyState.nodes.find((n) => n.id === 'a')?.classes.includes('live') && cyState.nodes.find((n) => n.id === 'b')?.classes.includes('dead')
    && (cyCreated.libraries || []).includes('cytoscape');
  await shot(page.locator('[data-viz-main]'), 'visualizations-cytoscape.png');
  await page.evaluate(() => { window.__opens = []; });
  await frame().locator('body').evaluate(() => { window.cy.$('#a').emit('dbltap'); });
  await sleep(8000);
  const cyOpen = opened.find((p) => isAgentTab(p));
  result.cytoscapeOpen = { pages: opened.map((p) => urlsOf(p)), announced: await page.evaluate(() => window.__opens) };
  result.checks.cytoscapeNodeOpensAgent = !!cyOpen;
  for (const p of opened.splice(0)) await p.close().catch(() => {});
  await api('DELETE', `/visualizations/${cyCreated.id}`);
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForSelector('[data-visualizations-tab]', { timeout: 60000 });
  await page.click(`[data-viz-pick="${mine.id}"]`);
  await frame().locator(`button.viz-agent[data-handle="${live.handle}"]:not([data-state="pending"])`).waitFor({ timeout: 30000 });

  // ---- 6. the card chip → Kanban tab with the card expanded ----
  if (card) {
    await frame().locator('button.viz-card[data-state="ok"]').first().click();
    const opened = await page.waitForSelector(`[data-task="${card.id}"].kb__card--open`, { timeout: 20000 }).catch(() => null);
    result.checks.cardChipOpensKanban = !!opened;
    if (opened) await shot(page, 'visualizations-card-opened.png');
    await page.click('[data-tab="visualizations"], button:has-text("Visualizations")').catch(() => {});
  }

  // ---- 7. persistence across reload, rename, delete ----
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForSelector('[data-visualizations-tab]', { timeout: 60000 });
  await page.waitForFunction((t) => [...document.querySelectorAll('[data-viz-item] .viz__title')].some((e) => e.textContent === t), title, { timeout: 30000 });
  await page.click(`[data-viz-pick="${mine.id}"]`);
  await frame().locator(`button.viz-agent[data-handle="${live.handle}"]:not([data-state="pending"])`).waitFor({ timeout: 30000 });
  result.checks.persistedAcrossReload = true;
  await page.click(`[data-viz-rename="${mine.id}"]`);
  await page.waitForFunction((t) => [...document.querySelectorAll('[data-viz-item] .viz__title')].some((e) => e.textContent === `${t} (renamed)`), title, { timeout: 15000 });
  result.checks.renamed = true;
  await page.click(`[data-viz-delete="${mine.id}"]`);
  await page.waitForFunction((id) => !document.querySelector(`[data-viz-item="${id}"]`), mine.id, { timeout: 15000 });
  result.checks.deleted = !(((await api('GET', '/visualizations')).body.items || []).some((i) => i.id === mine.id));
  result.dialogs = dialogs.length;
} catch (e) {
  result.error = e?.stack || String(e);
} finally {
  result.pageErrors = errs;
  await browser.close();
}
const must = ['createdByArchTool', 'listedInTab', 'demoSeeded', 'demoDeadMarked', 'liveResolved', 'deadMarked', 'dblclickOpened', 'cytoscapeGraph', 'cytoscapeNodeOpensAgent', 'cspBlocksFetch', 'pageCsp', 'persistedAcrossReload', 'renamed', 'deleted'];
result.mustPass = Object.fromEntries(must.map((k) => [k, !!result.checks[k]]));
result.ok = must.every((k) => result.checks[k]) && !result.error;
console.log(JSON.stringify(result, null, 1));
process.exit(result.ok ? 0 : 1);
