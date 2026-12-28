// The phone's chat with ONE repo agent and nothing else (`/remote?chat=<repoId>`): the conversation, a box to write
// in, Dictate, Send, Stop. It is the Android app's Claude tab (Glasses Desk); everything else of the harness stays on
// the big screen. Same sign-in and same API as the remote: /dock for the agent's session, /sessions/<id>/messages to
// read, POST /chat to write (the run is detached on the server; the phone drops the stream and polls).
import { useCallback, useEffect, useRef, useState } from 'react';
import { apiGet, apiPost } from '../api/client';
import MessageBubble from '../components/chat/MessageBubble';
import { chatBody, dockTabFor } from '../components/remote/remoteModel';
import '../components/chat/chat.css';

const SHOWN = 40; // the latest messages; a long conversation is not rendered whole on a phone
/** The harness appends its standing instructions to a prompt; on the phone only what was typed is shown. */
const typed = (text) => String(text || '').split(/\n+--- standing instructions ---/)[0].trim();

export default function RemoteChat({ repoId, t }) {
  const [tab, setTab] = useState(null);
  const [name, setName] = useState('');
  const [messages, setMessages] = useState([]);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState('');
  const [listening, setListening] = useState(false);
  const boxRef = useRef(null);
  const stick = useRef(true); // follow the newest message unless the reader scrolled up
  const tabRef = useRef(null); tabRef.current = tab;

  useEffect(() => { apiGet('/repos').then((r) => setName((Array.isArray(r) ? r : []).find((x) => x.id === repoId)?.name || '')).catch(() => {}); }, [repoId]);
  const poll = useCallback(async () => {
    try {
      const dock = await apiGet('/dock');
      const mine = dockTabFor(dock, repoId);
      setTab(mine);
      if (!mine?.sessionId) { setMessages([]); return; }
      const list = await apiGet(`/sessions/${encodeURIComponent(mine.sessionId)}/messages`, { repoId });
      setMessages((Array.isArray(list) ? list : []).filter((m) => (m.text || '').trim()).slice(-SHOWN));
    } catch (e) { if (e?.status === 401) setNotice(t('remote.sessionLost')); }
  }, [repoId, t]);
  useEffect(() => { poll(); const id = setInterval(poll, 3000); return () => clearInterval(id); }, [poll]);
  useEffect(() => { const el = boxRef.current; if (el && stick.current) el.scrollTop = el.scrollHeight; }, [messages]);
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
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Repo-Id': repoId },
        body: JSON.stringify(chatBody(body, { lane: 'builder', sessionId: tabRef.current?.sessionId })),
      });
      if (!res.ok) { const err = new Error(`HTTP ${res.status}`); err.status = res.status; throw err; }
      try { await res.body?.cancel(); } catch { /* already closed */ }
      setText(''); stick.current = true;
      setTimeout(poll, 600);
    } catch (e) {
      setNotice(e?.status === 409 ? t('remote.busy') : e?.status === 401 ? t('remote.sessionLost') : t('remote.sendFailed'));
    } finally { setSending(false); }
  };
  const stop = async () => { try { await apiPost('/chat/stop?lane=builder', undefined, { repoId }); setNotice(t('remote.stopped')); } catch { setNotice(t('remote.cmdFailed')); } };

  const running = tab?.status === 'running';
  return (
    <div className="rchat">
      <header className="rchat__head">
        <b>{name || t('remote.chat.agent')}</b>
        <span className={`remote__state${running ? ' is-running' : ''}`}>{running ? t('remote.running') : t('remote.idle')}</span>
      </header>
      <div className="rchat__list" ref={boxRef} onScroll={onScroll}>
        {!tab && <div className="remote__empty remote__empty--big">{t('remote.chat.noAgent')}</div>}
        {tab && !messages.length && <div className="remote__empty remote__empty--big">{t('remote.chat.empty')}</div>}
        {messages.map((m, i) => (
          <MessageBubble key={`${i}-${(m.text || '').length}`} role={(m.role || '').toLowerCase() === 'user' ? 'user' : 'assistant'} text={(m.role || '').toLowerCase() === 'user' ? typed(m.text) : m.text} actor={m.actor} />
        ))}
        {running && <div className="rchat__working">{t('remote.chat.working')}</div>}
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
