// Fleet task 850304ab — the goal conversation's busy banner must never cover the composer. Isolated lab hub with a
// sanitized copy of the live arch.json (lab.ps1: HUB, HUBPW, OUT; PHASE = before | after). For the REAL running goal
// eb821d31 (1578-char goal text) and the other states (short running, held, done), desktop + phone width, light +
// dark: is the composer's textarea on screen and the topmost element at its centre (not covered)? After the fix also:
// one line banner + "more" toggle, and a typed message is queued for the running goal ("queued (n)").
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

const { HUB, HUBPW, OUT } = process.env;
const PHASE = process.env.PHASE || 'after';
const BASE = `${HUB}/api/localview/c7a98bafdf4d433d990f870a0eda8725/app/events-feed/manage/?tab=subagents&layout=tabs`;
const SHOTS = path.join(OUT, `shots-${PHASE}`);
fs.mkdirSync(SHOTS, { recursive: true });
for (const f of fs.readdirSync(SHOTS)) fs.unlinkSync(path.join(SHOTS, f));
const out = { phase: PHASE, checks: [] };
const check = (name, ok, detail) => { out.checks.push({ name, ok: !!ok, detail: detail === undefined ? undefined : String(detail).slice(0, 400) }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail !== undefined ? '  — ' + String(detail).slice(0, 200) : ''}`); if (!ok) out.failed = true; };
const url_conv = (u) => { try { return new URL(u).searchParams.get('conv'); } catch { return null; } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const b = await chromium.launch();
try {
  const login = await b.newContext();
  const lp = await login.newPage();
  await lp.request.fetch(HUB + '/api/auth/login', { method: 'POST', data: { password: HUBPW } });
  const convs = ((await (await lp.request.fetch(HUB + '/api/arch/conversations')).json()).conversations || []);
  const conv = (gid) => convs.find((c) => c.goal?.id?.startsWith(gid));
  // Real goals from the copied store; the lab only adjusts what the dashboard is TOLD about two of them (see route).
  const cases = [
    ['eb821d31-long-running', conv('eb821d31'), { busy: true }],
    ['short-running', conv('98ee7965'), { busy: true, goal: 'Short goal: check that prg builds on main' }],
    ['held-needs-human', conv('64b88053'), { busy: false, state: 'running', loopStatus: 'escalate', stopReason: 'needs-human' }],
    ['done', conv('d8690ed8'), {}],
  ].filter(([, c]) => c);
  const tweakOf = new Map(cases.map(([, c, t]) => [c.id, t]));
  console.log('cases:', cases.map(([k, c]) => `${k}=${c.goal.id}/${c.goal.state}/${(c.goal.goal || '').length}ch`).join(', '));
  await login.close();

  for (const [vw, vh, tag] of [[1500, 900, 'desktop'], [390, 844, 'phone']]) {
    for (const scheme of ['light', 'dark']) {
      if (tag === 'phone' && scheme === 'dark') continue;
      const ctx = await b.newContext({ viewport: { width: vw, height: vh }, colorScheme: scheme });
      await ctx.addInitScript(() => { try { localStorage.setItem('claudeweb_ui_mode', 'advanced'); localStorage.setItem('manageapp.subagentsFilter', 'all'); } catch {} });
      const page = await ctx.newPage();
      // The lab copies no loops (nothing may run), so the server reports a running goal as not busy. Show the
      // dashboard what the live hub shows: busy = true for a running goal; everything else is the server's own answer.
      await page.route((url) => url.pathname.endsWith('/api/arch'), async (route) => {
        const resp = await route.fetch();
        let body = await resp.json();
        const t = tweakOf.get(url_conv(route.request().url()));
        if (t && body?.goal) body = { ...body, busy: !!t.busy, goal: { ...body.goal, ...(t.goal ? { goal: t.goal } : {}), ...(t.state ? { state: t.state } : {}), ...(t.loopStatus ? { loopStatus: t.loopStatus, stopReason: t.stopReason } : {}) } };
        await route.fulfill({ response: resp, json: body });
      });
      await page.request.fetch(HUB + '/api/auth/login', { method: 'POST', data: { password: HUBPW } });
      await page.goto(BASE);
      for (const [name, conv] of cases) {
        if ((scheme === 'dark' || tag === 'phone') && name !== 'eb821d31-long-running' && name !== 'held-needs-human') continue;
        await page.locator(`[data-subagent="${conv.id}"]`).click({ timeout: 20000 });
        await page.locator('[data-goal-tab="chat"]').click({ timeout: 10000 }).catch(() => {});
        const ta = page.locator('.arch__composer textarea').last();
        await ta.waitFor({ timeout: 15000 }).catch(() => {});
        await sleep(700);
        await ta.scrollIntoViewIfNeeded().catch(() => {});
        const m = await page.evaluate(() => {
          const t = [...document.querySelectorAll('.arch__composer textarea')].pop();
          if (!t) return { present: false };
          const r = t.getBoundingClientRect();
          const cx = r.left + r.width / 2; const cy = r.top + Math.min(r.height / 2, 12);
          const top = document.elementFromPoint(cx, cy);
          const banner = document.querySelector('[data-goal-busy-banner]');
          return { present: true, h: Math.round(r.height), w: Math.round(r.width), top: Math.round(r.top), inView: r.top >= 0 && r.bottom <= window.innerHeight && r.height > 20, onTop: top === t || t.contains(top), bannerH: banner ? Math.round(banner.getBoundingClientRect().height) : 0 };
        });
        check(`${tag} ${scheme} · ${name} (${conv.goal.state}): the composer textarea is visible and not covered`, m.present && m.inView && m.onTop, JSON.stringify(m));
        await page.screenshot({ path: path.join(SHOTS, `${tag}-${scheme}-${name}.png`) });
        if (name === 'held-needs-human') check(`${tag} ${scheme} · held: the composer SENDS (no queue button, no busy banner)`, (await page.locator('[data-queue-goal]').count()) === 0 && (await page.locator('[data-goal-busy-banner]').count()) === 0);
        if (name === 'short-running' && PHASE === 'after') check('short goal text: the one-line banner shows it whole', /Short goal: check that prg builds on main/.test(await page.locator('[data-goal-busy-banner]').textContent().catch(() => '')));
        if (PHASE === 'after' && name === 'eb821d31-long-running' && tag === 'desktop' && scheme === 'light') {
          check('banner is one line (≤ 44 px) for the 1578-char goal', m.bannerH > 0 && m.bannerH <= 44, `banner ${m.bannerH}px`);
          const more = page.locator('[data-goal-banner-more]');
          if (await more.count()) {
            await more.click(); await sleep(300);
            const full = await page.locator('[data-goal-banner-full]').textContent().catch(() => '');
            const still = await page.evaluate(() => { const t = [...document.querySelectorAll('.arch__composer textarea')].pop(); const r = t.getBoundingClientRect(); const top = document.elementFromPoint(r.left + r.width / 2, r.top + 8); return top === t && r.bottom <= window.innerHeight; });
            check('"more" shows the full goal text, scrollable, and the composer stays usable', (full || '').length > 1000 && still, `${(full || '').length} chars, composer ok=${still}`);
            await page.screenshot({ path: path.join(SHOTS, `${tag}-${scheme}-${name}-expanded.png`) });
            await more.click();
          } else check('banner has a "more" toggle', false);
          await ta.fill('Lab: please also add a short summary at the end (queued while running).');
          await page.locator('[data-queue-goal]').click();
          const q = await page.locator('[data-goal-queued]').textContent({ timeout: 8000 }).catch(() => null);
          check('typing while RUNNING queues the message; the banner shows "queued (n)"', /queued \(\d+\)/.test(q || ''), q);
          await page.screenshot({ path: path.join(SHOTS, `${tag}-${scheme}-${name}-queued.png`) });
        }
      }
      // The siblings: the same chat component on the Management Arch tab and the studio Arch tab (desktop + phone, light).
      if (scheme === 'light') {
        for (const [where, url] of [['management Arch tab', BASE.replace('tab=subagents', 'tab=arch')], ['studio Arch tab', `${HUB}/studio/arch`]]) {
          await page.goto(url);
          const ta = page.locator('.arch__composer textarea').last();
          await ta.waitFor({ timeout: 20000 }).catch(() => {});
          await sleep(800);
          await ta.scrollIntoViewIfNeeded().catch(() => {});
          const ok = await page.evaluate(() => { const t = [...document.querySelectorAll('.arch__composer textarea')].pop(); if (!t) return false; const r = t.getBoundingClientRect(); const top = document.elementFromPoint(r.left + r.width / 2, r.top + 8); return r.top >= 0 && r.bottom <= window.innerHeight && (top === t || t.contains(top)); });
          check(`${tag} · ${where}: the composer is visible and not covered`, ok);
          await page.screenshot({ path: path.join(SHOTS, `${tag}-${where.replace(/\s+/g, '-')}.png`) });
        }
      }
      await ctx.close();
    }
  }
} catch (e) {
  check('lab ran to the end', false, e.stack || e.message);
} finally {
  await b.close();
}
out.passed = out.checks.filter((c) => c.ok).length; out.total = out.checks.length;
fs.writeFileSync(path.join(OUT, `result-${PHASE}.json`), JSON.stringify(out, null, 2));
console.log(`@@RESULT@@ ${PHASE} ${out.passed}/${out.total}`);
