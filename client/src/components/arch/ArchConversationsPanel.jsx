import { useCallback, useEffect, useMemo, useState } from 'react';
import { apiGet, apiPost } from '../../api/client';
import Arch from '../../pages/Arch';
import AgentStatusDot from '../shared/AgentStatusDot';
import {
  archConversationList, sortConversations, filterConversations, conversationCounts, conversationDot, conversationBadge,
  conversationTitle, canArchive, isArchivedConversation, lastActiveAt, readFilter, saveFilter,
} from './archConversations';
import './subagents.css';

// The Arch tab (openspec arch-tab-conversation-list): the Operator's arch conversations in a
// vertical selector on the left — the default "Arch agent" first, then every plain
// conversation — and the selected one on the right in the unchanged Arch conversation view.
// The same layout, classes and Active | All | Archived split as the Subagents tab, so the two
// tabs read as one design: Arch = conversations you talk in, Subagents = goals that run.
// "＋ New" lives here (it used to be a button in the toolbar); a finished conversation is
// archived from its row — hidden from the default list, its transcript kept.
const POLL_MS = 5000;
const SEL_KEY = 'manageapp.archConv';

function ago(ms) {
  if (!ms || ms <= 0) return '—';
  const s = Math.floor((Date.now() - ms) / 1000);
  if (s < 5) return 'now';
  if (s < 60) return `${s} s ago`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.floor(m / 60);
  return h < 48 ? `${h} h ago` : `${Math.floor(h / 24)} d ago`;
}

export default function ArchConversationsPanel({ select = null, onOpenDock = null, onConversationChanged = null }) {
  const [convs, setConvs] = useState(null);
  const [error, setError] = useState('');
  const [sel, setSelState] = useState(() => { try { return localStorage.getItem(SEL_KEY) || '@arch'; } catch { return '@arch'; } });
  const [filter, setFilterState] = useState(() => readFilter());
  const setFilter = (m) => setFilterState(saveFilter(m));
  const setSel = (id) => { setSelState(id); try { localStorage.setItem(SEL_KEY, id || ''); } catch { /* private mode */ } };

  const load = useCallback(async () => {
    try {
      const r = await apiGet('/arch/conversations');
      setConvs(Array.isArray(r?.conversations) ? r.conversations : []);
      setError('');
    } catch (e) { setError(e?.message || String(e)); }
  }, []);
  useEffect(() => {
    load();
    const t = setInterval(() => { if (!document.hidden) load(); }, POLL_MS);
    return () => clearInterval(t);
  }, [load]);

  // The host hands a conversation to select (the one just created, a migrated tab key).
  useEffect(() => { if (select) setSel(select); }, [select]); // eslint-disable-line react-hooks/exhaustive-deps

  const all = useMemo(() => sortConversations(archConversationList(convs)), [convs]);
  const now = Date.now();
  const rows = filterConversations(all, filter, now);
  const counts = conversationCounts(all, now);
  // The pick stays on screen even when the filter no longer lists it (archive it and it is
  // still open on the right until you pick another). A vanished pick falls back to the default.
  const shown = all.find((c) => c.id === sel) || all.find((c) => c.isDefault) || all[0] || null;
  const shownId = shown?.id || '@arch';

  const newConversation = async () => {
    const name = window.prompt('Name the new arch conversation:', '');
    if (name === null) return;
    try {
      const r = await apiPost('/arch/conversations', { name });
      const id = r?.conversation?.id;
      await load();
      if (id) { setSel(id); onConversationChanged?.({ id, name: r.conversation.name }); }
    } catch (e) { setError(e?.message || String(e)); }
  };
  const archive = async (c, e, on) => {
    e.stopPropagation();
    try {
      await apiPost(`/arch/conversations/${encodeURIComponent(c.id)}/${on ? 'archive' : 'unarchive'}`, {});
      await load();
      onConversationChanged?.({ id: c.id, archived: on });
    } catch (x) { setError(x?.message || String(x)); }
  };
  // The Arch page reports a rename / removal of the open conversation: refresh the list, and
  // step back to the default when the open one was removed.
  const changed = (info) => {
    load();
    if (info?.removed && info.id === shownId) setSel('@arch');
    onConversationChanged?.(info);
  };

  return (
    <div className="sa sa--arch sa--archconv" data-arch-convs>
      <aside className="sa__list" aria-label="Arch conversations" data-arch-conv-list>
        <div className="sa__head">
          <span className="sa__title">Conversations</span>
          <span className="sa__dim" data-arch-conv-count={rows.length}>{rows.length}</span>
          <span className="sa__filter" role="group" aria-label="Which conversations to list" data-arch-conv-filter={filter}>
            <button type="button" aria-pressed={filter === 'active'} onClick={() => setFilter('active')} title="The Arch agent conversation, anything mid-turn, and anything used in the last hour" data-arch-conv-filter-btn="active">Active</button>
            <button type="button" aria-pressed={filter === 'all'} onClick={() => setFilter('all')} title={`Every conversation that is not archived${counts.more ? ` — ${counts.more} quiet for over an hour are hidden under Active` : ''}`} data-arch-conv-filter-btn="all">All{counts.more ? ` · ${counts.more} more` : ''}</button>
            {(counts.archived > 0 || filter === 'archived') && (
              <button type="button" aria-pressed={filter === 'archived'} onClick={() => setFilter('archived')} title="Archived conversations — filed away; their transcripts are kept" data-arch-conv-filter-btn="archived">Archived{counts.archived ? ` · ${counts.archived}` : ''}</button>
            )}
          </span>
          <button type="button" className="sa__act sa__act--new" onClick={newConversation} title="Start a new arch conversation" data-new-conv>＋ New</button>
        </div>
        {convs === null && !error && <div className="sa__dim sa__pad">Loading…</div>}
        {error && <div className="sa__err" data-arch-conv-error>{error}</div>}
        {convs !== null && rows.length === 0 && (
          <div className="sa__dim sa__pad" data-arch-conv-none>{filter === 'archived' ? 'Nothing archived.' : 'No conversations here.'}</div>
        )}
        <div className="sa__rows">
          {rows.map((c) => {
            const dot = conversationDot(c);
            const badge = conversationBadge(c);
            return (
              <div
                key={c.id}
                role="button"
                tabIndex={0}
                className={`sa__row${shownId === c.id ? ' sa__row--on' : ''}`}
                onClick={() => setSel(c.id)}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setSel(c.id); } }}
                title={`${conversationTitle(c, 300)}\n${dot.label}`}
                data-arch-conv={c.id}
                data-arch-conv-state={badge}
              >
                <AgentStatusDot state={dot.state} title={dot.label} />
                <span className="sa__row-text">
                  <span className="sa__row-title">{conversationTitle(c)}</span>
                  <span className="sa__row-meta">
                    <b className={`sa__badge sa__badge--${badge}`}>{badge}</b>
                    {!c.isDefault && <span className="sa__dim" title="last turn started (or created)">{ago(lastActiveAt(c))}</span>}
                    {c.loop?.active ? <span className="sa__dim" title="a loop is armed in this conversation">⟳ {c.loop.kind}</span> : null}
                  </span>
                </span>
                <span className="sa__row-actions">
                  {isArchivedConversation(c)
                    ? <button type="button" className="sa__act" onClick={(e) => archive(c, e, false)} title="Unarchive — bring this conversation back into the list" data-unarchive-conv={c.id}>unarchive</button>
                    : canArchive(c) && <button type="button" className="sa__act" onClick={(e) => archive(c, e, true)} title="Archive — file this conversation away; its transcript is kept and you can bring it back" data-archive-conv={c.id}>archive</button>}
                </span>
              </div>
            );
          })}
        </div>
      </aside>
      <div className="sa__conv" data-arch-conv-shown={shownId}>
        <Arch key={shownId} popup view="chat" conv={shownId} onOpenDock={onOpenDock} onConversationChanged={changed} />
      </div>
    </div>
  );
}
