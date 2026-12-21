// Evidence for openspec theme-toggle: the REAL studio page (client/index.html through a Vite dev
// server, mocked /api) — the header toggle flips data-theme light → dark, the choice survives a
// reload, and the OS preference is honoured when nothing is stored. Screenshots light + dark.
//
//   node tests/ui/shot-theme-toggle.mjs
// Output: docs/screenshots/theme-{light,dark}.png. Exit 0 = every check passed.

import path from 'node:path';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import react from '@vitejs/plugin-react';
import { chromium } from 'playwright';

const clientRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const OUT = path.resolve(clientRoot, '..', 'docs', 'screenshots');
mkdirSync(OUT, { recursive: true });

const REPO = 'r1';
const transcript = [
  { role: 'user', actor: 'human', text: 'find all local apps in the repository and register them here', timestamp: new Date(Date.now() - 600_000).toISOString() },
  { role: 'assistant', text: 'Done. Three local apps were found and registered for this repo:\n\n- **Homepage** on :5305\n- **OpenSpec-port Control Room** on :5310\n- **Global-exposure Example** on :5200\n\n```\nnpm --prefix client run build\n```', timestamp: new Date(Date.now() - 540_000).toISOString() },
];
const json = {
  '/api/auth/check': { authenticated: true },
  '/api/repos': [{ id: REPO, name: 'birocode', path: 'C:/repos/birocode', isSelf: false, visibility: 'basic' }],
  '/api/dock': [], '/api/dock/stash': [], '/api/runs': {},
  '/api/sessions': { sessions: [{ id: 's1', title: 'local apps', updatedAt: new Date().toISOString() }] },
  '/api/sessions/s1/messages': transcript,
  '/api/settings/ui': {}, '/api/flags': { flags: [] }, '/api/notes': [], '/api/prompts': { prompts: [] },
  '/api/autopilot/loops': { loops: [] },
};
const apiPlugin = {
  name: 'mock-api',
  configureServer(s) {
    s.middlewares.use((req, res, next) => {
      const u = new URL(req.url, 'http://x');
      if (!u.pathname.startsWith('/api/')) return next();
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify(json[u.pathname] ?? {}));
    });
  },
};

const server = await createServer({ root: clientRoot, configFile: false, logLevel: 'error', plugins: [apiPlugin, react()], define: { __BUILD_TIME__: '"shot"' }, server: { host: '127.0.0.1', port: 0 } });
await server.listen();
const base = `http://127.0.0.1:${server.httpServer.address().port}`;
const browser = await chromium.launch().catch(() => chromium.launch({ channel: 'chrome' }));
const errs = [];
const result = {};
const read = (page) => page.evaluate(() => ({
  theme: document.documentElement.dataset.theme || null,
  stored: localStorage.getItem('claudeweb_theme'),
  btn: document.querySelector('[data-theme-toggle]')?.dataset.themeToggle || null,
  bodyBg: getComputedStyle(document.body).backgroundColor,
  headerBg: getComputedStyle(document.querySelector('.app-header')).backgroundColor,
  text: getComputedStyle(document.querySelector('.app-header__title')).color,
}));

try {
  // 1. Light OS, nothing stored → light; toggle → dark; reload → still dark.
  const ctx = await browser.newContext({ viewport: { width: 390, height: 780 }, deviceScaleFactor: 2, colorScheme: 'light' });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errs.push(e.message));
  await page.goto(`${base}/studio`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('[data-theme-toggle]', { timeout: 60000 });
  await page.waitForSelector('.msg--assistant', { timeout: 60000 }).catch(() => {});
  await page.waitForTimeout(400);
  const light = await read(page);
  await page.screenshot({ path: path.join(OUT, 'theme-light.png') });
  await page.click('[data-theme-toggle]');
  await page.waitForTimeout(300);
  const dark = await read(page);
  await page.screenshot({ path: path.join(OUT, 'theme-dark.png') });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForSelector('[data-theme-toggle]', { timeout: 60000 });
  const afterReload = await read(page);
  // Desktop dark shot too.
  const deskCtx = await browser.newContext({ viewport: { width: 1180, height: 820 }, deviceScaleFactor: 2, colorScheme: 'light' });
  await deskCtx.addInitScript(() => localStorage.setItem('claudeweb_theme', 'dark'));
  const desk = await deskCtx.newPage();
  desk.on('pageerror', (e) => errs.push(e.message));
  await desk.goto(`${base}/studio`, { waitUntil: 'domcontentloaded' });
  await desk.waitForSelector('.msg--assistant', { timeout: 60000 }).catch(() => {});
  await desk.waitForTimeout(400);
  await desk.screenshot({ path: path.join(OUT, 'theme-dark-desktop.png') });
  await deskCtx.close();
  await ctx.close();

  // 2. Dark OS, nothing stored → dark by default.
  const osDark = await browser.newContext({ viewport: { width: 390, height: 780 }, colorScheme: 'dark' });
  const p2 = await osDark.newPage();
  p2.on('pageerror', (e) => errs.push(e.message));
  await p2.goto(`${base}/studio`, { waitUntil: 'domcontentloaded' });
  await p2.waitForSelector('[data-theme-toggle]', { timeout: 60000 });
  const osDefault = await read(p2);
  await osDark.close();

  Object.assign(result, {
    light, dark, afterReload, osDefault,
    startsLight: light.theme === 'light' && light.btn === 'light',
    togglesToDark: dark.theme === 'dark' && dark.stored === 'dark' && dark.bodyBg !== light.bodyBg && dark.headerBg !== light.headerBg,
    persists: afterReload.theme === 'dark',
    followsOsDark: osDefault.theme === 'dark' && osDefault.stored === null,
  });
} finally {
  await browser.close();
  await server.close();
}
const failed = ['startsLight', 'togglesToDark', 'persists', 'followsOsDark'].filter((k) => !result[k]);
if (errs.length) failed.push('pageErrors');
console.log(JSON.stringify({ result, errs: errs.slice(0, 5), failed }, null, 1));
if (failed.length) process.exit(1);
