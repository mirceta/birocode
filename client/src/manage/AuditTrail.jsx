import { useCallback, useEffect, useMemo, useState } from 'react';
import { apiGet } from '../api/client';
import { useT } from '../i18n/LanguageContext';
import { ago } from '../components/taskgraph/cardSections';
import { filterTrails, stepTone, summarizeWays, viaKind } from './auditModel';

// The Audit view of the Agent to agent tab (openspec a2a-audit-trail): every request this hub
// holds, step by step — recorded, decided, sent, answered, passed back — and for each step WHO did
// it and VIA WHAT WAY: the MCP tool on this machine, the Operator's click, the approval switch, a
// local dock turn, the fleet route to another machine, a peer transcript read, a pushed decision.
// Read-only: built from the store's appended events and the send audit, so opening it prompts nobody.

const POLL_MS = 8000;
const clock = (ms) => new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
// A step word the dictionary does not know yet is shown as it is, never as its key.
const label = (t, what) => { const k = `au.what.${what}`; const v = t(k); return v === k ? what : v; };

export function TrailSteps({ steps, now, t, compact = false }) {
  if (!steps || steps.length === 0) return <div className="rq__dim">{t('au.noSteps')}</div>;
  return (
    <table className={`au__steps${compact ? ' au__steps--compact' : ''}`} data-au-steps>
      <thead>
        <tr><th>{t('au.col.when')}</th><th>{t('au.col.what')}</th><th>{t('au.col.who')}</th><th>{t('au.col.via')}</th><th>{t('au.col.detail')}</th></tr>
      </thead>
      <tbody>
        {steps.map((s, i) => (
          <tr key={`${s.at}:${s.what}:${i}`} className={`au__step${s.proof ? ' au__step--proof' : ''}`} data-au-step={s.what}>
            <td className="au__when" title={new Date(s.at).toLocaleString()}>{clock(s.at)}<span className="rq__dim"> · {ago(now - s.at)}</span></td>
            <td><span className={`au__what au__what--${stepTone(s.what)}`}>{label(t, s.what)}</span></td>
            <td className="au__who">{s.who}</td>
            <td className="au__via"><span className={`au__way au__way--${viaKind(s.via)}`} data-au-way={viaKind(s.via)}>{t(`au.way.${viaKind(s.via)}`)}</span> <span>{s.via}</span></td>
            <td className="au__detail">{s.detail || ''}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export default function AuditTrail() {
  const { t } = useT();
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(() => new Map());   // id -> opened?; unset = the default (the first three open)
  const [now, setNow] = useState(() => Date.now());

  const load = useCallback(async () => {
    try { setData(await apiGet('/arch/requests/audit')); setError(null); setNow(Date.now()); }
    catch (e) { setError(e.message || String(e)); }
  }, []);
  useEffect(() => {
    load();
    const id = setInterval(() => { if (!document.hidden) load(); }, POLL_MS);
    return () => clearInterval(id);
  }, [load]);

  const all = data?.trails || [];
  const shown = useMemo(() => filterTrails(all, q), [all, q]);
  const ways = useMemo(() => summarizeWays(all), [all]);
  // Collapsed by default beyond the first three, so a long history stays readable; a click opens one.
  const isOpen = (tr, i) => (open.has(tr.id) ? open.get(tr.id) : i < 3);
  const toggle = (tr, i) => setOpen((cur) => new Map(cur).set(tr.id, !isOpen(tr, i)));

  if (!data && !error) return <div className="rq__sec">{t('rq.loading')}</div>;
  return (
    <section className="rq__sec au" data-au-root>
      {error && <div className="rq__err" data-au-error>{error}</div>}
      <div className="ml__tiles" data-au-tiles>
        <div className="ml__tile"><b>{all.length}</b><span>{t('au.tile.requests')}</span></div>
        <div className="ml__tile"><b>{ways.steps}</b><span>{t('au.tile.steps')}</span></div>
        <div className="ml__tile ml__tile--ok"><b>{ways.local}</b><span>{t('au.tile.local')}</span></div>
        <div className={`ml__tile${ways.fleet ? ' ml__tile--wait' : ''}`}><b>{ways.fleet}</b><span>{t('au.tile.fleet')}</span></div>
        <div className="ml__tile"><b>{ways.click}</b><span>{t('au.tile.click')}</span></div>
        <div className={`ml__tile${ways.switch ? ' ml__tile--bad' : ''}`}><b>{ways.switch}</b><span>{t('au.tile.switch')}</span></div>
      </div>
      <div className="ml__bar">
        <input className="ml__filter" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('au.filter')} data-au-filter />
        {q && <button type="button" className="rq__more" onClick={() => setQ('')} data-au-clear>{t('ml.clear')}</button>}
        <span className="rq__dim ml__count" data-au-count>{t('ml.count', { n: shown.length, all: all.length })}</span>
      </div>
      {shown.length === 0 ? <div className="rq__empty" data-au-empty>{t('au.none')}</div> : shown.map((tr, i) => {
        const o = isOpen(tr, i);
        return (
          <article key={tr.id} className={`au__req${o ? ' au__req--open' : ''}`} data-au-req={tr.id} data-au-status={tr.status}>
            <header className="au__head" onClick={() => toggle(tr, i)}>
              <span className="au__toggle">{o ? '▾' : '▸'}</span>
              <span className="au__who">{tr.asker}</span>
              <span className="ml__arrow">→</span>
              <span className="au__who">{tr.to || `${data?.hub || ''}/arch`}</span>
              {tr.title && <span className="au__title">{tr.title}</span>}
              <span className={`ml__state ml__state--${stepTone(tr.delivery ? `delivery:${tr.delivery}` : tr.status)}`}>{tr.delivery ? t(`rq.delivery.${tr.delivery}`) : t(`rq.status.${tr.status}`)}</span>
              <span className="rq__dim au__meta">{t('au.steps', { n: (tr.steps || []).length })} · {ago(now - tr.lastAt)} {t('rq.ago')} · <code>{tr.id}</code>{tr.derived ? ` · ${t('au.derived')}` : ''}</span>
            </header>
            {o && <TrailSteps steps={tr.steps} now={now} t={t} />}
          </article>
        );
      })}
      <p className="rq__dim ml__foot">{t('au.foot')}</p>
    </section>
  );
}
