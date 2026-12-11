// Fleet task 221de90e — honest delivery, live on an isolated lab harness (lab.ps1) with a throwaway agent "lab-agent"
// that has three real conversations S1, S2, S3. A throwaway GOAL's real arch turns call send_task + read_transcript on
// lab-agent; between its turns the script sets each case up:
//   A  stale main pointer (it named S1, whose transcript the "CLI cleanup" then deleted; the dock shows S2)
//      → sent, with proof in S2; the pointer is repaired to S2; read = ok with messages (never "0 messages")
//   B  no usable conversation (dock → a dead id, S2 deleted)       → no-session (considered ids); read = no-session
//   C  the CLI fails at once (dock → S3, a lapsed-login failure)     → undelivered with the CLI's reason
//   D  the CLI hangs                                                  → unconfirmed, then busy (unchanged)
// The goal's Subagents view lists every attempt (screenshot). Nothing outside the lab is touched.
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

const { HUB, HUBPW, OUT, LABDATA, LABREPO, S1, S2, S3 } = process.env;
const SHOTS = path.join(OUT, 'shots');
fs.mkdirSync(SHOTS, { recursive: true });
for (const f of fs.readdirSync(SHOTS)) fs.unlinkSync(path.join(SHOTS, f));
const FAIL = path.join(LABDATA, 'fail.flag'); const HANG = path.join(LABDATA, 'hang.flag');
const projects = path.join(process.env.USERPROFILE, '.claude', 'projects');
const out = { checks: [], log: [], attempts: [] };
const check = (name, ok, detail) => { out.checks.push({ name, ok: !!ok, detail: detail === undefined ? undefined : String(detail).slice(0, 700) }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail !== undefined ? '  — ' + String(detail).slice(0, 240) : ''}`); if (!ok) out.failed = true; };
const note = (m) => { out.log.push(`${new Date().toISOString()} ${m}`); console.log('..', m); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms, step = 3000) => { const t0 = Date.now(); for (;;) { const v = await Promise.resolve().then(fn).catch(() => null); if (v) return v; if (Date.now() - t0 > ms) return null; await sleep(step); } };
// the lab agent's transcript files (Claude encodes the folder path)
const enc = (p) => p.replace(/[^A-Za-z0-9]/g, '-');
const transcript = (sid) => path.join(projects, enc(LABREPO), `${sid}.jsonl`);

const b = await chromium.launch();
const page = await (await b.newContext({ viewport: { width: 1500, height: 950 } })).newPage();
await page.context().addInitScript(() => { try { localStorage.setItem('claudeweb_ui_mode', 'advanced'); localStorage.setItem('manageapp.subagentsFilter', 'all'); } catch {} });
const api = async (p, init) => { const r = await page.request.fetch(HUB + p, init); let j = null; try { j = await r.json(); } catch {} return { status: r.status(), body: j }; };
const post = (p, data, headers) => api(p, { method: 'POST', data, headers });

try {
  check('logs in', (await post('/api/auth/login', { password: HUBPW })).status === 200);
  check('the three lab conversations exist on disk', [S1, S2, S3].every((s) => s && fs.existsSync(transcript(s))), [S1, S2, S3].join(', '));
  const self = ((await api('/api/repos')).body || []).find((r) => r.isSelf);
  const MANAGE = `${HUB}/api/localview/${self.id}/app/events-feed/manage/?tab=subagents&layout=tabs`;
  const repo = (await post('/api/repos', { folder: LABREPO, name: 'lab-agent' })).body;
  const tab = (await post('/api/dock', { repoId: repo.id, repoName: 'lab-agent', sessionId: S2 })).body;
  const tabId = tab?.id || tab?.tab?.id;
  await post('/api/arch/scope', { repoIds: [repo.id] });
  await post('/api/arch/loop', { action: 'quiet', quietSeconds: 30 });
  await post('/api/arch/armed', { armed: true });
  // the main pointer on S1 (it exists now), then S1's transcript is cleaned up — stale AFTER the harness started
  const setMain = await post('/api/main-conversation', { sessionId: S1 }, { 'X-Repo-Id': repo.id });
  fs.rmSync(transcript(S1), { force: true });
  const mainNow = async () => (await api('/api/main-conversation', { headers: { 'X-Repo-Id': repo.id } })).body?.sessionId;
  check('setup: dock tab on S2, main pointer on S1, S1 transcript deleted (the web-flow-autodev#2 situation)', tabId && setMain.status === 200 && (await mainNow()) === S1 && !fs.existsSync(transcript(S1)), `tab ${tabId} · pointer ${(await mainNow())?.slice(0, 8)}`);

  // the throwaway goal: each turn one send + one read, then one status line
  const start = await post('/api/arch/goals', {
    goal: 'THROWAWAY DELIVERY LAB GOAL (fleet task 221de90e test). Every turn do exactly this and nothing else: (1) call send_task to the agent lab-agent with text "LAB PING: reply with the single word PONG" — once; (2) call read_transcript of lab-agent with tail 3; (3) reply with ONE line: "SEND=<the send_task status> READ=<the read_transcript status> N=<number of messages read_transcript returned>". Do not retry a send in the same turn. End with LOOP_DONE only when an Operator message says FINISH.',
    repos: [repo.id], maxIterations: 10,
    steps: [{ title: 'One send_task + one read_transcript per turn', done: 'a SEND/READ line per turn', kind: 'send' }],
  });
  const goalId = start.body?.goal?.id; const convId = start.body?.goal?.conversation?.id;
  check('a throwaway goal drives lab-agent', !!goalId, JSON.stringify(start.body).slice(0, 160));
  const goal = async () => ((await api('/api/arch/conversations')).body.conversations || []).find((c) => c.goal?.id === goalId)?.goal;
  const replies = async () => JSON.stringify((await api(`/api/arch/messages?conv=${encodeURIComponent(convId)}&tail=60`)).body || {});
  const nextAttempt = async (n, ms = 300000) => until(async () => { const g = await goal(); return g?.sends?.length >= n ? g.sends[n - 1] : null; }, ms);
  const lineAfter = async (n) => until(async () => { const m = (await replies()).match(/SEND=[a-z-]+ READ=[a-z-]+ N=\d+/g); return m && m.length >= n ? m[n - 1] : null; }, 240000);

  // A — stale pointer
  const a = await nextAttempt(1);
  out.attempts.push(a);
  check('A1 stale pointer: the send is SENT with proof in the dock\'s conversation S2', a?.status === 'sent' && a.sessionId === S2 && Number.isInteger(a.messageIndex), JSON.stringify(a));
  const s2text = fs.existsSync(transcript(S2)) ? fs.readFileSync(transcript(S2), 'utf8') : '';
  check('A2 the message really is in S2\'s transcript on disk', s2text.includes('LAB PING'), `${(s2text.match(/LAB PING/g) || []).length} occurrence(s)`);
  check('A3 the stale pointer was repaired to S2 (the dock\'s)', (await mainNow()) === S2, (await mainNow()));
  const la = await lineAfter(1);
  check('A4 read_transcript of the talking agent: ok with messages, never 0', /READ=ok N=[1-9]/.test(la || ''), la);
  await until(async () => { const g = await goal(); return g && !g.turn ? g : null; }, 120000);
  // let the agent's PONG turn finish
  await until(async () => (await api('/api/dock')).body?.find?.((t) => t.repoId === repo.id)?.status !== 'running', 120000);

  // B — no usable conversation: the dock on a dead id, S2 deleted too (the pointer now names S2)
  await api(`/api/dock/${tabId}`, { method: 'PATCH', data: { sessionId: '00000000-dead-4000-8000-000000000000' } });
  fs.rmSync(transcript(S2), { force: true });
  const bAtt = await nextAttempt(2);
  out.attempts.push(bAtt);
  check('B1 no usable conversation: NOT sent — no-session, naming the ids it considered', bAtt?.status === 'no-session' && /00000000|cannot be resumed|can be resumed/.test(bAtt.reason || ''), JSON.stringify(bAtt));
  const lb = await lineAfter(2);
  check('B2 read_transcript says no-session (not "ok, 0 messages")', /READ=no-session/.test(lb || ''), lb);

  // C — the CLI fails at once (a lapsed login) on a usable conversation S3
  await api(`/api/dock/${tabId}`, { method: 'PATCH', data: { sessionId: S3 } });
  fs.writeFileSync(FAIL, 'fail');
  const cAtt = await nextAttempt(3);
  out.attempts.push(cAtt);
  check('C1 the CLI failed before the message landed: NOT sent — undelivered, with the CLI\'s reason', cAtt?.status === 'undelivered' && /simulated CLI failure|Invalid API key|exit/i.test(cAtt.reason || ''), JSON.stringify(cAtt));
  const lc = await lineAfter(3);
  check('C2 read_transcript of S3: ok with its messages', /READ=ok N=[1-9]/.test(lc || ''), lc);
  fs.rmSync(FAIL, { force: true });

  // D — the CLI hangs: the turn starts but the message never reaches the conversation; then the agent is busy
  fs.writeFileSync(HANG, 'hang');
  const dAtt = await nextAttempt(4);
  out.attempts.push(dAtt);
  check('D1 the CLI hung: NOT sent — unconfirmed (the turn started, the message was not seen in time)', dAtt?.status === 'unconfirmed', JSON.stringify(dAtt));
  const eAtt = await nextAttempt(5);
  out.attempts.push(eAtt);
  check('D2 a send while that turn still runs: busy (unchanged, nothing queued)', eAtt?.status === 'busy', JSON.stringify(eAtt));

  // the Subagents tab: every attempt of the goal, which landed and why not
  await page.goto(MANAGE);
  await page.locator(`[data-subagent="${convId}"]`).click({ timeout: 30000 });
  await page.locator('[data-goal-tab="plan"]').click().catch(() => {});
  await page.locator('[data-goal-sends]').waitFor({ timeout: 15000 });
  const rows = await page.$$eval('[data-goal-send]', (els) => els.map((e) => e.getAttribute('data-goal-send')));
  check('E1 the Subagents tab lists every send attempt with its status', rows.length >= 5 && rows.includes('sent') && rows.includes('no-session') && rows.includes('undelivered'), rows.join(', '));
  await page.locator('[data-goal-sends]').scrollIntoViewIfNeeded();
  await page.screenshot({ path: path.join(SHOTS, '01-subagents-send-attempts.png') });
  const gt = await api(`/api/arch/goals/${goalId}/transcript?tail=5`).catch(() => null);
  out.goalTranscriptStatus = gt?.status;
  fs.rmSync(HANG, { force: true });
  await post(`/api/arch/goals/${goalId}/stop`, {});
} catch (e) {
  check('lab ran to the end', false, e.stack || e.message);
} finally {
  for (const f of [FAIL, HANG]) { try { fs.rmSync(f, { force: true }); } catch {} }
  await b.close();
}
out.passed = out.checks.filter((c) => c.ok).length; out.total = out.checks.length;
fs.writeFileSync(path.join(OUT, 'result.json'), JSON.stringify(out, null, 2));
console.log(`@@RESULT@@ ${out.passed}/${out.total}`);
