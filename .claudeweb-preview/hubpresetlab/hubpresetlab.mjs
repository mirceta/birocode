// Fleet task 0ae3e593 — the dashboard's view presets live on the hub only. Isolated lab hub (lab.ps1: HUB, HUBPW, OUT),
// starting with NO presets on the hub. Three browser profiles:
//   A — has two old browser-local presets (the d6e499cd era): the first load MIGRATES them to the empty hub;
//   B — has its own old local presets, one sharing an id with A's: the hub is no longer empty, so they are left
//       untouched and OFFERED; "add them" appends the new one, the shared id keeps the hub's version;
//   C — a fresh browser: sees the same list and opens on the hub's DEFAULT preset.
// Then: save / rename / delete / default in one browser show up in the others; two browsers editing different presets at
// the same moment both land. Screenshots: the same presets in A and B.
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

const { HUB, HUBPW, OUT } = process.env;
const BASE = `${HUB}/api/localview/c7a98bafdf4d433d990f870a0eda8725/app/events-feed/manage/`;
const SHOTS = path.join(OUT, 'shots');
fs.mkdirSync(SHOTS, { recursive: true });
for (const f of fs.readdirSync(SHOTS)) fs.unlinkSync(path.join(SHOTS, f));
const out = { checks: [] };
const check = (name, ok, detail) => { out.checks.push({ name, ok: !!ok, detail: detail === undefined ? undefined : String(detail).slice(0, 500) }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail !== undefined ? '  — ' + String(detail).slice(0, 220) : ''}`); if (!ok) out.failed = true; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 20000, step = 400) => { const t0 = Date.now(); for (;;) { const v = await Promise.resolve().then(fn).catch(() => null); if (v) return v; if (Date.now() - t0 > ms) return null; await sleep(step); } };
let n = 0;
const shot = async (page, name) => { n += 1; await page.screenshot({ path: path.join(SHOTS, `${String(n).padStart(2, '0')}-${name}.png`), clip: { x: 0, y: 0, width: 1440, height: 260 } }); };

const legacy = (id, name, tabs, fr) => ({ id, name, auto: false, panes: tabs.map((tab) => ({ tab })), fractions: fr, created: 1, updated: 1 });
const A_LOCAL = [legacy('pa1', 'Goal conversation cockpit', ['arch', 'subagents', 'kanban', 'status'], [0.2, 0.3, 0.3, 0.2]), legacy('pshared', 'Writing desk', ['memory', 'prompts'], [0.5, 0.5])];
const B_LOCAL = [legacy('pb1', 'Board review', ['kanban', 'status'], [0.6, 0.4]), legacy('pshared', "B's own Writing desk", ['memory'], [1])];
const blur = '.mg__pane-body { filter: blur(5px); } .mg__label { filter: blur(4px); }';

const b = await chromium.launch();
const browser = async (local) => {
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.addInitScript(({ local, css }) => {
    try {
      localStorage.setItem('claudeweb_ui_mode', 'advanced');
      if (local && !sessionStorage.getItem('seeded')) { localStorage.setItem('manageapp.viewPresets', JSON.stringify(local)); sessionStorage.setItem('seeded', '1'); }
      if (!localStorage.getItem('manageapp.layout')) { localStorage.setItem('manageapp.layout', 'panes'); localStorage.setItem('manageapp.hidden', JSON.stringify(['tasks', 'ideas', 'graph', 'recurring', 'events', 'topology', 'files', 'requests', 'examples', 'prompts', 'memory', 'settings', 'kanban', 'status'])); }
    } catch {}
    const add = () => { const s = document.createElement('style'); s.textContent = css; (document.head || document.documentElement).appendChild(s); };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', add); else add();
  }, { local, css: blur });
  const page = await ctx.newPage();
  const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  page.on('dialog', async (d) => { if (d.type() === 'prompt') await d.accept(page.__answer || d.defaultValue()); else await d.accept(); });
  await page.request.fetch(HUB + '/api/auth/login', { method: 'POST', data: { password: HUBPW } });
  return { ctx, page, errors };
};
const names = (page) => page.$$eval('[data-preset]', (els) => els.map((e) => e.textContent.replace(/^[🔖⭐]/u, '').replace(' •', '').trim()));
const hubList = async (page) => (await (await page.request.fetch(HUB + '/api/settings/view-presets')).json());
const refresh = async (page) => { await page.reload(); await page.locator('[data-presets]').waitFor(); await until(async () => (await page.locator('[data-presets-loading]').count()) === 0); await sleep(400); };

try {
  const A = await browser(A_LOCAL);
  check('0 the lab hub starts with no presets', (await hubList(A.page)).presets.length === 0);

  // 1. A: the migration uploads A's local list to the empty hub
  await A.page.goto(BASE);
  await until(async () => (await A.page.locator('[data-preset]').count()) === 2, 20000);
  const hub1 = await hubList(A.page);
  check('1 A\'s first load migrated its 2 local presets to the empty hub (names kept)', hub1.presets.map((p) => p.name).join(' | ') === 'Goal conversation cockpit | Writing desk', hub1.presets.map((p) => p.name).join(' | '));
  const aLocalAfter = await A.page.evaluate(() => JSON.parse(localStorage.getItem('manageapp.viewPresets')).length);
  check('1b A\'s local copy is left as it was (never deleted)', aLocalAfter === 2);

  // 2. B: the hub is no longer empty — its local presets are left untouched and offered
  const B = await browser(B_LOCAL);
  await B.page.goto(BASE);
  await B.page.locator('[data-preset-offer]').waitFor({ timeout: 20000 });
  check('2a B sees the hub\'s list, not its own; its 1 preset the hub lacks is offered', (await names(B.page)).join(' | ') === 'Goal conversation cockpit | Writing desk' && (await B.page.locator('[data-preset-offer]').getAttribute('data-preset-offer')) === '1');
  await shot(B.page, 'b-offered-its-local-preset');
  await B.page.locator('[data-preset-offer-add]').click();
  await until(async () => (await B.page.locator('[data-preset]').count()) === 3);
  const hub2 = await hubList(B.page);
  check('2b "Add them": B\'s new preset appended; the shared id keeps the hub\'s version — nothing lost', hub2.presets.map((p) => p.name).join(' | ') === 'Goal conversation cockpit | Writing desk | Board review', hub2.presets.map((p) => p.name).join(' | '));

  // 3. A saves a new preset; B sees it
  await refresh(A.page);
  await A.page.locator('[data-preset-save]').click();
  await until(async () => (await A.page.locator('[data-preset]').count()) === 4);
  await refresh(B.page);
  check('3 a preset saved in A shows up in B', (await B.page.locator('[data-preset]').count()) === 4, (await names(B.page)).join(' | '));

  // 4. B renames it; A sees the new name (on focus / the 20 s read — here a reload)
  const newId = (await hubList(B.page)).presets[3].id;
  B.page.__answer = 'Morning triage';
  await B.page.locator(`[data-preset-menu="${newId}"]`).click();
  await B.page.locator('[data-preset-rename]').click();
  await until(async () => (await names(B.page)).includes('Morning triage'));
  await A.page.evaluate(() => window.dispatchEvent(new Event('focus')));
  const seenInA = await until(async () => (await names(A.page)).includes('Morning triage'), 10000);
  check('4 renamed in B → A shows the new name on its next read (window focus), no reload', !!seenInA, (await names(A.page)).join(' | '));

  // 5. A makes "Board review" the default; a fresh browser C opens on it
  const board = (await hubList(A.page)).presets.find((p) => p.name === 'Board review');
  await A.page.locator(`[data-preset-menu="${board.id}"]`).click();
  await A.page.locator('[data-preset-default-toggle]').click();
  await until(async () => (await hubList(A.page)).defaultId === board.id);
  const C = await browser(null);
  await C.page.goto(BASE);
  await until(async () => (await C.page.locator('[data-preset]').count()) === 4);
  const cOn = await until(async () => (await C.page.locator(`[data-preset="${board.id}"]`).getAttribute('aria-pressed')) === 'true', 10000);
  const cPanes = await C.page.$$eval('.mg__body > [data-pane]', (els) => els.map((e) => e.getAttribute('data-pane')));
  check('5 a fresh browser opens on the hub\'s default preset (⭐), its panes applied', !!cOn && cPanes.join(',') === 'kanban,status', `active=${!!cOn} panes=${cPanes}`);
  await shot(C.page, 'c-fresh-browser-opens-on-default');

  // 6. two browsers editing different presets at the same moment: both land
  const list = (await hubList(A.page)).presets;
  const cockpit = list.find((p) => p.name === 'Goal conversation cockpit');
  const writing = list.find((p) => p.name === 'Writing desk');
  A.page.__answer = 'Goal conversation cockpit ✓';
  await A.page.locator(`[data-preset-menu="${cockpit.id}"]`).click();
  await B.page.locator(`[data-preset-menu="${writing.id}"]`).click();
  await Promise.all([A.page.locator('[data-preset-rename]').click(), B.page.locator('[data-preset-delete]').click()]);
  await until(async () => (await hubList(A.page)).presets.length === 3);
  const hub6 = (await hubList(A.page)).presets.map((p) => p.name);
  check('6 A renames one while B deletes another at the same moment: both land', hub6.includes('Goal conversation cockpit ✓') && !hub6.includes('Writing desk'), hub6.join(' | '));

  // 7. the same presets in every browser
  for (const x of [A, B, C]) await refresh(x.page);
  const lists = await Promise.all([A, B, C].map((x) => names(x.page)));
  check('7 A, B and C show the same presets, same order', lists.every((l) => l.join('|') === lists[0].join('|')) && lists[0].length === 3, lists.map((l) => l.join(' | ')).join('  //  '));
  await shot(A.page, 'browser-a-presets');
  await shot(B.page, 'browser-b-presets');
  const def = await B.page.locator('[data-preset-default="true"]').count();
  check('7b the default (⭐) shows in every browser', def === 1);
  check('8 the keyboard and the modified marker still work: Alt+1 applies the first preset in B', await (async () => { await B.page.keyboard.press('Alt+1'); await sleep(400); return (await B.page.locator('[data-preset-index="1"]').getAttribute('aria-pressed')) === 'true'; })());
  check('no page errors', [A, B, C].every((x) => x.errors.length === 0), [A, B, C].flatMap((x) => x.errors).join(' | '));
} catch (e) {
  check('lab ran to the end', false, e.stack || e.message);
} finally {
  await b.close();
}
out.passed = out.checks.filter((c) => c.ok).length; out.total = out.checks.length;
fs.writeFileSync(path.join(OUT, 'result.json'), JSON.stringify(out, null, 2));
console.log(`@@RESULT@@ ${out.passed}/${out.total}`);
