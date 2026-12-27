import { useCallback, useEffect, useState } from 'react';
import { apiGet, apiPost } from '../api/client';
import { openAgentHarness, rememberFleet } from '../components/shared/openAgent';
import { useT } from '../i18n/LanguageContext';
import { ago } from '../components/taskgraph/cardSections';
import MessageLog from './MessageLog';
import Preflight from './Preflight';
import './agentRequests.css';

// The Agent to agent tab (openspec repo-agent-requests; labelled "Repo Agent Requests" until openspec manage-tab-groups): every request a repo agent sent
// UP to its arch with request_arch — the ones recorded on this hub and the ones pulled from
// managed peers — pending first with Approve / Dismiss, then the decided ones. Approve posts
// the request into the arch's conversation (now, or on the next engine tick when the arch is
// mid-turn); Approve → drive as goal opens a goal conversation that coordinates the request to
// completion (openspec repo-agent-requests-goal-drive); Dismiss closes it and the arch never sees it. Each peer's last pull is named, a
// dark peer is shown with its status, not hidden. The how-to's phrasings come from the harness
// (GET /api/arch/requests → howTo), so they never drift from the tool.

const POLL_MS = 5000;

// Send as written (openspec send-as-written): the request names its recipient and carries the
// exact text for it. Approving it that way has the harness deliver the text word for word — no
// arch turn. The delivery then has its own state beside the (final) decision.
const OPEN_DELIVERY = ['waiting', 'reconfirm', 'failed'];
// Still moving: the brief is not delivered yet, or its answer is not back with the asker yet.
export const onTheWay = (r) => r.status === 'approved' && r.mode === 'send'
  && (OPEN_DELIVERY.includes(r.delivery) || (r.delivery === 'delivered' && !!r.answer && (r.answerRelay === 'waiting' || r.answerRelay === 'failed')));

function Row({ r, goal, now, busy, onApprove, onApproveGoal, onDismiss, onSend, onDeliver, onCancel, t }) {
  const pending = r.status === 'pending';
  const task = !!r.isTask;
  const sent = r.mode === 'send';
  const [open, setOpen] = useState(pending);
  const long = (r.text || '').length > 280;
  const text = open || !long ? r.text : `${r.text.slice(0, 280)}…`;
  return (
    <article className={`rq__card rq__card--${r.status}`} data-rq-card={r.id} data-rq-status={r.status}>
      <header className="rq__head">
        <span className="rq__agent" title={r.repoId}>{r.machine}/{r.agent}</span>
        <button type="button" className="rq__open" title={`Open ${r.machine}/${r.agent}'s harness`} onClick={() => openAgentHarness({ sourceId: r.sourceId, repoId: r.repoId, label: `${r.machine}/${r.agent}` })} data-open-agent-harness={`${r.sourceId || ''}|${r.repoId}`}>⧉ open harness</button>
        {r.title && <span className="rq__title" data-rq-title={r.id}>{r.title}</span>}
        <span className="rq__when" title={new Date(r.createdAt).toLocaleString()}>{ago(now - r.createdAt)} {t('rq.ago')}</span>
        <span className={`rq__status rq__status--${r.status}`} data-rq-badge={r.id}>
          {t(`rq.status.${r.status}`)}
          {r.status === 'approved' && (sent
            ? ''
            : r.mode === 'goal'
            ? ` · ${t('rq.goal', { state: goal?.state || 'running' })}`
            : r.deliveredAt ? ` · ${t('rq.delivered')}` : ` · ${t('rq.waiting')}`)}
        </span>
        {sent && r.delivery && <span className={`rq__delivery rq__delivery--${r.delivery}`} data-rq-delivery={r.id} data-rq-delivery-state={r.delivery}>{t(`rq.delivery.${r.delivery}`)}</span>}
      </header>
      {task && (
        <div className="rq__route" data-rq-route={r.id}>
          <span className="rq__route-who">{r.machine}/{r.agent}</span>
          <span className="rq__route-arrow">→</span>
          <span className="rq__route-who rq__route-who--to" data-rq-to={r.id}>{r.targetLabel || r.to}</span>
          {r.targetBranch && <span className="rq__dim">· {r.targetBranch}</span>}
          {r.delivery !== 'cancelled' && r.delivery !== 'failed' && <span className="rq__dim">· {t('rq.asWritten')}</span>}
        </div>
      )}
      <pre className="rq__text" data-rq-text={r.id}>{text}</pre>
      {(r.probe || r.ifFits || r.ifNone || r.meanwhile) && (
        <dl className="rq__fields" data-rq-fields={r.id}>
          {r.probe && <><dt>{t('rq.field.probe')}</dt><dd data-rq-field="probe">{r.probe}</dd></>}
          {r.ifFits && <><dt>{t('rq.field.ifFits')}</dt><dd data-rq-field="ifFits">{r.ifFits}</dd></>}
          {r.ifNone && <><dt>{t('rq.field.ifNone')}</dt><dd data-rq-field="ifNone">{r.ifNone}</dd></>}
          {r.meanwhile && <><dt>{t('rq.field.meanwhile')}</dt><dd data-rq-field="meanwhile">{r.meanwhile}</dd></>}
        </dl>
      )}
      {sent && r.delivery === 'delivered' && (
        <div className={`rq__answer rq__answer--${r.answer ? (r.answerRelay || 'stored') : 'none'}`} data-rq-answer={r.id} data-rq-answer-state={r.answer ? (r.answerRelay || 'stored') : 'none'}>
          <div className="rq__answer-head">
            <span className="rq__route-who rq__route-who--to">{r.targetLabel || r.to}</span>
            <span className="rq__route-arrow">→</span>
            <span className="rq__route-who">{r.machine}/{r.agent}</span>
            <span className="rq__dim">· {r.answer ? t(`rq.answer.${r.answerRelay || 'stored'}`) : t('rq.answer.none')}</span>
            {r.answer && r.answerRelayDetail && r.answerRelay !== 'delivered' && <span className="rq__dim" data-rq-answer-detail={r.id}>· {r.answerRelayDetail}</span>}
          </div>
          {r.answer && <pre className="rq__text rq__text--answer">{open || r.answer.length <= 400 ? r.answer : `${r.answer.slice(0, 400)}…`}</pre>}
        </div>
      )}
      {long && <button type="button" className="rq__more" onClick={() => setOpen((v) => !v)}>{open ? t('rq.less') : t('rq.more')}</button>}
      <footer className="rq__foot">
        {pending ? (
          <>
            {task && <button type="button" className="rq__btn rq__btn--send" disabled={busy} onClick={() => onSend(r)} data-rq-send={r.id} title={t('rq.sendHint')}>{t('rq.send', { to: r.to })}</button>}
            <button type="button" className="rq__btn rq__btn--approve" disabled={busy} onClick={() => onApprove(r)} data-rq-approve={r.id}>{t('rq.approve')}</button>
            <button type="button" className="rq__btn rq__btn--goal" disabled={busy} onClick={() => onApproveGoal(r)} data-rq-approve-goal={r.id} title={t('rq.goalHint')}>{t('rq.approveGoal')}</button>
            <button type="button" className="rq__btn rq__btn--dismiss" disabled={busy} onClick={() => onDismiss(r)} data-rq-dismiss={r.id}>{t('rq.dismiss')}</button>
            <span className="rq__hint">{task ? t('rq.sendPendingHint') : t('rq.pendingHint')}</span>
            {r.autoNote && <span className="rq__autonote" data-rq-autonote={r.id}>{t('rq.auto.held', { why: r.autoNote })}</span>}
          </>
        ) : onTheWay(r) ? (
          <>
            {r.delivery === 'waiting' && <button type="button" className="rq__btn" disabled={busy} onClick={() => onDeliver(r, false)} data-rq-deliver={r.id}>{t('rq.tryNow')}</button>}
            {r.delivery === 'failed' && <button type="button" className="rq__btn rq__btn--send" disabled={busy} onClick={() => onDeliver(r, false)} data-rq-deliver={r.id}>{t('rq.retry')}</button>}
            {r.delivery === 'reconfirm' && <button type="button" className="rq__btn rq__btn--send" disabled={busy} onClick={() => onDeliver(r, true)} data-rq-deliver={r.id}>{t('rq.deliverAnyway')}</button>}
            {r.delivery !== 'delivered' && <button type="button" className="rq__btn rq__btn--dismiss" disabled={busy} onClick={() => onCancel(r)} data-rq-cancel={r.id}>{t('rq.cancelDelivery')}</button>}
            {r.delivery === 'delivered' && r.answerRelay === 'failed' && <button type="button" className="rq__btn rq__btn--send" disabled={busy} onClick={() => onDeliver(r, false)} data-rq-deliver={r.id}>{t('rq.answerAgain')}</button>}
            {r.delivery !== 'delivered' && <span className="rq__hint" data-rq-delivery-detail={r.id}>{r.deliveryDetail}{r.deliveryAt && r.delivery !== 'waiting' ? ` · ${t('rq.attemptAge', { when: ago(now - r.deliveryAt), left: Math.max(0, Math.ceil(12 - (now - r.deliveryAt) / 3600000)) })}` : ''}</span>}
          </>
        ) : (
          <span className="rq__hint">
            {r.auto && <span className="rq__autotag" data-rq-autotag={r.id}>{t('rq.auto.tag')}</span>}
            {t('rq.decidedBy', { who: r.decidedBy || '?', when: r.decidedAt ? `${ago(now - r.decidedAt)} ${t('rq.ago')}` : '' })}
            {r.mode === 'goal' && goal && <span data-rq-goal={r.id}> · {t('rq.goalLine', { name: goal.name || goal.conversation || '', n: goal.iterations ?? 0, cap: goal.cap ?? '?' })}</span>}
            {sent && r.deliveryDetail && <span data-rq-delivery-detail={r.id}> · {r.deliveryDetail}</span>}
            {r.sourceId && !r.decisionSynced && ` · ${t('rq.notSynced')}`}
          </span>
        )}
      </footer>
    </article>
  );
}

export default function AgentRequests() {
  const { t } = useT();
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(null);
  const [confirm, setConfirm] = useState(null);
  const [showDecided, setShowDecided] = useState(false);
  const [askAuto, setAskAuto] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  // Two views of the same tab: what waits for a decision, and the log of what travelled.
  const [view, setView] = useState(() => { try { const v = localStorage.getItem('claudeweb_rq_view'); return v === 'log' || v === 'preflight' ? v : 'decide'; } catch { return 'decide'; } });
  const pickView = (v) => { setView(v); try { localStorage.setItem('claudeweb_rq_view', v); } catch { /* private mode */ } };

  const load = useCallback(async () => {
    try {
      const d = await apiGet('/arch/requests');
      apiGet('/arch/fleet/status').then((f) => rememberFleet(f)).catch(() => {});
      setData(d);
      setError(null);
      setNow(Date.now());
    } catch (e) {
      setError(e.message || String(e));
    }
  }, []);
  useEffect(() => {
    load();
    const id = setInterval(() => { if (!document.hidden) load(); }, POLL_MS);
    return () => clearInterval(id);
  }, [load]);

  const decide = async (r, action, body = {}) => {
    setBusy(r.id);
    try {
      await apiPost(`/arch/requests/${encodeURIComponent(r.id)}/${action}`, body);
      await load();
    } catch (e) {
      setError(e.message || String(e));
    } finally {
      setBusy(null);
      setConfirm(null);
    }
  };

  if (!data && !error) return <div className="mg__status rq"><div className="rq__sec">{t('rq.loading')}</div></div>;
  const rows = (data?.requests || []).map((x) => (x && x.request ? { r: x.request, goal: x.goal } : { r: x, goal: null }));
  const pending = rows.filter((x) => x.r.status === 'pending');
  const moving = rows.filter((x) => onTheWay(x.r));
  const decided = rows.filter((x) => x.r.status !== 'pending' && !onTheWay(x.r));
  const noop = () => {};
  const acts = {
    onApprove: (x) => decide(x, 'approve'), onApproveGoal: (x) => decide(x, 'approve', { drive: true }), onDismiss: (x) => setConfirm(x),
    onSend: (x) => decide(x, 'approve', { mode: 'send' }), onDeliver: (x, override) => decide(x, 'deliver', { override }), onCancel: (x) => decide(x, 'cancel'),
  };
  const peers = data?.peers || [];
  const howTo = data?.howTo;

  // The approval switch (openspec send-as-written): on = briefs between agents in scope go without a click.
  const auto = data?.autoSend;
  const setAuto = async (body) => {
    try { await apiPost('/arch/requests/auto-send', body); await load(); }
    catch (e) { setError(e.message || String(e)); }
    finally { setAskAuto(false); }
  };
  const approvalBar = auto && (
    <div className={`rq__auto rq__auto--${auto.enabled ? 'on' : 'off'}`} data-rq-auto={auto.enabled ? 'on' : 'off'}>
      <button type="button" role="switch" aria-checked={!auto.enabled} className="rq__auto-switch" onClick={() => (auto.enabled ? setAuto({ enabled: false }) : setAskAuto(true))} data-rq-auto-switch>
        <span className="rq__auto-knob" />
      </button>
      <div className="rq__auto-text">
        <b>{auto.enabled ? t('rq.auto.onTitle') : t('rq.auto.offTitle')}</b>
        <span>{auto.enabled ? t('rq.auto.onLine', { n: auto.maxPerHour, sent: auto.sentLastHour }) : t('rq.auto.offLine')}</span>
      </div>
      {auto.enabled && (
        <label className="rq__auto-cap">{t('rq.auto.cap')}
          <select value={auto.maxPerHour} onChange={(e) => setAuto({ maxPerHour: Number(e.target.value) })} data-rq-auto-cap>
            {[...new Set([1, 3, 6, 12, 30, 60, auto.maxPerHour])].sort((a, b) => a - b).map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
        </label>
      )}
      {auto.changedAt && <span className="rq__dim rq__auto-who" data-rq-auto-who>{t('rq.auto.changed', { who: auto.changedBy || '?', when: `${ago(now - auto.changedAt)} ${t('rq.ago')}` })}</span>}
    </div>
  );
  const autoModal = askAuto && (
    <div className="rq__modal" role="dialog" data-rq-auto-confirm>
      <div className="rq__modal-box">
        <p><b>{t('rq.auto.confirmTitle')}</b></p>
        <table className="rq__auto-table">
          <tbody>
            <tr><th>{t('rq.auto.c.goes')}</th><td>{t('rq.auto.c.goesText')}</td></tr>
            <tr><th>{t('rq.auto.c.stays')}</th><td>{t('rq.auto.c.staysText', { n: auto?.maxPerHour ?? 6 })}</td></tr>
            <tr><th>{t('rq.auto.c.not')}</th><td>{t('rq.auto.c.notText')}</td></tr>
            <tr><th>{t('rq.auto.c.see')}</th><td>{t('rq.auto.c.seeText')}</td></tr>
          </tbody>
        </table>
        <div className="rq__modal-actions">
          <button type="button" className="rq__btn rq__btn--dismiss" onClick={() => setAuto({ enabled: true })} data-rq-auto-yes>{t('rq.auto.yes')}</button>
          <button type="button" className="rq__btn" onClick={() => setAskAuto(false)} data-rq-auto-no>{t('rq.cancel')}</button>
        </div>
      </div>
    </div>
  );

  const switcher = (
    <div className="rq__views" role="tablist" data-rq-views>
      <button type="button" role="tab" aria-selected={view === 'decide'} className={`rq__view${view === 'decide' ? ' rq__view--on' : ''}`} onClick={() => pickView('decide')} data-rq-view="decide">{t('rq.view.decide')}{pending.length > 0 ? ` · ${pending.length}` : ''}</button>
      <button type="button" role="tab" aria-selected={view === 'log'} className={`rq__view${view === 'log' ? ' rq__view--on' : ''}`} onClick={() => pickView('log')} data-rq-view="log">{t('rq.view.log')}</button>
      <button type="button" role="tab" aria-selected={view === 'preflight'} className={`rq__view${view === 'preflight' ? ' rq__view--on' : ''}`} onClick={() => pickView('preflight')} data-rq-view="preflight">{t('rq.view.preflight')}</button>
    </div>
  );
  // The preflight (openspec a2a-preflight): are the tunnels open, machine by machine, and a ping to prove it.
  if (view === 'preflight') {
    return (
      <div className="mg__status rq" data-rq-root>
        <section className="rq__sec">
          <div className="rq__headline"><h2 className="rq__h">{t('pf.title', { hub: data?.hub || '' })}</h2>{switcher}</div>
          <p className="rq__lead">{t('pf.lead')}</p>
          {error && <div className="rq__err" data-rq-error>{error}</div>}
          {data && data.gateOpen === false && <div className="rq__warn" data-rq-gate-closed>{t('rq.gateClosed')}</div>}
        </section>
        <Preflight />
      </div>
    );
  }
  if (view === 'log') {
    return (
      <div className="mg__status rq" data-rq-root>
        <section className="rq__sec">
          <div className="rq__headline"><h2 className="rq__h">{t('ml.title', { hub: data?.hub || '' })}</h2>{switcher}</div>
          <p className="rq__lead">{t('ml.lead')}</p>
          {error && <div className="rq__err" data-rq-error>{error}</div>}
          {approvalBar}
        </section>
        {autoModal}
        <MessageLog />
      </div>
    );
  }

  return (
    <div className="mg__status rq" data-rq-root>
      <section className="rq__sec">
        <div className="rq__headline">
          <h2 className="rq__h">{t('rq.title', { hub: data?.hub || '' })}</h2>
          <span className="rq__count" data-rq-pending-count>{t('rq.pendingCount', { n: pending.length })}</span>
          {switcher}
        </div>
        <p className="rq__lead">{t('rq.lead')}</p>
        {error && <div className="rq__err" data-rq-error>{error}</div>}
        {approvalBar}
        {autoModal}
        {data && data.available === false && <div className="rq__err">{t('rq.unavailable')}</div>}
        {data && data.gateOpen === false && <div className="rq__warn" data-rq-gate-closed>{t('rq.gateClosed')}</div>}
        {pending.length === 0
          ? <div className="rq__empty" data-rq-empty>{t('rq.none')}</div>
          : pending.map(({ r, goal }) => (
            <Row key={r.id} r={r} goal={goal} now={now} busy={busy === r.id} t={t} {...acts} />
          ))}
      </section>

      {moving.length > 0 && (
        <section className="rq__sec" data-rq-moving>
          <h3 className="rq__h3">{t('rq.moving', { n: moving.length })}</h3>
          {moving.map(({ r, goal }) => <Row key={r.id} r={r} goal={goal} now={now} busy={busy === r.id} t={t} {...acts} />)}
        </section>
      )}

      {confirm && (
        <div className="rq__modal" role="dialog" data-rq-confirm>
          <div className="rq__modal-box">
            <p>{t('rq.confirmDismiss', { who: `${confirm.machine}/${confirm.agent}` })}</p>
            <pre className="rq__text">{confirm.title || confirm.text.slice(0, 200)}</pre>
            <div className="rq__modal-actions">
              <button type="button" className="rq__btn rq__btn--dismiss" onClick={() => decide(confirm, 'dismiss')} data-rq-confirm-dismiss>{t('rq.dismissNow')}</button>
              <button type="button" className="rq__btn" onClick={() => setConfirm(null)} data-rq-confirm-cancel>{t('rq.cancel')}</button>
            </div>
          </div>
        </div>
      )}

      <section className="rq__sec">
        <h3 className="rq__h3">
          <button type="button" className="rq__toggle" onClick={() => setShowDecided((v) => !v)} data-rq-toggle-decided>
            {showDecided ? '▾' : '▸'} {t('rq.decided', { n: decided.length })}
          </button>
        </h3>
        {showDecided && (decided.length === 0
          ? <div className="rq__empty">{t('rq.noneDecided')}</div>
          : decided.map(({ r, goal }) => <Row key={r.id} r={r} goal={goal} now={now} busy={false} t={t} onApprove={noop} onApproveGoal={noop} onDismiss={noop} onSend={noop} onDeliver={noop} onCancel={noop} />))}
      </section>

      <section className="rq__sec">
        <h3 className="rq__h3">{t('rq.peers')}</h3>
        {peers.length === 0
          ? <div className="rq__dim">{t('rq.noPeers')}</div>
          : (
            <ul className="rq__peers" data-rq-peers>
              {peers.map((p) => (
                <li key={p.sourceId} className={`rq__peer rq__peer--${p.status === 'ok' ? 'ok' : 'bad'}`} data-rq-peer={p.machine} data-rq-peer-status={p.status}>
                  <b>{p.machine}</b> · {p.status === 'ok' ? p.detail : `${p.status}${p.detail ? ` — ${p.detail}` : ''}`}
                  {!p.managed && <span className="rq__dim"> · {t('rq.peerUnmanaged')}</span>}
                  {!p.allowSends && <span className="rq__dim"> · {t('rq.peerNoSends')}</span>}
                </li>
              ))}
            </ul>
          )}
        {data?.pulledAt > 0 && <div className="rq__dim">{t('rq.pulledAt', { when: `${ago(now - data.pulledAt)} ${t('rq.ago')}` })}</div>}
      </section>

      {howTo && (
        <section className="rq__sec rq__how" data-rq-howto>
          <h3 className="rq__h3">{t('rq.howTitle')}</h3>
          <h4>{t('rq.howAgent', { tool: howTo.tool })}</h4>
          <ul>{(howTo.agent || []).map((s, i) => <li key={i}>{s}</li>)}</ul>
          <h4>{t('rq.howOperator')}</h4>
          <ul>{(howTo.operatorSteps || []).map((s, i) => <li key={i}>{s}</li>)}</ul>
        </section>
      )}
    </div>
  );
}
