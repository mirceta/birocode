import { useEffect, useState } from 'react';
import { apiGet, apiPost } from '../../api/client';
import { useT } from '../../i18n/LanguageContext';
import { createSharedPoller, kindOf, requestsFor } from './requestApprovalsModel';
import './requestApprovals.css';

// The approve card above an agent's composer (openspec send-as-written): what THIS agent asked
// for and the Operator has not decided yet — so he approves where he is, without the Requests
// tab. Same routes as that tab. Every chat on the page shares one poll (a Dashboard of docks is
// one request every 8 s, none while the page is hidden). Nothing waiting = nothing rendered.

const poller = createSharedPoller(
  () => apiGet('/arch/requests/open').then((d) => d?.requests || []),
  { isHidden: () => typeof document !== 'undefined' && document.hidden },
);

function Item({ r, t, onAct, busy }) {
  const kind = kindOf(r);
  const [open, setOpen] = useState(false);
  const [sure, setSure] = useState(false);
  if (!kind) return null;
  const pending = kind === 'task' || kind === 'plain';
  const to = r.targetLabel || r.to;
  return (
    <li className={`rqc__item rqc__item--${kind}`} data-rqc-item={r.id} data-rqc-kind={kind}>
      <div className="rqc__line">
        {to ? <span className="rqc__to" title={t('rq.asWritten')}>→ {to}</span> : <span className="rqc__to rqc__to--arch">{t('rqc.plain')}</span>}
        <span className="rqc__what">{r.title || (r.text || '').slice(0, 90)}</span>
        {!pending && <span className={`rqc__badge rqc__badge--${kind}`} data-rqc-badge={r.id}>{kind === 'answer' ? t('rq.answer.failed') : t(`rq.delivery.${kind}`)}</span>}
        <button type="button" className="rqc__link" onClick={() => setOpen((v) => !v)} data-rqc-read={r.id}>{open ? t('rqc.hide') : t('rqc.read')}</button>
        <span className="rqc__acts">
          {kind === 'task' && <button type="button" className="rqc__btn rqc__btn--send" disabled={busy} onClick={() => onAct(r, 'approve', { mode: 'send' })} data-rqc-send={r.id} title={t('rq.sendHint')}>{t('rq.send', { to: r.to })}</button>}
          {kind === 'plain' && <button type="button" className="rqc__btn" disabled={busy} onClick={() => onAct(r, 'approve')} data-rqc-approve={r.id}>{t('rq.approve')}</button>}
          {kind === 'waiting' && <button type="button" className="rqc__btn" disabled={busy} onClick={() => onAct(r, 'deliver', { override: false })} data-rqc-deliver={r.id}>{t('rq.tryNow')}</button>}
          {kind === 'failed' && <button type="button" className="rqc__btn rqc__btn--send" disabled={busy} onClick={() => onAct(r, 'deliver', { override: false })} data-rqc-deliver={r.id}>{t('rq.retry')}</button>}
          {kind === 'reconfirm' && <button type="button" className="rqc__btn rqc__btn--send" disabled={busy} onClick={() => onAct(r, 'deliver', { override: true })} data-rqc-deliver={r.id}>{t('rq.deliverAnyway')}</button>}
          {kind === 'answer' && <button type="button" className="rqc__btn rqc__btn--send" disabled={busy} onClick={() => onAct(r, 'deliver', { override: false })} data-rqc-deliver={r.id}>{t('rq.answerAgain')}</button>}
          {pending && (sure
            ? <button type="button" className="rqc__btn rqc__btn--no" disabled={busy} onClick={() => onAct(r, 'dismiss')} onBlur={() => setSure(false)} data-rqc-dismiss-sure={r.id}>{t('rqc.sure')}</button>
            : <button type="button" className="rqc__btn rqc__btn--no" disabled={busy} onClick={() => setSure(true)} data-rqc-dismiss={r.id}>{t('rq.dismiss')}</button>)}
          {(kind === 'waiting' || kind === 'reconfirm' || kind === 'failed') && <button type="button" className="rqc__btn rqc__btn--no" disabled={busy} onClick={() => onAct(r, 'cancel')} data-rqc-cancel={r.id}>{t('rq.cancelDelivery')}</button>}
        </span>
      </div>
      {!pending && (kind === 'answer' ? r.answerRelayDetail : r.deliveryDetail) && <div className="rqc__detail" data-rqc-detail={r.id}>{kind === 'answer' ? r.answerRelayDetail : r.deliveryDetail}</div>}
      {open && <pre className="rqc__text" data-rqc-text={r.id}>{r.text}</pre>}
    </li>
  );
}

export default function RequestApprovals({ repoId }) {
  const { t } = useT();
  const [rows, setRows] = useState([]);
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState(null);
  useEffect(() => poller.subscribe(setRows), []);

  const mine = requestsFor(rows, repoId).filter((r) => kindOf(r));
  if (mine.length === 0 && !error) return null;

  const onAct = async (r, action, body = {}) => {
    setBusy(r.id);
    setError(null);
    try {
      await apiPost(`/arch/requests/${encodeURIComponent(r.id)}/${action}`, body);
    } catch (e) {
      setError(e?.message || String(e));
    } finally {
      await poller.refresh();
      setBusy(null);
    }
  };

  return (
    <section className="rqc" data-rqc={repoId} aria-label={t('rqc.title', { n: mine.length })}>
      <div className="rqc__head">{t('rqc.title', { n: mine.length })}</div>
      {error && <div className="rqc__err" data-rqc-error onClick={() => setError(null)}>{error}</div>}
      <ul className="rqc__list">
        {mine.map((r) => <Item key={r.id} r={r} t={t} onAct={onAct} busy={busy === r.id} />)}
      </ul>
    </section>
  );
}
