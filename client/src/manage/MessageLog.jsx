import { Fragment, useCallback, useEffect, useMemo, useState } from 'react';
import { apiGet } from '../api/client';
import { useT } from '../i18n/LanguageContext';
import { ago } from '../components/taskgraph/cardSections';
import { KINDS, filterMessages, pairs, stateTone, summarize } from './messageLogModel';
import TrailSteps from './TrailSteps';
import { summarizeWays } from './auditModel';

// The audit trail of the request a row belongs to (openspec a2a-audit-trail), read when the row is opened.
function RowTrail({ requestId, now, t }) {
  const [trail, setTrail] = useState(null);
  useEffect(() => { let on = true; apiGet(`/arch/requests/${encodeURIComponent(requestId)}/trail`).then((d) => { if (on) setTrail(d?.trail || null); }).catch(() => { if (on) setTrail(false); }); return () => { on = false; }; }, [requestId]);
  if (trail === false) return null;
  return (
    <div className="ml__trail" data-ml-trail={requestId}>
      <h4>{t('au.inRow')}{trail?.derived ? <span className="rq__dim"> · {t('au.derived')}</span> : null}</h4>
      {trail ? <TrailSteps steps={trail.steps} now={now} t={t} /> : <span className="rq__dim">{t('rq.loading')}</span>}
    </div>
  );
}

// The message log (openspec send-as-written): every message that went, or was asked to go, from
// one agent to another through this hub — a brief sent as written, the answer passed back, a task
// the arch sent, a request to the arch. One row each: when, who → whom, kind, who approved it,
// whether it arrived, and for a brief whether the other agent replied. Read-only: the hub builds
// it from what it already records, so opening it prompts no agent.

const POLL_MS = 8000;

export default function MessageLog() {
  const { t } = useT();
  const [data, setData] = useState(null);
  const [ways, setWays] = useState(null);   // how the steps of every request travelled (openspec a2a-audit-trail)
  const [error, setError] = useState(null);
  const [kinds, setKinds] = useState([]);
  const [agent, setAgent] = useState('');
  const [open, setOpen] = useState(null);
  const [now, setNow] = useState(() => Date.now());

  const load = useCallback(async () => {
    try { setData(await apiGet('/arch/traffic')); setError(null); setNow(Date.now()); }
    catch (e) { setError(e.message || String(e)); }
    apiGet('/arch/requests/audit').then((a) => setWays(summarizeWays(a?.trails))).catch(() => {});
  }, []);
  useEffect(() => {
    load();
    const id = setInterval(() => { if (!document.hidden) load(); }, POLL_MS);
    return () => clearInterval(id);
  }, [load]);

  const all = data?.messages || [];
  const shown = useMemo(() => filterMessages(all, { kinds, agent }), [all, kinds, agent]);
  const sum = useMemo(() => summarize(all, now), [all, now]);
  const top = useMemo(() => pairs(all), [all]);
  const toggleKind = (k) => setKinds((cur) => (cur.includes(k) ? cur.filter((x) => x !== k) : [...cur, k]));

  if (!data && !error) return <div className="rq__sec">{t('rq.loading')}</div>;
  return (
    <section className="rq__sec ml" data-ml-root>
      {error && <div className="rq__err" data-ml-error>{error}</div>}
      <div className="ml__tiles" data-ml-tiles>
        <div className="ml__tile"><b>{sum.last24h}</b><span>{t('ml.tile.day')}</span></div>
        <div className="ml__tile ml__tile--ok"><b>{sum.delivered}</b><span>{t('ml.tile.delivered')}</span></div>
        <div className="ml__tile ml__tile--ok"><b>{sum.replied}</b><span>{t('ml.tile.replied')}</span></div>
        <div className={`ml__tile${sum.waiting ? ' ml__tile--wait' : ''}`}><b>{sum.waiting}</b><span>{t('ml.tile.waiting')}</span></div>
        <div className={`ml__tile${sum.failed ? ' ml__tile--bad' : ''}`}><b>{sum.failed}</b><span>{t('ml.tile.failed')}</span></div>
        {ways && <div className={`ml__tile${ways.fleet ? ' ml__tile--wait' : ''}`} data-ml-tile-fleet><b>{ways.fleet}</b><span>{t('au.tile.fleet')}</span></div>}
        {ways && <div className={`ml__tile${ways.switch ? ' ml__tile--bad' : ''}`} data-ml-tile-switch><b>{ways.switch}</b><span>{t('au.tile.switch')}</span></div>}
      </div>

      {top.length > 0 && (
        <div className="ml__pairs" data-ml-pairs>
          <span className="rq__dim">{t('ml.pairs')}</span>
          {top.map((p) => (
            <button type="button" key={p.pair} className="ml__pair" onClick={() => setAgent(p.pair.split(' → ')[0])} title={t('ml.pairHint')}>
              {p.pair} <b>{p.n}</b>
            </button>
          ))}
        </div>
      )}

      <div className="ml__bar">
        {KINDS.map((k) => (
          <button type="button" key={k} className={`ml__chip ml__chip--${k}${kinds.includes(k) ? ' ml__chip--on' : ''}`} onClick={() => toggleKind(k)} data-ml-kind={k}>{t(`ml.kind.${k}`)}</button>
        ))}
        <input className="ml__filter" value={agent} onChange={(e) => setAgent(e.target.value)} placeholder={t('ml.filter')} data-ml-filter />
        {(kinds.length > 0 || agent) && <button type="button" className="rq__more" onClick={() => { setKinds([]); setAgent(''); }} data-ml-clear>{t('ml.clear')}</button>}
        <span className="rq__dim ml__count" data-ml-count>{t('ml.count', { n: shown.length, all: all.length })}</span>
      </div>

      {shown.length === 0 ? <div className="rq__empty" data-ml-empty>{t('ml.none')}</div> : (
        <div className="ml__scroll">
          <table className="ml__table" data-ml-table>
            <thead>
              <tr><th>{t('ml.col.when')}</th><th>{t('ml.col.from')}</th><th /><th>{t('ml.col.to')}</th><th>{t('ml.col.kind')}</th><th>{t('ml.col.what')}</th><th>{t('ml.col.approved')}</th><th>{t('ml.col.state')}</th><th>{t('ml.col.reply')}</th></tr>
            </thead>
            <tbody>
              {shown.map((m) => {
                const isOpen = open === m.id;
                const what = m.title || (m.text || '').split('\n')[0].slice(0, 90);
                return (
                  <Fragment key={m.id}>
                    <tr className={`ml__row${isOpen ? ' ml__row--open' : ''}`} onClick={() => setOpen(isOpen ? null : m.id)} data-ml-row={m.id} data-ml-row-kind={m.kind}>
                      <td className="ml__when" title={new Date(m.at).toLocaleString()}>{ago(now - m.at)}</td>
                      <td className="ml__who">{m.from}</td>
                      <td className="ml__arrow">→</td>
                      <td className="ml__who">{m.to}</td>
                      <td><span className={`ml__kind ml__kind--${m.kind}`}>{t(`ml.kind.${m.kind}`)}</span></td>
                      <td className="ml__what">{what}</td>
                      <td className={`ml__approved${m.approval === 'auto' ? ' ml__approved--auto' : ''}`} data-ml-approved={m.id}>{t(`ml.approval.${m.approval}`)}{m.approvedBy && m.approval === 'operator' ? ` · ${m.approvedBy}` : ''}</td>
                      <td><span className={`ml__state ml__state--${stateTone(m.state)}`} data-ml-state={m.id}>{m.state}</span></td>
                      <td data-ml-reply={m.id}>{m.reply ? <span className={`ml__state ml__state--${m.reply === 'replied' ? 'ok' : 'wait'}`}>{t(m.reply === 'replied' ? 'ml.replied' : 'ml.noReply')}</span> : <span className="rq__dim">—</span>}</td>
                    </tr>
                    {isOpen && (
                      <tr className="ml__detail" data-ml-detail={m.id}>
                        <td colSpan={9}>
                          {m.detail && <div className="rq__dim ml__detail-line">{m.detail}</div>}
                          <div className="ml__cols">
                            <div><h4>{t('ml.text')}</h4><pre className="rq__text">{m.text}</pre></div>
                            {m.replyText && <div><h4>{t('ml.replyText', { when: m.replyAt ? `${ago(now - m.replyAt)} ${t('rq.ago')}` : '' })}</h4><pre className="rq__text">{m.replyText}</pre></div>}
                          </div>
                          {m.requestId && <RowTrail requestId={m.requestId} now={now} t={t} />}
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <p className="rq__dim ml__foot">{t('ml.foot')}</p>
    </section>
  );
}
