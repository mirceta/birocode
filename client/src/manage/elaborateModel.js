// The Elaborate ideas tab's pure helpers (openspec elaborate-ideas): list ordering and
// filtering, the relative "edited …" label, the autosave state's label, and the hand-off
// an idea card uses to open a specific elaborate idea ("elaborated → open"). No DOM
// beyond window/sessionStorage, so `node --test` covers it.

export const OPEN_TAB_EVENT = 'manage:open-tab'; // the Management App's own event — must equal components/arch/goalRefs OPEN_TAB_EVENT
export const PENDING_OPEN_KEY = 'manageapp.elaborate.pendingOpen';
export const AUTOSAVE_MS = 800;

/** Newest-edited first; ties by title. */
export function sortItems(items) {
  return [...(items || [])].sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0) || String(a.title || '').localeCompare(String(b.title || '')));
}

/** Substring filter over title, excerpt and the origin handle ("#12"). */
export function filterItems(items, query) {
  const q = String(query || '').trim().toLowerCase();
  if (!q) return items;
  return items.filter((i) => `${i.title || ''} ${i.excerpt || ''} ${i.originHandle || ''}`.toLowerCase().includes(q));
}

/** "just now" · "5 min ago" · "3 h ago" · "2 d ago" · a date beyond a week. */
export function formatAgo(ts, now = Date.now()) {
  if (!ts) return '';
  const s = Math.max(0, Math.round((now - ts) / 1000));
  if (s < 45) return 'just now';
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  if (d < 7) return `${d} d ago`;
  return new Date(ts).toLocaleDateString();
}

/** The header's save state. `state`: 'saved' | 'saving' | 'dirty' | 'error'. */
export function saveLabel(state, savedAt, error) {
  switch (state) {
    case 'saving': return 'Saving…';
    case 'dirty': return 'Unsaved changes';
    case 'error': return `Not saved${error ? ` — ${error}` : ''}`;
    default: {
      if (!savedAt) return 'Saved';
      const d = new Date(savedAt);
      const hh = String(d.getHours()).padStart(2, '0');
      const mm = String(d.getMinutes()).padStart(2, '0');
      return `Saved · ${hh}:${mm}`;
    }
  }
}

/** True for a ProseMirror doc with no text, no image, nothing to show. */
export function isDocEmpty(doc) {
  if (!doc || !Array.isArray(doc.content)) return true;
  const walk = (n) => {
    if (!n) return false;
    if (n.type === 'text' && String(n.text || '').trim()) return true;
    if (n.type === 'image' || n.type === 'horizontalRule') return true;
    return Array.isArray(n.content) && n.content.some(walk);
  };
  return !doc.content.some(walk);
}

/** The pane the popup opens on: the whiteboard when the doc is empty but there is a drawing, else the document. */
export function initialPane(item) {
  if (item && isDocEmpty(item.doc) && (item.scene?.shapes?.length || 0) > 0) return 'board';
  return 'doc';
}

// ---- open-from-idea hand-off --------------------------------------------------------------

/** True when this page is the Management App (served under …/app/events-feed/manage/). */
export function insideManageApp(pathname = typeof window !== 'undefined' ? window.location.pathname : '') {
  return /\/app\/events-feed\/manage\//.test(pathname || '');
}

/**
 * Ask the Management App to show the Elaborate ideas tab with one item open. The id is
 * parked in sessionStorage because the tab may not be mounted yet when the event fires
 * (tabs layout); `takePendingOpen` collects it on mount.
 */
export function requestOpen(id, win = typeof window !== 'undefined' ? window : null) {
  if (!win || !id) return;
  try { win.sessionStorage.setItem(PENDING_OPEN_KEY, id); } catch { /* private mode */ }
  win.dispatchEvent(new win.CustomEvent(OPEN_TAB_EVENT, { detail: { tab: 'elaborate', elaborateId: id } }));
}

/** The parked id (and clears it), else the `?elaborate=` query param, else null. */
export function takePendingOpen(win = typeof window !== 'undefined' ? window : null) {
  if (!win) return null;
  let id = null;
  try {
    id = win.sessionStorage.getItem(PENDING_OPEN_KEY);
    if (id) win.sessionStorage.removeItem(PENDING_OPEN_KEY);
  } catch { /* private mode */ }
  if (!id) {
    try { id = new win.URL(win.location.href).searchParams.get('elaborate'); } catch { id = null; }
  }
  return id || null;
}

/** The Management App URL that opens one elaborate idea, for a link from outside the app (the harness dashboard). */
export function manageUrlFor(id, repoId, root = '') {
  return `${root}/api/localview/${encodeURIComponent(repoId)}/app/events-feed/manage/index.html?tab=elaborate&elaborate=${encodeURIComponent(id)}`;
}
