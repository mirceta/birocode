import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { apiGet, apiPost, apiPut } from '../api/client';
import { STATES, stateOf, isAsleep, dur, when, exact, orderRows, summary, loopLine, rowKey, cardsByAgent, cardsOf, noteIcon, agentRows, recurringByAgent, recurringOf, HISTORY_HOURS, hoursWord, historyIndex, timelineSegments, axisTicks, workedWords } from './babysitterModel';
import { openAgentHarness, rememberFleet } from '../components/shared/openAgent';
import AgentStatusDot, { agentDotState } from '../components/shared/AgentStatusDot';
import { useTaskColors, repoKey } from '../components/taskgraph/useTaskColors';
import AgentMark from '../components/taskgraph/AgentMark';
import RecurringSection from './RecurringSection';
import { goalConversationList } from '../components/arch/archConversations';
import { needsHuman, stepBlocked, subagentDot, subagentBadge, subagentTitle, iterationsWord, lastSignOfLife, isArchived } from '../components/arch/subagents';
import { activeStep } from '../components/arch/goalPlan.js';
import './recurring.css';
import './babysitter.css';

// Babysitter tab (openspec babysitter-report): the harness's read-only sweep over every repo
// agent on the fleet — who is working, who is asleep, why, and for how long. The server judges
// everything by rule (no model call, nothing sent to any agent); this tab renders the report it
// polls and offers "Run now", the on/off switch and the interval. Pure wording: babysitterModel.js.

const POLL_MS = 15000;
const SPLIT_KEY = 'bs.split';
const SPLIT_DEFAULT = 420;
const REC_MIN = 140;        // the recurring section never shrinks below this (the page then scrolls)
const REC_BOTTOM_GAP = 12;
const clampSplit = (n) => Math.max(100, Math.min(3000, Math.round(n || SPLIT_DEFAULT)));

// A goal conversation that is at work right now: a turn running, polling its agents, or held on the Operator / a blocked step.
const goalAtWork = (c) => !!c?.goal && !isArchived(c) && (c.running || c.busy || needsHuman(c) || stepBlocked(c) || c.goal.state === 'running' || c.goal.held);
// Where a goal conversation opens: the dashboard's Subagents tab with it selected (the "arch:<id>" deep link).
const goalUrl = (id) => { const u = new URL(window.location.href); u.search = ''; u.hash = ''; u.searchParams.set('layout', 'tabs'); u.searchParams.set('tab', `arch:${id}`); return u.toString(); };
const openGoal = (id) => { try { window.open(goalUrl(id), `goal-${id}`); } catch { /* a blocked pop-up: nothing to open */ } };

function GoalRow({ c, now }) {
  const dot = subagentDot(c);
  const word = subagentBadge(c);
  const tone = word === 'needs you' || word === 'blocked' ? 'bad' : word === 'busy' ? 'ok' : 'dim';
  const step = activeStep(c.goal);
  const plan = c.goal.plan || [];
  const last = lastSignOfLife(c);
  const title = subagentTitle(c, 90);
  return (
    <tr className="bs__row bs__row--goal" data-bs-goal={c.id} data-bs-goal-title={title} title={c.goal.goal || title}>
      <td className="bs__cards"><span className="bs__goaltitle">{title}</span></td>
      <td>
        <button type="button" className="bs__agent bs__agent--goal" title="double-click: open this goal conversation" data-bs-open-goal={c.id}
          onClick={(e) => e.stopPropagation()} onDoubleClick={(e) => { e.stopPropagation(); openGoal(c.id); }}>
          <AgentStatusDot state={dot.state} /> 🎯 {c.name || 'goal'}
        </button>
        <div className="bs__under"><span className={`bs__badge bs__badge--${tone}`} title={dot.label}>{word}</span><small>goal conversation</small></div>
      </td>
      <td className="bs__note" title={dot.label}>{step ? <small>step {step.index}{plan.length ? `/${plan.length}` : ''}: {step.title}</small> : <small>{dot.label}</small>}</td>
      <td className="bs__nowrap" title="turns used of the goal's cap">{iterationsWord(c) || '—'}</td>
      <td className="bs__nowrap" title={last ? `last sign of life: ${exact(last)}` : ''}>{last ? `${dur(now - last)} ago` : '—'}</td>
      <td className="bs__nowrap" title={goalAtWork(c) ? 'at work' : `ended ${exact(last)}`}>{goalAtWork(c) || !last ? '—' : <b>{dur(now - last)}</b>}</td>
    </tr>
  );
}

function Row({ r, now, open, onToggle, onOpenAgent, cards, live, color, mark, recurring, history, picked = false, listRecurring = false }) {
  const guard = recurring.length > 0;
  const guardWords = guard ? `This agent looks after ${recurring.length === 1 ? 'a recurring task' : `${recurring.length} recurring tasks`}: ${recurring.join(', ')}. Think twice before giving it feature work.` : '';
  const [tone, word, meaning] = stateOf(r.state);
  const loop = loopLine(r.loop);
  const asleep = isAsleep(r.state) && r.since;
  return (
    <>
      <tr className={`bs__row${open ? ' bs__row--open' : ''}${guard ? ' bs__row--recurring' : ''}${cards.length ? ' bs__row--carded' : ' bs__row--nocards'}${picked ? ' bs__row--picked' : ''}`} onClick={onToggle} data-bs-row={r.state} data-bs-key={rowKey(r)} data-bs-recurring={recurring.length} title={guard ? guardWords : undefined}>
        <td className="bs__cards" data-bs-cards={cards.length}>
          {listRecurring && recurring.map((title, i) => <span key={`rc${i}`} className="bs__rec">↻ {title}</span>)}
          {cards.length === 0 && !(listRecurring && recurring.length) && <small>none</small>}
          {cards.slice(0, open ? cards.length : 3).map((c) => (
            <span key={c.id} className={`bs__card bs__card--${c.status}`} title={`${c.ref} · ${c.column}${c.boss ? ' · boss leg' : ''}${c.needsHuman ? ' · needs a human' : ''}\n${c.title}`}>
              <i>{c.column}</i>{c.boss ? '★ ' : ''}{c.needsHuman ? '🆘 ' : ''}{c.title}
            </span>
          ))}
          {!open && cards.length > 3 && <small>+{cards.length - 3} more</small>}
        </td>
        <td>{r.repoId
          ? <button type="button" className={`bs__agent${color?.cls || ''}`} style={color?.style} data-bs-hue={color?.style?.['--tg-repo-h'] || ''} data-bs-dot={agentDotState(live)} title="double-click: open this agent's harness" data-bs-open={r.repoId} onClick={(e) => e.stopPropagation()} onDoubleClick={(e) => { e.stopPropagation(); onOpenAgent(r); }}><AgentStatusDot state={agentDotState(live)} />{mark && <AgentMark mark={mark} compact />} {r.name}</button>
          : <b>{r.name}</b>}
          <div className="bs__under"><span className={`bs__badge bs__badge--${tone}`} title={meaning} data-bs-state>{word}</span>{r.isNew && <span className="bs__badge bs__badge--warn">new</span>}<small>{r.machine}</small>{guard && <span className="bs__guard" title={guardWords} data-bs-guard>⚠ recurring: {recurring.join(', ')}</span>}</div></td>
        {history ? (<>
          <td colSpan={3} className="bs__tlcell" data-bs-timeline={history.status}>
            {history.status === 'ok'
              ? <div className="bs__tl" title={history.segments.length ? undefined : 'not used in this window'}>{history.segments.map((g, i) => <i key={i} style={{ left: `${g.left}%`, width: `${g.width}%` }} title={g.title} />)}</div>
              : <div className="bs__tl bs__tl--none">{history.status === 'loading' ? 'loading…' : history.status === 'old' ? "no history: this machine's harness is too old" : 'no history from this machine'}</div>}
          </td>
          <td className="bs__nowrap" data-bs-worked title={history.status === 'ok' ? `worked ${history.worked.text} of the window (${history.worked.share}%)` : ''}>{history.status === 'ok' ? <><b>{history.worked.text}</b>{history.worked.share > 0 && <small className="bs__inline"> {history.worked.share}%</small>}</> : '—'}</td>
        </>) : (<>
        <td className="bs__note" title={r.note} data-bs-note={noteIcon(r)[1]}><span role="img" aria-label={r.note}>{noteIcon(r)[0]}</span></td>
        <td className="bs__nowrap" title={loop ? `${loop.head} · ${loop.turns}` : 'no loop armed'}>{loop ? (<>{loop.head} <small className="bs__inline">{r.loop.done}/{r.loop.max}</small><span className="bs__bar"><span style={{ width: `${loop.pct}%` }} /></span></>) : <small>none armed</small>}</td>
        <td className="bs__nowrap" data-bs-last-turn title={r.lastTurnAt ? `last turn: ${exact(r.lastTurnAt)}` : 'no turn read'}>{r.lastTurnAt ? `${dur(now - r.lastTurnAt)} ago` : '—'}</td>
        <td className="bs__nowrap" data-bs-asleep title={asleep ? `asleep since ${exact(r.since)}` : 'not asleep'}>{asleep ? <b>{dur(now - r.since)}</b> : '—'}</td>
        </>)}
      </tr>
      {open && (
        <tr className="bs__detail">
          <td colSpan={6}>
            <div className="bs__cols">
              <div>
                <h4>Last turns (read from the saved conversation; the agent was not asked)</h4>
                {(r.turns || []).length === 0 && <small>none read</small>}
                {(r.turns || []).map((t, i) => (
                  <div key={i} className={`bs__turn bs__turn--${t.role}`}><small>{when(t.at, now)} · {t.role === 'user' ? 'prompt' : 'agent'}</small>{t.text}</div>
                ))}
              </div>
              <div>
                <h4>What is going on</h4>
                <p className="bs__notefull">{noteIcon(r)[0]} {r.note}</p>
                <h4>How this was decided</h4>
                <ol>{(r.why || []).map((w, i) => <li key={i}>{w}</li>)}</ol>
              </div>
            </div>
          </td>
        </tr>
      )}
    </>
  );
}

export default function BabysitterTab() {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(null);
  const [now, setNow] = useState(Date.now());
  const [showIdle, setShowIdle] = useState(false);
  const banner = useMemo(() => { try { return new URLSearchParams(window.location.search).get('banner'); } catch { return null; } }, []);
  const [picked, setPicked] = useState(null);

  const load = useCallback(() => apiGet('/babysitter').then((d) => { setData(d); setError(null); }).catch((e) => setError(e?.message || 'could not load')), []);
  // The fleet snapshot: addresses for open-in-a-tab, and each agent's LIVE state for the same dot the
  // Kanban and Status tabs show (5 s, like the board's own fleet poll).
  const [fleet, setFleet] = useState(null);
  const liveByKey = useMemo(() => {
    const m = {};
    for (const mc of fleet?.machines || []) for (const a of mc.agents || []) m[`${mc.self ? 'self' : mc.sourceId}|${a.repoId}`] = a;
    return m;
  }, [fleet]);
  useEffect(() => {
    const fl = () => { if (!document.hidden) apiGet('/arch/fleet/status').then((d) => { rememberFleet(d); setFleet(d); }).catch(() => {}); };
    fl();
    const t = setInterval(fl, 5000);
    return () => clearInterval(t);
  }, []);
  // The goal conversations of this harness's arch: rows among the agents, in the same order (at work first, then by how long ago they stopped).
  const [goals, setGoals] = useState([]);
  useEffect(() => {
    const g = () => { if (!document.hidden) apiGet('/arch/conversations').then((d) => setGoals(goalConversationList(d?.conversations).filter((c) => !isArchived(c)))).catch(() => {}); };
    g();
    const t = setInterval(g, 10000);
    return () => clearInterval(t);
  }, []);
  // The agent's open Kanban cards, from the board the dashboard already serves (a 304 when unchanged).
  const [cardMap, setCardMap] = useState({});
  useEffect(() => {
    const tg = () => { if (!document.hidden) apiGet('/taskgraph').then((b) => setCardMap(cardsByAgent(b?.nodes))).catch(() => {}); };
    tg();
    const t = setInterval(tg, 30000);
    return () => clearInterval(t);
  }, []);
  // Active | History (openspec babysitter-history): the same rows in the same order; in history mode
  // the data cells give way to a timeline of when each agent was running a turn.
  const [mode, setMode] = useState('now');
  const [hours, setHours] = useState(24);
  const [hist, setHist] = useState(null);
  const [histError, setHistError] = useState(null);
  useEffect(() => {
    if (mode !== 'history') return undefined;
    let dead = false;
    setHist(null);
    const get = () => {
      const to = Date.now();
      apiGet(`/babysitter/history?from=${to - hours * 3600000}&to=${to}`).then((d) => { if (!dead) { setHist(historyIndex(d)); setHistError(null); } }).catch((e) => { if (!dead) setHistError(e?.message || 'failed'); });
    };
    get();
    const t = setInterval(() => { if (!document.hidden) get(); }, 60000);
    return () => { dead = true; clearInterval(t); };
  }, [mode, hours]);
  const historyOf = (r) => {
    if (mode !== 'history') return null;
    if (!hist) return { status: 'loading' };
    const m = hist.machines[r.sourceId === 'self' ? 'self' : r.sourceId];
    const h = hist.rows[rowKey(r)];
    if (!h) return { status: m && m.status !== 'ok' ? m.status : 'none' };
    return { status: 'ok', segments: timelineSegments(h.spans, hist.from, hist.to), worked: workedWords(h.workedMs, hist.from, hist.to) };
  };
  // Which agents carry a recurring card (the same store the section below shows): their rows are
  // painted as a warning.
  const [recurringMap, setRecurringMap] = useState({});
  useEffect(() => {
    const rc = () => { if (!document.hidden) apiGet('/recurring').then((d) => setRecurringMap(recurringByAgent(d?.tasks))).catch(() => {}); };
    rc();
    const t = setInterval(rc, 15000);
    return () => clearInterval(t);
  }, []);
  // The ONE shared machine/repo palette (the Kanban's assignee chips and the Status tab's agent
  // buttons): same keys, same per-device slots, so an agent has the same colour and mark here.
  // Keys come from EVERY agent the fleet reports (as on the Status tab), so the recurring section's
  // agents — which may have no Babysitter row — are coloured too.
  const mkOf = (r) => (r.sourceId === 'self' ? 'self' : r.sourceId);
  const rkOf = (r) => { const a = liveByKey[rowKey(r)]; return a ? repoKey({ repoId: r.repoId }, () => a.remoteUrl) : null; };
  const colorRows = Object.keys(liveByKey).map((k) => ({ sourceId: k.slice(0, k.indexOf('|')), repoId: k.slice(k.indexOf('|') + 1) }));
  const colors = useTaskColors(colorRows.map(mkOf), colorRows.map(rkOf));
  const colorOf = (r) => (rkOf(r) ? colors.chip(mkOf(r), rkOf(r)) : null);
  const markOf = (r) => { const a = liveByKey[rowKey(r)]; return a ? colors.mark(mkOf(r), rkOf(r), r.machine, a.handle || a.name) : null; };
  const openAgent = useCallback((r) => openAgentHarness({ sourceId: r.sourceId === 'self' ? null : r.sourceId, repoId: r.repoId, label: `${r.machine}/${r.name}` }), []);
  // The same agent button for a row that is not a Babysitter row (the recurring section).
  const renderAgent = ({ sourceId, repoId, name, machine, onOpen }) => {
    const r = { sourceId: sourceId || 'self', repoId, machine };
    const live = liveByKey[rowKey(r)] || null;
    const color = colorOf(r);
    const mark = markOf(r);
    return (
      <button type="button" className={`bs__agent${color?.cls || ''}`} style={color?.style} title="double-click: open this agent's harness" data-rs-open={repoId}
        onClick={(e) => e.stopPropagation()} onDoubleClick={(e) => { e.stopPropagation(); onOpen(); }}>
        <AgentStatusDot state={agentDotState(live)} />{mark && <AgentMark mark={mark} compact />} {live?.name || name}
      </button>
    );
  };
  // The split between the running section and the recurring section: the running section's height,
  // dragged by the bar between them and kept per browser.
  const [split, setSplit] = useState(() => clampSplit(Number(typeof localStorage === 'undefined' ? 0 : localStorage.getItem(SPLIT_KEY)) || SPLIT_DEFAULT));
  const drag = useRef(null);
  const onSplitDown = (e) => { drag.current = { y: e.clientY, h: split }; e.currentTarget.setPointerCapture(e.pointerId); e.preventDefault(); };
  const onSplitMove = (e) => { if (drag.current) setSplit(clampSplit(drag.current.h + e.clientY - drag.current.y)); };
  const onSplitUp = () => { if (!drag.current) return; drag.current = null; try { localStorage.setItem(SPLIT_KEY, String(split)); } catch { /* private mode */ } };
  const onSplitKey = (e) => { const d = e.key === 'ArrowUp' ? -40 : e.key === 'ArrowDown' ? 40 : 0; if (!d) return; e.preventDefault(); const n = clampSplit(split + d); setSplit(n); try { localStorage.setItem(SPLIT_KEY, String(n)); } catch { /* private mode */ } };
  // The recurring section takes what is left of the window below the bar and scrolls on its own, so
  // each section has its scroll bar and the page as a whole needs none.
  const recRef = useRef(null);
  const [recHeight, setRecHeight] = useState(260);
  useEffect(() => {
    const fit = () => {
      const el = recRef.current;
      if (!el) return;
      const room = window.innerHeight - el.getBoundingClientRect().top - REC_BOTTOM_GAP;
      setRecHeight((h) => { const n = Math.max(REC_MIN, Math.round(room)); return Math.abs(n - h) > 1 ? n : h; });
    };
    fit();
    window.addEventListener('resize', fit);
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(fit);
    if (ro && recRef.current?.parentElement) ro.observe(recRef.current.parentElement);
    const t = setInterval(fit, 2000);   // a tile row or an error line appearing above moves the section
    return () => { window.removeEventListener('resize', fit); if (ro) ro.disconnect(); clearInterval(t); };
  }, [split, mode]);
  useEffect(() => {
    load();
    const poll = setInterval(() => { if (!document.hidden) load(); }, POLL_MS);
    const tick = setInterval(() => setNow(Date.now()), 30000);
    return () => { clearInterval(poll); clearInterval(tick); };
  }, [load]);

  const act = async (fn) => { setBusy(true); try { setData(await fn()); setError(null); } catch (e) { setError(e?.message || 'failed'); } finally { setBusy(false); setNow(Date.now()); } };
  const report = data?.report;
  const settings = data?.settings || { enabled: true, everyMinutes: 5 };
  // Repo agents only: a machine that did not answer is not a row (it stays a small chip above the table).
  const all = useMemo(() => orderRows(agentRows(report?.rows)), [report]);
  const rows = showIdle ? all : all.filter((r) => r.state !== 'idle' && r.state !== 'unknown');
  // One list, one order: a goal at work stands with the working agents (first); a finished one stands where an agent that
  // stopped at that moment would. A goal that ended more than a day ago is hidden with the idle agents.
  const DAY = 24 * 3600 * 1000;
  const goalGroup = (c) => (goalAtWork(c) ? 0 : now - lastSignOfLife(c) < DAY ? 1 : 2);
  const agentGroup = (r) => (r.state === 'working' ? 0 : isAsleep(r.state) && r.since ? 1 : 2);
  const items = [
    ...goals.filter((c) => showIdle || goalGroup(c) < 2).map((c) => ({ goal: c, g: goalGroup(c), at: lastSignOfLife(c), first: 0 })),
    ...rows.map((r) => ({ row: r, g: agentGroup(r), at: agentGroup(r) === 1 ? r.since : (r.lastTurnAt || 0), first: 1 })),
  ];
  const order = new Map(items.map((it, i) => [it, i]));
  items.sort((a, b) => a.g - b.g || (a.g === 0 ? a.first - b.first : b.at - a.at) || order.get(a) - order.get(b));
  const hiddenGoals = goals.filter((c) => goalGroup(c) === 2).length;
  const hidden = all.length - rows.length + (showIdle ? 0 : hiddenGoals);
  const s = useMemo(() => summary(agentRows(report?.rows), now), [report, now]);
  const offMachines = (report?.machines || []).filter((m) => m.status !== 'ok');

  // The channel banner (openspec remote-slides; the Android app Glasses Desk puts this page over the screen in the glasses while
  // the user surfs agents): `?banner=working|recurring` draws ONLY the rows — the agents with an open card, or the ones
  // that look after a recurring task — 50 % larger, and the app says which row is picked. `__bannerKeys()` hands the app
  // the rows in the order shown, so what is surfed and what is seen are the same list.
  // "working" is every agent the tab itself lists as not idle, card or no card (seen 2026-12-29: an agent hard at work
  // without a card could not be surfed to), plus any agent that has an open card.
  const bannerRows = banner ? all.filter((r) => (banner === 'recurring' ? recurringOf(recurringMap, r).length > 0 : cardsOf(cardMap, r).length > 0 || (r.state !== 'idle' && r.state !== 'unknown'))) : null;
  useEffect(() => {
    if (!banner) return undefined;
    window.__bannerKeys = () => JSON.stringify((bannerRows || []).map((r) => ({ key: rowKey(r), sourceId: r.sourceId, repoId: r.repoId, name: r.name, machine: r.machine })));
    window.__bannerSelect = (k) => setPicked(k || null);
    return () => { delete window.__bannerKeys; delete window.__bannerSelect; };
  });
  useEffect(() => {
    if (!banner || !picked) return;
    const el = [...document.querySelectorAll('[data-bs-key]')].find((x) => x.getAttribute('data-bs-key') === picked);
    el?.scrollIntoView({ block: 'center' });
  }, [banner, picked, bannerRows?.length]);

  // `&goals=1` (the Android app's Phone tab): the goal conversations at work, or ended within the day, stand above the agents.
  const bannerGoals = banner && new URLSearchParams(window.location.search).get('goals')
    ? goals.filter((c) => goalAtWork(c) || now - lastSignOfLife(c) < 24 * 3600 * 1000).sort((x, y) => (goalAtWork(y) ? 1 : 0) - (goalAtWork(x) ? 1 : 0) || lastSignOfLife(y) - lastSignOfLife(x))
    : [];
  if (!data && !error) return <div className="bs bs--empty">loading…</div>;
  if (banner) return (
    <div className="bs bs--banner" data-babysitter-banner={banner}>
      <div className="bs__bannerhead">{banner === 'recurring' ? 'Agents with a recurring task' : 'Agents at work, or with work on the board'} · {bannerRows.length}</div>
      <table className="bs__table">
        <thead><tr><th>{banner === 'recurring' ? 'Recurring tasks · cards' : 'Kanban cards'}</th><th>Agent · state</th><th>Going on</th><th>Loop</th><th>Last turn</th><th>Asleep for</th></tr></thead>
        <tbody>
          {bannerGoals.map((c) => <GoalRow key={c.id} c={c} now={now} />)}
          {bannerRows.map((r) => <Row key={rowKey(r)} r={r} now={now} open={false} onToggle={() => {}} onOpenAgent={() => {}} cards={cardsOf(cardMap, r)} live={liveByKey[rowKey(r)] || null} color={colorOf(r)} mark={markOf(r)} recurring={recurringOf(recurringMap, r)} history={null} picked={picked === rowKey(r)} listRecurring={banner === 'recurring'} />)}
          {bannerRows.length === 0 && <tr><td colSpan={6} className="bs__dim">No agents in this list right now.</td></tr>}
        </tbody>
      </table>
    </div>
  );
  return (
    <div className="bs" data-babysitter>
      <div className="bs__bar-top">
        <label className="bs__switch"><input type="checkbox" checked={!!settings.enabled} disabled={busy} data-bs-enabled
          onChange={(e) => act(() => apiPut('/babysitter/settings', { enabled: e.target.checked }))} /> {settings.enabled ? 'On' : 'Off'}</label>
        <label>every <select value={settings.everyMinutes} disabled={busy} data-bs-every
          onChange={(e) => act(() => apiPut('/babysitter/settings', { everyMinutes: Number(e.target.value) }))}>
          {[1, 2, 5, 10, 15, 30, 60].map((n) => <option key={n} value={n}>{n}</option>)}</select> min</label>
        <span className="bs__dim" data-bs-last>{report ? `last pass ${when(report.at, now)} (${dur(now - report.at)} ago, took ${report.tookMs} ms)` : 'no pass yet'}</span>
        <button type="button" className="bs__btn" disabled={busy} data-bs-run onClick={() => act(() => apiPost('/babysitter/run', {}))}>{busy ? 'reading…' : 'Run now'}</button>
        <span className="bs__mode" role="group" aria-label="what the table shows" data-bs-mode={mode}>
          <button type="button" className={mode === 'now' ? 'on' : ''} onClick={() => setMode('now')} data-bs-mode-now>Active</button>
          <button type="button" className={mode === 'history' ? 'on' : ''} onClick={() => setMode('history')} data-bs-mode-history>History</button>
        </span>
        {mode === 'history' && <label>show <select value={hours} onChange={(e) => setHours(Number(e.target.value))} data-bs-hours>{HISTORY_HOURS.map((h) => <option key={h} value={h}>{hoursWord(h)}</option>)}</select></label>}
        <span className="bs__dim bs__right">reads only · no prompt is ever sent to an agent · no model calls</span>
      </div>
      {mode === 'history' && histError && <div className="bs__error" data-bs-history-error>The history could not be loaded ({histError}). The running harness is probably older than this dashboard and needs a deploy.</div>}
      {error && <div className="bs__error" data-bs-error>{data ? error : `The Babysitter does not answer on this harness (${error}). The running harness is probably older than this dashboard and needs a deploy.`}</div>}

      <div className="bs__tiles">
        <div className="bs__tile"><b className="bs__ok">{s.working}</b><span>working</span></div>
        <div className="bs__tile"><b className="bs__bad">{s.attention}</b><span>need attention</span></div>
        <div className="bs__tile"><b className="bs__warn">{s.finished}</b><span>finished, nothing next</span></div>
        <div className="bs__tile"><b className="bs__bad">{s.lostHours} h</b><span>agent-hours asleep right now</span></div>
      </div>

      {offMachines.length > 0 && (
        <div className="bs__machines">{offMachines.map((m) => (
          <span key={m.sourceId} className={`bs__badge bs__badge--${m.status === 'dark' ? 'bad' : 'dim'}`} title={m.detail || ''}>{m.label}: {m.status === 'old' ? 'older harness, partial rows' : m.status === 'dark' ? 'not answering, its agents are not listed' : m.status}</span>
        ))}</div>
      )}

      <div className="bs__running" style={{ height: split }} data-bs-running>
      <table className="bs__table">
        {mode === 'history' ? (
          <thead><tr><th>Kanban cards</th><th>Agent · state</th><th colSpan={3} className="bs__axis" title="black = the agent was running a turn · white = it was not">
            <div className="bs__axis-in">{hist ? axisTicks(hist.from, hist.to).map((k, i) => <span key={i} style={{ left: `${k.left}%` }} className={i === 0 ? 'first' : k.left === 100 ? 'last' : ''}>{k.label}</span>) : <span>loading…</span>}</div>
          </th><th>Worked</th></tr></thead>
        ) : (
  <thead><tr><th>Kanban cards</th><th>Agent · state</th><th title="What is going on — hover an icon for the words">Going on</th><th>Loop</th><th>Last turn</th><th>Asleep for</th></tr></thead>
        )}
        <tbody>
          {items.map((it) => { if (it.goal) { const c = it.goal; return mode === 'history'
            ? <tr key={c.id} className="bs__row bs__row--goal" data-bs-goal={c.id}><td className="bs__cards"><span className="bs__goaltitle">{subagentTitle(c, 90)}</span></td><td><button type="button" className="bs__agent bs__agent--goal" title="double-click: open this goal conversation" onDoubleClick={() => openGoal(c.id)}>🎯 {c.name || 'goal'}</button></td><td colSpan={4} className="bs__dim">goal conversation · {subagentBadge(c)}</td></tr>
            : <GoalRow key={c.id} c={c} now={now} />; }
            const r = it.row; return <Row key={rowKey(r)} r={r} now={now} open={open === rowKey(r)} onToggle={() => setOpen(open === rowKey(r) ? null : rowKey(r))} onOpenAgent={openAgent} cards={cardsOf(cardMap, r)} live={liveByKey[rowKey(r)] || null} color={colorOf(r)} mark={markOf(r)} recurring={recurringOf(recurringMap, r)} history={historyOf(r)} />; })}
          {items.length === 0 && <tr><td colSpan={6} className="bs__dim">{report ? 'No agents to show.' : 'No pass has run yet. Press "Run now".'}</td></tr>}
        </tbody>
      </table>
      <div className="bs__foot">
        {(hidden > 0 || showIdle) && <button type="button" className="bs__link" onClick={() => setShowIdle(!showIdle)} data-bs-idle>{showIdle ? 'hide idle and unknown agents' : `show ${hidden} idle or unknown agent${hidden === 1 ? '' : 's'}`}</button>}
        <span className="bs__dim">click a row (not the agent button): details · double-click the agent button: open its harness · the dot is the agent's live state (blinking = running a turn) · a faded row: the agent is on no open Kanban card · a yellow row: the agent looks after a recurring task · History: black = running a turn, white = not</span>
        <span className="bs__dim">{Object.entries(STATES).filter(([k]) => k !== 'unknown' && k !== 'dark').map(([, v]) => v[1]).join(' · ')}</span>
      </div>
      </div>
      <div className="bs__split" role="separator" aria-orientation="horizontal" aria-label="drag to resize: running agents above, recurring tasks below" tabIndex={0} title="drag up or down (or use the arrow keys) to give more room to the running agents or to the recurring tasks"
        onPointerDown={onSplitDown} onPointerMove={onSplitMove} onPointerUp={onSplitUp} onPointerCancel={onSplitUp} onKeyDown={onSplitKey} data-bs-split={split}><span /></div>
      <div className="bs__recurring" ref={recRef} style={{ height: recHeight }} data-bs-recurring-pane={recHeight}>
        <RecurringSection renderAgent={renderAgent} />
      </div>
    </div>
  );
}
