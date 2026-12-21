// Evidence for openspec chat-working-indicator: the REAL repo-agent Chat page (client/index.html
// through a Vite dev server) reattached to a mocked run that never ends — one tool call open for
// the whole shot. Checks the pinned working strip is rendered, animated, counting, naming the step,
// and still there when the transcript is scrolled up; desktop and phone widths.
//
//   node tests/ui/shot-chat-working-bar.mjs
// Output: docs/screenshots/chat-working-bar-{desktop,phone}.png. Exit 0 = every check passed.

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
const started = new Date(Date.now() - 95_000).toISOString(); // the prompt went in 1:35 ago
const PARA = 'Earlier reply text so the transcript is long enough to scroll. '.repeat(8);
const transcript = [
  ...Array.from({ length: 10 }, (_, i) => ({
    role: i % 2 === 0 ? 'user' : 'assistant', actor: i % 2 === 0 ? 'human' : undefined,
    text: i % 2 === 0 ? `Earlier prompt ${i / 2 + 1}` : PARA,
    timestamp: new Date(Date.now() - (20 - i) * 60_000).toISOString(),
  })),
  { role: 'user', actor: 'human', text: 'find all local apps in the repository and register them here', timestamp: started },
];
const json = {
  '/api/auth/check': { authenticated: true },
  '/api/repos': [{ id: REPO, name: 'birocode', path: 'C:/repos/birocode', isSelf: false, visibility: 'basic' }],
  '/api/dock': [], '/api/dock/stash': [],
  '/api/runs': { [REPO]: { status: 'running', sessionId: 's1', lastSeq: 1 } },
  '/api/sessions': { sessions: [] },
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
      if (u.pathname === '/api/chat/stream-multi') { res.statusCode = 404; return res.end(); } // old server → legacy path
      if (u.pathname === '/api/chat/stream') {
        res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store' });
        res.write(`data: ${JSON.stringify({ seq: 1, type: 'tool', id: 't1', name: 'Bash', status: 'start', summary: 'npm --prefix client run build', detail: 'npm --prefix client run build' })}\n\n`);
        return; // never ends: the turn is "still running" for the whole shot
      }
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

async function shot(name, viewport) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errs.push(e.message));
  await page.goto(`${base}/studio`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('[data-working]', { timeout: 60000 });
  const read = () => page.evaluate(() => {
    const bar = document.querySelector('[data-working]');
    const r = bar.getBoundingClientRect();
    const input = document.querySelector('.chat-input textarea')?.getBoundingClientRect();
    return {
      elapsed: bar.querySelector('[data-working-elapsed]')?.textContent,
      step: bar.querySelector('.working__step')?.textContent || '',
      label: bar.querySelector('.working__label')?.textContent,
      runnerAnim: getComputedStyle(bar.querySelector('.working__runner')).animationName,
      dotAnim: getComputedStyle(bar.querySelector('.working__dot')).animationName,
      runnerLeft: getComputedStyle(bar.querySelector('.working__runner')).left,
      top: Math.round(r.top), bottom: Math.round(r.bottom), inputTop: input ? Math.round(input.top) : null, vh: innerHeight,
    };
  });
  const a = await read();
  await page.waitForTimeout(1600);
  const b = await read();
  // Scroll the transcript to the top: the strip must stay.
  await page.evaluate(() => { const el = document.querySelector('.chat__scroll'); if (el) el.scrollTop = 0; });
  await page.waitForTimeout(300);
  const c = await read();
  await page.screenshot({ path: path.join(OUT, `chat-working-bar-${name}.png`) });
  result[name] = {
    a, b,
    rendered: !!a.label,
    animated: a.runnerAnim === 'working-slide' && a.runnerLeft !== b.runnerLeft,
    counting: a.elapsed !== b.elapsed && /^[0-9]+:[0-9][0-9]$/.test(a.elapsed),
    namesStep: /^Bash npm --prefix client run build$/.test(a.step),
    pinnedAboveComposer: a.bottom <= (a.inputTop ?? a.vh) + 1 && a.bottom > a.vh * 0.5,
    staysWhenScrolledUp: !!c.label,
  };
  await ctx.close();
}

try {
  await shot('desktop', { width: 1180, height: 820 });
  await shot('phone', { width: 390, height: 780 });
} finally {
  await browser.close();
  await server.close();
}
const failed = Object.entries(result).flatMap(([n, r]) => Object.entries(r).filter(([k, v]) => k !== 'a' && k !== 'b' && !v).map(([k]) => `${n}.${k}`));
if (errs.length) failed.push('pageErrors');
console.log(JSON.stringify({ result, errs: errs.slice(0, 5), failed }, null, 1));
if (failed.length) process.exit(1);
