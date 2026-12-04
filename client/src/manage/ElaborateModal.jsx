import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { apiGet, apiPut } from '../api/client';
import RichEditor from './RichEditor';
import Whiteboard from './Whiteboard';
import { AUTOSAVE_MS, saveLabel, initialPane, formatAgo } from './elaborateModel';

// The elaborate idea popup (openspec elaborate-ideas, D5/D8): title in the header, a
// Document | Whiteboard switch, autosave with a visible state. Loads the full item (doc +
// scene) on open; debounces every change into one PUT with only the changed parts; flushes
// a pending save on close. The modal is portaled to <body> (the PromptExpandModal shape):
// backdrop click / Esc / × close it.

export default function ElaborateModal({ id, onClose, onSaved }) {
  const [item, setItem] = useState(null);
  const [error, setError] = useState('');
  const [pane, setPane] = useState('doc');
  const [title, setTitle] = useState('');
  const [state, setState] = useState('saved');     // saved | saving | dirty | error
  const [savedAt, setSavedAt] = useState(0);
  const [saveError, setSaveError] = useState('');
  const pending = useRef({});                      // { title?, doc?, scene? } not yet sent
  const timer = useRef(null);
  const inflight = useRef(null);
  const closedRef = useRef(false);

  useEffect(() => {
    closedRef.current = false;
    apiGet(`/elaborate/${encodeURIComponent(id)}`).then((r) => {
      setItem(r.item);
      setTitle(r.item.title || '');
      setPane(initialPane(r.item));
      setSavedAt(r.item.updatedAt || 0);
    }).catch((e) => setError(String(e?.message || e)));
    return () => { closedRef.current = true; };
  }, [id]);

  const flush = useCallback(async () => {
    if (timer.current) { clearTimeout(timer.current); timer.current = null; }
    const body = pending.current;
    if (!Object.keys(body).length) return;
    pending.current = {};
    setState('saving');
    try {
      const p = apiPut(`/elaborate/${encodeURIComponent(id)}`, body);
      inflight.current = p;
      const r = await p;
      if (!closedRef.current) {
        setSavedAt(r.item.updatedAt || Date.now());
        setState(Object.keys(pending.current).length ? 'dirty' : 'saved');
        setSaveError('');
      }
      onSaved?.(r.item);
    } catch (e) {
      // Keep the unsent parts so the next change retries them.
      pending.current = { ...body, ...pending.current };
      if (!closedRef.current) { setState('error'); setSaveError(String(e?.message || e)); }
    } finally { inflight.current = null; }
  }, [id, onSaved]);

  const queue = useCallback((patch) => {
    pending.current = { ...pending.current, ...patch };
    setState('dirty');
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(flush, AUTOSAVE_MS);
  }, [flush]);

  const close = useCallback(async () => {
    await flush();
    onClose?.();
  }, [flush, onClose]);

  // Esc closes (after flushing); unmount flushes too, so navigating away never loses a keystroke.
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape' && !e.defaultPrevented) close(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [close]);
  useEffect(() => () => { if (timer.current) { clearTimeout(timer.current); flush(); } }, [flush]);

  const onTitle = (v) => { setTitle(v); queue({ title: v }); };
  const onDoc = useCallback((doc) => queue({ doc }), [queue]);
  const onScene = useCallback((scene) => queue({ scene }), [queue]);

  const body = (
    <div className="elab-modal__backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) close(); }} data-elaborate-modal>
      <div className="elab-modal" role="dialog" aria-modal="true" aria-label={title || 'Elaborate idea'}>
        <header className="elab-modal__head">
          <input
            className="elab-modal__title"
            value={title}
            onChange={(e) => onTitle(e.target.value)}
            placeholder="Title"
            aria-label="Title"
            data-elaborate-title
          />
          {item?.originHandle && <span className="elab__origin" title="Promoted from this idea" data-elaborate-origin>from idea {item.originHandle}</span>}
          <div className="elab-modal__tabs" role="tablist">
            <button type="button" role="tab" aria-selected={pane === 'doc'} className={`elab-modal__tab${pane === 'doc' ? ' elab-modal__tab--on' : ''}`} onClick={() => setPane('doc')} data-elaborate-pane="doc">📄 Document</button>
            <button type="button" role="tab" aria-selected={pane === 'board'} className={`elab-modal__tab${pane === 'board' ? ' elab-modal__tab--on' : ''}`} onClick={() => setPane('board')} data-elaborate-pane="board">✎ Whiteboard</button>
          </div>
          <span className={`elab-modal__state elab-modal__state--${state}`} role="status" data-elaborate-save={state} title={savedAt ? `last saved ${formatAgo(savedAt)}` : ''}>
            {saveLabel(state, savedAt, saveError)}
          </span>
          <button type="button" className="elab-modal__close" onClick={close} aria-label="Close" data-elaborate-close>×</button>
        </header>
        {error && <div className="elab__err" role="alert">{error}</div>}
        {!item && !error && <div className="elab__dim elab-modal__loading">Loading…</div>}
        {item && (
          <div className="elab-modal__body">
            <div className={`elab-modal__pane${pane === 'doc' ? '' : ' elab-modal__pane--hidden'}`}>
              <RichEditor key={`doc-${item.id}`} doc={item.doc} onChange={onDoc} />
            </div>
            <div className={`elab-modal__pane${pane === 'board' ? '' : ' elab-modal__pane--hidden'}`}>
              <Whiteboard key={`board-${item.id}`} scene={item.scene} onChange={onScene} title={title} />
            </div>
          </div>
        )}
      </div>
    </div>
  );
  return createPortal(body, document.body);
}
