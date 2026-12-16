// openspec viz-local-app-badges — an agent button in a visualization that names a local app, live on an
// isolated lab harness (lab.ps1: HUB, HUBPW, OUT, LABDATA, PHASE). No turn is run.
//  seed  — log in, confirm the self repo is registered;
//  edit  — harness stopped: give the self repo two local apps (repositories.json);
//  check — the browser: the button shows the app (by id, by name, missing, none, dead agent), a
//          double-click opens the agent ON the app (the Recurring tab's deep link, …&app=<id>), a missing
//          app opens the agent without it and says so, vizEmbed.openAgent(handle, app) does the same,
//          and the corrected "Recurring tasks" page declares its five apps.
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

const { HUB, HUBPW, OUT, LABDATA, PHASE } = process.env;
const STORE = path.join(LABDATA, 'repositories.json');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const APPS = [{ Id: 'admin', Name: 'Admin console', Port: 5981, Kind: 'repo' }, { Id: 'robo-fleet', Name: 'Robo Fleet', Port: 5982, Kind: 'repo' }];

if (PHASE === 'edit') {
  const d = JSON.parse(fs.readFileSync(STORE, 'utf8').replace(/^﻿/, ''));
  const self = d.find((r) => r.IsSelf);
  if (!self) { console.log('no self repo in', STORE); process.exit(1); }
  self.LocalApps = APPS;
  fs.writeFileSync(STORE, JSON.stringify(d, null, 2));
  console.log('edited', STORE, '— self repo', self.Name, 'apps:', APPS.map((a) => a.Id).join(', '));
  process.exit(0);
}

const out = { checks: [] };
const check = (name, ok, detail) => { out.checks.push({ name, ok: !!ok, detail: detail === undefined ? undefined : String(detail).slice(0, 500) }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail !== undefined ? '  — ' + String(detail).slice(0, 260) : ''}`); if (!ok) out.failed = true; };

const b = await chromium.launch({ channel: 'chrome' }).catch(() => chromium.launch());
const ctx = await b.newContext({ viewport: { width: 1500, height: 900 } });
await ctx.addInitScript(() => { try { localStorage.setItem('claudeweb_ui_mode', 'advanced'); localStorage.setItem('manageapp.layout', 'tabs'); localStorage.setItem('manageapp.hidden', '[]'); localStorage.setItem('manageapp.harnessPlacement.v2', JSON.stringify({ mode: 'tabs' })); } catch { /* the sandboxed frame */ } });
const page = await ctx.newPage();
const errors = []; page.on('pageerror', (e) => errors.push(e.message));
const api = async (p, init) => { const r = await page.request.fetch(HUB + p, init); let j = null; try { j = await r.json(); } catch {} return { status: r.status(), body: j }; };
const post = (p, data) => api(p, { method: 'POST', data: data || {} });

try {
  check('logs in', (await post('/api/auth/login', { password: HUBPW })).status === 200);
  const repos = (await api('/api/repos')).body;
  const self = (Array.isArray(repos) ? repos : repos?.repos || []).find((r) => r.isSelf);
  check('the self repo is registered', !!self, self?.name);

  if (PHASE === 'check') {
    const SHOTS = path.join(OUT, 'shots'); fs.mkdirSync(SHOTS, { recursive: true });
    for (const f of fs.readdirSync(SHOTS)) fs.unlinkSync(path.join(SHOTS, f));
    const dock = await post('/api/dock', { repoId: self.id, repoName: self.name });   // a Repo Agent exists once its dock tab does
    out.dock = dock.status;
    let fleet, me, agent;
    for (let i = 0; i < 45 && !agent; i++) {   // the fleet's agent list is a background snapshot — wait for the new dock to show
      fleet = (await api('/api/arch/fleet/status')).body;
      me = (fleet.machines || []).find((m) => m.self);
      agent = (me?.agents || []).find((a) => a.repoId === self.id);
      if (!agent) await sleep(2000);
    }
    if (!agent) console.log('diag: dock', JSON.stringify(dock).slice(0, 300), 'agents', JSON.stringify(me?.agents || null).slice(0, 600));
    check('the fleet status lists the agent\'s two apps', ['admin:Admin console', 'robo-fleet:Robo Fleet'].every((w) => (agent?.apps || []).some((x) => x.id + ':' + x.name === w)), JSON.stringify(agent?.apps));
    const H = agent.handle;

    // ---- the page under test + the corrected Recurring tasks page.
    const content = `<h2>Lab — app badges</h2>
<p id="p1">By id: <repo-agent id="a1" handle="${H}" app="admin"></repo-agent></p>
<p id="p2">By name: <repo-agent id="a2" handle="${H}" app="robo fleet"></repo-agent></p>
<p id="p3">Not an app of this agent: <repo-agent id="a3" handle="${H}" app="ghost-app"></repo-agent></p>
<p id="p4">No app: <repo-agent id="a4" handle="${H}"></repo-agent></p>
<p id="p5">Unknown agent: <repo-agent id="a5" handle="nowhere/ghost" app="admin"></repo-agent></p>
<p><button id="scripted" onclick="vizEmbed.openAgent('${H}', 'Admin console')">scripted open</button></p>`;
    const made = (await post('/api/visualizations', { title: 'Lab app badges', content })).body.item;
    check('embeds count the app buttons', JSON.stringify(made?.embeds) === JSON.stringify({ agents: 5, cards: 0, apps: 4 }), JSON.stringify(made?.embeds));
    const fixed = fs.readFileSync(path.join(OUT, 'recurring-fixed.html'), 'utf8');
    const rec = (await post('/api/visualizations', { title: 'Recurring tasks', content: fixed })).body.item;
    check('the corrected Recurring tasks page declares 5 agents, 5 apps', rec?.embeds?.agents === 5 && rec?.embeds?.apps === 5, JSON.stringify(rec?.embeds));

    const url = `${HUB}/api/localview/${self.id}/app/events-feed/manage/index.html?tab=visualizations&layout=tabs`;
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForSelector('[data-visualizations-tab]', { timeout: 60000 });
    await page.waitForSelector(`[data-viz-pick="${made.id}"]`, { timeout: 30000 });
    const meta = await page.locator(`[data-viz-item="${made.id}"]`).textContent();
    check('the list row says "5 agents · 4 apps"', /5 agents/.test(meta) && /4 apps/.test(meta), meta);
    await page.click(`[data-viz-pick="${made.id}"]`);
    const frame = () => page.frameLocator('[data-viz-frame]');
    await frame().locator('#a1 button.viz-agent:not([data-state="pending"])').waitFor({ timeout: 30000 });
    await sleep(700);
    const st = await frame().locator('body').evaluate((bd) => Object.fromEntries([...bd.querySelectorAll('repo-agent')].map((el) => { const x = el.querySelector('button.viz-agent'); const c = x?.querySelector('.viz-app'); return [el.id, { state: x?.dataset.state, app: x?.dataset.app || null, appState: x?.dataset.appState || null, chip: c ? c.textContent : null, title: x?.title || '' }]; })));
    out.buttons = st;
    check('app by id: chip shows the app\'s name', st.a1.chip === '▣ Admin console' && st.a1.appState === 'ok', JSON.stringify(st.a1));
    check('app by name (case-insensitive): chip shows the app\'s name', st.a2.chip === '▣ Robo Fleet' && st.a2.appState === 'ok', JSON.stringify(st.a2));
    check('an app the agent does not have: dashed-red "✖" chip, agent still live', st.a3.chip === '✖ ghost-app' && st.a3.appState === 'missing' && st.a3.state !== 'dead', JSON.stringify(st.a3));
    check('no app attribute: no chip (unchanged button)', st.a4.chip === null && st.a4.app === null, JSON.stringify(st.a4));
    check('unknown agent stays dead, no app chip', st.a5.state === 'dead' && st.a5.chip === null, JSON.stringify(st.a5));
    check('the tooltip says where a double-click lands', /on its app "Admin console"/.test(st.a1.title) && /not one of this agent's local apps/.test(st.a3.title), st.a1.title);
    await page.locator('[data-viz-main]').screenshot({ path: path.join(SHOTS, '1-app-badges.png') });

    // ---- double-click → the shared opener, with the app.
    const opened = []; const navs = new Map();
    ctx.on('page', (p) => { opened.push(p); navs.set(p, [p.url()]); p.on('framenavigated', (f) => { if (f === p.mainFrame()) navs.get(p).push(f.url()); }); });
    await page.evaluate(() => { window.__opens = []; window.addEventListener('birocode:agent-open', (e) => window.__opens.push(e.detail)); });
    const act = async (fn) => {
      await page.evaluate(() => { window.__opens = []; });
      await fn(); await sleep(5000);
      const announced = await page.evaluate(() => window.__opens);
      const urls = opened.flatMap((p) => navs.get(p) || []);
      let shotPage = opened[0] || null;
      const r = { announced, urls };
      return { ...r, close: async () => { for (const p of opened.splice(0)) await p.close().catch(() => {}); }, shotPage };
    };
    const hasApp = (r, id) => r.urls.some((u) => u.includes(`agent=${self.id}`) && new RegExp(`[?&]app=${id}(&|$)`).test(u)) || r.announced.some((a) => new RegExp(`[?&]app=${id}(&|$)`).test(a.url || ''));
    const noApp = (r) => r.urls.concat(r.announced.map((a) => a.url || '')).filter((u) => u.includes(`agent=${self.id}`)).every((u) => !/[?&]app=/.test(u));
    const openedAgent = (r) => r.urls.some((u) => u.includes(`agent=${self.id}`)) || r.announced.some((a) => (a.url || '').includes(`agent=${self.id}`));

    let r = await act(() => frame().locator('#a1 button.viz-agent').dblclick());
    check('double-click (app by id) opens the agent ON the app: …&app=admin', hasApp(r, 'admin'), JSON.stringify({ urls: r.urls.slice(0, 3), announced: r.announced }));
    if (r.shotPage) { await sleep(3000); await r.shotPage.screenshot({ path: path.join(SHOTS, '2-opened-on-admin.png') }).catch(() => {}); out.openedUrl = r.shotPage.url(); }
    await r.close();
    r = await act(() => frame().locator('#a2 button.viz-agent').dblclick());
    check('double-click (app by name) resolves to its id: …&app=robo-fleet', hasApp(r, 'robo-fleet'), JSON.stringify({ urls: r.urls.slice(0, 3), announced: r.announced }));
    await r.close();
    r = await act(() => frame().locator('#a3 button.viz-agent').dblclick());
    check('missing app: the agent still opens, without an app, and the dashboard says "app-missing"', openedAgent(r) && noApp(r) && r.announced.some((a) => a.result === 'app-missing' && a.app === 'ghost-app'), JSON.stringify({ urls: r.urls.slice(0, 3), announced: r.announced }));
    await page.screenshot({ path: path.join(SHOTS, '3-app-missing-notice.png') });
    await r.close();
    r = await act(() => frame().locator('#a4 button.viz-agent').dblclick());
    check('no app: opens the agent as before (no app in the link)', openedAgent(r) && noApp(r) && !r.announced.some((a) => a.result === 'app-missing'), JSON.stringify({ urls: r.urls.slice(0, 3), announced: r.announced }));
    await r.close();
    r = await act(() => frame().locator('#a5 button.viz-agent').dblclick());
    check('unknown agent: double-click does nothing', !openedAgent(r) && r.urls.length === 0 && r.announced.length === 0, JSON.stringify(r.announced));
    await r.close();
    r = await act(() => frame().locator('#scripted').click());
    check('vizEmbed.openAgent(handle, app) opens on the app too', hasApp(r, 'admin'), JSON.stringify({ urls: r.urls.slice(0, 3), announced: r.announced }));
    await r.close();

    // ---- the corrected Recurring tasks page: five buttons, each naming its app (this lab's fleet does
    //      not have those agents, so they are honestly dead here; the app is on every button).
    await page.click(`[data-viz-pick="${rec.id}"]`);
    await frame().locator('button.viz-agent:not([data-state="pending"])').first().waitFor({ timeout: 30000 });
    await sleep(700);
    const recBtns = await frame().locator('body').evaluate((bd) => [...bd.querySelectorAll('repo-agent')].map((el) => ({ handle: el.getAttribute('handle'), app: el.getAttribute('app'), state: el.querySelector('button.viz-agent')?.dataset.state })));
    out.recurring = recBtns;
    const want = { 'DESKTOP-POAPPP3/nepremicnine-scraper': 'nepremicnine-web', 'DESKTOP-POAPPP3/busi-quest': 'admin', 'DESKTOP-POAPPP3/msg-platform-agent': 'admin', 'spacex/birokrat-architecture': 'console-global', 'DESKTOP-POAPPP3/pers-dec': 'robo-fleet' };
    check('Recurring tasks page: each of the 5 buttons names the app its card tracks', recBtns.length === 5 && recBtns.every((x) => want[x.handle] === x.app), JSON.stringify(recBtns));
    await page.locator('[data-viz-main]').screenshot({ path: path.join(SHOTS, '4-recurring-fixed-in-lab.png') });
    check('no page errors', errors.length === 0, errors.join(' | '));
  }
} catch (e) {
  check('ran to the end', false, e?.stack || String(e));
} finally {
  await b.close();
}
if (PHASE === 'check') {
  out.passed = out.checks.filter((c) => c.ok).length; out.total = out.checks.length;
  fs.writeFileSync(path.join(OUT, 'result.json'), JSON.stringify(out, null, 1));
  console.log(`@@VIZAPPLAB ${out.failed ? 'FAIL' : 'PASS'} ${out.passed}/${out.total}@@`);
}
process.exit(out.failed ? 1 : 0);
