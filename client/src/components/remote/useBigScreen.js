// The big-screen listener (openspec sofa-mode, design D2). While this tab is a big screen it polls
// GET /api/remote/commands after the last seq it handled, runs each command through the dispatch
// table, and heartbeats what it shows to POST /api/remote/screens so the phone can say "projector is
// showing: …". Whether on or off, it installs `window.claudewebRemote(cmd)` — the hook an embedding
// host (the living-room WebView2 presenter) calls directly, no polling needed.
import { useCallback, useEffect, useRef, useState } from 'react';
import { apiGet, apiPost } from '../../api/client';
import { harnessRootFromLocation } from '../../manage/harnessLink.js';
import {
  BIG_SCREEN_KEY, SCREEN_ID_KEY, SEQ_KEY, createDispatcher, detectBundle, staleCommand, readBigScreen, restoreZoom, reconcileSeq,
} from './remoteDispatch.js';

const POLL_MS = 1000;
const HEARTBEAT_MS = 5000;

function screenId() {
  try {
    let id = sessionStorage.getItem(SCREEN_ID_KEY);
    if (!id) { id = Math.random().toString(36).slice(2, 10); sessionStorage.setItem(SCREEN_ID_KEY, id); }
    return id;
  } catch { return 'screen'; }
}

/**
 * `activeAgent` / `activeRepoId` / `view`: what this tab shows (for the heartbeat and for `stop`);
 * `navigate`: the SPA router's navigate when the page is the studio (null in the Management App).
 * Returns { on, name, setOn, health, lastOutcome, pairNew }.
 */
/**
 * The heartbeat's url carries how the page is really shown, as a #vp= fragment the server passes through untouched:
 * `#vp=<css width>x<css height>@<device pixel ratio>z<page zoom><d|m>` (d = desktop site, m = mobile). The phone app
 * (Glasses Desk, its Display tab) reads it to check the screen in the glasses looks like the desktop, and to repair it.
 */
export function withViewport(href, win = window, doc = document) {
  try {
    const zoom = Number(doc.body?.style?.zoom) || 1;
    const mobile = /Mobile|Android/.test(win.navigator?.userAgent || '') ? 'm' : 'd';
    return `${String(href).split('#')[0]}#vp=${Math.round(win.innerWidth)}x${Math.round(win.innerHeight)}@${Math.round(win.devicePixelRatio * 100) / 100}z${zoom}${mobile}`;
  } catch { return href; }
}

export function useBigScreen({ activeAgent = null, activeRepoId = null, view = null, navigate = null, layout = null } = {}) {
  const [{ on, name }, setState] = useState(() => (typeof window === 'undefined' ? { on: false, name: '' } : readBigScreen(window.localStorage, window.location.search)));
  const [health, setHealth] = useState('ok'); // ok | warn
  const [lastOutcome, setLastOutcome] = useState('');
  const live = useRef({ activeAgent, activeRepoId, view, navigate, layout });
  live.current = { activeAgent, activeRepoId, view, navigate, layout };
  const selfRepo = useRef(null);
  const dispatchRef = useRef(null);

  // The dispatcher and the hook — installed once per page, on or off.
  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    restoreZoom(window, document);
    // The self repo id resolves once; the dispatcher AWAITS it, so an open-view polled in the first
    // second after a page load (the tab just hopped home) waits for it instead of being lost.
    const reposReady = apiGet('/repos').then((list) => { selfRepo.current = (Array.isArray(list) ? list : []).find((r) => r.isSelf)?.id || null; }).catch(() => {});
    const dispatch = createDispatcher({
      win: window,
      doc: document,
      root: harnessRootFromLocation(),
      bundle: detectBundle(window.location.pathname),
      screenName: name || 'big screen',
      selfRepoId: () => reposReady.then(() => selfRepo.current),
      activeRepoId: () => live.current.activeRepoId,
      navigate: (p) => live.current.navigate?.(p),
      post: apiPost,
    });
    dispatchRef.current = dispatch;
    const hook = async (cmd) => { const out = await dispatch(cmd); setLastOutcome(out); return out; };
    window.claudewebRemote = hook;
    return () => { if (window.claudewebRemote === hook) delete window.claudewebRemote; };
  }, [name]);

  // Polling + heartbeat while on.
  useEffect(() => {
    if (!on || typeof window === 'undefined') return undefined;
    let stopped = false;
    let seq = -1;
    try { const s = Number(sessionStorage.getItem(SEQ_KEY)); if (Number.isFinite(s) && s >= 0) seq = s; } catch { /* private mode */ }
    const id = screenId();
    // A page nobody can see is not the screen (seen 2026-12-29: a harness tab left open behind the visible one in the
    // glasses' Chrome kept announcing itself as "glasses" and ran the phone's commands where nobody saw them, while
    // the visible page, on another machine, never heard them). Hidden: no heartbeat, no commands; it resumes when shown.
    const hidden = () => typeof document !== 'undefined' && document.visibilityState === 'hidden';
    const beat = () => hidden() ? Promise.resolve() : apiPost('/remote/screens', {
      id, name: name || 'big screen', url: withViewport(window.location.href),
      activeAgent: live.current.activeAgent, view: live.current.view, layout: live.current.layout,
    }).catch(() => {});
    const poll = async () => {
      if (stopped || hidden()) return;
      try {
        const r = await apiGet(`/remote/commands?after=${seq}`);
        if (stopped) return;
        setHealth('ok');
        const cmds = Array.isArray(r?.commands) ? r.commands : [];
        for (const c of cmds) {
          seq = c.seq;
          try { sessionStorage.setItem(SEQ_KEY, String(seq)); } catch { /* private mode */ }
          if (staleCommand(c, Date.now())) { setLastOutcome(`${c.type}: skipped, it waited too long (nobody was listening when it was sent)`); continue; }
          const out = await dispatchRef.current?.(c);
          if (out) setLastOutcome(out);
        }
        // Catch up (a fresh listener), or ADOPT a lower seq after a harness restart — otherwise the
        // tab waits for seq > its stale watermark and never hears the phone again (seen 2026-10-09).
        const next = reconcileSeq(seq, r?.seq, cmds.map((c) => c.seq));
        if (next !== seq) {
          seq = next;
          try { sessionStorage.setItem(SEQ_KEY, String(seq)); } catch { /* private mode */ }
        }
      } catch { setHealth('warn'); }
    };
    beat();
    poll();
    // a change of the screen's scale or the page's zoom is reported at once, not at the next beat (the phone waits on it)
    const onResize = () => { clearTimeout(onResize.t); onResize.t = setTimeout(beat, 400); };
    window.addEventListener('resize', onResize);
    const pollTimer = setInterval(poll, POLL_MS);
    const beatTimer = setInterval(beat, HEARTBEAT_MS);
    return () => { stopped = true; clearInterval(pollTimer); clearInterval(beatTimer); window.removeEventListener('resize', onResize); clearTimeout(onResize.t); };
  }, [on, name]);

  const setOn = useCallback((next, nextName) => {
    const nm = next ? (nextName || name || 'big screen') : '';
    try { window.localStorage.setItem(BIG_SCREEN_KEY, nm); } catch { /* private mode */ }
    if (!next) { try { sessionStorage.removeItem(SEQ_KEY); } catch { /* private mode */ } }
    setState({ on: !!next, name: nm });
  }, [name]);

  const pairNew = useCallback(() => apiPost('/remote/pair/new'), []);

  return { on, name, setOn, health, lastOutcome, pairNew };
}
