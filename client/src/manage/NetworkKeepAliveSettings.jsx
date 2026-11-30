import { useEffect, useState } from 'react';
import { apiGet, apiPost, apiPut } from '../api/client';
import { useT } from '../i18n/LanguageContext';

// Settings → Network keep-alive (openspec wifi-keepalive): THIS computer stays on its required
// Wi-Fi network. The loop lives in the harness process (WifiKeepAliveService): every interval it
// reads `netsh wlan show interfaces`; off the network it runs `netsh wlan connect name=<profile>`,
// waits, re-checks, backs off, and — if allowed and the harness is elevated — toggles the adapter
// after N failed tries. Off by default on every machine. Saved on this harness (PUT
// /api/network/keepalive); the state rides the fleet describe to the hub's Status tab and the
// arch's list_machines.

const PHASE = {
  ok: { tone: 'ok', glyph: '●' },
  reconnecting: { tone: 'warn', glyph: '◐' },
  down: { tone: 'bad', glyph: '●' },
  disabled: { tone: 'muted', glyph: '○' },
  unsupported: { tone: 'muted', glyph: '—' },
};
const ago = (ms, now = Date.now()) => {
  if (!ms) return '—';
  const s = Math.max(0, Math.round((now - ms) / 1000));
  if (s < 60) return `${s} s ago`;
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return `${Math.round(s / 86400)} d ago`;
};
const forDuration = (ms, now = Date.now()) => {
  if (!ms) return '—';
  const s = Math.max(0, Math.round((now - ms) / 1000));
  if (s < 60) return `${s} s`;
  if (s < 3600) return `${Math.round(s / 60)} min`;
  if (s < 86400) return `${(s / 3600).toFixed(1)} h`;
  return `${(s / 86400).toFixed(1)} d`;
};
const clock = (ms) => (ms ? new Date(ms).toLocaleTimeString() : '—');

const fromSettings = (s) => ({
  enabled: !!s.enabled, ssid: s.ssid || '', profileName: s.profileName || '', intervalSeconds: s.intervalSeconds || 30,
  minBackoffSeconds: s.minBackoffSeconds || 5, maxBackoffSeconds: s.maxBackoffSeconds || 60,
  adapterResetEnabled: !!s.adapterResetEnabled, resetAfterFailures: s.resetAfterFailures || 3, adapterName: s.adapterName || '',
  reachabilityEnabled: !!s.reachabilityEnabled, reachabilityTarget: s.reachabilityTarget || '', reachabilityTimeoutMs: s.reachabilityTimeoutMs || 2500,
});

export default function NetworkKeepAliveSettings() {
  const { t } = useT();
  const [data, setData] = useState(null);
  const [draft, setDraft] = useState(null);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState('');
  const [logOpen, setLogOpen] = useState(false);

  const take = (d) => { setData(d); setDraft((cur) => cur || fromSettings(d.settings)); };
  const load = () => apiGet('/network/keepalive').then(take).catch((e) => setError(String(e?.message || e)));
  useEffect(() => { load(); const id = setInterval(() => apiGet('/network/keepalive').then(setData).catch(() => {}), 5000); return () => clearInterval(id); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!note) return undefined; const id = setTimeout(() => setNote(''), 6000); return () => clearTimeout(id); }, [note]);

  if (!data || !draft) {
    return <section className="ms__sec" data-settings-wifi><h3 className="mg__status-h">📶 {t('wifi.title')}</h3>{error ? <div className="ms__err">{error}</div> : <span className="ms__dim">…</span>}</section>;
  }

  const saved = fromSettings(data.settings);
  const dirty = JSON.stringify(saved) !== JSON.stringify(draft);
  const set = (patch) => setDraft({ ...draft, ...patch });
  const st = data.status || {};
  const caps = data.capabilities || {};
  const ph = PHASE[st.phase] || PHASE.disabled;
  const num = (v, lo, hi) => Math.max(lo, Math.min(hi, Number(v) || lo));

  const act = async (what, fn) => {
    setBusy(what); setError('');
    try { const d = await fn(); setData(d); setDraft(fromSettings(d.settings)); setNote(t(`wifi.${what}Done`)); }
    catch (e) { setError(String(e?.message || e)); }
    setBusy('');
  };
  const save = () => act('save', () => apiPut('/network/keepalive', draft));
  const reconnect = () => act('reconnect', () => apiPost('/network/keepalive/reconnect', {}));
  const check = () => act('check', () => apiPost('/network/keepalive/check', {}));

  return (
    <section className="ms__sec ms__wifi" aria-label={t('wifi.title')} data-settings-wifi>
      <h3 className="mg__status-h">📶 {t('wifi.title')}</h3>
      <p className="ms__lead">{t('wifi.lead')}</p>

      {/* The status, first: what the loop sees right now. */}
      <div className={`ms__wifi-status ms__wifi-status--${ph.tone}`} data-wifi-status={st.phase || 'disabled'}>
        <span className="ms__wifi-glyph" aria-hidden="true">{ph.glyph}</span>
        <span className="ms__wifi-phase" data-wifi-phase>{t(`wifi.phase.${st.phase || 'disabled'}`)}</span>
        <span className="ms__dim" data-wifi-current>
          {st.currentSsid ? t('wifi.onSsid', { ssid: st.currentSsid, signal: st.signal != null ? ` · ${st.signal}%` : '' }) : st.wlanState ? t(`wifi.wlan.${st.wlanState}`) : ''}
        </span>
        {st.phase === 'ok' && st.connectedSince && <span className="ms__dim">· {t('wifi.connectedFor', { for: forDuration(st.connectedSince) })}</span>}
        {st.phase !== 'ok' && st.nextAttemptAt && st.enabled && <span className="ms__dim">· {t('wifi.nextTry', { at: clock(st.nextAttemptAt), backoff: st.backoffSeconds })}</span>}
      </div>
      <dl className="ms__wifi-facts" data-wifi-facts>
        <div><dt>{t('wifi.factRequired')}</dt><dd>{st.requiredSsid || '—'}</dd></div>
        <div><dt>{t('wifi.factCurrent')}</dt><dd>{st.currentSsid || '—'}</dd></div>
        <div><dt>{t('wifi.factSince')}</dt><dd title={clock(st.connectedSince)}>{st.connectedSince ? forDuration(st.connectedSince) : '—'}</dd></div>
        <div><dt>{t('wifi.factLastDrop')}</dt><dd title={clock(st.lastDropAt)} data-wifi-last-drop>{ago(st.lastDropAt)}</dd></div>
        <div><dt>{t('wifi.factLastAttempt')}</dt><dd title={clock(st.lastAttemptAt)} data-wifi-last-attempt>{st.lastAttemptAt ? `${ago(st.lastAttemptAt)} — ${st.lastAttemptResult || ''}` : (st.lastAttemptResult || '—')}</dd></div>
        <div><dt>{t('wifi.factDrops')}</dt><dd data-wifi-drops>{st.dropsLast24h ?? 0}</dd></div>
        <div><dt>{t('wifi.factReach')}</dt><dd>{st.reachability || '—'}</dd></div>
        <div><dt>{t('wifi.factChecked')}</dt><dd>{ago(st.lastTickAt)}</dd></div>
      </dl>
      <div className="ms__row">
        <button type="button" className="ms__btn ms__btn--primary" disabled={!!busy || !saved.enabled} onClick={reconnect} title={saved.enabled ? t('wifi.reconnectTitle') : t('wifi.enableFirst')} data-wifi-reconnect>{busy === 'reconnect' ? '…' : t('wifi.reconnectNow')}</button>
        <button type="button" className="ms__btn" disabled={!!busy || !saved.enabled} onClick={check} data-wifi-check>{busy === 'check' ? '…' : t('wifi.checkNow')}</button>
        <span className="ms__dim">{caps.elevated ? t('wifi.elevatedYes') : t('wifi.elevatedNo')}</span>
      </div>

      {/* The settings. */}
      <div className="ms__screens" data-wifi-fields>
        <label className="ms__check">
          <input type="checkbox" checked={draft.enabled} onChange={(e) => set({ enabled: e.target.checked })} data-wifi-enabled />
          <span>{t('wifi.enable')}</span>
          <span className="ms__dim">{t('wifi.enableHint')}</span>
        </label>
        <label className="ms__field">
          <span className="ms__label">{t('wifi.ssid')}</span>
          <input value={draft.ssid} onChange={(e) => set({ ssid: e.target.value })} placeholder="mirkoshome" data-wifi-ssid />
          <span className="ms__dim">{t('wifi.ssidHint')}</span>
        </label>
        <label className="ms__field">
          <span className="ms__label">{t('wifi.profile')}</span>
          <input value={draft.profileName} onChange={(e) => set({ profileName: e.target.value })} placeholder={draft.ssid || 'mirkoshome'} data-wifi-profile />
          <span className="ms__dim">{t('wifi.profileHint')}</span>
        </label>
        <label className="ms__field">
          <span className="ms__label">{t('wifi.interval')}</span>
          <input type="number" min="5" max="3600" value={draft.intervalSeconds} onChange={(e) => set({ intervalSeconds: num(e.target.value, 5, 3600) })} data-wifi-interval />
          <span className="ms__dim">{t('wifi.intervalHint')}</span>
        </label>
        <label className="ms__field">
          <span className="ms__label">{t('wifi.backoff')}</span>
          <span className="ms__wifi-pair">
            <input type="number" min="1" max="600" value={draft.minBackoffSeconds} onChange={(e) => set({ minBackoffSeconds: num(e.target.value, 1, 600) })} data-wifi-backoff-min />
            <span className="ms__dim">→</span>
            <input type="number" min="1" max="3600" value={draft.maxBackoffSeconds} onChange={(e) => set({ maxBackoffSeconds: num(e.target.value, 1, 3600) })} data-wifi-backoff-max />
          </span>
          <span className="ms__dim">{t('wifi.backoffHint')}</span>
        </label>
        <label className="ms__check">
          <input type="checkbox" checked={draft.adapterResetEnabled} onChange={(e) => set({ adapterResetEnabled: e.target.checked })} data-wifi-reset />
          <span>{t('wifi.reset', { n: draft.resetAfterFailures })}</span>
          <span className="ms__dim">{caps.elevated ? t('wifi.resetHintElevated') : t('wifi.resetHintNotElevated')}</span>
        </label>
        {draft.adapterResetEnabled && (
          <label className="ms__field">
            <span className="ms__label">{t('wifi.resetAfter')}</span>
            <span className="ms__wifi-pair">
              <input type="number" min="1" max="50" value={draft.resetAfterFailures} onChange={(e) => set({ resetAfterFailures: num(e.target.value, 1, 50) })} data-wifi-reset-after />
              <input value={draft.adapterName} onChange={(e) => set({ adapterName: e.target.value })} placeholder={st.interfaceName || 'Wi-Fi'} data-wifi-adapter />
            </span>
            <span className="ms__dim">{t('wifi.resetAfterHint')}</span>
          </label>
        )}
        <label className="ms__check">
          <input type="checkbox" checked={draft.reachabilityEnabled} onChange={(e) => set({ reachabilityEnabled: e.target.checked })} data-wifi-reach />
          <span>{t('wifi.reach')}</span>
          <span className="ms__dim">{t('wifi.reachHint')}</span>
        </label>
        {draft.reachabilityEnabled && (
          <label className="ms__field">
            <span className="ms__label">{t('wifi.reachTarget')}</span>
            <span className="ms__wifi-pair">
              <input value={draft.reachabilityTarget} onChange={(e) => set({ reachabilityTarget: e.target.value })} placeholder={t('wifi.reachTargetPlaceholder')} data-wifi-reach-target />
              <input type="number" min="200" max="30000" step="100" value={draft.reachabilityTimeoutMs} onChange={(e) => set({ reachabilityTimeoutMs: num(e.target.value, 200, 30000) })} data-wifi-reach-timeout />
            </span>
            <span className="ms__dim">{t('wifi.reachTargetHint')}</span>
          </label>
        )}
        <div className="ms__note" data-wifi-permissions>{t('wifi.permissions')}</div>
      </div>

      <div className="ms__row">
        <button type="button" className="ms__btn ms__btn--primary" disabled={!dirty || !!busy} onClick={save} data-wifi-save>{busy === 'save' ? '…' : t('wifi.save')}</button>
        {dirty && <button type="button" className="ms__btn" onClick={() => setDraft(saved)} data-wifi-revert>{t('wifi.revert')}</button>}
        {error && <span className="ms__err" role="alert" data-wifi-error>{error}</span>}
        {note && <span className="ms__ok" role="status">{note}</span>}
      </div>

      <details className="ms__limits" open={logOpen} onToggle={(e) => setLogOpen(e.target.open)} data-wifi-log>
        <summary>{t('wifi.log', { n: (data.events || []).length })}</summary>
        {(data.events || []).length === 0
          ? <div className="ms__dim" style={{ marginTop: 6 }}>{t('wifi.logEmpty')}</div>
          : (
            <ul className="ms__wifi-log">
              {data.events.map((e, i) => (
                <li key={`${e.at}-${i}`} data-wifi-event={e.kind}>
                  <code className="ms__code">{new Date(e.at).toLocaleString()}</code>
                  <span className={`ms__wifi-kind ms__wifi-kind--${e.kind}`}>{e.kind}</span>
                  <span>{e.text}</span>
                </li>
              ))}
            </ul>
          )}
      </details>
    </section>
  );
}
