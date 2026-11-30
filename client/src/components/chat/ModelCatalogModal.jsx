import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useT } from '../../i18n/LanguageContext';
import { CLAUDE, CODEX, OTHER, moveEntry, normalizeCatalog, providerOf } from './models';
import { ensureModelCatalog, saveModelCatalog, useModelCatalog } from './modelCatalogStore';

// "Manage models…" (openspec editable-model-list): the dialog the model dropdown's last entry
// opens. A table of the harness's catalogue — label, id, provider, notes — with add, edit in
// place, remove, ▲ / ▼ reorder and a radio for the default; Save PUTs the whole list and
// every open dropdown on the page follows (modelCatalogStore). Reuses the prompt-mgr modal
// shell (backdrop + portal to <body>). Per harness: a peer edits its own list (or copies
// models.json) — nothing syncs settings between machines.
export default function ModelCatalogModal({ onClose, current = null }) {
  const { t } = useT();
  const catalog = useModelCatalog();
  const [rows, setRows] = useState(null);
  const [defaultId, setDefaultId] = useState('');
  const [add, setAdd] = useState({ id: '', label: '', notes: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  // Open = refetch (another device may have edited), then seed the draft from the catalogue.
  useEffect(() => { ensureModelCatalog(); }, []);
  useEffect(() => {
    if (rows !== null) return;
    setRows(catalog.models.map((m) => ({ ...m, notes: m.notes || '' })));
    setDefaultId(catalog.defaultId);
  }, [catalog, rows]);
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  if (rows === null) return null;

  const preview = normalizeCatalog({ models: rows, defaultId });
  const dirty = JSON.stringify({ m: rows.map((r) => [r.id, r.label, r.provider, r.notes || null]), d: defaultId })
    !== JSON.stringify({ m: catalog.models.map((r) => [r.id, r.label, r.provider, r.notes || null]), d: catalog.defaultId });
  const patch = (i, p) => setRows(rows.map((r, j) => (j === i ? { ...r, ...p } : r)));
  const remove = (i) => setRows(rows.filter((_, j) => j !== i));
  const move = (i, d) => setRows(moveEntry(rows, i, i + d));
  const addRow = (e) => {
    e?.preventDefault();
    const id = add.id.trim();
    if (!id) return;
    if (rows.some((r) => r.id === id)) { setError(t('model.manage.dupe', { id })); return; }
    setRows([...rows, { id, label: add.label.trim() || id, provider: providerOf(id) || OTHER, notes: add.notes.trim() }]);
    setAdd({ id: '', label: '', notes: '' });
    setError('');
  };
  const save = async () => {
    const n = normalizeCatalog({ models: rows, defaultId });
    if (n.error) { setError(n.error); return; }
    setBusy(true); setError('');
    try { await saveModelCatalog({ models: n.models, defaultId: n.defaultId }); onClose(); }
    catch (e) { setError(String(e?.message || e)); }
    setBusy(false);
  };

  return createPortal(
    <div className="prompt-mgr-backdrop" onClick={onClose}>
      <div className="prompt-mgr model-mgr" role="dialog" aria-modal="true" aria-label={t('model.manage.title')} onClick={(e) => e.stopPropagation()} data-model-manager>
        <div className="prompt-mgr__head">
          <span className="prompt-mgr__title">{t('model.manage.title')}</span>
          <button type="button" className="prompt-mgr__close" onClick={onClose} aria-label={t('common.close')}>&times;</button>
        </div>
        <p className="prompt-mgr__formhint">{t('model.manage.hint')}</p>

        <table className="model-mgr__table" data-model-rows>
          <thead>
            <tr>
              <th className="model-mgr__th-default" title={t('model.manage.defaultTitle')}>{t('model.manage.default')}</th>
              <th>{t('model.manage.label')}</th>
              <th>{t('model.manage.id')}</th>
              <th>{t('model.manage.provider')}</th>
              <th>{t('model.manage.notes')}</th>
              <th aria-label={t('model.manage.actions')} />
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={`${i}-${r.id}`} className={`model-mgr__row${r.id === current ? ' model-mgr__row--current' : ''}`} data-model-row={r.id}>
                <td className="model-mgr__default"><input type="radio" name="model-default" checked={defaultId === r.id} onChange={() => setDefaultId(r.id)} aria-label={t('model.manage.makeDefault', { id: r.id })} data-model-default={r.id} /></td>
                <td><input className="model-mgr__in" value={r.label} onChange={(e) => patch(i, { label: e.target.value })} aria-label={t('model.manage.label')} data-model-label={r.id} /></td>
                <td><input className="model-mgr__in model-mgr__in--id" value={r.id} onChange={(e) => patch(i, { id: e.target.value })} aria-label={t('model.manage.id')} spellCheck={false} data-model-id-input /></td>
                <td>
                  <select className="model-mgr__in model-mgr__in--prov" value={r.provider || providerOf(r.id) || OTHER} onChange={(e) => patch(i, { provider: e.target.value })} aria-label={t('model.manage.provider')} data-model-provider={r.id}>
                    <option value={CLAUDE}>claude</option>
                    <option value={CODEX}>codex</option>
                    <option value={OTHER}>other</option>
                  </select>
                </td>
                <td><input className="model-mgr__in" value={r.notes || ''} onChange={(e) => patch(i, { notes: e.target.value })} placeholder={t('model.manage.notesPlaceholder')} aria-label={t('model.manage.notes')} data-model-notes={r.id} /></td>
                <td className="model-mgr__acts">
                  <button type="button" className="prompt-mgr__item-btn" onClick={() => move(i, -1)} disabled={i === 0} aria-label={t('model.manage.up')} title={t('model.manage.up')} data-model-up={r.id}>▲</button>
                  <button type="button" className="prompt-mgr__item-btn" onClick={() => move(i, 1)} disabled={i === rows.length - 1} aria-label={t('model.manage.down')} title={t('model.manage.down')} data-model-down={r.id}>▼</button>
                  <button type="button" className="prompt-mgr__item-btn" onClick={() => remove(i)} aria-label={t('model.manage.remove')} title={t('model.manage.remove')} data-model-remove={r.id}>✕</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        <form className="model-mgr__add" onSubmit={addRow} data-model-add>
          <input className="model-mgr__in model-mgr__in--id" value={add.id} onChange={(e) => setAdd({ ...add, id: e.target.value })} placeholder={t('model.manage.addIdPlaceholder')} aria-label={t('model.manage.id')} spellCheck={false} data-model-add-id />
          <input className="model-mgr__in" value={add.label} onChange={(e) => setAdd({ ...add, label: e.target.value })} placeholder={t('model.manage.addLabelPlaceholder')} aria-label={t('model.manage.label')} data-model-add-label />
          <input className="model-mgr__in" value={add.notes} onChange={(e) => setAdd({ ...add, notes: e.target.value })} placeholder={t('model.manage.notesPlaceholder')} aria-label={t('model.manage.notes')} data-model-add-notes />
          <button type="submit" className="prompt-mgr__save" disabled={!add.id.trim()} data-model-add-submit>{t('model.manage.add')}</button>
        </form>

        {(error || preview.error) && <p className="prompt-mgr__error" role="alert" data-model-error>{error || preview.error}</p>}
        <p className="model-mgr__note">{t('model.manage.fleetNote')}</p>

        <div className="prompt-mgr__actions">
          <button type="button" className="prompt-mgr__save" onClick={save} disabled={busy || !dirty || !!preview.error} data-model-save>{busy ? '…' : t('model.manage.save')}</button>
          <button type="button" className="prompt-mgr__cancel" onClick={onClose} data-model-cancel>{t('model.manage.cancel')}</button>
          <span className="model-mgr__count">{t('model.manage.count', { n: rows.length })}</span>
        </div>
      </div>
    </div>,
    document.body,
  );
}
