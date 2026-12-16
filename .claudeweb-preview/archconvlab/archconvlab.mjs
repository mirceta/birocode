// openspec arch-tab-conversation-list — the Arch tab's conversation list, live on an isolated lab harness
// (lab.ps1: HUB, HUBPW, OUT, LABDATA, PHASE). No turn is run.
//  seed  — create four conversations over the API (three plain, one that will carry a goal);
//  edit  — harness stopped: backdate two plain ones by 5 h, give the fourth a finished goal (arch.json);
//  check — the browser: list on the left / conversation on the right, Active | All · n more | Archived,
//          archive + unarchive, ＋ New, no toolbar ＋, the goal conversation only in Subagents, the old
//          arch:<id> tab key routed to the right tab.
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

const { HUB, HUBPW, OUT, LABDATA, PHASE } = process.env;
const SEED = path.join(OUT, 'seed.json');
const STORE = path.join(LABDATA, 'arch.json');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

if (PHASE === 'edit') {
  const seed = JSON.parse(fs.readFileSync(SEED, 'utf8'));
  const raw = fs.readFileSync(STORE, 'utf8').replace(/^﻿/, '');
  const d = JSON.parse(raw);
  const now = Date.now();
  const byId = (id) => d.Conversations.find((c) => c.Id === id);
  for (const id of [seed.old1, seed.old2]) { byId(id).CreatedAt = now - 5 * 3600 * 1000; byId(id).LastActiveAt = 0; }
  const g = byId(seed.goal);
  Object.assign(g, { GoalId: 'lab00001', GoalText: 'LAB goal: a finished goal conversation', GoalState: 'done', GoalStartedAt: now - 7200000, GoalEndedAt: now - 7000000, GoalStartedBy: 'operator', GoalOutcome: 'done' });
  fs.writeFileSync(STORE, JSON.stringify(d, null, 2));
  console.log('edited', STORE, 'conversations:', d.Conversations.length);
  process.exit(0);
}

const out = { checks: [] };
const check = (name, ok, detail) => { out.checks.push({ name, ok: !!ok, detail: detail === undefined ? undefined : String(detail).slice(0, 400) }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail !== undefined ? '  — ' + String(detail).slice(0, 200) : ''}`); if (!ok) out.failed = true; };

const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 1500, height: 900 } });
await ctx.addInitScript(() => { try { localStorage.setItem('claudeweb_ui_mode', 'advanced'); } catch {} });
const page = await ctx.newPage();
const errors = []; page.on('pageerror', (e) => errors.push(e.message));
const api = async (p, init) => { const r = await page.request.fetch(HUB + p, init); let j = null; try { j = await r.json(); } catch {} return { status: r.status(), body: j }; };
const post = (p, data) => api(p, { method: 'POST', data: data || {} });
const convs = async () => (await api('/api/arch/conversations')).body.conversations || [];

try {
  check('logs in', (await post('/api/auth/login', { password: HUBPW })).status === 200);

  if (PHASE === 'seed') {
    const mk = async (name) => (await post('/api/arch/conversations', { name })).body.conversation.id;
    const seed = { fresh: await mk('Release notes draft'), old1: await mk('Old: fleet naming'), old2: await mk('Old: pricing ideas'), goal: await mk('goal host') };
    fs.writeFileSync(SEED, JSON.stringify(seed));
    check('seeded four conversations', (await convs()).length === 5, JSON.stringify(seed));
  } else {
    const seed = JSON.parse(fs.readFileSync(SEED, 'utf8'));
    const SHOTS = path.join(OUT, 'shots'); fs.mkdirSync(SHOTS, { recursive: true });
    for (const f of fs.readdirSync(SHOTS)) fs.unlinkSync(path.join(SHOTS, f));
    const self = ((await api('/api/repos')).body || []).find((r) => r.isSelf);
    const BASE = `${HUB}/api/localview/${self.id}/app/events-feed/manage/`;
    const rows = () => page.locator('[data-arch-conv]').evaluateAll((l) => l.map((e) => e.getAttribute('data-arch-conv')));

    // ---- API: the list carries the new fields; archive rules.
    const list = await convs();
    check('API: every conversation reports archived + lastActiveAt', list.every((c) => typeof c.archived === 'boolean' && typeof c.lastActiveAt === 'number'));
    check('API: the default conversation refuses archive', (await post('/api/arch/conversations/%40arch/archive')).status === 400);
    check('API: a goal conversation refuses conversation-archive', (await post(`/api/arch/conversations/${encodeURIComponent(seed.goal)}/archive`)).status === 400);
    check('API: an unknown conversation is 404', (await post('/api/arch/conversations/%40arch%3Anope0000/archive')).status === 404);

    // ---- The Arch tab: list left, conversation right.
    await page.goto(`${BASE}?tab=arch&layout=tabs`);
    await page.locator('[data-arch-conv-list]').waitFor({ timeout: 30000 });
    await sleep(1200);
    check('toolbar: no ＋ button in the tab strip', (await page.locator('nav [data-new-conv]').count()) === 0);
    check('toolbar: no per-conversation tab', (await page.locator('[data-tab^="arch:"]').count()) === 0);
    check('Active lists the default and the fresh one only', JSON.stringify(await rows()) === JSON.stringify(['@arch', seed.fresh]), JSON.stringify(await rows()));
    check('the default conversation is shown on the right first', (await page.locator('[data-arch-conv-shown]').getAttribute('data-arch-conv-shown')) === '@arch');
    check('All button says "· 2 more"', /2 more/.test(await page.locator('[data-arch-conv-filter-btn="all"]').innerText()));
    check('no Archived button while nothing is archived', (await page.locator('[data-arch-conv-filter-btn="archived"]').count()) === 0);
    check('the goal conversation is not in the Arch list', !(await rows()).includes(seed.goal));
    await page.screenshot({ path: path.join(SHOTS, '1-arch-active.png') });

    await page.locator(`[data-arch-conv="${seed.fresh}"]`).click();
    await sleep(1500);
    check('clicking a row opens it on the right', (await page.locator('[data-arch-conv-shown]').getAttribute('data-arch-conv-shown')) === seed.fresh);
    check('the right side is that conversation\'s Arch view', (await page.locator(`.sa__conv [data-conv="${seed.fresh}"]`).count()) === 1);
    await page.screenshot({ path: path.join(SHOTS, '2-row-selected.png') });

    await page.locator('[data-arch-conv-filter-btn="all"]').click();
    await sleep(500);
    check('All lists four (default + three plain), default first', (await rows()).length === 4 && (await rows())[0] === '@arch', JSON.stringify(await rows()));
    check('no archive button on the default row', (await page.locator('[data-archive-conv="@arch"]').count()) === 0);
    await page.screenshot({ path: path.join(SHOTS, '3-all.png') });

    // ---- Archive one, see it leave; Archived filter; unarchive.
    await page.locator(`[data-archive-conv="${seed.old1}"]`).click();
    await page.locator(`[data-arch-conv="${seed.old1}"]`).waitFor({ state: 'detached', timeout: 8000 }).catch(() => {});
    check('archive: the row leaves All', !(await rows()).includes(seed.old1), JSON.stringify(await rows()));
    check('archive: stored on the server', (await convs()).find((c) => c.id === seed.old1)?.archived === true);
    check('Archived button appears with "· 1"', /Archived · 1/.test(await page.locator('[data-arch-conv-filter-btn="archived"]').innerText().catch(() => '')));
    await page.locator('[data-arch-conv-filter-btn="archived"]').click();
    await sleep(500);
    check('Archived lists only the archived one', JSON.stringify(await rows()) === JSON.stringify([seed.old1]), JSON.stringify(await rows()));
    await page.screenshot({ path: path.join(SHOTS, '4-archived.png') });
    await page.reload(); await page.locator('[data-arch-conv-list]').waitFor(); await sleep(1000);
    check('the filter is remembered across a reload', (await page.locator('[data-arch-conv-filter]').getAttribute('data-arch-conv-filter')) === 'archived');
    await page.locator(`[data-unarchive-conv="${seed.old1}"]`).click();
    await sleep(1200);
    check('unarchive: stored on the server', (await convs()).find((c) => c.id === seed.old1)?.archived === false);
    await page.locator('[data-arch-conv-filter-btn="all"]').click(); await sleep(400);
    check('unarchive: back under All', (await rows()).includes(seed.old1));

    // ---- ＋ New, from the list.
    page.once('dialog', (d) => d.accept('Lab: new from the list'));
    await page.locator('[data-arch-conv-list] [data-new-conv]').click();
    await sleep(2000);
    const created = (await convs()).find((c) => c.name === 'Lab: new from the list');
    check('＋ New creates a conversation', !!created);
    check('＋ New selects it on the right', created && (await page.locator('[data-arch-conv-shown]').getAttribute('data-arch-conv-shown')) === created.id);
    await page.locator('[data-arch-conv-filter-btn="active"]').click(); await sleep(400);
    check('a just-created conversation is Active', created && (await rows()).includes(created.id));
    await page.screenshot({ path: path.join(SHOTS, '5-new.png') });

    // ---- Subagents: only the goal conversation.
    await page.goto(`${BASE}?tab=subagents&layout=tabs`);
    await page.locator('[data-subagents-list]').waitFor({ timeout: 30000 });
    await page.locator('[data-subagents-filter-btn="all"]').click().catch(() => {});
    await sleep(1200);
    const subs = await page.locator('[data-subagent]').evaluateAll((l) => l.map((e) => e.getAttribute('data-subagent')));
    check('Subagents lists the goal conversation and no plain one', JSON.stringify(subs) === JSON.stringify([seed.goal]), JSON.stringify(subs));
    await page.screenshot({ path: path.join(SHOTS, '6-subagents.png') });

    // ---- Old arch:<id> tab keys route to the tab that lists the conversation.
    await page.goto(`${BASE}?tab=${encodeURIComponent('arch:' + seed.old2)}&layout=tabs`);
    await page.locator('[data-arch-conv-list]').waitFor({ timeout: 30000 }).catch(() => {});
    await sleep(1500);
    check('old key of a plain conversation → Arch tab, selected', (await page.locator('[data-arch-conv-shown]').getAttribute('data-arch-conv-shown').catch(() => '')) === seed.old2);
    await page.goto(`${BASE}?tab=${encodeURIComponent('arch:' + seed.goal)}&layout=tabs`);
    await page.locator('[data-subagents-list]').waitFor({ timeout: 30000 }).catch(() => {});
    await sleep(1500);
    check('old key of a goal conversation → Subagents, selected', (await page.locator('[data-subagents-conv]').getAttribute('data-subagents-conv').catch(() => '')) === seed.goal);

    // ---- Narrow window still works.
    await page.setViewportSize({ width: 420, height: 800 });
    await page.goto(`${BASE}?tab=arch&layout=tabs`);
    await page.locator('[data-arch-conv-list]').waitFor(); await sleep(1000);
    await page.screenshot({ path: path.join(SHOTS, '7-narrow.png') });
    check('no page errors', errors.length === 0, errors.join(' | '));
  }
} catch (e) {
  check('lab ran to the end', false, e?.stack || e);
} finally {
  if (PHASE === 'check') fs.writeFileSync(path.join(OUT, 'result.json'), JSON.stringify(out, null, 2));
  await b.close();
  const failed = out.checks.filter((c) => !c.ok).length;
  console.log(`@@ARCHCONVLAB@@ ${PHASE} ${failed ? 'FAIL' : 'PASS'} ${out.checks.length - failed}/${out.checks.length}`);
  process.exit(failed ? 1 : 0);
}
