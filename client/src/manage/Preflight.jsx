import { useCallback, useEffect, useMemo, useState } from 'react';
import { apiGet, apiPost } from '../api/client';
import { useT } from '../i18n/LanguageContext';
import { ago } from '../components/taskgraph/cardSections';
import { CHECKS, mark, markTone, pingState, summarize, verdictTone } from './preflightModel';

// The Preflight view of the Agent to agent tab (openspec a2a-preflight): are the communication
// tunnels open? One row per machine with the checks along the way a brief travels — answers,
// credential, protocol, build, accepts sends, this hub may send, gate open, something in scope,
// requests can be pulled, a decision can be pushed — and a verdict. "Check again" dials every peer
// now. Ping sends one real one-line task to an agent (local or on a peer) and shows when its reply
// came back and via what way: the proof by round trip. Agents never talk to each other directly,
// every message goes through a hub, so the matrix is this hub against each peer, not N × N.

const POLL_MS = 15000;
const PING_POLL_MS = 3000;

export default function Preflight() {
  const { t } = useT();
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [pick, setPick] = useState({});   // sourceId -> repoId to ping
  const [pings, setPings] = useState([]);
  const [now, setNow] = useState(() => Date.now());

  const load = useCallback(async (refresh) => {
    if (refresh) setBusy(true);
    try { const d = await apiGet(`/arch/requests/preflight?refresh=${refresh ? 'true' : 'false'}`); setData(d); setPings((cur) => mergePings(cur, d.pings)); setError(null); setNow(Date.now()); }
    catch (e) { setError(e.message || String(e)); }
    finally { setBusy(false); }
  }, []);
  useEffect(() => {
    load(true);
    const id = setInterval(() => { if (!document.hidden) load(false); }, POLL_MS);
    return () => clearInterval(id);
  }, [load]);
  // Watch the pings that have not replied yet.
  useEffect(() => {
    const open = pings.filter((p) => !p.replied && pingState(p) === 'wait');
    if (open.length === 0) return undefined;
    const id = setInterval(async () => {
      for (const p of open) {
        try { const v = await apiGet(`/arch/requests/preflight/ping/${encodeURIComponent(p.nonce)}`); setPings((cur) => cur.map((x) => (x.nonce === v.nonce ? v : x))); } catch { /* next tick */ }
      }
      setNow(Date.now());
    }, PING_POLL_MS);
    return () => clearInterval(id);
  }, [pings]);

  const ping = async (row) => {
    const repoId = pick[row.sourceId] || row.agents?.[0]?.repoId;
    if (!repoId) return;
    try {
      const r = await apiPost('/arch/requests/preflight/ping', { sourceId: row.sourceId, repoId });
      if (r?.ping) setPings((cur) => [r.ping, ...cur.filter((x) => x.nonce !== r.ping.nonce)]);
      setError(null);
    } catch (e) { setError(e.message || String(e)); }
  };

  const rows = data?.rows || [];
  const sum = useMemo(() => summarize(rows), [rows]);
  if (!data && !error) return <div className="rq__sec">{t('rq.loading')}</div>;
  return (
    <section className="rq__sec pf" data-pf-root>
      {error && <div className="rq__err" data-pf-error>{error}</div>}
      <div className="ml__tiles" data-pf-tiles>
        <div className={`ml__tile${sum.selfOpen ? ' ml__tile--ok' : ' ml__tile--bad'}`}><b>{sum.selfOpen ? '✓' : '✗'}</b><span>{t('pf.tile.self')}</span></div>
        <div className="ml__tile"><b>{sum.peers}</b><span>{t('pf.tile.peers')}</span></div>
        <div className={`ml__tile${sum.open ? ' ml__tile--ok' : ''}`}><b>{sum.open}</b><span>{t('pf.tile.open')}</span></div>
        <div className={`ml__tile${sum.partly ? ' ml__tile--wait' : ''}`}><b>{sum.partly}</b><span>{t('pf.tile.partly')}</span></div>
        <div className={`ml__tile${sum.blocked ? ' ml__tile--bad' : ''}`}><b>{sum.blocked}</b><span>{t('pf.tile.blocked')}</span></div>
      </div>
      <div className="ml__bar">
        <button type="button" className="rq__btn" onClick={() => load(true)} disabled={busy} data-pf-refresh>{busy ? t('pf.checking') : t('pf.checkAgain')}</button>
        <span className="rq__dim ml__count" data-pf-at>{data?.at ? t('pf.checkedAgo', { when: `${ago(now - data.at)} ${t('rq.ago')}` }) : ''}</span>
      </div>
      <div className="ml__scroll">
        <table className="pf__table" data-pf-table>
          <thead>
            <tr><th>{t('pf.col.machine')}</th><th>{t('pf.col.verdict')}</th>{CHECKS.map((c) => <th key={c} title={t(`pf.hint.${c}`)}>{t(`pf.check.${c}`)}</th>)}<th>{t('pf.col.ping')}</th></tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const by = Object.fromEntries((r.checks || []).map((c) => [c.id, c]));
              return (
                <tr key={r.sourceId} className={`pf__row pf__row--${verdictTone(r.verdict)}`} data-pf-row={r.sourceId} data-pf-verdict={r.verdict}>
                  <td className="pf__machine"><b>{r.machine}</b>{r.self ? <span className="rq__dim"> · {t('pf.thisHub')}</span> : null}{r.address ? <div className="rq__dim pf__addr">{r.address}</div> : null}</td>
                  <td><span className={`ml__state ml__state--${verdictTone(r.verdict)}`} data-pf-verdict-pill>{t(`pf.verdict.${r.verdict}`)}</span>{r.why ? <div className="rq__dim pf__why">{r.why}</div> : null}</td>
                  {CHECKS.map((c) => (
                    <td key={c} className={`pf__mark pf__mark--${markTone(by[c])}`} title={by[c]?.detail || ''} data-pf-check={`${r.sourceId}:${c}`} data-pf-ok={by[c]?.ok === true ? 'yes' : by[c]?.ok === false ? 'no' : 'na'}>
                      {mark(by[c])}{by[c]?.ms != null ? <span className="pf__ms">{by[c].ms} ms</span> : null}
                    </td>
                  ))}
                  <td className="pf__ping">
                    {(r.agents || []).length === 0 ? <span className="rq__dim">{t('pf.noAgent')}</span> : (
                      <>
                        <select value={pick[r.sourceId] || r.agents[0].repoId} onChange={(e) => setPick((cur) => ({ ...cur, [r.sourceId]: e.target.value }))} data-pf-ping-pick={r.sourceId}>
                          {r.agents.map((a) => <option key={a.repoId} value={a.repoId}>{a.handle} · {a.availability}</option>)}
                        </select>
                        <button type="button" className="rq__btn rq__btn--approve" onClick={() => ping(r)} data-pf-ping={r.sourceId}>{t('pf.ping')}</button>
                      </>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="pf__legend rq__dim">{t('pf.legend')}</div>
      {pings.length > 0 && (
        <div className="pf__pings" data-pf-pings>
          <h4>{t('pf.pings')}</h4>
          <table className="au__steps">
            <thead><tr><th>{t('au.col.when')}</th><th>{t('pf.col.to')}</th><th>{t('pf.col.state')}</th><th>{t('pf.col.roundTrip')}</th><th>{t('au.col.via')}</th><th>{t('pf.col.reply')}</th></tr></thead>
            <tbody>
              {pings.map((p) => (
                <tr key={p.nonce} data-pf-ping-row={p.nonce} data-pf-ping-state={pingState(p)}>
                  <td className="au__when">{ago(now - p.startedAt)}</td>
                  <td className="au__who">{p.label}</td>
                  <td><span className={`ml__state ml__state--${pingState(p)}`}>{p.replied ? t('pf.replied') : pingState(p) === 'wait' ? t('pf.waiting', { status: p.sendStatus }) : `${p.sendStatus}: ${p.sendDetail}`}</span></td>
                  <td>{p.ms != null ? `${(p.ms / 1000).toFixed(1)} s` : '—'}</td>
                  <td className="au__via">{p.via}</td>
                  <td className="au__detail">{p.reply || ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="rq__dim ml__foot">{t('pf.foot')}</p>
    </section>
  );
}

function mergePings(cur, fromServer) {
  const seen = new Set(cur.map((p) => p.nonce));
  return [...cur, ...(fromServer || []).filter((p) => !seen.has(p.nonce))].sort((a, b) => b.startedAt - a.startedAt);
}
