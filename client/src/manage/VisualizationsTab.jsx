import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { apiGet, apiPost, apiPut, apiDelete } from '../api/client';
import { openAgentHarness, rememberFleet } from '../components/shared/openAgent';
import { useTaskColors } from '../components/taskgraph/useTaskColors';
import { COLUMNS } from '../components/taskgraph/kanbanColumns';
import { OPEN_TAB_EVENT } from '../components/arch/goalRefs';
import { formatAgo } from './elaborateModel';
import { MSG, SANDBOX, isTrustedMessage, stateMessage, targetOfHandle, sortItems, pageSrc, machineKeyOf, repoKeyOf, OPEN_CARD_EVENT } from './vizBridge';
import './visualizations.css';

// The Management "Visualizations" tab (openspec visualizations-tab, fleet task 91029ef0): the
// arch's free-form HTML/SVG/JS pages, stored on this harness, listed on the left and rendered
// on the right in an iframe sandboxed to scripts only. The page's live `<repo-agent handle>`
// buttons and `<board-card>` chips are answered from here over postMessage (vizBridge): the
// fleet status this tab polls (the Kanban legs' facts + the shared palette) and the board.
// Double-click on an agent button → the ONE shared opener (openAgentHarness), exactly as a
// Kanban leg; a card chip → the Kanban tab with the card highlighted.

const FLEET_POLL_MS = 5000;
const BOARD_POLL_MS = 15000;
const LIST_POLL_MS = 15000;
const PICK_KEY = 'manageapp.visualizations.picked';
const COLS = COLUMNS.map(([key, label]) => ({ key, label, statuses: [key] }));

export default function VisualizationsTab() {
  const [items, setItems] = useState(null);
  const [error, setError] = useState('');
  const [picked, setPicked] = useState(() => { try { return localStorage.getItem(PICK_KEY) || null; } catch { return null; } });
  const [fleet, setFleet] = useState(null);
  const [board, setBoard] = useState(null);
  const [busy, setBusy] = useState('');
  const [now, setNow] = useState(Date.now());
  const [creating, setCreating] = useState(false);
  const [source, setSource] = useState(null); // { id, title, content } while the source editor is open
  const [frameKey, setFrameKey] = useState(0);
  const [bridge, setBridge] = useState({ handles: 0, cards: 0, dead: 0 });
  const frameRef = useRef(null);
  const requestRef = useRef(null); // the page's last viz:resolve request
  const wantBoardRef = useRef(false);

  const load = useCallback(() => apiGet('/visualizations').then((d) => { setItems(d.items || []); setError(d.unreadable ? 'visualizations.json is unreadable on this harness — the list is what is in memory; writes are refused until it is fixed or moved.' : ''); }).catch((e) => setError(String(e?.message || e))), []);
  useEffect(() => { load(); const id = setInterval(() => { load(); setNow(Date.now()); }, LIST_POLL_MS); return () => clearInterval(id); }, [load]);

  // The fleet status: the same hub endpoint every other surface polls; remembered for the opener.
  const loadFleet = useCallback(() => apiGet('/arch/fleet/status').then((f) => { if (f) { setFleet(f); rememberFleet(f); } }).catch(() => {}), []);
  useEffect(() => { loadFleet(); const id = setInterval(() => { if (!document.hidden) loadFleet(); }, FLEET_POLL_MS); return () => clearInterval(id); }, [loadFleet]);
  // The board, only while a page asks for card chips.
  const loadBoard = useCallback(() => apiGet('/taskgraph').then((b) => { if (b) setBoard(b); }).catch(() => {}), []);
  useEffect(() => { const id = setInterval(() => { if (wantBoardRef.current && !document.hidden) loadBoard(); }, BOARD_POLL_MS); return () => clearInterval(id); }, [loadBoard]);

  const sorted = useMemo(() => sortItems(items || []), [items]);
  const current = useMemo(() => sorted.find((i) => i.id === picked) || sorted[0] || null, [sorted, picked]);
  useEffect(() => { if (current && current.id !== picked) { setPicked(current.id); } }, [current, picked]);
  useEffect(() => { try { if (picked) localStorage.setItem(PICK_KEY, picked); } catch { /* no storage */ } }, [picked]);

  // Shared machine/repo colours: the Fleet Status / Kanban palette, for every fleet agent.
  const machines = fleet?.machines || [];
  const colors = useTaskColors(
    machines.flatMap((m) => (m.agents || []).map(() => machineKeyOf(m))),
    machines.flatMap((m) => (m.agents || []).map((a) => repoKeyOf(a))),
  );

  // Answer the page: on its request, and again whenever the fleet / board / palette changed.
  const answer = useCallback(() => {
    const req = requestRef.current;
    const win = frameRef.current?.contentWindow;
    if (!req || !win) return;
    const msg = stateMessage(fleet, board, req, colors, COLS);
    const rows = Object.values(msg.agents);
    setBridge({ handles: rows.length, cards: Object.keys(msg.cards).length, dead: rows.filter((r) => r === null).length + Object.values(msg.cards).filter((c) => c === null).length });
    try { win.postMessage(msg, '*'); } catch { /* frame gone */ }
  }, [fleet, board, colors]);
  useEffect(() => { answer(); }, [answer]);

  useEffect(() => {
    const onMessage = (ev) => {
      if (!isTrustedMessage(ev, frameRef.current?.contentWindow)) return;
      const d = ev.data;
      if (d.type === MSG.resolve) {
        requestRef.current = { handles: Array.isArray(d.handles) ? d.handles.map(String).slice(0, 500) : [], cards: Array.isArray(d.cards) ? d.cards.map(String).slice(0, 500) : [] };
        if (requestRef.current.cards.length > 0) { wantBoardRef.current = true; if (!board) loadBoard(); }
        answer();
      } else if (d.type === MSG.openAgent) {
        const t = targetOfHandle(fleet, d.handle, d.app);
        if (t) openAgentHarness(t, fleet);
      } else if (d.type === MSG.openCard) {
        const id = String(d.id || '');
        if (!id) return;
        try {
          window.dispatchEvent(new CustomEvent(OPEN_TAB_EVENT, { detail: { tab: 'kanban' } }));
          setTimeout(() => window.dispatchEvent(new CustomEvent(OPEN_CARD_EVENT, { detail: { id } })), 150);
        } catch { /* no events */ }
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [answer, fleet, board, loadBoard]);

  const pick = (id) => { setPicked(id); setSource(null); requestRef.current = null; setBridge({ handles: 0, cards: 0, dead: 0 }); };
  const create = async (title, content) => {
    setBusy('new');
    try {
      const r = await apiPost('/visualizations', { title: title.trim() || undefined, content });
      await load();
      setCreating(false);
      pick(r.item.id);
    } catch (e) { setError(String(e?.message || e)); } finally { setBusy(''); }
  };
  const rename = async (i) => {
    const title = window.prompt('New title:', i.title);
    if (title === null || !title.trim()) return;
    setBusy(i.id);
    try { await apiPut(`/visualizations/${encodeURIComponent(i.id)}`, { title: title.trim() }); await load(); } catch (e) { setError(String(e?.message || e)); } finally { setBusy(''); }
  };
  const remove = async (i) => {
    if (!window.confirm(`Delete "${i.title}" for good?`)) return;
    setBusy(i.id);
    try { await apiDelete(`/visualizations/${encodeURIComponent(i.id)}`); if (picked === i.id) setPicked(null); await load(); } catch (e) { setError(String(e?.message || e)); } finally { setBusy(''); }
  };
  const openSource = async (i) => {
    try { const r = await apiGet(`/visualizations/${encodeURIComponent(i.id)}`); setSource({ id: r.item.id, title: r.item.title, content: r.item.content }); } catch (e) { setError(String(e?.message || e)); }
  };
  const saveSource = async () => {
    if (!source) return;
    setBusy(source.id);
    try { await apiPut(`/visualizations/${encodeURIComponent(source.id)}`, { content: source.content }); await load(); setSource(null); setFrameKey((k) => k + 1); } catch (e) { setError(String(e?.message || e)); } finally { setBusy(''); }
  };

  if (!items && !error) return <div className="viz viz--empty">Loading visualizations…</div>;
  return (
    <div className="viz" data-visualizations-tab>
      <aside className="viz__rail" data-viz-list>
        <div className="viz__rail-head">
          <b>🖼 Visualizations</b>
          <button type="button" className="viz__btn viz__btn--primary" onClick={() => setCreating((c) => !c)} disabled={busy === 'new'} data-viz-new>{creating ? 'cancel' : '+ New'}</button>
        </div>
        <div className="viz__dim viz__rail-sub">{items?.length || 0} total · pages the arch authors with write_visualization; double-click an agent button on one to open that agent</div>
        {creating && <NewForm busy={busy === 'new'} onCreate={create} />}
        {error && <div className="viz__err" role="alert">{error}</div>}
        {sorted.length === 0 && !creating && (
          <div className="viz__none viz__dim" data-viz-empty>None yet. Ask the arch for a picture (it calls write_visualization), or paste HTML with “+ New”.</div>
        )}
        <div className="viz__items" role="list">
          {sorted.map((i) => (
            <article key={i.id} className={`viz__item${current?.id === i.id ? ' viz__item--on' : ''}`} role="listitem" data-viz-item={i.id} data-viz-picked={current?.id === i.id || undefined}>
              <button type="button" className="viz__pick" onClick={() => pick(i.id)} title="Show this visualization" data-viz-pick={i.id}>
                <span className="viz__title">{i.title || 'Untitled'}</span>
                <span className="viz__dim viz__meta">
                  edited {formatAgo(i.updatedAt, now)}
                  {i.embeds?.agents > 0 ? ` · ${i.embeds.agents} agent${i.embeds.agents === 1 ? '' : 's'}` : ''}
                  {i.embeds?.apps > 0 ? ` · ${i.embeds.apps} app${i.embeds.apps === 1 ? '' : 's'}` : ''}
                  {i.embeds?.cards > 0 ? ` · ${i.embeds.cards} card${i.embeds.cards === 1 ? '' : 's'}` : ''}
                </span>
              </button>
              <div className="viz__actions">
                <button type="button" className="viz__btn viz__btn--sm" onClick={() => rename(i)} disabled={busy === i.id} title="Rename" data-viz-rename={i.id}>rename</button>
                <button type="button" className="viz__btn viz__btn--sm" onClick={() => openSource(i)} disabled={busy === i.id} title="Edit the page's HTML" data-viz-source={i.id}>source</button>
                <button type="button" className="viz__btn viz__btn--sm viz__btn--danger" onClick={() => remove(i)} disabled={busy === i.id} title="Delete" data-viz-delete={i.id}>delete</button>
              </div>
            </article>
          ))}
        </div>
      </aside>
      <section className="viz__main" data-viz-main={current?.id || ''}>
        {current ? (
          <>
            <header className="viz__bar">
              <b className="viz__bar-title" data-viz-title>{current.title}</b>
              <span className="viz__dim" data-viz-bridge={`${bridge.handles}/${bridge.dead}`} title="agent buttons and card chips the page asked about · how many are dead (unknown)">
                {bridge.handles || bridge.cards ? `${bridge.handles} agent button${bridge.handles === 1 ? '' : 's'}${bridge.cards ? ` · ${bridge.cards} card chip${bridge.cards === 1 ? '' : 's'}` : ''}${bridge.dead ? ` · ${bridge.dead} unknown` : ''}` : 'sandboxed: scripts only, no network, no harness access beyond the embed'}
              </span>
              <span className="viz__spacer" />
              <button type="button" className="viz__btn viz__btn--sm" onClick={() => { requestRef.current = null; setFrameKey((k) => k + 1); }} title="Reload the page (no-store: the latest stored content)" data-viz-reload>↻ reload</button>
            </header>
            {source && source.id === current.id ? (
              <div className="viz__source" data-viz-source-editor>
                <textarea className="viz__textarea" value={source.content} onChange={(e) => setSource({ ...source, content: e.target.value })} spellCheck={false} data-viz-source-text />
                <div className="viz__source-actions">
                  <span className="viz__dim">Inline HTML / CSS / SVG / JS. Live agent button: <code>&lt;repo-agent handle="MACHINE/repo#n"&gt;&lt;/repo-agent&gt;</code> · opening it on a local app: add <code>app="id or name"</code> · card chip: <code>&lt;board-card card="f743bdac"&gt;&lt;/board-card&gt;</code></span>
                  <button type="button" className="viz__btn" onClick={() => setSource(null)}>cancel</button>
                  <button type="button" className="viz__btn viz__btn--primary" onClick={saveSource} disabled={busy === source.id} data-viz-source-save>Save</button>
                </div>
              </div>
            ) : (
              <iframe
                key={`${current.id}:${current.updatedAt}:${frameKey}`}
                ref={frameRef}
                className="viz__frame"
                title={current.title}
                src={pageSrc(current)}
                sandbox={SANDBOX}
                referrerPolicy="no-referrer"
                data-viz-frame={current.id}
              />
            )}
          </>
        ) : (
          <div className="viz__none viz__dim">Nothing to show — pick or create a visualization.</div>
        )}
      </section>
    </div>
  );
}

// "+ New": a title and pasted HTML (the Operator's way in; the arch's is write_visualization).
function NewForm({ busy, onCreate }) {
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('<h2>My picture</h2>\n<p>Agents: <repo-agent handle="MACHINE/repo"></repo-agent></p>\n');
  return (
    <form className="viz__new" onSubmit={(e) => { e.preventDefault(); onCreate(title, content); }} data-viz-new-form>
      <input className="viz__in" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Title" aria-label="Title" data-viz-new-title />
      <textarea className="viz__in viz__new-text" value={content} onChange={(e) => setContent(e.target.value)} rows={5} spellCheck={false} aria-label="Page HTML" data-viz-new-content />
      <button type="submit" className="viz__btn viz__btn--primary" disabled={busy || !content.trim()} data-viz-new-submit>{busy ? 'creating…' : 'Create'}</button>
    </form>
  );
}
