// The phone's chat with ONE repo agent and nothing else (`/remote?chat=<repoId>`): the conversation, a box to write
// in, Dictate, Send, Stop. It is the Android app's Claude tab (Glasses Desk); everything else of the harness stays on
// the big screen. Same sign-in and same API as the remote: /dock for the agent's session, /sessions/<id>/messages to
// read, POST /chat to write (the run is detached on the server).
//
// What it shows FIRST is the turn that is running (or the last one that ran), read from the run's own event stream
// (GET /chat/stream): the text as it is written, the step the agent is on, and when it was last heard from. The whole
// conversation is NOT fetched unless asked for: a long one is hundreds of megabytes on the server and was re-read every
// 3 s, which is why this page used to show an answer only when it was complete (seen 2026-12-30).
import { useCallback, useEffect, useRef, useState } from 'react';
import { apiGet, apiPost } from '../api/client';
import MessageBubble from '../components/chat/MessageBubble';
import { chatBody, dockTabFor } from '../components/remote/remoteModel';
import '../components/chat/chat.css';

const SHOWN = 40; // the latest messages; a long conversation is not rendered whole on a phone
/** The harness appends its standing instructions to a prompt; on the phone only what was typed is shown. */
const typed = (text) => String(text || '').split(/\n+--- standing instructions ---/)[0].trim();
/** A tool call in plain words: what the agent is doing right now. */
const VERB = { Read: 'reading', Bash: 'running', PowerShell: 'running', Edit: 'editing', Write: 'writing', Grep: 'searching', Glob: 'searching', Agent: 'delegating', WebFetch: 'reading the web', WebSearch: 'searching the web' };
/** A long path says little on a phone: its last two parts do. */
const brief = (summary) => { const t = String(summary || '').trim(); return /^[A-Za-z]:[\\/]|^\//.test(t) && !/\s/.test(t) ? t.split(/[\\/]/).filter(Boolean).slice(-2).join('/') : t.slice(0, 110); };
export const stepLabel = (name, summary) => `${VERB[name] || String(name || 'working').replace(/^mcp__/, '').replace(/__/g, ' · ')}${summary ? `: ${brief(summary)}` : ''}`;
const EMPTY_LIVE = { prompt: '', actor: null, text: '', step: '', steps: 0, done: false, error: '', lastAt: 0 };
/** One event of the run's stream folded into what the page shows of the turn (pure). */
export function foldLive(live, evt, now) {
  const l = { ...live, lastAt: now };
  switch (evt?.type) {
    case 'user': return { ...EMPTY_LIVE, prompt: evt.text || '', actor: evt.actor || null, lastAt: now };
    case 'token': l.text = live.text + (evt.text || ''); if (evt.text) l.step = ''; return l;
    case 'thinking': l.step = 'thinking'; return l;
    case 'tool':
      if (evt.status === 'end') { l.step = ''; return l; }
      if (evt.status === 'start') { l.steps = live.steps + 1; if (live.text && !/\n\n$/.test(live.text)) l.text = `${live.text}\n\n`; }
      l.step = stepLabel(evt.name, evt.summary); return l;
    case 'done': l.done = true; l.step = ''; return l;
    case 'error': l.done = true; l.step = ''; l.error = evt.message || 'error'; return l;
    default: return l;
  }
}
const agoWords = (ms) => { const s = Math.max(0, Math.round(ms / 1000)); return s < 3 ? 'just now' : s < 90 ? `${s} s ago` : s < 5400 ? `${Math.round(s / 60)} min ago` : `${Math.round(s / 3600)} h ago`; };

// `source` names another machine of the fleet: the same page, through this harness's relay to that machine (its dock, its
// conversation, a send, a stop). The relay carries no live stream, so the latest messages are read again every few seconds.
export default function RemoteChat({ repoId, source, t }) {
  const rel = source ? `/remote/relay/${encodeURIComponent(source)}` : '';
  const [tab, setTab] = useState(null);
  const [name, setName] = useState('');
  const [messages, setMessages] = useState([]);   // the earlier conversation: only after "Load earlier messages"
  const [earlier, setEarlier] = useState('none');  // none | loading | loaded | failed
  const [live, setLive] = useState(EMPTY_LIVE);
  const [, setTick] = useState(0);
  const liveRef = useRef(EMPTY_LIVE); const seqRef = useRef(0); const resetRef = useRef(false); const okAt = useRef(0);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState('');
  const [listening, setListening] = useState(false);
  const boxRef = useRef(null);
  const stick = useRef(true); // follow the newest message unless the reader scrolled up
  const tabRef = useRef(null); tabRef.current = tab;

  useEffect(() => { if (source) return; apiGet('/repos').then((r) => setName((Array.isArray(r) ? r : []).find((x) => x.id === repoId)?.name || '')).catch(() => {}); }, [repoId, source]);
  // light and often: is the agent running, and which conversation is its main one
  const poll = useCallback(async () => {
    try { const tb = dockTabFor(await apiGet(`${rel}/dock`), repoId); setTab(tb); if (source && tb) setName(tb.repoName || tb.name || ''); okAt.current = Date.now(); }
    catch (e) { if (e?.status === 401) setNotice(t('remote.sessionLost')); }
  }, [repoId, t, rel, source]);
  useEffect(() => { poll(); const id = setInterval(poll, source ? 4000 : 2500); return () => clearInterval(id); }, [poll]);
  // The page sits loaded behind the app's other tabs, where the phone may pause it: the moment it is looked at again it
  // asks at once, so what it shows is not minutes old (seen 2026-12-30: "running" shown while the agent was idle).
  useEffect(() => { const on = () => { if (document.visibilityState === 'visible') poll(); }; document.addEventListener('visibilitychange', on); window.addEventListener('focus', on); return () => { document.removeEventListener('visibilitychange', on); window.removeEventListener('focus', on); }; }, [poll]);
  // once a second: the "heard from" line counts on, and a reader who is at the end stays at the end (the page is
  // loaded while its tab is still hidden, where nothing has a height yet, so one scroll at load is not enough)
  useEffect(() => { const id = setInterval(() => { setTick((n) => n + 1); const el = boxRef.current; if (el && stick.current) el.scrollTop = el.scrollHeight; }, 1000); return () => clearInterval(id); }, []);
  // heavy and only on request: the conversation before this turn
  const loadEarlier = useCallback(async () => {
    const sid = tabRef.current?.sessionId; if (!sid) return;
    setEarlier('loading');
    try {
      const list = await apiGet(`${rel}/sessions/${encodeURIComponent(sid)}/messages`, { repoId });
      setMessages((Array.isArray(list) ? list : []).filter((m) => (m.text || '').trim()).slice(-SHOWN)); setEarlier('loaded');
    } catch { setEarlier('failed'); }
  }, [repoId, rel]);
  // another machine's agent: no stream through the relay, so its latest messages are read again while the page is looked at
  // (every 4 s while it runs, every 20 s when it does not)
  const sid = tab?.sessionId || ''; const peerRunning = tab?.status === 'running';
  useEffect(() => {
    if (!source || !sid) return undefined;
    let dead = false;
    const read = async () => {
      if (document.hidden) return;
      try {
        const list = await apiGet(`${rel}/sessions/${encodeURIComponent(sid)}/messages`, { repoId });
        if (!dead) { setMessages((Array.isArray(list) ? list : []).filter((m) => (m.text || '').trim()).slice(-SHOWN)); setEarlier('loaded'); }
      } catch { /* the next reading tries again */ }
    };
    read(); const id = setInterval(read, peerRunning ? 4000 : 20000);
    return () => { dead = true; clearInterval(id); };
  }, [source, sid, peerRunning, rel, repoId]);
  // the turn itself, live: the run's stream is replayed from its start and then followed; when it ends the page
  // looks again every few seconds, so the next turn (started here, by a loop, or from another screen) appears by itself
  useEffect(() => {
    if (source) return undefined;
    let stop = false; const ctl = new AbortController();
    const apply = (evt) => {
      if (evt.seq != null) { if (evt.seq <= seqRef.current) return; seqRef.current = evt.seq; }
      liveRef.current = foldLive(liveRef.current, evt, Date.now()); setLive(liveRef.current);
    };
    const attach = async () => {
      if (resetRef.current) { resetRef.current = false; seqRef.current = 0; }
      const res = await fetch(`/api/chat/stream?lane=builder&after=${seqRef.current}`, { headers: { 'X-Repo-Id': repoId }, signal: ctl.signal });
      if (res.status === 401) { setNotice(t('remote.sessionLost')); return; }
      if (!res.ok || !res.body) return;
      const reader = res.body.getReader(); const dec = new TextDecoder(); let buf = '';
      for (;;) {
        const { done, value } = await reader.read(); if (done) break;
        buf += dec.decode(value, { stream: true });
        let cut;
        while ((cut = buf.indexOf('\n\n')) >= 0) {
          const frame = buf.slice(0, cut); buf = buf.slice(cut + 2);
          for (const line of frame.split('\n')) if (line.startsWith('data:')) { try { apply(JSON.parse(line.slice(5).trim())); } catch { /* a partial or foreign line */ } }
        }
      }
    };
    (async () => { while (!stop) { try { await attach(); } catch { /* offline for a moment */ } if (stop) break; await new Promise((r) => setTimeout(r, 2500)); } })();
    return () => { stop = true; ctl.abort(); };
  }, [repoId, t, source]);
  // a new run numbers its events from 1 again: when the agent starts running after a finished turn, read from the start
  const runningNow = tab?.status === 'running';
  useEffect(() => { if (runningNow && liveRef.current.done) { resetRef.current = true; liveRef.current = EMPTY_LIVE; setLive(EMPTY_LIVE); } }, [runningNow]);
  useEffect(() => { const el = boxRef.current; if (el && stick.current) el.scrollTop = el.scrollHeight; }, [messages, live.text, live.step, live.prompt]);
  const onScroll = (e) => { const el = e.currentTarget; stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80; };

  const canDictate = typeof window !== 'undefined' && !!(window.GlassesDesk?.dictate || window.SpeechRecognition || window.webkitSpeechRecognition);
  useEffect(() => {
    window.__remoteDictated = (said) => { setListening(false); if (said) setText((cur) => (cur ? `${cur.replace(/\s+$/, '')} ` : '') + said); };
    return () => { delete window.__remoteDictated; };
  }, []);
  const dictate = () => {
    if (window.GlassesDesk?.dictate) { setListening(true); window.GlassesDesk.dictate(); setTimeout(() => setListening(false), 20000); return; }
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) return;
    const r = new SR(); r.lang = navigator.language; r.interimResults = false;
    r.onresult = (e) => window.__remoteDictated?.(e.results?.[0]?.[0]?.transcript || '');
    r.onerror = () => setListening(false); r.onend = () => setListening(false);
    setListening(true);
    try { r.start(); } catch { setListening(false); }
  };

  const send = async () => {
    const body = text.trim();
    if (!body || sending) return;
    setSending(true); setNotice('');
    try {
      const res = await fetch(`/api${rel}/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Repo-Id': repoId },
        body: JSON.stringify(chatBody(body, { lane: 'builder', sessionId: tabRef.current?.sessionId })),
      });
      if (!res.ok) { const err = new Error(`HTTP ${res.status}`); err.status = res.status; throw err; }
      try { await res.body?.cancel(); } catch { /* already closed */ }
      setText(''); stick.current = true;
      if (source) setMessages((m) => [...m, { role: 'user', text: body }]);
      else { resetRef.current = true; liveRef.current = { ...EMPTY_LIVE, prompt: body, lastAt: Date.now() }; setLive(liveRef.current); }   // the new turn: shown at once, then filled by its stream
      setTimeout(poll, 600);
    } catch (e) {
      setNotice(e?.status === 409 ? t('remote.busy') : e?.status === 401 ? t('remote.sessionLost') : t('remote.sendFailed'));
    } finally { setSending(false); }
  };
  const stop = async () => { try { await apiPost(`${rel}/chat/stop?lane=builder`, undefined, { repoId }); setNotice(t('remote.stopped')); } catch { setNotice(t('remote.cmdFailed')); } };

  // Three things are told apart, never guessed: the harness says it runs and the turn's own stream has not ended (working);
  // the harness has not answered this page for a while (no connection: whatever was shown may be old); otherwise idle.
  const offline = okAt.current > 0 && Date.now() - okAt.current > 9000;
  const running = !offline && tab?.status === 'running' && (!!source || !(live.done && Date.now() - live.lastAt > 5000));
  const silentMs = !source && running && live.lastAt ? Date.now() - live.lastAt : 0;
  const heard = live.lastAt ? agoWords(Date.now() - live.lastAt) : '';
  const hasTurn = !!(live.prompt || live.text || live.step);
  return (
    <div className="rchat">
      <header className="rchat__head">
        <b>{name || t('remote.chat.agent')}</b>
        <span className={`remote__state${running ? ' is-running' : ''}`}>{offline ? t('remote.chat.offline') : running ? t('remote.running') : t('remote.idle')}</span>
      </header>
      <div className={`rchat__live${running ? ' is-running' : ''}${offline || silentMs > 120000 ? ' is-stale' : ''}`} data-live>
        {offline
          ? <><b>{t('remote.chat.offlineLong')}</b><small>{t('remote.chat.offlineSince').replace('{ago}', agoWords(Date.now() - okAt.current))}</small></>
          : running && silentMs > 120000
          ? <><b>{t('remote.chat.silent').replace('{ago}', agoWords(silentMs))}</b><small>{live.step || t('remote.chat.silentHint')}</small></>
          : running
          ? (source ? <b>{t('remote.chat.working')}</b> : <><b>{live.step || t('remote.chat.writing')}</b><small>{live.steps > 0 ? `${t('remote.chat.steps').replace('{n}', live.steps)} · ` : ''}{heard ? t('remote.chat.heard').replace('{ago}', heard) : t('remote.chat.connecting')}</small></>)
          : <><b>{t('remote.chat.notWorking')}</b><small>{heard ? t('remote.chat.heard').replace('{ago}', heard) : ''}</small></>}
      </div>
      <div className="rchat__list" ref={boxRef} onScroll={onScroll}>
        {!tab && <div className="remote__empty remote__empty--big">{t('remote.chat.noAgent')}</div>}
        {tab && !source && earlier !== 'loaded' && <button type="button" className="rchat__earlier" onClick={loadEarlier} disabled={earlier === 'loading'}>{earlier === 'loading' ? t('remote.chat.loadingEarlier') : earlier === 'failed' ? t('remote.chat.earlierFailed') : t('remote.chat.loadEarlier')}</button>}
        {earlier === 'loaded' && messages.map((m, i) => (
          <MessageBubble key={`${i}-${(m.text || '').length}`} role={(m.role || '').toLowerCase() === 'user' ? 'user' : 'assistant'} text={(m.role || '').toLowerCase() === 'user' ? typed(m.text) : m.text} actor={m.actor} />
        ))}
        {!source && earlier === 'loaded' && hasTurn && <div className="rchat__sep">{t('remote.chat.thisTurn')}</div>}
        {tab && !hasTurn && earlier !== 'loaded' && <div className="remote__empty remote__empty--big">{t('remote.chat.noTurn')}</div>}
        {live.prompt && <MessageBubble role="user" text={typed(live.prompt)} actor={live.actor} />}
        {live.text && <MessageBubble role="assistant" text={live.text} />}
        {live.error && <div className="rchat__notice" role="status">{live.error}</div>}
        {running && <div className="rchat__working">{live.step || t('remote.chat.working')}</div>}
      </div>
      {notice && <div className="rchat__notice" role="status">{notice}</div>}
      <div className="rchat__compose">
        <textarea className="rchat__box" rows={3} value={text} onChange={(e) => setText(e.target.value)} placeholder={t('remote.chat.placeholder')} disabled={sending} />
        <div className="rchat__row">
          {canDictate && <button type="button" className={`remote__btn remote__mic${listening ? ' is-on' : ''}`} onClick={dictate}>🎤 {listening ? t('remote.listening') : t('remote.dictate')}</button>}
          <button type="button" className="remote__btn remote__btn--danger" onClick={stop} disabled={!running}>{t('remote.stop')}</button>
          <button type="button" className="remote__btn remote__btn--primary rchat__send" onClick={send} disabled={sending || !text.trim()} data-send>{sending ? t('remote.sending') : t('remote.send')}</button>
        </div>
      </div>
    </div>
  );
}
