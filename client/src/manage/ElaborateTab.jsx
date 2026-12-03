import { useCallback, useEffect, useMemo, useState } from 'react';
import { apiGet, apiPost, apiDelete } from '../api/client';
import ElaborateModal from './ElaborateModal';
import { sortItems, filterItems, formatAgo, takePendingOpen, OPEN_TAB_EVENT } from './elaborateModel';
import './elaborate.css';

// The Management "Elaborate ideas" tab (openspec elaborate-ideas, fleet task 928ddeef): the
// list of elaborate ideas — title, origin idea #handle when promoted from one, last edited,
// a short excerpt — newest-edited first. Click an item → the popup (ElaborateModal). New
// from scratch, delete here; rename happens in the popup's title. Opening a specific item
// from an idea card ("elaborated → open") arrives via the parked id / ?elaborate= param.

export default function ElaborateTab() {
  const [items, setItems] = useState(null);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(null);         // elaborate idea id
  const [busy, setBusy] = useState('');
  const [now, setNow] = useState(Date.now());

  const load = useCallback(() => apiGet('/elaborate').then((d) => { setItems(d.items || []); setError(''); }).catch((e) => setError(String(e?.message || e))), []);
  useEffect(() => { load(); const id = setInterval(() => { load(); setNow(Date.now()); }, 15000); return () => clearInterval(id); }, [load]);

  // Open-from-idea: the parked id on mount, then live events while mounted.
  useEffect(() => {
    const pending = takePendingOpen();
    if (pending) setOpen(pending);
    const onTab = (e) => { if (e?.detail?.tab === 'elaborate' && e.detail.elaborateId) { takePendingOpen(); setOpen(e.detail.elaborateId); } };
    window.addEventListener(OPEN_TAB_EVENT, onTab);
    return () => window.removeEventListener(OPEN_TAB_EVENT, onTab);
  }, []);

  const shown = useMemo(() => filterItems(sortItems(items || []), query), [items, query]);

  const create = async () => {
    const title = window.prompt('Title for the new elaborate idea:', '');
    if (title === null) return;
    setBusy('new');
    try {
      const r = await apiPost('/elaborate', { title: title.trim() || undefined });
      await load();
      setOpen(r.item.id);
    } catch (e) { setError(String(e?.message || e)); } finally { setBusy(''); }
  };
  const remove = async (i) => {
    if (!window.confirm(`Delete "${i.title}" for good? The original idea${i.originHandle ? ` ${i.originHandle}` : ''} stays in the Ideas list.`)) return;
    setBusy(i.id);
    try { await apiDelete(`/elaborate/${encodeURIComponent(i.id)}`); await load(); } catch (e) { setError(String(e?.message || e)); } finally { setBusy(''); }
  };
  const onClosed = () => { setOpen(null); load(); };
  const onSaved = (item) => setItems((list) => (list || []).map((x) => (x.id === item.id ? { ...x, title: item.title, updatedAt: item.updatedAt, excerpt: item.excerpt, shapeCount: item.shapeCount } : x)));

  if (!items && !error) return <div className="elab elab--empty">Loading elaborate ideas…</div>;
  return (
    <div className="elab" data-elaborate-tab>
      <div className="elab__head">
        <div className="elab__strip">
          <b>📝 Elaborate ideas</b>
          <span className="elab__dim">{items?.length || 0} total · an idea worked out as a document + a whiteboard; the arch reads them with read_elaborate_idea</span>
        </div>
        <input className="elab__in elab__search" placeholder="Search title, text, #handle…" value={query} onChange={(e) => setQuery(e.target.value)} data-elaborate-search />
        <button type="button" className="elab__btn elab__btn--primary" onClick={create} disabled={busy === 'new'} data-elaborate-new>+ New elaborate idea</button>
      </div>
      {error && <div className="elab__err" role="alert">{error}</div>}
      {shown.length === 0 && (
        <div className="elab__none elab__dim" data-elaborate-empty>
          {items?.length ? 'Nothing matches.' : 'None yet. Promote an idea with its "Elaborate" button on the Ideas tab, or start one from scratch.'}
        </div>
      )}
      <div className="elab__list" role="list">
        {shown.map((i) => (
          <article key={i.id} className="elab__card" role="listitem" data-elaborate-item={i.id}>
            <button type="button" className="elab__open" onClick={() => setOpen(i.id)} title="Open" data-elaborate-open={i.id}>
              <header className="elab__card-h">
                <span className="elab__title">{i.title || 'Untitled'}</span>
                {i.originHandle && <span className="elab__origin" title="Promoted from this idea" data-elaborate-origin>{i.originHandle}</span>}
                {i.shapeCount > 0 && <span className="elab__badge" title="whiteboard shapes">✎ {i.shapeCount}</span>}
              </header>
              {i.excerpt ? <p className="elab__excerpt">{i.excerpt}</p> : <p className="elab__excerpt elab__dim">Empty document.</p>}
              <span className="elab__dim elab__meta">edited {formatAgo(i.updatedAt, now)}</span>
            </button>
            <div className="elab__actions">
              <button type="button" className="elab__btn elab__btn--danger" onClick={() => remove(i)} disabled={busy === i.id} data-elaborate-delete={i.id}>Delete</button>
            </div>
          </article>
        ))}
      </div>
      {open && <ElaborateModal id={open} onClose={onClosed} onSaved={onSaved} />}
    </div>
  );
}
