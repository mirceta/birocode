// REAL end-to-end for openspec repo-agent-tools (fleet task 96a1b5fb) against a BUILT, isolated
// harness instance (.claudeweb-preview/repo-tools-e2e.ps1 boots it on its own port + data dir
// seeded with a copy of this hub's registry, and runs this). The self repo (birocode) carries the
// example `repo-tools.json` with one tool, `openspec_changes`:
//   1. GET /api/tools?repoId=<self> carries the repoTools block: the tool, state new, callable;
//      another repo (no file) carries an empty block; the dock's Event Console got the
//      "Repo tools · declared" line;
//   2. the real dock → 🔌 Tools lane shows the "This repo's own tools" group with the REPO badge
//      above the COMMON harness group, the tool row, its NEW mark and "runs:" line (screenshot);
//   3. "Mark 1 as seen" clears the mark; the approval checkbox round-trips (and is turned back off);
//   4. the Management Status tab's agent details show the read-only "repo tools 1 · openspec_changes" row.
// Env: BASE, PW. Prints one JSON summary; exit 0 only when every check holds.
import path from 'node:path';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const BASE = process.env.BASE; const PW = process.env.PW;
if (!BASE || !PW) { console.log(JSON.stringify({ error: 'BASE and PW are required' })); process.exit(1); }
const OUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'docs', 'screenshots');
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({ channel: 'chrome' }).catch(() => chromium.launch());
const ctx = await browser.newContext({ viewport: { width: 1500, height: 1000 }, deviceScaleFactor: 2 });
await ctx.addInitScript(() => { try { localStorage.setItem('claudeweb_ui_mode', 'advanced'); } catch { /* sandboxed */ } });
const login = await ctx.request.post(`${BASE}/api/auth/login`, { data: { password: PW } });
if (!login.ok()) { console.log(JSON.stringify({ error: `login failed: ${login.status()}` })); process.exit(1); }
const api = async (method, p, data) => {
  const r = await ctx.request.fetch(`${BASE}/api${p}`, { method, data, headers: { 'X-Auth-Password': PW } });
  const text = await r.text();
  try { return { status: r.status(), body: JSON.parse(text) }; } catch { return { status: r.status(), body: text }; }
};
const result = { checks: {}, shots: [] };
const errs = [];
const shot = async (target, file) => { await target.screenshot({ path: path.join(OUT, file) }); result.shots.push(file); };

try {
  const repos = (await api('GET', '/repos')).body;
  const list = Array.isArray(repos) ? repos : repos.repos || [];
  const self = list.find((r) => r.isSelf) || list.find((r) => /birocode$/i.test(r.path || ''));
  if (!self) throw new Error('no self repo on the instance');
  const other = list.find((r) => r.id !== self.id);
  await api('POST', '/dock', { repoId: self.id, repoName: self.name });

  // ---- 1. the API ------------------------------------------------------------------------------
  const view = (await api('GET', `/tools?repoId=${encodeURIComponent(self.id)}`)).body;
  const rt = view.repoTools;
  const tool = rt?.tools?.find((t) => t.name === 'openspec_changes');
  result.api = { file: rt?.file, exists: rt?.exists, problem: rt?.problem, requireApproval: rt?.requireApproval, pending: rt?.pending, tool: tool && { kind: tool.kind, state: tool.state, callable: tool.callable, command: tool.command, args: tool.args, params: Object.keys(tool.inputSchema?.properties || {}) } };
  result.checks.apiCarriesTheExampleTool = !!tool && tool.kind === 'command' && tool.state === 'new' && tool.callable === true && rt.exists === true && !rt.problem && rt.file === 'repo-tools.json';
  result.checks.approvalOffByDefault = rt?.requireApproval === false;
  if (other) {
    const ov = (await api('GET', `/tools?repoId=${encodeURIComponent(other.id)}`)).body;
    result.otherRepo = { name: other.name, exists: ov.repoTools?.exists, tools: ov.repoTools?.tools?.length };
    result.checks.otherRepoHasNoRepoTools = ov.repoTools?.exists === false && (ov.repoTools?.tools?.length || 0) === 0;
  }
  const events = (await api('GET', `/repos/${encodeURIComponent(self.id)}/events`)).body.events || [];
  const declared = events.find((e) => e.op === 'repo-tools');
  result.event = declared && { title: declared.title, phase: declared.phase };
  result.checks.eventConsoleGotTheDeclaredLine = !!declared && /declared/.test(declared.title) && declared.phase === 'done';

  // ---- 2. the dock's Tools lane -----------------------------------------------------------------
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errs.push(`dock: ${e.message}`));
  await page.goto(`${BASE}/studio?agent=${encodeURIComponent(self.id)}`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.dash--solo .phone', { timeout: 60000 });
  await page.click('.dash--solo .phone [role=tab]:has-text("Tools")');
  await page.waitForSelector('[data-tools-repo]', { timeout: 30000 });
  await page.waitForSelector('[data-tools-harness]', { timeout: 30000 });
  const lane = await page.evaluate(() => {
    const repo = document.querySelector('[data-tools-repo]');
    const common = document.querySelector('[data-tools-harness]');
    const row = document.querySelector('[data-tools-repo-tool="openspec_changes"]');
    return {
      repoAboveCommon: repo && common ? (repo.compareDocumentPosition(common) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0 : false,
      count: repo?.dataset.toolsRepoCount, pending: repo?.dataset.toolsRepoPending,
      head: repo?.querySelector('.toolsp__toolhead')?.textContent.trim(),
      intro: repo?.querySelector('.toolsp__intro')?.textContent.trim(),
      badges: [...(row?.querySelectorAll('[data-repo-badge-state]') || [])].map((b) => b.textContent.trim()),
      kind: row?.querySelector('.toolsp__kind')?.textContent.trim(),
      runs: row?.querySelector('.toolsp__run')?.textContent.trim(),
      state: row?.dataset.repoState, callable: row?.dataset.repoCallable,
      commonHead: common?.querySelector('.toolsp__toolhead')?.textContent.trim(),
      ackLabel: document.querySelector('[data-repo-ack-all]')?.textContent.trim(),
    };
  });
  result.lane = lane;
  result.checks.repoGroupAboveCommonWithBadge = lane.repoAboveCommon && /REPO/.test(lane.head || '') && /COMMON/.test(lane.commonHead || '');
  result.checks.toolRowMarkedNew = lane.state === 'new' && lane.callable === 'yes' && lane.badges.includes('NEW') && /command/.test(lane.kind || '');
  result.checks.runsLineNamesTheScript = /openspec-changes\.mjs/.test(lane.runs || '') && /node/.test(lane.runs || '');
  result.checks.introNamesTheFile = /repo-tools\.json/.test(lane.intro || '');
  await shot(page.locator('.dash--solo .phone'), 'repo-tools-tab.png');
  // expanded: every card opens to its full description, what runs and the parameter table
  await page.click('[data-tools-expand-all]');
  await page.waitForSelector('[data-tools-repo-tool="openspec_changes"] .toolsp__card-body:not([hidden])', { timeout: 10000 });
  result.checks.expandAllOpensTheCards = await page.evaluate(() => document.querySelectorAll('.toolsp__card--open').length >= 10);
  await shot(page.locator('.dash--solo .phone'), 'repo-tools-tab-expanded.png');
  await page.click('[data-tools-expand-all]');
  // the filter narrows both groups by name / description
  await page.fill('[data-tools-filter]', 'openspec');
  await page.waitForTimeout(300);
  result.checks.filterNarrowsBothGroups = await page.evaluate(() => document.querySelectorAll('[data-tools-repo-tool]').length === 1 && document.querySelectorAll('[data-tools-harness-tool]').length < 5);
  await page.fill('[data-tools-filter]', '');

  // ---- 3. mark as seen + the approval setting ------------------------------------------------
  result.checks.markSeenOffered = /Mark 1 as seen/.test(lane.ackLabel || '');
  await page.click('[data-repo-ack-all]');
  await page.waitForFunction(() => document.querySelector('[data-tools-repo-tool="openspec_changes"]')?.dataset.repoState === 'acknowledged', null, { timeout: 15000 });
  const after = await page.evaluate(() => ({
    state: document.querySelector('[data-tools-repo-tool="openspec_changes"]')?.dataset.repoState,
    badges: [...document.querySelectorAll('[data-tools-repo-tool="openspec_changes"] [data-repo-badge-state]')].map((b) => b.textContent.trim()),
    ackButton: !!document.querySelector('[data-repo-ack-all]'),
  }));
  result.afterSeen = after;
  result.checks.seenClearsTheMark = after.state === 'acknowledged' && after.badges.length === 0 && !after.ackButton;
  await shot(page.locator('.dash--solo .phone'), 'repo-tools-tab-seen.png');
  await page.click('[data-repo-approval]');
  await page.waitForFunction(() => document.querySelector('[data-repo-approval]')?.checked === true, null, { timeout: 15000 });
  const on = (await api('GET', `/tools?repoId=${encodeURIComponent(self.id)}`)).body.repoTools;
  result.checks.approvalSettingRoundTrips = on.requireApproval === true && on.tools[0].callable === true;   // acknowledged → still callable
  await page.click('[data-repo-approval]');
  await page.waitForFunction(() => document.querySelector('[data-repo-approval]')?.checked === false, null, { timeout: 15000 });
  result.checks.approvalTurnedBackOff = (await api('GET', `/tools?repoId=${encodeURIComponent(self.id)}`)).body.repoTools.requireApproval === false;
  await page.close();

  // ---- 4. the Management Status tab --------------------------------------------------------------
  const manage = `${BASE}/api/localview/${self.id}/app/events-feed/manage/index.html`;
  const p2 = await ctx.newPage();
  p2.on('pageerror', (e) => errs.push(`manage: ${e.message}`));
  await p2.goto(`${manage}?tab=status&layout=tabs&fleetTab=agents`, { waitUntil: 'domcontentloaded' });
  await p2.waitForSelector(`[data-agent="${self.id}"]`, { timeout: 60000 });
  await p2.click(`[data-agent="${self.id}"]`);
  await p2.waitForSelector(`[data-detail-repo-tools="${self.id}"]`, { timeout: 30000 });
  const row = await p2.evaluate((id) => { const el = document.querySelector(`[data-detail-repo-tools="${id}"]`); return { count: el?.dataset.repoToolsCount, text: el?.textContent.trim() }; }, self.id);
  result.fleetRow = row;
  result.checks.statusTabShowsReadOnlyRow = row.count === '1' && /openspec_changes/.test(row.text || '') && /this agent only/.test(row.text || '');
  const details = p2.locator(`[data-detail-repo-tools="${self.id}"]`).locator('xpath=ancestor::*[contains(@class,"fs__agent")][1]');
  if (await details.count()) await shot(details.first(), 'repo-tools-fleet.png'); else await shot(p2, 'repo-tools-fleet.png');
  await p2.close();
} catch (e) {
  result.error = String(e?.stack || e).slice(0, 800);
} finally {
  await browser.close();
}
result.pageErrors = errs;
result.ok = !result.error && Object.values(result.checks).every(Boolean) && errs.length === 0;
console.log(JSON.stringify(result, null, 2));
process.exit(result.ok ? 0 : 1);
