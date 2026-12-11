// The goal STEP PLAN's pure half (openspec goal-step-plan, fleet task 94c722e7): a goal
// conversation is an orchestration — an ordered list of steps the arch marks as it runs
// (pending → active → done | blocked | skipped). The server owns every state (mark_step,
// the NEEDS_HUMAN block, the carry-over on continue); this module only words and orders
// what the goal view carries: `goal.plan` = [{ index, title, done, kind, state, note,
// evidence, counter, updatedAt, awaitsHuman }], `goal.progress` = { done, total },
// `goal.activeStep`, `goal.blockedSteps`, `goal.planDerived`, `goal.continuesGoalId`.
// Framework-free, unit-tested under `node --test`.

export const STATES = ['pending', 'active', 'done', 'blocked', 'skipped'];
export const KINDS = ['send', 'wait', 'transfer', 'verify', 'relay-loop', 'human', 'other'];

/** The step list of a goal view (never null). */
export const planOf = (goal) => (Array.isArray(goal?.plan) ? goal.plan : []);

/** done + skipped over total — what the selector row shows as "2/5". */
export function planProgress(goal) {
  const steps = planOf(goal);
  if (goal?.progress && Number.isFinite(goal.progress.total)) return { done: goal.progress.done || 0, total: goal.progress.total };
  return { done: steps.filter((s) => s.state === 'done' || s.state === 'skipped').length, total: steps.length };
}

export const progressWord = (goal) => {
  const { done, total } = planProgress(goal);
  return total ? `${done}/${total}` : '';
};

/** Steps blocked (the arch's own block, or the harness's NEEDS_HUMAN block). */
export const blockedSteps = (goal) => planOf(goal).filter((s) => s.state === 'blocked');
export const hasBlockedStep = (goal) => blockedSteps(goal).length > 0;
/** A step blocked by a NEEDS_HUMAN ending: the one with the answer box. */
export const awaitingStep = (goal) => planOf(goal).find((s) => s.state === 'blocked' && s.awaitsHuman) || null;

/** The step the goal is on: the first active one, else null. */
export const activeStep = (goal) => planOf(goal).find((s) => s.state === 'active') || null;

/** The glyph + words of a step state, for the stepper and the circle indicator. */
export function stateWords(state) {
  switch (state) {
    case 'done': return { glyph: '✓', word: 'done' };
    case 'active': return { glyph: '▶', word: 'active' };
    case 'blocked': return { glyph: '✋', word: 'blocked' };
    case 'skipped': return { glyph: '–', word: 'skipped' };
    default: return { glyph: '○', word: 'pending' };
  }
}

/** A short label of the kind, for the pill. */
export const kindWord = (kind) => (kind === 'relay-loop' ? 'relay loop' : kind === 'human' ? 'operator' : kind || 'other');

/** The compact evidence lines of a step: [{ label, text, href }] — a URL becomes a link,
 * the closing line keeps its own row (rendered monospace by the panel). */
export function evidenceLines(step) {
  const e = step?.evidence;
  if (!e) return [];
  const out = [];
  if (e.closingLine) out.push({ label: 'closing line', text: e.closingLine, mono: true });
  if (e.hubPath) out.push({ label: 'hub', text: `${e.hubPath}${Number.isFinite(e.size) ? ` (${e.size} bytes)` : ''}` });
  if (e.jobId) out.push({ label: 'job', text: e.jobId });
  if (e.commit) out.push({ label: 'commit', text: e.commit, mono: true });
  if (e.url) out.push({ label: /\/pull\//.test(e.url) ? 'PR' : 'link', text: e.url, href: e.url });
  if (e.text) out.push({ label: '', text: e.text });
  return out;
}

/** The state the Operator can move a step to from the panel: never the one it is in. */
export const nextStates = (step) => STATES.filter((s) => s !== step?.state);

/** The one-line headline of the plan panel. */
export function planHeadline(goal) {
  const { done, total } = planProgress(goal);
  if (!total) return goal?.state === 'running' ? 'No step plan yet — the arch declares one on its first turn.' : 'No step plan.';
  const parts = [`${done}/${total} done`];
  const a = activeStep(goal);
  if (a) parts.push(`on step ${a.index}: ${a.title}`);
  const b = blockedSteps(goal).length;
  if (b) parts.push(`${b} blocked`);
  if (goal?.planDerived) parts.push('derived from the goal text');
  if (goal?.continuesGoalId) parts.push(`continues goal ${goal.continuesGoalId}`);
  return parts.join(' · ');
}

/** Whether an ended goal can be continued (its plan carried over). */
export const canContinue = (goal) => !!goal && ['capped', 'error', 'stopped'].includes(goal.state);

// ---- resume in place (fleet task 7c727af1, openspec resume-goal-in-place) ----------------------

/** A turn running at least this long is flagged as probably stuck (a hung CLI turn shows busy forever). */
export const STUCK_AFTER_SECONDS = 10 * 60;

/** Resume is offered for an ended goal (stopped, error, capped, done), a running one whose loop is not looping
 * (held, or died), and a running one whose turn is still going (resume = cancel that turn first). */
export const canResume = (goal) => !!goal && (!!goal.resumable || !!goal.turn?.running);

/** The current turn's age in words, or null: "4 min", "1 h 12 min", "35 s". */
export function turnAge(goal) {
  const s = goal?.turn?.running ? Math.max(0, Number(goal.turn.runningForSeconds) || 0) : null;
  if (s === null) return null;
  if (s < 60) return `${s} s`;
  const m = Math.floor(s / 60);
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`;
}

export const turnLooksStuck = (goal) => !!goal?.turn?.running && (Number(goal.turn.runningForSeconds) || 0) >= STUCK_AFTER_SECONDS;

/** The POST /arch/goals/{id}/resume body from the Resume box. */
export function resumeBody({ message = '', maxIterations = '', cancelRunningTurn = false } = {}) {
  const body = {};
  if (String(message).trim()) body.message = String(message).trim();
  const cap = Number(maxIterations);
  if (String(maxIterations).trim() && Number.isFinite(cap) && cap > 0) body.maxIterations = Math.floor(cap);
  if (cancelRunningTurn) body.cancelRunningTurn = true;
  return body;
}

// ---- send attempts (fleet task 221de90e, openspec honest-delivery) -----------------------------

/** Only "sent" landed (with proof); everything else did not. */
export const sendLanded = (a) => a?.status === 'sent';

/** The proof or the reason, in one short line. */
export function sendLine(a) {
  if (!a) return '';
  const sid = a.sessionId ? String(a.sessionId).slice(0, 8) : null;
  if (sendLanded(a)) return `in conversation ${sid}${a.messageIndex !== null && a.messageIndex !== undefined ? ` · message #${a.messageIndex}` : ''}`;
  return [a.reason || a.status, sid ? `(session ${sid})` : null].filter(Boolean).join(' ');
}

/** "3 of 7 landed" — the at-a-glance summary of a goal's sends. */
export function sendSummary(sends) {
  const list = Array.isArray(sends) ? sends : [];
  return { total: list.length, landed: list.filter(sendLanded).length };
}
