// Fleet task 7c727af1 — resume a goal IN PLACE, live on an isolated lab harness (lab.ps1: HUB, HUBPW, OUT, LABDATA,
// LABREPO) whose only goal is a throwaway. Real turns (real Claude CLI behind a pass-through claude.exe that hangs while
// LABDATA\hang.flag exists).
//  A. start a throwaway goal; its first turn completes; STOP it;
//  B. Subagents → the goal → ▶ Resume with a message: the SAME goal id runs again in the SAME conversation, no second
//     conversation, plan kept, turns continue; the next turn carries the message (the reply says RESUMED-OK);
//  C. a STUCK turn: the CLI hangs; the tab shows "turn running …"; Resume offers "cancel the running turn first" →
//     the hung turn is cancelled, the goal resumes, and the next (real) turn completes.
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';

const { HUB, HUBPW, OUT, LABDATA, LABREPO } = process.env;
let MANAGE = '';
const SHOTS = path.join(OUT, 'shots');
fs.mkdirSync(SHOTS, { recursive: true });
for (const f of fs.readdirSync(SHOTS)) fs.unlinkSync(path.join(SHOTS, f));
const HANG = path.join(LABDATA, 'hang.flag');
const out = { checks: [], log: [] };
const check = (name, ok, detail) => { out.checks.push({ name, ok: !!ok, detail: detail === undefined ? undefined : String(detail).slice(0, 600) }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail !== undefined ? '  — ' + String(detail).slice(0, 220) : ''}`); if (!ok) out.failed = true; };
const note = (m) => { out.log.push(`${new Date().toISOString()} ${m}`); console.log('..', m); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms, step = 3000) => { const t0 = Date.now(); for (;;) { const v = await Promise.resolve().then(fn).catch(() => null); if (v) return v; if (Date.now() - t0 > ms) return null; await sleep(step); } };

const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 1500, height: 950 } });
await ctx.addInitScript(() => { try { localStorage.setItem('claudeweb_ui_mode', 'advanced'); localStorage.setItem('manageapp.subagentsFilter', 'all'); } catch {} });
const page = await ctx.newPage();
const errors = []; page.on('pageerror', (e) => errors.push(e.message));
const api = async (p, init) => { const r = await page.request.fetch(HUB + p, init); let j = null; try { j = await r.json(); } catch {} return { status: r.status(), body: j }; };
const post = (p, data) => api(p, { method: 'POST', data });
const convs = async () => (await api('/api/arch/conversations')).body.conversations || [];
const goalOf = async (id) => (await convs()).find((c) => c.goal?.id === id)?.goal;
const msgs = async (conv) => JSON.stringify((await api(`/api/arch/messages?conv=${encodeURIComponent(conv)}&tail=40`)).body || {});
const openGoal = async (convId, tab = 'plan') => {
  await page.goto(MANAGE);
  await page.locator(`[data-subagent="${convId}"]`).click({ timeout: 30000 });
  await page.locator(`[data-goal-tab="${tab}"]`).click({ timeout: 10000 }).catch(() => {});
  await sleep(800);
};

// The Chat tab scrolled to the goal's reply containing `word` (after its turn settled).
const shotReply = async (word, file) => {
  await until(async () => { const g = await goalOf(globalThis.__goalId); return g && !g.turn ? g : null; }, 120000, 2000);
  await openGoal(globalThis.__convId, 'chat');
  await page.locator('.msg', { hasText: word }).last().scrollIntoViewIfNeeded().catch(() => {});
  await sleep(600);
  await page.screenshot({ path: path.join(SHOTS, file) });
};

try {
  check('logs in', (await post('/api/auth/login', { password: HUBPW })).status === 200);
  // The lab's registry is fresh: this repo (the self repo that serves the Management bundle) has a lab id.
  const self = ((await api('/api/repos')).body || []).find((r) => r.isSelf);
  MANAGE = `${HUB}/api/localview/${self.id}/app/events-feed/manage/?tab=subagents&layout=tabs`;
  const repo = (await post('/api/repos', { folder: LABREPO, name: 'resume-lab-repo' })).body;
  await post('/api/arch/scope', { repoIds: [repo.id] });
  await post('/api/arch/loop', { action: 'quiet', quietSeconds: 30 });
  await post('/api/arch/armed', { armed: true });

  // ---- A. a throwaway goal; first turn; stop ----
  const start = await post('/api/arch/goals', {
    goal: 'THROWAWAY LAB GOAL (fleet task 7c727af1 test). Do NOT contact, send to or read any agent and do not use any tool except mark_step. Each turn reply with exactly one line: "LAB TURN: <the latest Operator message you received, or none>". End with LOOP_DONE only when an Operator message says FINISH.',
    repos: [repo.id], maxIterations: 6,
    steps: [{ title: 'Answer each turn with one LAB TURN line', done: 'one line per turn', kind: 'other' }, { title: 'Wait for the Operator to say FINISH', done: 'FINISH received', kind: 'human' }],
  });
  const g0 = start.body?.goal;
  check('A1 a throwaway goal started', start.status === 200 && g0?.id, JSON.stringify(start.body).slice(0, 200));
  const goalId = g0.id; const convId = g0.conversation.id;
  globalThis.__goalId = goalId; globalThis.__convId = convId;
  note(`goal ${goalId} in ${convId}`);
  const firstTurn = await until(async () => { const g = await goalOf(goalId); return g && g.iterations >= 1 && !g.turn ? g : null; }, 300000);
  check('A2 its first real turn completed', !!firstTurn, firstTurn ? `iterations ${firstTurn.iterations}` : 'timed out');
  const convCount = (await convs()).length;
  const stop = await post(`/api/arch/goals/${goalId}/stop`, {});
  const stopped = await goalOf(goalId);
  check('A3 stopped: state stopped, resumable', stop.status === 200 && stopped.state === 'stopped' && stopped.resumable === true, `${stopped.state} resumable=${stopped.resumable}`);

  // ---- B. Resume in place with a message, from the Subagents tab ----
  await openGoal(convId);
  await page.locator('[data-plan-resume]').waitFor({ timeout: 10000 });
  await page.screenshot({ path: path.join(SHOTS, '01-stopped-goal-resume-action.png') });
  await page.locator('[data-plan-resume]').click();
  await page.locator('[data-plan-resume-message]').fill('Resumed in place by the lab. Reply with the single line RESUMED-OK.');
  await page.screenshot({ path: path.join(SHOTS, '02-resume-box-with-message.png') });
  const itBefore = stopped.iterations;
  await page.locator('[data-plan-resume-go]').click();
  const resumed = await until(async () => { const g = await goalOf(goalId); return g?.state === 'running' ? g : null; }, 15000, 500);
  const after = await convs();
  check('B1 the SAME goal id runs again in the SAME conversation', resumed?.id === goalId && resumed?.conversation?.id === convId, `${resumed?.id} in ${resumed?.conversation?.id}`);
  check('B2 no second conversation was created', after.length === convCount, `${convCount} → ${after.length}`);
  check('B3 plan kept, turns continue (not reset), resumed once', resumed && resumed.plan.length === 2 && resumed.iterations >= itBefore && resumed.resumes === 1, `plan ${resumed?.plan?.length} steps · turns ${itBefore} → ${resumed?.iterations} · resumes ${resumed?.resumes}`);
  const replied = await until(async () => /RESUMED-OK/.test(await msgs(convId)) ? true : null, 300000);
  check('B4 the next turn carried the Operator message: the goal replied RESUMED-OK on the same conversation', !!replied);
  await shotReply('RESUMED-OK', '03-resumed-goal-replies-on-the-same-conversation.png');

  // ---- C. a stuck turn: cancel + resume ----
  // The goal keeps running; its NEXT poll's CLI run hangs (as with a lapsed login) — no Stop, so no other turn is involved.
  await until(async () => { const g = await goalOf(goalId); return g && !g.turn ? g : null; }, 120000);
  const sessionOfGoal = (await convs()).find((c) => c.id === convId)?.sessionId || null;
  fs.writeFileSync(HANG, 'hang');
  note(`hang flag set; the goal conversation's session is ${sessionOfGoal}`);
  const hung = await until(async () => { const g = await goalOf(goalId); return g?.turn?.running && g.turn.runningForSeconds >= 20 ? g : null; }, 180000, 2000);
  check('C1 a turn that never ends: the goal shows its turn running and for how long', !!hung, hung ? `running ${hung.turn.runningForSeconds} s` : 'no hung turn seen');
  const busy = await post(`/api/arch/goals/${goalId}/resume`, { message: 'x' });
  check('C2 Resume on a busy goal without "cancel" is refused as busy, naming the running time', busy.status === 409 && busy.body?.status === 'busy', busy.body?.error);
  fs.rmSync(HANG, { force: true });      // the "login is renewed": the next CLI run is real again
  await openGoal(convId);
  await page.locator('[data-plan-turn]').waitFor({ timeout: 10000 });
  await page.locator('[data-plan-resume]').click();
  const cancelBox = page.locator('[data-plan-resume-cancel]');
  await cancelBox.check();
  await page.locator('[data-plan-resume-message]').fill('The stuck turn was cancelled. Reply with the single line UNSTUCK-OK.');
  await page.screenshot({ path: path.join(SHOTS, '04-stuck-turn-cancel-and-resume.png') });
  await page.locator('[data-plan-resume-go]').click();
  const back = await until(async () => { const g = await goalOf(goalId); return g?.resumes >= 2 && g.state === 'running' ? g : null; }, 30000, 1000);
  check('C3 cancel + resume: the hung turn is cancelled, the same goal runs again', !!back, back ? `resumes ${back.resumes}, state ${back.state}` : 'not resumed');
  const hangLog = fs.existsSync(HANG + '.log') ? fs.readFileSync(HANG + '.log', 'utf8').trim().split('\n') : [];
  const stillHanging = (() => { try { return execSync('powershell -NoProfile -Command "(Get-Process claude -ErrorAction SilentlyContinue | Where-Object { $_.Path -like \'*resumelab*\' } | ForEach-Object { $_.Id }) -join \',\'"').toString().trim(); } catch { return '?'; } })();
  const goalHung = hangLog.filter((l) => !sessionOfGoal || l.includes(`session ${sessionOfGoal}`));
  check('C4 the hung CLI process of the goal is gone after the cancel', goalHung.length >= 1 && !goalHung.some((l) => stillHanging.split(',').includes((/pid (\d+)/.exec(l) || [])[1])), `hung: ${hangLog.join(' | ')} · fake still running: "${stillHanging}"`);
  const unstuck = await until(async () => /UNSTUCK-OK/.test(await msgs(convId)) ? true : null, 300000);
  check('C5 the resumed goal\'s next (real) turn completed and answered UNSTUCK-OK', !!unstuck);
  await shotReply('UNSTUCK-OK', '05-after-cancel-and-resume.png');
  const final = await goalOf(goalId);
  check('C6 still one goal, one conversation: same id, same conversation, resumed twice', final.resumes === 2 && final.id === goalId && final.conversation.id === convId && (await convs()).length === convCount, `${final.id} ${final.conversation.id} resumes ${final.resumes}`);
  out.finalGoal = { id: final.id, state: final.state, iterations: final.iterations, maxIterations: final.maxIterations, resumes: final.resumes, plan: final.plan.map((s) => `${s.index}. ${s.title} [${s.state}]`) };
  await post(`/api/arch/goals/${goalId}/stop`, {});
  check('no page errors', errors.length === 0, errors.join(' | '));
} catch (e) {
  check('lab ran to the end', false, e.stack || e.message);
} finally {
  try { fs.rmSync(HANG, { force: true }); } catch {}
  await b.close();
}
out.passed = out.checks.filter((c) => c.ok).length; out.total = out.checks.length;
fs.writeFileSync(path.join(OUT, 'result.json'), JSON.stringify(out, null, 2));
console.log(`@@RESULT@@ ${out.passed}/${out.total}`);
