import { useCallback, useEffect, useRef, useState } from 'react';
import { apiDelete, apiGet, apiPost, apiPut } from '../api/client';
import { PRESET_EVENT } from '../components/remote/remoteDispatch';
import { useT } from '../i18n/LanguageContext';
import { showToast } from '../components/shared/toast';
import {
  PRESETS_KEY, ACTIVE_KEY, MAX_PRESETS, capture, updateFrom, rename, isModified, move,
  cleanList, shortcutOf,
} from './viewPresets';
import './viewPresets.css';

// Layout presets (fleet task d6e499cd, openspec manage-view-presets), stored on the HUB only (fleet task 0ae3e593,
// openspec backend-view-presets): /api/settings/view-presets is the one list every browser and computer opening this
// dashboard sees. Every operation is its own call (create / update / rename / delete / reorder / default) and the
// answer is the new list, so two browsers never overwrite each other; the list is re-read every 20 s and on focus.
// What stays per browser: which preset THIS screen shows (the highlight). The browser's old local list is read once,
// for the migration: uploaded when the hub has none; otherwise left untouched and offered ("add them").

const HUB = '/settings/view-presets';
const MIGRATED_KEY = 'manageapp.viewPresets.migratedToHub';
const REFRESH_MS = 20000;
const readLocal = () => { try { return cleanList(JSON.parse(localStorage.getItem(PRESETS_KEY))); } catch { return []; } };
const readActive = () => { try { return localStorage.getItem(ACTIVE_KEY) || null; } catch { return null; } };
const writeActive = (id) => { try { if (id) localStorage.setItem(ACTIVE_KEY, id); else localStorage.removeItem(ACTIVE_KEY); } catch { /* ignore */ } };
const migrated = () => { try { return !!localStorage.getItem(MIGRATED_KEY); } catch { return true; } };
const markMigrated = () => { try { localStorage.setItem(MIGRATED_KEY, String(Date.now())); } catch { /* private mode */ } };

/**
 * view: the view on screen ({ panes, fractions }); allTabs: the tab keys this build has;
 * labelOf: tab label; sel: the Subagents selection; onApply(preset) applies one to ManageApp.
 */
export default function PresetsBar({ view, allTabs, labelOf, sel, onApply }) {
  const { t } = useT();
  const [presets, setPresets] = useState([]);
  const [defaultId, setDefaultId] = useState(null);
  const [loaded, setLoaded] = useState(false);
  const [activeId, setActiveId] = useState(readActive);
  const [offer, setOffer] = useState(null); // this browser's old local presets the hub does not have
  const [menu, setMenu] = useState(null); // preset id whose ⋯ menu is open
  const menuRef = useRef(null);
  const defaultTried = useRef(false);

  const take = useCallback((r) => {
    if (!r) return;
    setPresets(cleanList(r.presets));
    setDefaultId(r.defaultId || null);
    setLoaded(true);
  }, []);
  const load = useCallback(() => apiGet(HUB).then((r) => { take(r); return r; }), [take]);

  const activate = useCallback((p) => { setActiveId(p.id); writeActive(p.id); setMenu(null); onApply(p); }, [onApply]);

  // A preset asked for from outside (openspec remote-slides): the phone remote opens the dashboard with
  // ?preset=<id> (applied once, after the list has loaded) or, when the dashboard is already up, fires the event.
  const asked = useRef(typeof window === 'undefined' ? null : new URLSearchParams(window.location.search).get('preset'));
  useEffect(() => {
    if (!loaded || !asked.current) return;
    const p = presets.find((x) => x.id === asked.current);
    asked.current = null;
    if (p) activate(p);
  }, [loaded, presets, activate]);
  useEffect(() => {
    const on = (e) => {
      const id = e?.detail?.id;
      const p = presets.find((x) => x.id === id);
      if (p) { activate(p); return; }
      load().then((r) => { const q = cleanList(r?.presets).find((x) => x.id === id); if (q) activate(q); }).catch(() => {});
    };
    window.addEventListener(PRESET_EVENT, on);
    return () => window.removeEventListener(PRESET_EVENT, on);
  }, [presets, activate, load]);

  // First load + the one-time migration of this browser's old local list.
  useEffect(() => {
    let alive = true;
    (async () => {
      let r;
      try { r = await load(); } catch { return; }
      const local = readLocal();
      if (!migrated() && local.length > 0) {
        try {
          const m = await apiPost(`${HUB}/import`, { presets: local, onlyIfEmpty: true });
          if (!alive) return;
          take(m); r = m;
          if (!m.error) {
            markMigrated();
            showToast({ text: t('presets.migrated', { n: m.added }), data: { 'preset-migrated': String(m.added) } });
          } else {
            const onHub = new Set(cleanList(m.presets).map((p) => p.id));
            const missing = local.filter((p) => !onHub.has(p.id));
            if (missing.length) setOffer(missing); else markMigrated();
          }
        } catch { /* try again on the next load */ }
      }
      // The harness's default preset: a browser that never applied one opens on it.
      if (alive && !defaultTried.current && !readActive() && r?.defaultId) {
        defaultTried.current = true;
        const d = cleanList(r.presets).find((p) => p.id === r.defaultId);
        if (d) activate(d);
      }
    })();
    return () => { alive = false; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Another browser's change shows up here on the next read: every 20 s while visible, and on focus.
  useEffect(() => {
    const tick = () => { if (!document.hidden) load().catch(() => {}); };
    const id = setInterval(tick, REFRESH_MS);
    window.addEventListener('focus', tick);
    return () => { clearInterval(id); window.removeEventListener('focus', tick); };
  }, [load]);

  /** One hub operation; the answer is the new list. A refusal (full, gone, taken) is shown, and the list re-read. */
  const op = async (call) => {
    try {
      const r = await call();
      take(r);
      return r;
    } catch (e) {
      let why = e?.message || String(e);
      try { why = JSON.parse(why)?.error || why; } catch { /* plain text */ }
      showToast({ text: why, sticky: true, data: { 'preset-refused': '1' } });
      load().catch(() => {});
      return null;
    }
  };

  const addOffered = async () => {
    const r = await op(() => apiPost(`${HUB}/import`, { presets: offer, onlyIfEmpty: false }));
    if (r) {
      markMigrated(); setOffer(null);
      showToast({ text: t('presets.offerAdded', { added: r.added, skipped: r.skipped }), data: { 'preset-offer-added': String(r.added) } });
    }
  };
  const dismissOffer = () => { markMigrated(); setOffer(null); };

  const saveView = async () => {
    if (presets.length >= MAX_PRESETS) { showToast({ text: t('presets.full', { n: MAX_PRESETS }) }); return; }
    const p = capture(view, { labelOf, sel });
    const r = await op(() => apiPost(HUB, { preset: p }));
    if (r) {
      setActiveId(p.id); writeActive(p.id);
      showToast({ text: t('presets.saved', { name: p.name }), data: { 'preset-saved': p.id } });
    }
  };

  const active = presets.find((p) => p.id === activeId) || null;
  const modified = !!active && isModified(active, view, allTabs);
  const put = (p) => op(() => apiPut(`${HUB}/${encodeURIComponent(p.id)}`, { preset: p }));
  const updatePreset = (id) => { const p = presets.find((x) => x.id === id); setMenu(null); if (p) put(updateFrom(p, view, { labelOf, sel })); };
  const renamePreset = (p) => {
    setMenu(null);
    const name = window.prompt(t('presets.renamePrompt'), p.name);
    if (name !== null) put(rename(p, name));
  };
  const deletePreset = (p) => {
    setMenu(null);
    if (!window.confirm(t('presets.deleteConfirm', { name: p.name }))) return;
    op(() => apiDelete(`${HUB}/${encodeURIComponent(p.id)}`));
    if (activeId === p.id) { setActiveId(null); writeActive(null); }
  };
  const movePreset = (p, dir) => { setMenu(null); op(() => apiPut(`${HUB}/order`, { ids: move(presets, p.id, dir).map((x) => x.id) })); };
  const toggleDefault = (p) => { setMenu(null); op(() => apiPut(`${HUB}/default`, { id: defaultId === p.id ? null : p.id })); };

  // Alt+1..9 switch, Alt+Shift+S save (Ctrl+1..9 belongs to the browser's own tab switching).
  const keyRef = useRef(null);
  keyRef.current = (e) => {
    const s = shortcutOf(e);
    if (!s) return;
    if (s.save) { e.preventDefault(); saveView(); return; }
    const p = presets[s.index];
    if (p) { e.preventDefault(); activate(p); }
  };
  useEffect(() => {
    const onKey = (e) => keyRef.current?.(e);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    if (!menu) return undefined;
    const onDoc = (e) => { if (menuRef.current && !menuRef.current.contains(e.target)) setMenu(null); };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, [menu]);

  return (
    <div className="vp" role="toolbar" aria-label={t('presets.title')} data-presets>
      <span className="vp__title">📌 {t('presets.title')}</span>
      {loaded && presets.length === 0 && <span className="vp__empty">{t('presets.empty')}</span>}
      {!loaded && <span className="vp__empty" data-presets-loading>{t('presets.loading')}</span>}
      {presets.map((p, i) => {
        const on = p.id === activeId;
        return (
          <span key={p.id} className={`vp__item${on ? ' vp__item--on' : ''}${on && modified ? ' vp__item--modified' : ''}`} ref={menu === p.id ? menuRef : undefined}>
            <button
              type="button"
              className="vp__tab"
              aria-pressed={on}
              title={`${p.name} — Alt+${i + 1}${p.id === defaultId ? ` · ${t('presets.isDefault')}` : ''}${on && modified ? ` · ${t('presets.modified')}` : ''}`}
              onClick={() => activate(p)}
              onDoubleClick={() => renamePreset(p)}
              data-preset={p.id}
              data-preset-index={i + 1}
              data-preset-modified={on && modified ? 'true' : undefined}
              data-preset-default={p.id === defaultId ? 'true' : undefined}
            >
              <span className="vp__pin" aria-hidden="true">{p.id === defaultId ? '⭐' : '🔖'}</span>
              {p.name}
              {on && modified && <span className="vp__dot" aria-label={t('presets.modified')}> •</span>}
            </button>
            <button type="button" className="vp__more" aria-label={`${t('presets.actions')}: ${p.name}`} aria-expanded={menu === p.id} onClick={() => setMenu(menu === p.id ? null : p.id)} data-preset-menu={p.id}>⋯</button>
            {menu === p.id && (
              <span className="vp__menu" role="menu">
                <button type="button" role="menuitem" onClick={() => renamePreset(p)} data-preset-rename>✎ {t('presets.rename')}</button>
                <button type="button" role="menuitem" onClick={() => updatePreset(p.id)} data-preset-update>⟳ {t('presets.update')}</button>
                <button type="button" role="menuitem" onClick={() => toggleDefault(p)} data-preset-default-toggle>{p.id === defaultId ? `☆ ${t('presets.unsetDefault')}` : `⭐ ${t('presets.setDefault')}`}</button>
                <button type="button" role="menuitem" disabled={i === 0} onClick={() => movePreset(p, -1)} data-preset-left>◀ {t('presets.moveLeft')}</button>
                <button type="button" role="menuitem" disabled={i === presets.length - 1} onClick={() => movePreset(p, 1)} data-preset-right>▶ {t('presets.moveRight')}</button>
                <button type="button" role="menuitem" className="vp__danger" onClick={() => deletePreset(p)} data-preset-delete>🗑 {t('presets.delete')}</button>
              </span>
            )}
          </span>
        );
      })}
      {modified && (
        <span className="vp__modified" data-preset-modified-actions>
          <span className="vp__modified-label">{t('presets.modified')}</span>
          <button type="button" className="vp__btn" onClick={() => updatePreset(active.id)} data-preset-update-current>⟳ {t('presets.update')}</button>
          <button type="button" className="vp__btn" onClick={() => activate(active)} data-preset-revert>↶ {t('presets.revert')}</button>
        </span>
      )}
      <button type="button" className="vp__btn vp__save" onClick={saveView} title={`${t('presets.saveHint')} — Alt+Shift+S`} data-preset-save>💾 {t('presets.save')}</button>
      {offer && (
        <span className="vp__offer" data-preset-offer={offer.length}>
          {t('presets.offer', { n: offer.length })}
          <button type="button" className="vp__btn vp__sync" onClick={addOffered} title={offer.map((p) => p.name).join(' · ')} data-preset-offer-add>＋ {t('presets.offerAdd')}</button>
          <button type="button" className="vp__btn" onClick={dismissOffer} data-preset-offer-dismiss>{t('presets.offerDismiss')}</button>
        </span>
      )}
    </div>
  );
}
