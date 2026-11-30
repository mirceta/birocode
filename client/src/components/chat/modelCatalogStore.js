import { useSyncExternalStore } from 'react';
import { apiGet, apiPut } from '../../api/client';
import { STATIC_CATALOG, normalizeCatalog } from './models';

// The ONE live model catalogue of the page (openspec editable-model-list): every mounted
// ModelSelector — the repo-agent chats, the arch chat, the Management App's panes — reads
// this store, so a save in the "Manage models…" dialog updates every open dropdown at once,
// no reload. Loaded lazily from GET /api/settings/models on the first subscriber; until it
// answers (or when it cannot — an older harness without the endpoint) the seed stands in.
// Module-level + useSyncExternalStore, the taskFilterStore pattern: no provider needed, so
// it reaches the Arch pane inside the Management App, which Layout's contexts do not.

let current = { ...STATIC_CATALOG, loaded: false, seed: true, updatedAt: 0 };
let loading = null;
const listeners = new Set();
const emit = () => { for (const l of listeners) l(); };

function adopt(c) {
  const n = normalizeCatalog(c);
  if (n.error) return;
  current = { models: n.models, defaultId: n.defaultId, loaded: true, seed: !!c?.seed, updatedAt: c?.updatedAt || 0 };
  emit();
}

/** Fetch once (again only after reset); callers may await it, nobody has to. */
export function ensureModelCatalog() {
  if (current.loaded || loading) return loading || Promise.resolve(current);
  loading = apiGet('/settings/models')
    .then((c) => { adopt(c); return current; })
    .catch(() => current)
    .finally(() => { loading = null; });
  return loading;
}

export function getModelCatalog() { return current; }

/** PUT the whole list; on success every subscriber re-renders with it. Throws the server's
 * readable error (a bad id, a duplicate, an empty list). */
export async function saveModelCatalog(next) {
  const c = await apiPut('/settings/models', { models: next.models, defaultId: next.defaultId });
  adopt(c);
  return current;
}

function subscribe(l) {
  listeners.add(l);
  ensureModelCatalog();
  return () => listeners.delete(l);
}

/** The live catalogue, re-rendering on every save. */
export function useModelCatalog() {
  return useSyncExternalStore(subscribe, getModelCatalog, getModelCatalog);
}

/** Test seam: forget what was loaded so the next subscriber fetches again. */
export function resetModelCatalogForTests() {
  current = { ...STATIC_CATALOG, loaded: false, seed: true, updatedAt: 0 };
  loading = null;
}
