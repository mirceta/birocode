// Evidence for fleet task d59a8068: a Kanban card with a ★ Boss leg and the associated arch
// conversation + goal conversation chips, rendered by the REAL Management bundle (Vite). Mocks a
// card with two legs (one boss) plus archConversationId / goalId, and /api/arch/conversations so
// the chips resolve to a name + state. Opens the card to show the boss toggle and the two chips.
//
//   node tests/ui/shot-kanban-boss-associations.mjs
// Output: docs/screenshots/kanban-boss-associations.png
// Asserts: the ★ Boss badge; a per-leg boss toggle; the arch + goal chips with names; and that a
// double-click on each chip fires the open-conversation / open-goal event.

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

const card = {
  id: 'card-effort-1', title: 'Nightly invoice exporter — cross-repo effort', note: 'Driver web-flow drives prg; one real nightly export must land.',
  status: 'doing', x: 40, y: 40, createdAt: now - 3600_000, updatedAt: now - 600_000,
  assignees: [
    { sourceId: null, repoId: 'web-flow-autodev', status: 'doing', role: 'driver', boss: true, branch: 'feat/exporter', updatedAt: now },
    { sourceId: null, repoId: 'prg', status: 'doing', role: 'driven', boss: false, branch: 'feat/nightly', updatedAt: now },
  ],
  archConversationId: '@arch:1a2b3c4d', goalId: 'g7a1b2c3',
};
const conversations = [
  { id: '@arch', name: 'Arch agent', isDefault: true, createdAt: now - 9e6, running: false, busy: false, goal: null },
  { id: '@arch:1a2b3c4d', name: 'Invoice exporter orchestration', isDefault: false, createdAt: now - 4e6, running: true, busy: true, goal: null },
  { id: '@arch:goalnite', name: 'Nightly export goal', isDefault: false, createdAt: now - 3e6, running: false, busy: false, goal: { id: 'g7a1b2c3', state: 'running', archived: false } },
];
function mock(p) {
  const t = {
    '/api/auth/check': { authenticated: true },
    '/api/taskgraph': { nodes: [card], edges: [], machines: [], staleHours: 24, scratch: '', goal: '', goalUpdatedAt: 0, integrity: { checkedAt: now, cards: 1, honest: 1, dishonest: 0, stuck: 0, manual: 0, external: 0, flagged: [] } },
    '/api/arch/conversations': { conversations },
    '/api/arch/fleet/status': { machines: [] },
    '/api/notes': [], '/api/notes?includeConsumed=true': [],
    '/api/tasks': { session: { run: null } }, '/api/prompts': { prompts: [] },
    '/api/proxy': { settings: { role: 'home', allowClients: [], targets: [] }, addresses: [], port: 5099 },
  };
  return t[p] ?? {};
}

const server = await createServer({ root: clientRoot, configFile: false, logLevel: 'error', plugins: [react()], define: { __BUILD_TIME__: '"shot"' }, server: { host: '127.0.0.1', port: 0 } });
await server.listen();
const base = `http://127.0.0.1:${server.httpServer.address().port}`;
const browser = await chromium.launch().catch(() => chromium.launch({ channel: 'chrome' }));
const ctx = await browser.newContext({ viewport: { width: 1180, height: 1000 }, deviceScaleFactor: 2 });
await ctx.addInitScript(() => {
  localStorage.setItem('manageapp.layout', 'tabs');
  localStorage.setItem('claudeweb_ui_mode', 'advanced');
  localStorage.setItem('kb.expandAll', '1'); // open cards so the boss toggle + chips show
  window.__events = [];
  for (const ev of ['arch:open-goal', 'arch:open-conversation']) window.addEventListener(ev, (e) => window.__events.push({ type: ev, detail: e.detail }));
});
await ctx.route((u) => u.pathname.startsWith('/api/'), (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(mock(new URL(r.request().url()).pathname)) }));
const page = await ctx.newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(e.message));
await page.goto(`${base}/manage.html?tab=kanban&layout=tabs`, { waitUntil: 'domcontentloaded' });
await page.waitForSelector('.kb__card', { timeout: 60000 });
// Open the card (its full view holds the boss toggle + the association chips).
if (await page.locator('[data-card-association]').count() === 0) {
  await page.locator('.kb__title-text').first().click().catch(() => {});
  await page.waitForTimeout(200);
  if (await page.locator('[data-card-association]').count() === 0) await page.locator('.kb__card').first().click({ position: { x: 30, y: 12 } }).catch(() => {});
}
await page.waitForSelector('[data-card-association]', { timeout: 10000 });
await page.waitForTimeout(400);

const snap = await page.evaluate(() => ({
  bossBadges: document.querySelectorAll('.kb__boss').length,
  bossToggleOn: document.querySelectorAll('.kb__boss-toggle--on').length,
  assocHtml: document.querySelector('[data-card-association]')?.outerHTML?.slice(0, 400) || null,
  archChip: document.querySelector('[data-assoc-arch]')?.textContent?.replace(/\s+/g, ' ').trim() || null,
  goalChip: document.querySelector('[data-assoc-goal]')?.textContent?.replace(/\s+/g, ' ').trim() || null,
}));
await page.screenshot({ path: path.join(OUT, 'kanban-boss-associations.png'), fullPage: true });
// A focused shot of the associated chips row (it sits lower in the opened card).
await page.locator('[data-card-association]').scrollIntoViewIfNeeded().catch(() => {});
await page.waitForTimeout(150);
await page.locator('.kb__card').first().screenshot({ path: path.join(OUT, 'kanban-boss-associations-chips.png') }).catch(() => {});
console.log(JSON.stringify({ snap }, null, 1));

// Double-click each chip → it fires the open event. Both are dispatched in one synchronous tick
// so the first chip's handler (which switches the dashboard tab) does not unmount the second
// before it is clicked.
const events = await page.evaluate(() => {
  for (const sel of ['[data-assoc-goal]', '[data-assoc-arch]']) {
    const el = document.querySelector(sel);
    if (el) el.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true }));
  }
  return window.__events.slice();
});

await ctx.close();
await browser.close();
await server.close();

const result = {
  bossBadgeShown: snap.bossBadges >= 1,
  bossToggleReflectsState: snap.bossToggleOn === 1,
  archChipNamed: !!snap.archChip && /Invoice exporter orchestration/.test(snap.archChip) && /running/.test(snap.archChip),
  goalChipNamed: !!snap.goalChip && /Nightly export goal/.test(snap.goalChip) && /running/.test(snap.goalChip),
  goalDblclickOpens: events.some((e) => e.type === 'arch:open-goal' && e.detail?.goalId === 'g7a1b2c3'),
  archDblclickOpens: events.some((e) => e.type === 'arch:open-conversation' && e.detail?.id === '@arch:1a2b3c4d'),
  noPageErrors: errs.length === 0,
};
console.log(JSON.stringify({ snap, events, errs: errs.slice(0, 5), result }, null, 1));
const failed = Object.entries(result).filter(([, v]) => !v).map(([k]) => k);
if (failed.length) { console.error('FAILED:', failed.join(', ')); process.exit(1); }
