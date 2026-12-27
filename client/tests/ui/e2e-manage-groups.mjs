// openspec manage-tab-groups: the two-tier Management strip, headless against an isolated harness.
// Env: BASE, PW, OUT (screenshot dir). Prints one JSON summary; exit 0 only when every check holds.
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
const { BASE, PW } = process.env; const OUT = process.env.OUT || '.claudeweb-preview';
if (!BASE || !PW) { console.log(JSON.stringify({ error: 'BASE and PW are required' })); process.exit(1); }
const checks = {}; const ck = (k, v, d) => { checks[k] = { ok: !!v, detail: d }; };
const browser = await chromium.launch({ channel: 'chrome' }).catch(() => chromium.launch());
const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 } });
await ctx.addInitScript(() => { try { localStorage.setItem('claudeweb_ui_mode', 'advanced'); } catch { /* */ } });
const login = await ctx.request.post(`${BASE}/api/auth/login`, { data: { password: PW } });
if (!login.ok()) { console.log(JSON.stringify({ error: `login ${login.status()}` })); process.exit(1); }
const repos = await (await ctx.request.fetch(`${BASE}/api/repos`, { headers: { 'X-Auth-Password': PW } })).json();
const self = repos.find((r) => r.isSelf);
const M = `${BASE}/api/localview/${self.id}/app/events-feed/manage/index.html`;
const page = await ctx.newPage();
const groups = () => page.locator('.mg__groups [data-group]');
const onGroup = async () => page.locator('.mg__group--on').getAttribute('data-group');
const tabs = async () => page.locator('.mg__tabs [data-tab]').evaluateAll((b) => b.map((x) => x.dataset.tab));
const onTab = async () => page.locator('.mg__tab--on').first().getAttribute('data-tab');
const label = async (k) => page.locator(`.mg__tabs [data-tab="${k}"]`).innerText();
try {
  await page.goto(`${M}?tab=requests&layout=tabs`, { waitUntil: 'domcontentloaded' }); await page.waitForSelector('.mg__groups', { timeout: 20000 }); await page.waitForTimeout(800);
  ck('four groups in order', JSON.stringify(await groups().evaluateAll((b) => b.map((x) => x.dataset.group))) === '["agents","work","watch","environment"]');
  ck('deep link to requests opens Agents', (await onGroup()) === 'agents');
  ck('Agents shows exactly its three tabs', JSON.stringify(await tabs()) === '["arch","subagents","requests"]', JSON.stringify(await tabs()));
  ck('the tab is labelled Agent to agent and selected', /^Agent to agent/.test(await label('requests')) && (await onTab()) === 'requests', await label('requests'));
  ck('the page title follows the rename', /Agent to agent — /.test(await page.locator('.rq__h, .rq__head, .rq').first().innerText().catch(() => '')) || /Agent to agent/.test(await page.locator('body').innerText()));
  await page.screenshot({ path: path.join(OUT, 'manage-groups-agents.png') });
  await page.locator('[data-group="work"]').click(); await page.waitForTimeout(400);
  ck('Work lands on Kanban first', (await onGroup()) === 'work' && (await onTab()) === 'kanban', await onTab());
  ck('Work shows its five tabs', (await tabs()).length === 5, JSON.stringify(await tabs()));
  await page.locator('[data-tab="graph"]').click(); await page.waitForTimeout(400);
  await page.locator('[data-group="agents"]').click(); await page.waitForTimeout(300);
  ck('Agents comes back to Agent to agent', (await onTab()) === 'requests');
  await page.locator('[data-group="work"]').click(); await page.waitForTimeout(300);
  ck('Work remembers Task graph', (await onTab()) === 'graph', await onTab());
  await page.screenshot({ path: path.join(OUT, 'manage-groups-work.png') });
  await page.reload({ waitUntil: 'domcontentloaded' }); await page.waitForSelector('.mg__groups'); await page.waitForTimeout(600);
  ck('reload keeps the tab and its group', (await onTab()) === 'graph' && (await onGroup()) === 'work');
  await page.goto(`${M}?tab=settings&layout=tabs`, { waitUntil: 'domcontentloaded' }); await page.waitForSelector('.mg__groups'); await page.waitForTimeout(500);
  ck('settings is Environment', (await onGroup()) === 'environment' && (await onTab()) === 'settings');
  await page.locator('[data-group="watch"]').click(); await page.waitForTimeout(300);
  ck('Watch lands on Babysitter', (await onTab()) === 'babysitter');
  await page.goto(`${M}?tab=kanban&layout=panes`, { waitUntil: 'domcontentloaded' }); await page.waitForSelector('.mg__tabs'); await page.waitForTimeout(600);
  ck('panes: the group row is there too', (await groups().count()) === 4);
  ck('panes: only the open group\'s toggles in the second row', (await tabs()).length <= 5 && (await tabs()).length >= 3, JSON.stringify(await tabs()));
  const showingBefore = await page.locator('[data-pane]').count();
  await page.locator('[data-group="watch"]').click(); await page.waitForTimeout(300);
  ck("panes: switching group keeps every pane on screen and shows that group's toggles", (await page.locator('[data-pane]').count()) === showingBefore && JSON.stringify([...(await tabs())].sort()) === '["babysitter","events","status","topology","visualizations"]', `${showingBefore} panes; ${JSON.stringify(await tabs())}`);
  const showingWatch = Number(await page.locator('[data-group="watch"]').getAttribute('data-group-showing'));
  await page.locator('[data-tab="events"]').click(); await page.waitForTimeout(300);
  const showingAfter = Number(await page.locator('[data-group="watch"]').getAttribute('data-group-showing'));
  ck('panes: a toggle changes the group\'s showing count by one', Math.abs(showingAfter - showingWatch) === 1, `${showingWatch} → ${showingAfter}`);
  await page.reload({ waitUntil: 'domcontentloaded' }); await page.waitForSelector('.mg__groups'); await page.waitForTimeout(500);
  ck('panes: the picked group survives a reload', (await onGroup()) === 'watch');
  await page.screenshot({ path: path.join(OUT, 'manage-groups-panes.png') });
  const url = `${M}?tab=requests&layout=tabs`;
  const tr = await ctx.newPage(); await tr.addInitScript(() => { try { localStorage.setItem('claude-web.language', 'tr'); } catch { /* */ } });
  await tr.goto(url, { waitUntil: 'domcontentloaded' }); await tr.waitForSelector('.mg__groups').catch(() => {}); await tr.waitForTimeout(600);
  const trText = await tr.locator('.mg__head').innerText().catch(() => '');
  ck('Turkish labels: Ajanlar / Ajandan ajana', /Ajanlar/.test(trText) && /Ajandan ajana/.test(trText), trText.slice(0, 120));
} catch (e) { checks.error = { ok: false, detail: String(e).slice(0, 300) }; }
await browser.close();
const ok = Object.values(checks).every((c) => c.ok);
console.log(JSON.stringify({ ok, checks }, null, 1));
process.exit(ok ? 0 : 2);
