// REAL end-to-end for openspec kanban-drop-agent-leg (fleet task ac87c895) against a BUILT, isolated
// harness instance seeded with copies of this hub's registry, arch scope and board
// (.claudeweb-preview/drop-e2e.ps1 boots it and runs this). The management dashboard in the PANES
// layout with Fleet Status and the Kanban side by side; a real mouse drag of an agent chip:
//   1. onto a fresh card → the agent becomes a leg (assign mode add), status unchanged, nothing
//      dispatched; the banner says so (screenshots: panes, hover-card, added);
//   2. the same drop again → "already a leg — nothing changed";
//   3. onto the "In progress" column (not a card) → a card titled DEFAULT with status doing and
//      the agent as its leg (screenshots: hover-column, default-created);
//   4. onto a MANUAL card and onto an EXTERNAL-OWNER card → refused with the reason, no change
//      (screenshot: refused);
//   5. a chip of an agent on ANOTHER machine, when the fleet lists one → the leg records that
//      machine's source id (optional: skipped when this fleet has no peer agent).
// Env: BASE, PW. Prints one JSON summary; exit 0 only when the must-pass checks hold.
import path from 'node:path';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const BASE = process.env.BASE; const PW = process.env.PW;
if (!BASE || !PW) { console.log(JSON.stringify({ error: 'BASE and PW are required' })); process.exit(1); }
const OUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'docs', 'screenshots');
mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);

const browser = await chromium.launch({ channel: 'chrome' }).catch(() => chromium.launch());
const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 2 });
await ctx.addInitScript(() => {
  try {
    localStorage.setItem('claudeweb_ui_mode', 'advanced');
    localStorage.setItem('manageapp.layout', 'panes');
    localStorage.setItem('manageapp.paneOrder', JSON.stringify(['status', 'kanban']));
    localStorage.setItem('manageapp.hidden', JSON.stringify(['arch', 'subagents', 'tasks', 'ideas', 'elaborate', 'graph', 'visualizations', 'recurring', 'events', 'topology', 'files', 'requests', 'examples', 'prompts', 'memory', 'settings']));
    localStorage.setItem('manageapp.fleetTab', 'agents');
  } catch { /* sandboxed frame */ }
});
const login = await ctx.request.post(`${BASE}/api/auth/login`, { data: { password: PW } });
if (!login.ok()) { console.log(JSON.stringify({ error: `login failed: ${login.status()}` })); process.exit(1); }
const api = async (method, p, data) => {
  const r = await ctx.request.fetch(`${BASE}/api${p}`, { method, data, headers: { 'X-Auth-Password': PW } });
  const text = await r.text();
  try { return { status: r.status(), body: JSON.parse(text) }; } catch { return { status: r.status(), body: text }; }
};
const node = async (id) => ((await api('GET', '/taskgraph')).body.nodes || []).find((n) => n.id === id);
const legsOf = (n) => (Array.isArray(n?.assignees) && n.assignees.length ? n.assignees : n?.repoId ? [{ sourceId: n.sourceId || null, repoId: n.repoId }] : []);
const keyOf = (a) => `${a.sourceId || ''}|${a.repoId}`;

const result = { shots: [], checks: {} };
const shot = async (target, file) => { await target.screenshot({ path: path.join(OUT, file) }); result.shots.push(file); };
const page = await ctx.newPage();
page.on('pageerror', (e) => (result.pageErrors ||= []).push(String(e?.message || e)));

// A real HTML5 drag: press on the source, move in steps, hover (so the board's dragover feedback
// renders), optionally screenshot, release on the target.
// `expectHandle`: the Status grid regroups chips on its poll (free / occupied), so the chip under
// the pointer can change between reading its box and pressing — when the hover banner names
// another agent, the drag is released over the Status pane title (no drop target) and retried.
async function dragChipTo(source, target, { beforeDrop, offset, expectHandle } = {}) {
  for (let attempt = 1; attempt <= 4; attempt++) {
    await target.scrollIntoViewIfNeeded();
    await source.scrollIntoViewIfNeeded();
    await sleep(150);
    const s = await source.boundingBox(); const t = await target.boundingBox();
    if (!s || !t) throw new Error('drag: source or target has no box');
    const sx = s.x + s.width / 2, sy = s.y + s.height / 2;
    const tx = t.x + (offset?.x ?? t.width / 2), ty = t.y + (offset?.y ?? t.height / 2);
    await page.mouse.move(sx, sy);
    await page.mouse.down();
    await page.mouse.move(sx + 12, sy + 6, { steps: 3 });
    await page.mouse.move((sx + tx) / 2, (sy + ty) / 2, { steps: 8 });
    await page.mouse.move(tx, ty, { steps: 8 });
    await page.mouse.move(tx + 1, ty + 1, { steps: 2 });
    await sleep(250);
    if (expectHandle) {
      const hint = await page.locator('[data-drop-hint]').first().innerText().catch(() => '');
      if (!hint.includes(expectHandle)) {
        (result.regrabs ||= []).push({ attempt, hint });
        const neutral = await page.locator('.mg__pane-title, .fs__title, h2').first().boundingBox().catch(() => null);
        await page.mouse.move(neutral ? neutral.x + 4 : 8, neutral ? neutral.y + 4 : 8, { steps: 6 });
        await page.mouse.up();
        await sleep(400);
        continue;
      }
    }
    if (beforeDrop) await beforeDrop();
    await page.mouse.up();
    await sleep(300);
    return;
  }
  throw new Error(`drag: could not grab ${expectHandle} after 4 attempts`);
}
const bannerResult = async (kind, ms = 8000) => {
  const sel = `[data-drop-result="${kind}"]`;
  await page.waitForSelector(sel, { timeout: ms });
  return page.locator(sel).first().innerText();
};
const dismiss = async () => { const b = page.locator('[data-drop-dismiss]'); if (await b.count()) await b.first().click(); };

try {
  const repos = (await api('GET', '/repos')).body;
  const self = (Array.isArray(repos) ? repos : repos.repos || []).find((r) => r.isSelf);
  if (!self) throw new Error('no self repo');
  const fleet = (await api('GET', '/arch/fleet/status')).body;
  const me = (fleet.machines || []).find((m) => m.self);
  const live = (me?.agents || []).find((a) => a.name === 'web-flow-autodev') || (me?.agents || []).find((a) => a.repoId !== self.id) || me?.agents?.[0];
  if (!live) throw new Error('no fleet agent on this machine to drag');
  const peerMachine = (fleet.machines || []).find((m) => !m.self && (m.agents || []).length);
  const peerAgent = peerMachine?.agents?.[0] || null;
  result.live = { handle: live.handle, repoId: live.repoId, key: live.key };
  result.peer = peerAgent ? { machine: peerMachine.machine, sourceId: peerMachine.sourceId, handle: peerAgent.handle, repoId: peerAgent.repoId } : null;

  // ---- seed three cards: plain (todo), manual, external-owner ----
  const stamp = new Date().toISOString().slice(11, 19).replace(/:/g, '');
  const plain = (await api('POST', '/taskgraph/nodes', { title: `E2E drop target ${stamp}`, createdBy: 'human' })).body;
  const manual = (await api('POST', '/taskgraph/nodes', { title: `E2E manual card ${stamp}`, createdBy: 'human' })).body;
  await api('PATCH', `/taskgraph/nodes/${manual.id}`, { manual: true });
  const external = (await api('POST', '/taskgraph/nodes', { title: `E2E external card ${stamp}`, createdBy: 'human' })).body;
  await api('POST', `/taskgraph/nodes/${external.id}/owner`, { name: 'Peter' });
  const beforeDefaults = ((await api('GET', '/taskgraph')).body.nodes || []).filter((n) => n.title === 'DEFAULT').map((n) => n.id);
  result.cards = { plain: plain.id, manual: manual.id, external: external.id };

  // ---- the dashboard, panes layout: Status | Kanban ----
  const url = `${BASE}/api/localview/${self.id}/app/events-feed/manage/index.html?tab=kanban&layout=panes`;
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  const chipSel = `.fs__chip[data-agent="${live.key}"][draggable="true"]`;
  await page.waitForSelector(chipSel, { timeout: 60000 });
  await page.waitForSelector(`.kb__card[data-task="${plain.id}"]`, { timeout: 60000 });
  result.checks.sideBySide = (await page.locator('.fs__chip[draggable="true"]').count()) > 0 && (await page.locator('.kb__card').count()) > 0;
  result.checks.chipDraggable = await page.locator(chipSel).first().getAttribute('data-drag-agent') === live.repoId;
  // Hide any other filter noise: scroll both into view.
  await page.locator(`.kb__card[data-task="${plain.id}"]`).scrollIntoViewIfNeeded();
  await shot(page, 'kanban-drop-panes.png');

  const chip = page.locator(chipSel).first();

  // ---- 1. onto the plain card → add leg ----
  log('drop onto the plain card…');
  await dragChipTo(chip, page.locator(`.kb__card[data-task="${plain.id}"]`), {
    expectHandle: live.handle,
    beforeDrop: async () => {
      const hint = await page.locator('[data-drop-hint]').first().getAttribute('data-drop-hint').catch(() => null);
      const hintText = hint ? await page.locator('[data-drop-hint]').first().innerText() : '';
      const over = await page.locator(`.kb__card[data-task="${plain.id}"]`).getAttribute('data-agent-over');
      result.checks.hoverCard = hint === 'add-leg' && over === 'add-leg' && hintText.includes(live.handle) && hintText.includes(`#${plain.id.slice(0, 8)}`);
      result.hoverCardText = hintText;
      await shot(page, 'kanban-drop-hover-card.png');
    },
  });
  result.addedText = await bannerResult('added');
  await sleep(600);
  const after1 = await node(plain.id);
  result.checks.legAdded = legsOf(after1).some((a) => keyOf(a) === `|${live.repoId}`);
  result.checks.statusUnchanged = after1.status === 'todo';
  result.checks.noDispatch = after1.status === 'todo' && !legsOf(after1).some((a) => a.dispatchedAt || a.pingedAt) && /no ping was sent/.test(result.addedText);
  await shot(page, 'kanban-drop-added.png');
  await dismiss();

  // ---- 2. the same drop again → noop ----
  log('drop again (already a leg)…');
  await dragChipTo(chip, page.locator(`.kb__card[data-task="${plain.id}"]`), { expectHandle: live.handle });
  result.noopText = await bannerResult('noop');
  result.checks.alreadyLegSaysSo = /already a leg/.test(result.noopText) && /nothing changed/.test(result.noopText);
  const after2 = await node(plain.id);
  result.checks.alreadyLegNoChange = legsOf(after2).length === legsOf(after1).length && after2.status === 'todo';
  await dismiss();

  // ---- 3. onto the "In progress" column head (not a card) → DEFAULT card ----
  log('drop onto the In progress column…');
  const col = page.locator('.kb__col[data-column="doing"]');
  await dragChipTo(chip, col.locator('.kb__col-head'), {
    expectHandle: live.handle,
    beforeDrop: async () => {
      const hint = await page.locator('[data-drop-hint]').first().getAttribute('data-drop-hint').catch(() => null);
      const hintText = hint ? await page.locator('[data-drop-hint]').first().innerText() : '';
      const ghost = await page.locator('[data-drop-ghost="doing"]').count();
      const over = await col.getAttribute('data-agent-over');
      result.checks.hoverColumn = hint === 'create-card' && over === 'create-card' && ghost === 1 && /DEFAULT card in In progress/.test(hintText);
      result.hoverColumnText = hintText;
      await shot(page, 'kanban-drop-hover-column.png');
    },
  });
  result.createdText = await bannerResult('created');
  await sleep(600);
  const defaults = ((await api('GET', '/taskgraph')).body.nodes || []).filter((n) => n.title === 'DEFAULT' && !beforeDefaults.includes(n.id));
  const created = defaults[0];
  result.created = created ? { id: created.id, status: created.status, legs: legsOf(created).map(keyOf) } : null;
  result.checks.defaultCreated = defaults.length === 1 && created.title === 'DEFAULT' && created.status === 'doing' && legsOf(created).some((a) => keyOf(a) === `|${live.repoId}`);
  result.checks.defaultOpened = created ? (await page.locator(`.kb__card[data-task="${created.id}"].kb__card--open`).count()) === 1 : false;
  await shot(page, 'kanban-drop-default-created.png');
  await dismiss();

  // ---- 4. manual + external cards refuse ----
  log('drop onto the manual card…');
  await dragChipTo(chip, page.locator(`.kb__card[data-task="${manual.id}"]`), {
    beforeDrop: async () => {
      const hint = await page.locator('[data-drop-hint]').first().getAttribute('data-drop-hint').catch(() => null);
      const over = await page.locator(`.kb__card[data-task="${manual.id}"]`).getAttribute('data-agent-over');
      result.checks.hoverManualRefuses = hint === 'refuse' && over === 'refuse';
      await shot(page, 'kanban-drop-refused.png');
    },
  });
  result.refusedManualText = await bannerResult('refuse');
  result.checks.manualRefused = /is manual/.test(result.refusedManualText) && legsOf(await node(manual.id)).length === 0;
  await dismiss();
  log('drop onto the external-owner card…');
  await dragChipTo(chip, page.locator(`.kb__card[data-task="${external.id}"]`));
  result.refusedExternalText = await bannerResult('refuse');
  result.checks.externalRefused = /owned by Peter \(external\)/.test(result.refusedExternalText) && legsOf(await node(external.id)).length === 0;
  await dismiss();

  // ---- 5. a peer machine's agent (optional) ----
  if (peerAgent) {
    const peerSel = `.fs__chip[data-agent="${peerAgent.key}"][draggable="true"]`;
    const n = await page.locator(peerSel).count();
    if (n) {
      log('drop a PEER agent onto the plain card…');
      await dragChipTo(page.locator(peerSel).first(), page.locator(`.kb__card[data-task="${plain.id}"]`));
      await bannerResult('added');
      await sleep(600);
      const after = await node(plain.id);
      result.checks.peerLegRecordsMachine = legsOf(after).some((a) => a.sourceId === peerMachine.sourceId && a.repoId === peerAgent.repoId);
      await dismiss();
    } else result.checks.peerLegRecordsMachine = 'skipped: peer chip not rendered';
  } else result.checks.peerLegRecordsMachine = 'skipped: no peer agent in this fleet';

  // Card moves still work: drag the plain card to Committed through its own channel.
  log('card move still works…');
  const card = page.locator(`.kb__card[data-task="${plain.id}"]`);
  await dragChipTo(card, page.locator('.kb__col[data-column="committed"] .kb__col-head'), { offset: { x: 40, y: 12 } });
  await sleep(1200);
  result.cardAfterMove = (await node(plain.id)).status;
  result.checks.cardMoveStillWorks = result.cardAfterMove === 'committed';
} catch (e) {
  result.error = String(e?.stack || e);
} finally {
  await browser.close().catch(() => {});
}
const must = ['sideBySide', 'chipDraggable', 'hoverCard', 'legAdded', 'statusUnchanged', 'noDispatch', 'alreadyLegSaysSo', 'alreadyLegNoChange', 'hoverColumn', 'defaultCreated', 'defaultOpened', 'hoverManualRefuses', 'manualRefused', 'externalRefused', 'cardMoveStillWorks'];
result.failed = must.filter((k) => result.checks[k] !== true);
result.ok = !result.error && result.failed.length === 0;
console.log(JSON.stringify(result, null, 1));
process.exit(result.ok ? 0 : 1);
