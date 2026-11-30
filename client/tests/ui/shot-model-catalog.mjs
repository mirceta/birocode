// Evidence shots for fleet task bf916630 (openspec editable-model-list): the agent chats' model
// dropdown is driven by the harness's persisted, editable catalogue.
//   model-catalog-dropdown.png — the dropdown with the seeded Claude 5 family (Fable 5.2, Opus /
//                                Sonnet / Haiku 5.5) and the "Manage models…" entry
//   model-catalog-dialog.png   — the Manage dialog: label · id · provider · notes · default · ▲▼✕ · add
//   model-catalog-added.png    — the dropdown right after Save: the new model present, no reload
// The rig mounts the Management App's Arch pane, which renders the SAME ModelSelector the
// repo-agent chat composer mounts — one component, one store, every mount follows a save.
// Asserts: the seeded ids are offered; Manage opens the dialog; add → Save PUTs the whole list
// and the open dropdown gains the option without a reload; picking it posts it as the arch's
// model; remove → Save drops it; a reload (the mock persisted the PUT) starts from the saved list;
// the default mark stays on Fable 5.1.
//
//   node client/tests/ui/shot-model-catalog.mjs
import path from 'node:path';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import react from '@vitejs/plugin-react';
import { chromium } from 'playwright';

const clientRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const OUT = path.resolve(clientRoot, '..', 'docs', 'screenshots');
mkdirSync(OUT, { recursive: true });

const now = Date.now();
// The server's seed (ModelCatalogService.Seed), as GET /api/settings/models returns it on a fresh harness.
let catalog = {
  models: [
    { id: 'claude-fable-5-2', label: 'Fable 5.2', provider: 'claude', notes: 'Mythos-class, newest' },
    { id: 'claude-fable-5-1', label: 'Fable 5.1', provider: 'claude', notes: null },
    { id: 'claude-fable-5', label: 'Fable 5', provider: 'claude', notes: null },
    { id: 'claude-opus-5-5', label: 'Opus 5.5', provider: 'claude', notes: null },
    { id: 'claude-sonnet-5-5', label: 'Sonnet 5.5', provider: 'claude', notes: null },
    { id: 'claude-haiku-5-5', label: 'Haiku 5.5', provider: 'claude', notes: null },
    { id: 'claude-opus-4-8', label: 'Opus 4.8', provider: 'claude', notes: null },
    { id: 'claude-sonnet-4-6', label: 'Sonnet 4.6', provider: 'claude', notes: null },
    { id: 'gpt-6-astra', label: 'GPT-6 Astra', provider: 'codex', notes: null },
  ],
  defaultId: 'claude-fable-5-1', updatedAt: 0, seed: true,
};
let archModel = 'claude-fable-5-1';
const puts = [];
const archPosts = [];
function mock(pathname, method, body) {
  if (pathname === '/api/settings/models') {
    if (method === 'PUT') { puts.push(body); catalog = { models: body.models, defaultId: body.defaultId, updatedAt: now, seed: false }; }
    return catalog;
  }
  if (pathname === '/api/arch/model' && method === 'POST') { archPosts.push(body); archModel = body?.model || archModel; return { model: archModel }; }
  switch (pathname) {
    case '/api/auth/check': return { authenticated: true };
    case '/api/arch': return { conversation: { id: '@arch', name: 'Arch agent', isDefault: true }, gateOpen: true, killSwitch: true, model: archModel, fleet: { selfLabel: 'razvoj2016', acceptSends: false, acceptUpgrades: false, sources: [] }, home: { path: 'C:/arch-home', exists: true, commits: [] }, loop: null, engine: null, disallowedTools: [], agents: [], repos: [], scope: { repoIds: [], fleet: [] }, drivenQuietSeconds: 300 };
    case '/api/arch/conversations': return { conversations: [{ id: '@arch', name: 'Arch agent', isDefault: true, running: false, busy: false, goal: null }] };
    case '/api/arch/messages': return { sessionId: 's0', total: 0, messages: [] };
    case '/api/arch/tool-calls': return { calls: [], turns: [], total: 0 };
    case '/api/arch/tools': return { tools: [], denied: [] };
    case '/api/autopilot/loops': return { loops: [], recipes: [] };
    case '/api/codex-usage': return { available: false };
    case '/api/taskgraph': return { staleHours: 24, edges: [], machines: [], scratch: '', nodes: [] };
    case '/api/notes': return [];
    case '/api/tasks': return { session: { run: null } };
    case '/api/recurring': return { tasks: [] };
    default: return {};
  }
}

const server = await createServer({ root: clientRoot, configFile: false, logLevel: 'error', plugins: [react()], define: { __BUILD_TIME__: '"shot"' }, server: { host: '127.0.0.1', port: 0 } });
await server.listen();
const base = `http://127.0.0.1:${server.httpServer.address().port}`;
const browser = await chromium.launch({ channel: 'chrome' }).catch(() => chromium.launch());
const ctx = await browser.newContext({ viewport: { width: 1380, height: 900 }, deviceScaleFactor: 2 });
await ctx.addInitScript(() => { localStorage.setItem('manageapp.layout', 'tabs'); localStorage.setItem('manageapp.hidden', '[]'); localStorage.setItem('claudeweb_ui_mode', 'advanced'); localStorage.removeItem('claudeweb_custom_models'); });
await ctx.route((u) => u.pathname.startsWith('/api/'), async (route) => {
  const req = route.request(); const { pathname } = new URL(req.url());
  if (pathname.endsWith('/stream')) return route.fulfill({ status: 200, contentType: 'text/event-stream', body: '' });
  let body = null; try { body = req.postData() ? JSON.parse(req.postData()) : null; } catch { body = null; }
  route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(mock(pathname, req.method(), body)) });
});
const page = await ctx.newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(e.message));
const SEL = '.arch__composer-row select.chat__model';
const options = () => page.$$eval(`${SEL} option`, (els) => els.map((o) => ({ value: o.value, text: o.textContent, group: o.parentElement?.dataset?.provider })));
// A native <select> cannot be screenshotted open: give it a size for the shot, then restore it.
const shotSelect = async (file) => { await page.$eval(SEL, (s) => { s.size = Math.min(s.options.length + 4, 22); }); await (await page.$('.arch__composer')).screenshot({ path: path.join(OUT, file) }); await page.$eval(SEL, (s) => { s.size = 0; }); };

// 1) The dropdown, driven by the live catalogue.
await page.goto(`${base}/manage.html?tab=arch&layout=tabs`, { waitUntil: 'domcontentloaded' });
await page.waitForSelector(SEL, { timeout: 15000 });
await page.waitForFunction((s) => document.querySelector(s)?.dataset.modelCatalog === 'live', SEL, { timeout: 10000 });
const first = await options();
await shotSelect('model-catalog-dropdown.png');

// 2) Manage models… → the dialog.
await page.selectOption(SEL, '__manage__');
await page.waitForSelector('[data-model-manager]', { timeout: 5000 });
const dialog = { rows: await page.$$eval('[data-model-row]', (els) => els.map((e) => e.dataset.modelRow)), defaultChecked: await page.$eval('[data-model-default="claude-fable-5-1"]', (r) => r.checked), selectValueWhileOpen: await page.$eval(SEL, (s) => s.value) };
// 3) Add a model and save: the open dropdown gains it, no reload.
await page.fill('[data-model-add-id]', 'claude-fable-5-3');
await page.fill('[data-model-add-label]', 'Fable 5.3');
await page.fill('[data-model-add-notes]', 'added from the dialog');
await page.click('[data-model-add-submit]');
await page.waitForSelector('[data-model-row="claude-fable-5-3"]');
await (await page.$('[data-model-manager]')).screenshot({ path: path.join(OUT, 'model-catalog-dialog.png') });
await page.click('[data-model-save]');
await page.waitForFunction(() => !document.querySelector('[data-model-manager]'), null, { timeout: 10000 });
await page.waitForFunction((s) => [...document.querySelectorAll(`${s} option`)].some((o) => o.value === 'claude-fable-5-3'), SEL, { timeout: 10000 });
const added = { options: await options(), put: puts[0] };
await shotSelect('model-catalog-added.png');
// 4) Pick it: posted as the arch's model, exactly as typed.
await page.selectOption(SEL, 'claude-fable-5-3');
await page.waitForFunction(() => document.querySelector('.arch__composer-row select.chat__model')?.value === 'claude-fable-5-3', null, { timeout: 10000 });
const picked = { archPost: archPosts.at(-1), value: await page.$eval(SEL, (s) => s.value) };
// 5) Remove it and save; then reload — the saved list is what the page starts from.
await page.selectOption(SEL, '__manage__');
await page.waitForSelector('[data-model-remove="claude-fable-5-3"]');
await page.click('[data-model-remove="claude-fable-5-3"]');
await page.click('[data-model-save]');
await page.waitForFunction(() => !document.querySelector('[data-model-manager]'), null, { timeout: 10000 });
archModel = 'claude-fable-5-1';
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForSelector(SEL, { timeout: 15000 });
await page.waitForFunction((s) => document.querySelector(s)?.dataset.modelCatalog === 'live', SEL, { timeout: 10000 });
const reloaded = await options();
await browser.close();
await server.close();

const has = (opts, id) => opts.some((o) => o.value === id);
const checks = {
  seededFamilyOffered: ['claude-fable-5-2', 'claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5', 'claude-fable-5-1', 'gpt-6-astra'].every((id) => has(first, id)),
  manageEntryLast: first.at(-1)?.value === '__manage__' && first.some((o) => o.value === '__custom__'),
  defaultMarkedFable51: first.find((o) => o.value === 'claude-fable-5-1')?.text.includes('(default)') && !first.find((o) => o.value === 'claude-fable-5-2')?.text.includes('(default)'),
  dialogShowsTheCatalogue: dialog.rows.length === 9 && dialog.rows[0] === 'claude-fable-5-2' && dialog.defaultChecked && dialog.selectValueWhileOpen !== '__manage__',
  savePutsWholeListAndDropdownFollows: added.put?.models?.length === 10 && added.put.models.at(-1).id === 'claude-fable-5-3' && added.put.models.at(-1).label === 'Fable 5.3' && added.put.models.at(-1).notes === 'added from the dialog' && added.put.defaultId === 'claude-fable-5-1' && has(added.options, 'claude-fable-5-3'),
  pickedPostsExactId: picked.archPost?.model === 'claude-fable-5-3' && picked.value === 'claude-fable-5-3',
  removedAndPersisted: puts.length === 2 && puts[1].models.length === 9 && !has(reloaded, 'claude-fable-5-3') && has(reloaded, 'claude-fable-5-2'),
  noPageErrors: errs.length === 0,
};
console.log(JSON.stringify({ first: first.map((o) => o.value), dialog, added: { put: added.put && { n: added.put.models.length, last: added.put.models.at(-1), defaultId: added.put.defaultId }, has53: has(added.options, 'claude-fable-5-3') }, picked, reloaded: reloaded.map((o) => o.value), errs, checks }, null, 2));
process.exit(Object.values(checks).every(Boolean) ? 0 : 1);
