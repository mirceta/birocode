import { useEffect, useState } from 'react';
import { apiPost } from '../../api/client';
import { planOf, planProgress, planHeadline, stateWords, kindWord, evidenceLines, nextStates, awaitingStep, canContinue, canResume, turnAge, turnLooksStuck, resumeBody, sendLanded, sendLine, sendSummary } from './goalPlan';
import { archOwner } from './subagentOwner';

// The goal's STEP PLAN, live (openspec goal-step-plan, fleet task 94c722e7): a vertical
// stepper above the selected goal conversation in the Subagents tab. Every step shows its
// state (done = green check, active = pulsing accent, pending = grey, blocked = amber with
// the question inline and an answer box, skipped = struck through), its kind, what proves
// it, the arch's note and its evidence compactly (the closing line in monospace, a PR / hub
// path as a link or a row). The Operator can mark a step from here (the same mark_step path
// the arch uses, without the owner rule), answer a blocked step (the answer resumes a held
// goal's loop), and continue an ended goal with its plan carried over. The tab's 5 s poll is
// the live channel — the panel renders whatever the goal view carries.

function Evidence({ step }) {
  const lines = evidenceLines(step);
  if (lines.length === 0) return null;
  return (
    <div className="gp__evidence" data-plan-evidence>
      {lines.map((l, i) => (
        <div key={i} className="gp__ev">
          {l.label ? <span className="gp__ev-label">{l.label}</span> : null}
          {l.href
            ? <a className="gp__ev-link" href={l.href} target="_blank" rel="noreferrer">{l.text}</a>
            : <span className={l.mono ? 'gp__ev-mono' : 'gp__ev-text'}>{l.text}</span>}
        </div>
      ))}
    </div>
  );
}

// `owner` (openspec repo-agent-subagents): whose goal this is — the arch's paths by default, a repo
// agent's subagent paths in the dock's Subagents lane. Same stepper, same buttons.
// `preview` (openspec arch-goal-templates): a goal template's plan, drawn with the same stepper — every step pending,
// no actions, titled "Plan preview".
export default function GoalPlanPanel({ goal, onChanged = null, onStarted = null, owner = archOwner, preview = false }) {
  const [answer, setAnswer] = useState('');
  const [note, setNote] = useState('');
  const [marking, setMarking] = useState(null); // step index whose mark menu is open
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(true);
  // Resume in place (fleet task 7c727af1): the box with the optional message, a cap for a capped goal, and the
  // "cancel the running turn first" choice when a turn is still going.
  const [resuming, setResuming] = useState(false);
  const [resumeMsg, setResumeMsg] = useState('');
  const [resumeCap, setResumeCap] = useState('');
  const [cancelTurn, setCancelTurn] = useState(false);
  const steps = planOf(goal);
  const { done, total } = planProgress(goal);
  const awaiting = awaitingStep(goal);
  const live = !preview && goal?.state === 'running';
  useEffect(() => { setAnswer(''); setMarking(null); setNote(''); setResuming(false); setResumeMsg(''); setResumeCap(''); setCancelTurn(false); }, [goal?.id]);
  const resumeOffered = !preview && owner.kind !== 'repo' && canResume(goal);
  const age = !preview ? turnAge(goal) : null;
  const stuck = turnLooksStuck(goal);
  const openResume = () => { setResuming(true); setCancelTurn(stuck); };
  const resume = () => {
    if (goal?.turn?.running && !cancelTurn) { setNote(`a turn is running for ${age} — tick "cancel the running turn first" to resume now`); return; }
    post(owner.goalPath(goal.id, 'resume'), resumeBody({ message: resumeMsg, maxIterations: resumeCap, cancelRunningTurn: cancelTurn }), () => { setResuming(false); setResumeMsg(''); setResumeCap(''); setCancelTurn(false); });
  };

  const post = async (path, body, after) => {
    setBusy(true); setNote('…');
    try {
      const r = await apiPost(path, body);
      setNote(r?.detail || r?.status || 'ok');
      after?.(r);
      onChanged?.();
    } catch (e) {
      setNote(e?.message || String(e));
    } finally { setBusy(false); }
  };
  const mark = (step, state) => { setMarking(null); post(owner.stepPath(goal.id, step.index), { state }); };
  const send = () => {
    const text = answer.trim();
    if (!text) return;
    post(owner.goalPath(goal.id, 'answer'), { text }, () => setAnswer(''));
  };
  const cont = () => {
    if (!window.confirm(`Continue goal ${goal.id} as a new goal? Its plan carries over: ${done}/${total} done steps stay done, so no brief is sent twice.`)) return;
    post(owner.goalPath(goal.id, 'continue'), {}, (r) => { const id = r?.goal?.conversation?.id || r?.subagent?.id; if (id) onStarted?.(id); });
  };

  if (!goal) return null;
  return (
    <section className={`gp${open ? '' : ' gp--closed'}${preview ? ' gp--preview' : ''}`} data-goal-plan={goal.id} data-plan-preview={preview ? '1' : undefined} data-plan-progress={`${done}/${total}`} data-plan-live={live ? '1' : '0'}>
      <div className="gp__head">
        <button type="button" className="gp__toggle" onClick={() => setOpen((v) => !v)} title={open ? 'Collapse the plan' : 'Expand the plan'} data-plan-toggle>{open ? '▾' : '▸'}</button>
        <span className="gp__title">{preview ? 'Plan preview' : 'Step plan'}</span>
        {total > 0 && <span className="gp__fraction" title="done (and skipped) steps over the plan" data-plan-fraction>{done}/{total}</span>}
        {!preview && <span className="gp__headline" data-plan-headline>{planHeadline(goal)}</span>}
        <span className="gp__spacer" />
        {age && <span className={`gp__turn${stuck ? ' gp__turn--stuck' : ''}`} title={stuck ? 'This turn has been running unusually long — it may be stuck (e.g. a lapsed CLI login). Resume can cancel it.' : 'The goal conversation is taking a turn'} data-plan-turn={goal.turn.runningForSeconds}>⏱ turn running {age}{stuck ? ' · stuck?' : ''}</span>}
        {resumeOffered && !resuming && <button type="button" className="gp__btn gp__btn--primary" onClick={openResume} disabled={busy} title="Resume THIS goal in the same conversation: plan kept, turns continue — optionally with a message" data-plan-resume>▶ Resume</button>}
        {!preview && canContinue(goal) && <button type="button" className="gp__btn gp__btn--primary" onClick={cont} disabled={busy} title="Start a new goal with the same text, agents and tasks; the plan carries over with its done steps" data-plan-continue>↻ Continue from the plan</button>}
        {note && <span className="gp__note" data-plan-note>{note}</span>}
      </div>
      {resuming && (
        <div className="gp__resume" data-plan-resume-box>
          <div className="gp__resume-h">Resume goal {goal.id} in this conversation{goal.state !== 'running' ? ` (it is ${goal.state})` : ''} — its plan stays as it is ({done}/{total} done), turns continue at {goal.iterations || 0}{goal.maxIterations ? ` of ${goal.maxIterations}` : ''}.</div>
          <textarea className="gp__answer-input" rows={2} value={resumeMsg} onChange={(e) => setResumeMsg(e.target.value)} placeholder="Optional message for the goal — delivered with its next turn (e.g. the login is renewed, go on from step 2)" data-plan-resume-message />
          <div className="gp__resume-row">
            {(goal.state === 'capped' || (goal.maxIterations && goal.iterations >= goal.maxIterations)) && (
              <label className="gp__resume-cap">turn cap <input type="number" min={(goal.iterations || 0) + 1} value={resumeCap} placeholder={String((goal.iterations || 0) + 10)} onChange={(e) => setResumeCap(e.target.value)} data-plan-resume-cap /> <span className="gp__dim">(empty = 10 more)</span></label>
            )}
            {goal.turn?.running && (
              <label className="gp__resume-cancel"><input type="checkbox" checked={cancelTurn} onChange={(e) => setCancelTurn(e.target.checked)} data-plan-resume-cancel /> cancel the running turn first ({age}{stuck ? ', looks stuck' : ''})</label>
            )}
            <span className="gp__spacer" />
            <button type="button" className="gp__btn gp__btn--primary" onClick={resume} disabled={busy} data-plan-resume-go>{goal.turn?.running && cancelTurn ? '⏹ Cancel the turn and resume' : '▶ Resume'}</button>
            <button type="button" className="gp__btn" onClick={() => setResuming(false)} disabled={busy}>Cancel</button>
          </div>
        </div>
      )}
      {open && (
        total === 0
          ? <div className="gp__empty" data-plan-empty>{live ? (owner.kind === 'repo' ? 'No step plan yet. The subagent declares one on its first turn (edit_goal_plan), or start it with steps.' : 'No step plan yet. The arch declares one on its first turn (edit_goal_plan), or start the goal with steps.') : 'This goal ran without a step plan.'}</div>
          : (
            <ol className="gp__steps" data-plan-steps={total}>
              {steps.map((s) => {
                const w = stateWords(s.state);
                const isAwaiting = awaiting && awaiting.index === s.index;
                return (
                  <li key={s.index} className={`gp__step gp__step--${s.state}${isAwaiting ? ' gp__step--awaiting' : ''}`} data-plan-step={s.index} data-plan-state={s.state} data-plan-awaits={isAwaiting ? '1' : '0'}>
                    <span className="gp__rail"><span className="gp__dot" aria-label={w.word} title={w.word}>{w.glyph}</span></span>
                    <div className="gp__body">
                      <div className="gp__line">
                        <span className="gp__num">{s.index}.</span>
                        <span className="gp__step-title">{s.title}</span>
                        <span className={`gp__kind gp__kind--${s.kind}`}>{kindWord(s.kind)}</span>
                        <span className={`gp__state gp__state--${s.state}`}>{w.word}{s.kind === 'relay-loop' && s.counter ? ` · ${s.counter} relayed` : ''}</span>
                        {live && (
                          <span className="gp__mark">
                            <button type="button" className="gp__btn" onClick={() => setMarking(marking === s.index ? null : s.index)} disabled={busy} title="Mark this step (the same path as the arch's mark_step)" data-plan-mark={s.index}>mark ▾</button>
                            {marking === s.index && (
                              <span className="gp__menu" data-plan-mark-menu>
                                {nextStates(s).map((st) => <button key={st} type="button" className={`gp__btn gp__btn--${st}`} onClick={() => mark(s, st)} data-plan-mark-as={st}>{stateWords(st).glyph} {st}</button>)}
                              </span>
                            )}
                          </span>
                        )}
                      </div>
                      {s.done && s.state !== 'done' && s.state !== 'skipped' && <div className="gp__done" title="what proves this step">done when: {s.done}</div>}
                      {s.note && s.state !== 'blocked' && <div className="gp__note-line">{s.note}</div>}
                      {s.state === 'blocked' && (
                        <div className="gp__blocked" data-plan-question>
                          <b>{isAwaiting ? 'Waiting on you: ' : 'Blocked: '}</b>{s.note || 'no reason given'}
                        </div>
                      )}
                      <Evidence step={s} />
                      {isAwaiting && (
                        <div className="gp__answer" data-plan-answer>
                          <textarea value={answer} onChange={(e) => setAnswer(e.target.value)} rows={2} placeholder="Your answer — it reaches the goal conversation as its next turn and resumes the loop" onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) send(); }} data-plan-answer-text />
                          <button type="button" className="gp__btn gp__btn--primary" onClick={send} disabled={busy || !answer.trim()} data-plan-answer-send>Answer and resume</button>
                        </div>
                      )}
                    </div>
                  </li>
                );
              })}
            </ol>
          )
      )}
      {/* Every send attempt of this goal (fleet task 221de90e): which landed (with the conversation and the message's
          position) and which did not (with the reason) — at a glance. */}
      {!preview && Array.isArray(goal.sends) && goal.sends.length > 0 && (
        <div className="gp__sends" data-goal-sends={goal.sends.length}>
          <div className="gp__sends-h">Sends <span className="gp__dim">{sendSummary(goal.sends).landed} of {goal.sends.length} landed</span></div>
          <ol className="gp__sends-list">
            {[...goal.sends].reverse().map((a, i) => (
              <li key={`${a.at}-${i}`} className={`gp__send gp__send--${sendLanded(a) ? 'ok' : 'bad'}`} data-goal-send={a.status}>
                <span className="gp__send-time">{new Date(a.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                <span className="gp__send-target">{a.tool === 'dispatch_task' ? 'dispatch → ' : '→ '}{a.target}</span>
                <span className={`gp__send-status gp__send-status--${sendLanded(a) ? 'ok' : 'bad'}`}>{sendLanded(a) ? '✓ sent' : `✗ ${a.status}`}</span>
                <span className="gp__send-line" title={a.reason || ''}>{sendLine(a)}</span>
              </li>
            ))}
          </ol>
        </div>
      )}
    </section>
  );
}
