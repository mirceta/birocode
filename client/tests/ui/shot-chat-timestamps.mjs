// Evidence for fleet task 1169c526 (timestamps in chat): the arch chat rendered by the REAL
// Management bundle over an hour-plus goal conversation. Shows the four required elements — a
// corner HH:mm on every bubble, a "+N min" gap badge on a long quiet stretch, a day divider
// when the day changes, the hover tooltip (full date-time + seconds), and the first→last total
// elapsed. The per-message `timestamp` is what the real transcript endpoints already serialize.
//
//   node tests/ui/shot-chat-timestamps.mjs
// Output: docs/screenshots/chat-timestamps-{conversation,tooltip}.png
// Asserts: a stamp on each timed bubble; a gap badge; a day divider; the elapsed total; the tooltip.

import path from 'node:path';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import react from '@vitejs/plugin-react';
import { chromium } from 'playwright';

const clientRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const OUT = path.resolve(clientRoot, '..', 'docs', 'screenshots');
mkdirSync(OUT, { recursive: true });

// A goal loop over ~19 h: fast back-and-forth (no badge), a 14-min gap, a 70-min gap, then the
// next morning (day divider). Local-time construction so the rendered HH:mm is stable.
const L = (y, mo, d, h, mi, s = 0) => new Date(y, mo, d, h, mi, s).toISOString();
const messages = [
  { role: 'user', text: 'arch, run a goal: get the nightly invoice export working across prg and web-flow, verify one real export lands.', actor: 'human', timestamp: L(2026, 11, 4, 14, 2, 10) },
  { role: 'assistant', text: 'Plan declared (4 steps). Dispatching the exporter scaffold to **prg** now and will poll for its closing line.', timestamp: L(2026, 11, 4, 14, 2, 55) },
  { role: 'assistant', text: 'prg is still building the CLI — waiting for its turn to finish before I wire the trigger.', timestamp: L(2026, 11, 4, 14, 3, 40) },
  { role: 'assistant', text: 'prg finished: the exporter CLI builds and runs on a sample. Marking step 1 done; sending the trigger brief to web-flow.', timestamp: L(2026, 11, 4, 14, 17, 55) },
  { role: 'user', text: 'which storage bucket should it write to?', actor: 'human', timestamp: L(2026, 11, 4, 15, 28, 5) },
  { role: 'assistant', text: 'Noted — using the `invoices-nightly` bucket. Step 3 unblocked; web-flow is wiring the nightly trigger.', timestamp: L(2026, 11, 4, 15, 29, 0) },
  { role: 'assistant', text: 'Nightly trigger is wired and armed. Nothing more runs until tonight; I will verify a real export in the morning.', timestamp: L(2026, 11, 4, 15, 41, 20) },
  { role: 'assistant', text: 'Verified: one real nightly export landed in `invoices-nightly` at 02:07. All 4 steps done — goal complete. LOOP_DONE.', timestamp: L(2026, 11, 5, 9, 12, 0) },
];

const archState = {
  conversation: { id: '@arch:goalnite', name: 'Nightly invoice export' }, key: '@arch:goalnite',
  scope: { repoIds: [], fleet: [] }, managed: [], fleet: { sources: [], acceptSends: false, acceptUpgrades: false, acceptProvisioning: false },
  home: { path: 'C:/…/arch-home', exists: true, commits: [] }, session: { sessionId: 's1', transcriptPath: null, run: null },
  claimWindowMinutes: 120, drivenQuietSeconds: 300, maxRunningGoals: 50, goalAutoArchiveDays: 7,
  disallowedTools: [], goal: null, model: null, conversations: [{ id: '@arch:goalnite', name: 'Nightly invoice export', isDefault: false, createdAt: Date.now(), sessionId: 's1', running: false, busy: false, goal: null }],
};
function mock(p) {
  const t = {
    '/api/auth/check': { authenticated: true },
    '/api/arch': archState,
    '/api/arch/messages': { sessionId: 's1', messages, total: messages.length },
    '/api/arch/conversations': { conversations: archState.conversations },
    '/api/arch/goals': { goals: [] },
    '/api/arch/tool-calls': { toolCalls: [] },
    '/api/autopilot/loops': { loops: [] },
    '/api/notes': [], '/api/tasks': { session: { run: null } }, '/api/prompts': { prompts: [] },
    '/api/taskgraph': { nodes: [], edges: [], machines: [], integrity: { flagged: [] } },
    '/api/proxy': { settings: { role: 'home', allowClients: [], targets: [] }, addresses: [], port: 5099 },
  };
  return t[p] ?? {};
}

const server = await createServer({ root: clientRoot, configFile: false, logLevel: 'error', plugins: [react()], define: { __BUILD_TIME__: '"shot"' }, server: { host: '127.0.0.1', port: 0 } });
await server.listen();
const base = `http://127.0.0.1:${server.httpServer.address().port}`;
const browser = await chromium.launch().catch(() => chromium.launch({ channel: 'chrome' }));
const ctx = await browser.newContext({ viewport: { width: 1180, height: 1000 }, deviceScaleFactor: 2 });
await ctx.addInitScript(() => { localStorage.setItem('manageapp.layout', 'tabs'); localStorage.setItem('claudeweb_ui_mode', 'advanced'); });
await ctx.route((u) => u.pathname.startsWith('/api/'), (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(mock(new URL(r.request().url()).pathname)) }));
const page = await ctx.newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(e.message));
await page.goto(`${base}/manage.html?tab=arch&layout=tabs`, { waitUntil: 'domcontentloaded' });
await page.waitForSelector('.msg__time', { timeout: 60000 });
await page.waitForTimeout(500);

const snap = await page.evaluate(() => ({
  stamps: [...document.querySelectorAll('.msg__time')].map((e) => e.textContent),
  gaps: [...document.querySelectorAll('.msg-gap span')].map((e) => e.textContent),
  days: [...document.querySelectorAll('.msg-day span')].map((e) => e.textContent),
  elapsed: document.querySelector('.msg-elapsed')?.textContent?.trim() || null,
  tooltip: document.querySelector('.msg__time')?.getAttribute('data-full') || null,
}));
await page.screenshot({ path: path.join(OUT, 'chat-timestamps-conversation.png'), fullPage: true });

// Hover a timestamp to show the tooltip, then screenshot that corner.
const stamp = page.locator('.msg__time').nth(3);
await stamp.hover();
await page.waitForTimeout(250);
await page.screenshot({ path: path.join(OUT, 'chat-timestamps-tooltip.png') });

await ctx.close();
await browser.close();
await server.close();

const result = {
  everyTimedBubbleStamped: snap.stamps.length === messages.length && snap.stamps.every((s) => /^\d{2}:\d{2}$/.test(s)),
  gapBadgeShown: snap.gaps.some((g) => /^\+\d/.test(g)),
  dayDividerShown: snap.days.length >= 1 && /Dec 2026/.test(snap.days[0]),
  elapsedTotalShown: !!snap.elapsed && /total/.test(snap.elapsed),
  tooltipHasFullDateTime: !!snap.tooltip && /\d{2}:\d{2}:\d{2}$/.test(snap.tooltip),
  noPageErrors: errs.length === 0,
};
console.log(JSON.stringify({ snap, errs: errs.slice(0, 5), result }, null, 1));
const failed = Object.entries(result).filter(([, v]) => !v).map(([k]) => k);
if (failed.length) { console.error('FAILED:', failed.join(', ')); process.exit(1); }
