import { useCallback, useEffect, useMemo, useState } from 'react';
import { apiGet, apiPost, apiPatch, apiDelete } from '../api/client';
import { agentOptions, filterAgents, BUILT_IN_WRAPS, composeMessage, splitPrompts, lastSend } from './unsentModel';
import './unsent.css';

// The Unsent prompts tab (openspec unsent-prompts): prompts written down before there was an agent to give them to.
// Each card keeps the prompt and what it needs to be run; any card can be handed to any repo agent of the fleet —
// sent as a prompt, or kept in that agent's stash — as it is or inside a wrapper. A prompt that was handed over moves
// to the history, from where it can be sent again. The store is the ideas store (/api/notes): every idea is a prompt.

const when = (ms) => (ms ? new Date(ms).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');
const FILTER_KEY = 'unsent.agentFilter.';   // per prompt: the word its agent list was narrowed by
const WRAP_KEY = 'unsent.wrap';

/** Sends one message to one agent of the fleet. mode 'send' = a prompt in its conversation; 'stash' = kept in its stash. */
async function handOver(agent, message, mode) {
  const rel = agent.sourceId === 'self' ? '' : `/remote/relay/${encodeURIComponent(agent.sourceId)}`;
  let dock;
  try { dock = await apiGet(`${rel}/dock`); } catch (e) { throw new Error(agent.sourceId === 'self' ? `this harness did not answer (${e?.status || 'no connection'})` : `${agent.machine} did not answer through this harness (${e?.status || 'no connection'})`); }
  const tab = (Array.isArray(dock) ? dock : []).find((d) => d.repoId === agent.repoId) || null;
  if (mode === 'stash') {
    if (!tab) throw new Error(`${agent.name} has no tab in the agent dock on ${agent.machine || 'this machine'}, so it has no stash. Open it there once, or send the prompt instead.`);
    try { await apiPost(`${rel}/dock/${encodeURIComponent(tab.id)}/stash`, { text: message }); }
    catch (e) { throw new Error(e?.status === 404 && rel ? `${agent.machine}'s stash cannot be reached yet: this harness (or that one) needs the newer build. Send the prompt instead, or deploy.` : (e?.message || `not kept (${e?.status || '?'})`)); }
    return;
  }
  const body = { message, echo: true };   // echo: the chats that show this conversation draw the prompt
  if (tab?.sessionId) body.sessionId = tab.sessionId;
  const res = await fetch(`/api${rel}/chat`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Repo-Id': agent.repoId }, body: JSON.stringify(body) });
  if (!res.ok) {
    if (res.status === 409) throw new Error(`${agent.name} is busy right now. Keep it in its stash instead, or send later.`);
    if (res.status === 403) throw new Error(`sends to ${agent.machine} are switched off on this harness (Fleet tab → allow sends)`);
    throw new Error(`not sent (HTTP ${res.status})`);
  }
  try { await res.body?.cancel(); } catch { /* the run goes on at the harness without this page */ }
}

function SendRow({ n, agents, wraps, onDone }) {
  const [words, setWords] = useState(() => { try { return localStorage.getItem(FILTER_KEY + n.id) || ''; } catch { return ''; } });
  const [pick, setPick] = useState('');
  const [wrapId, setWrapId] = useState(() => { try { return localStorage.getItem(WRAP_KEY) || 'none'; } catch { return 'none'; } });
  const [withNeeds, setWithNeeds] = useState(false);
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState(null);   // { ok, text }
  const shown = useMemo(() => filterAgents(agents, words), [agents, words]);
  const agent = shown.find((a) => a.key === pick) || null;
  useEffect(() => { if (pick && !shown.some((a) => a.key === pick)) setPick(''); }, [shown, pick]);
  const wrap = wraps.find((w) => w.id === wrapId) || wraps[0];
  const message = composeMessage({ text: n.text, needs: n.needs, wrapText: wrap?.text, withNeeds });
  const go = async (mode) => {
    if (!agent || busy) return;
    setBusy(mode); setMsg(null);
    try {
      await handOver(agent, message, mode);
      const done = mode === 'stash' ? `Kept in the stash of ${agent.label} ✓` : `Sent to ${agent.label} ✓`;
      // the hand-over is done; recording it is a second step, and its failure must not read as "not sent"
      try { await apiPost(`/notes/${n.id}/sent`, { target: agent.label, sourceId: agent.sourceId, repoId: agent.repoId, mode, wrap: wrap && wrap.id !== 'none' ? wrap.label : null }); setMsg({ ok: true, text: done }); }
      catch (e) { setMsg({ ok: true, text: `${done} — but it could not be moved to the history (${e?.status === 404 ? 'this harness runs an older build: it needs a deploy' : e?.message || 'failed'}). Do not send it twice.` }); }
      onDone();
    } catch (e) { setMsg({ ok: false, text: e?.message || 'failed' }); }
    finally { setBusy(''); }
  };
  return (
    <div className="up__send" data-up-send={n.id}>
      <div className="up__sendrow">
        <input className="up__in up__filter" type="text" placeholder="filter agents: prg, spacex…" value={words} data-up-filter
          onChange={(e) => { setWords(e.target.value); try { localStorage.setItem(FILTER_KEY + n.id, e.target.value); } catch { /* private mode */ } }} />
        <select className="up__in up__pick" value={pick} onChange={(e) => setPick(e.target.value)} data-up-pick>
          <option value="">{shown.length ? `pick an agent (${shown.length}${words.trim() ? ` of ${agents.length}` : ''})` : 'no agent matches'}</option>
          {shown.map((a) => <option key={a.key} value={a.key}>{a.label}{a.availability && a.availability !== 'available' ? `  ·  ${a.availability}` : ''}</option>)}
        </select>
        <select className="up__in up__wrap" value={wrap?.id || 'none'} title="The wrapper the prompt is sent in" data-up-wrap
          onChange={(e) => { setWrapId(e.target.value); try { localStorage.setItem(WRAP_KEY, e.target.value); } catch { /* private mode */ } }}>
          {wraps.map((w) => <option key={w.id} value={w.id}>{w.label}</option>)}
        </select>
      </div>
      <div className="up__sendrow">
        {n.needs && <label className="up__check" title="Adds what the prompt needs to the end of the message, as a note for the agent"><input type="checkbox" checked={withNeeds} onChange={(e) => setWithNeeds(e.target.checked)} /> include what it needs</label>}
        <button type="button" className="up__btn up__btn--go" disabled={!agent || !!busy} onClick={() => go('send')} data-up-go>{busy === 'send' ? 'sending…' : '➜ Send'}</button>
        <button type="button" className="up__btn" disabled={!agent || !!busy} onClick={() => go('stash')} title="Kept in that agent's stash: it is not run now. Send it from the stash later, or let a queue loop work through it." data-up-stash>{busy === 'stash' ? 'keeping…' : '⚑ Keep in its stash'}</button>
        {msg && <span className={msg.ok ? 'up__ok' : 'up__bad'} role="status" data-up-result={msg.ok ? 'ok' : 'failed'}>{msg.text}</span>}
      </div>
      {wrap && wrap.id !== 'none' && <details className="up__preview"><summary>what will be sent</summary><pre>{message}</pre></details>}
    </div>
  );
}

function Card({ n, agents, wraps, reload, history }) {
  const [edit, setEdit] = useState(false);
  const [text, setText] = useState(n.text);
  const [needs, setNeeds] = useState(n.needs || '');
  const [sending, setSending] = useState(!history);
  const [err, setErr] = useState('');
  useEffect(() => { if (!edit) { setText(n.text); setNeeds(n.needs || ''); } }, [n.text, n.needs, edit]);
  const save = async () => {
    try { await apiPatch(`/notes/${n.id}`, { text, project: n.project || null, priority: n.priority || 0, active: !!n.active, needs }); setEdit(false); setErr(''); reload(); }
    catch (e) { setErr(e?.message || 'not saved'); }
  };
  const remove = async () => { if (!window.confirm('Delete this prompt? It cannot be brought back.')) return; try { await apiDelete(`/notes/${n.id}`); reload(); } catch (e) { setErr(e?.message || 'not deleted'); } };
  const unsend = async () => { try { await apiDelete(`/notes/${n.id}/sent`); reload(); } catch (e) { setErr(e?.message || 'failed'); } };
  const last = lastSend(n);
  return (
    <div className={`up__card${history ? ' up__card--sent' : ''}`} data-up-card={n.id}>
      {edit ? (
        <>
          <label className="up__lbl">The prompt</label>
          <textarea className="up__in up__text" rows={5} value={text} onChange={(e) => setText(e.target.value)} autoFocus />
          <label className="up__lbl">What it needs to be run</label>
          <textarea className="up__in" rows={3} value={needs} onChange={(e) => setNeeds(e.target.value)} placeholder="Which agent, in which environment, what it builds on…" />
          <div className="up__row">
            <button type="button" className="up__btn up__btn--go" onClick={save} disabled={!text.trim()}>Save</button>
            <button type="button" className="up__btn" onClick={() => setEdit(false)}>Cancel</button>
          </div>
        </>
      ) : (
        <>
          <p className="up__body">{n.number > 0 && <span className="up__num">#{n.number}</span>}{n.text}</p>
          <div className={`up__needs${n.needs ? '' : ' up__needs--none'}`} data-up-needs>
            <b>Needs</b>{n.needs ? <span>{n.needs}</span> : <button type="button" className="up__link" onClick={() => setEdit(true)}>add what it needs to be run</button>}
          </div>
          {history && (
            <ul className="up__sends" data-up-sends>
              {n.sends.slice().reverse().map((s, i) => (
                <li key={i}><span className="up__ok">{s.mode === 'stash' ? '⚑ kept in the stash of' : '➜ sent to'}</span> <b>{s.target}</b> · {when(s.at)}{s.wrap ? ` · wrapper: ${s.wrap}` : ''}</li>
              ))}
            </ul>
          )}
          <div className="up__row up__row--foot">
            <span className="up__dim">{history ? `last handed over ${when(last.at)}` : `written ${when(n.createdAt)}`}{n.project ? ` · ${n.project}` : ''}</span>
            {history && <button type="button" className="up__btn" onClick={() => setSending((v) => !v)} data-up-again>{sending ? 'hide' : '↻ Send again'}</button>}
            {history && <button type="button" className="up__btn" onClick={unsend} title="Back among the unsent prompts; its send records are dropped">Back to unsent</button>}
            <button type="button" className="up__btn" onClick={() => setEdit(true)}>Edit</button>
            <button type="button" className="up__btn up__btn--danger" onClick={remove}>Delete</button>
          </div>
          {sending && <SendRow n={n} agents={agents} wraps={wraps} onDone={reload} />}
        </>
      )}
      {err && <div className="up__bad">{err}</div>}
    </div>
  );
}

export default function UnsentPrompts() {
  const [notes, setNotes] = useState(null);
  const [error, setError] = useState('');
  const [fleet, setFleet] = useState(null);
  const [presets, setPresets] = useState([]);
  const [draft, setDraft] = useState('');
  const [draftNeeds, setDraftNeeds] = useState('');
  const [adding, setAdding] = useState(false);
  const [query, setQuery] = useState('');
  const [showSent, setShowSent] = useState(false);

  const load = useCallback(() => apiGet('/notes?includeConsumed=true').then((d) => { setNotes(Array.isArray(d) ? d : []); setError(''); }).catch((e) => setError(e?.message || 'could not load')), []);
  useEffect(() => { load(); const t = setInterval(() => { if (!document.hidden) load(); }, 15000); return () => clearInterval(t); }, [load]);
  useEffect(() => {
    const fl = () => apiGet('/arch/fleet/status').then(setFleet).catch(() => {});   // the first reading is taken even on a page not looked at yet
    fl(); const t = setInterval(() => { if (!document.hidden) fl(); }, 20000);
    apiGet('/prompts').then((p) => setPresets(Array.isArray(p) ? p : [])).catch(() => {});
    return () => clearInterval(t);
  }, []);
  const agents = useMemo(() => agentOptions(fleet), [fleet]);
  const wraps = useMemo(() => [...BUILT_IN_WRAPS, ...presets.filter((p) => (p.text || '').trim()).map((p) => ({ id: `preset:${p.id}`, label: `${p.emoji ? `${p.emoji} ` : ''}${p.label || 'preset'}`, text: p.text }))], [presets]);
  const { unsent, sent } = useMemo(() => splitPrompts(notes, query), [notes, query]);

  const add = async () => {
    if (!draft.trim() || adding) return;
    setAdding(true);
    try { await apiPost('/notes', { text: draft, project: null, priority: 0, active: false, needs: draftNeeds }); setDraft(''); setDraftNeeds(''); setError(''); load(); }
    catch (e) { setError(e?.message || 'not added'); }
    finally { setAdding(false); }
  };

  return (
    <div className="up" data-unsent-prompts>
      <div className="up__new">
        <textarea className="up__in up__text" rows={3} value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="A prompt you cannot run right now: write it down before it slips…" data-up-draft
          onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) add(); }} />
        <textarea className="up__in" rows={2} value={draftNeeds} onChange={(e) => setDraftNeeds(e.target.value)} placeholder="What it needs to be run (optional): which agent, which environment, what it builds on…" data-up-draft-needs />
        <div className="up__row">
          <button type="button" className="up__btn up__btn--go" onClick={add} disabled={!draft.trim() || adding} data-up-add>{adding ? 'saving…' : '＋ Keep this prompt'}</button>
          <input className="up__in up__search" type="search" placeholder="search the prompts…" value={query} onChange={(e) => setQuery(e.target.value)} />
          <span className="up__dim">{notes ? `${unsent.length} unsent · ${sent.length} in the history · ${agents.length} agents in the fleet` : 'loading…'}</span>
        </div>
        {error && <div className="up__bad" data-up-error>{error}</div>}
      </div>

      <h3 className="up__h">Unsent <small>{unsent.length}</small></h3>
      {notes && unsent.length === 0 && <div className="up__dim up__empty">{query ? 'No unsent prompt matches.' : 'Nothing is waiting. Whatever you write above stays here until you hand it to an agent.'}</div>}
      {unsent.map((n) => <Card key={n.id} n={n} agents={agents} wraps={wraps} reload={load} history={false} />)}

      <h3 className="up__h up__h--click" onClick={() => setShowSent((v) => !v)} data-up-history-toggle>{showSent ? '▾' : '▸'} History <small>{sent.length} handed over</small></h3>
      {showSent && sent.length === 0 && <div className="up__dim up__empty">Nothing was handed over yet.</div>}
      {showSent && sent.map((n) => <Card key={n.id} n={n} agents={agents} wraps={wraps} reload={load} history />)}
    </div>
  );
}
