import { useCallback, useEffect, useState } from 'react';
import { apiGet, apiPut, apiPost } from '../../api/client';
import { describeRun, stateBadge, summarize, envWords, FILE as REPO_TOOLS_FILE } from './repoTools';
import { useT } from '../../i18n/LanguageContext';
import './toolsPanel.css';
import '../arch/archTools.css';

// Tools lane panel (openspec add-dock-tools-lane): per-repo MCP tool
// configuration, Birokrat API first. Scoped to THIS dock's repo via the repoId
// prop (dock-scoped, not global-selection scoped — agent-dock delta spec).
//
// Masking contract (repo-mcp-tools spec): the backend never returns a stored
// key, only apiKeySet + a last-4 hint. The key inputs therefore start EMPTY and
// an empty input means "keep the stored key" (sent as null); the explicit ✕
// button clears (sent as ""). Same per-entry semantics in the company list.
// The harness's own server as it reaches this repo's turns (openspec repo-agent-harness-tools):
// listed FIRST, always on, nothing to save — the catalogue comes from the server's own
// tools/list, so this list cannot differ from what the agent sees.
function HarnessParams({ schema }) {
  const props = schema?.properties || {};
  const required = new Set(schema?.required || []);
  const names = Object.keys(props);
  if (names.length === 0) return <div className="arch-tools__noparams">no parameters</div>;
  return (
    <div className="arch-tools__params">
      {names.map((n) => (
        <div className="arch-tools__param" key={n}>
          <code className="arch-tools__pname">{n}</code>
          <span className="arch-tools__ptype">{props[n].type}{required.has(n) ? ' · required' : ''}</span>
          <span className="arch-tools__pdesc">{props[n].description}</span>
        </div>
      ))}
    </div>
  );
}

// The repository's OWN tools (openspec repo-agent-tools): declared in repo-tools.json at the repo
// root, read by the harness on use, exposed to THIS repo's agent only. Listed FIRST and apart from
// the common harness tools, each with its kind, what runs, its parameters, and a NEW / CHANGED
// mark against what the Operator last acknowledged; a broken file shows its problem here.
function RepoTools({ repoTools, repoId, t, onView }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  if (repoTools === undefined) return null; // the harness predates the module
  const sum = summarize(repoTools);
  const tools = repoTools?.tools || [];
  const call = async (fn) => {
    setBusy(true); setErr(null);
    try { onView(await fn()); } catch (e) { setErr(e?.message || String(e)); } finally { setBusy(false); }
  };
  const ack = (names) => call(() => apiPost(`/tools/repo/ack?repoId=${encodeURIComponent(repoId)}`, { names: names || null }, { repoId }));
  const setApproval = (on) => call(() => apiPut(`/tools/repo/approval?repoId=${encodeURIComponent(repoId)}`, { requireApproval: on }, { repoId }));
  return (
    <section className="toolsp__tool toolsp__repo" data-tools-repo data-tools-repo-count={sum.valid} data-tools-repo-pending={sum.pending} data-tools-repo-problem={sum.problem ? '' : undefined}>
      <div className="toolsp__toolhead arch-tools__toolhead">
        <b><span className="toolsp__badge toolsp__badge--repo" data-repo-badge>REPO</span> {t('tools.repo.title')}</b>
        <span className="arch-tools__usage">{t('tools.harness.count', { n: sum.valid })}{sum.invalid ? ` · ${sum.invalid} invalid` : ''}{sum.pending ? ` · ${sum.pending} ${t('tools.repo.pendingWord')}` : ''}</span>
      </div>
      <p className="toolsp__intro">{t('tools.repo.intro')} <code title={repoTools?.path || ''}>{REPO_TOOLS_FILE}</code>{repoTools?.path ? <span className="toolsp__dim"> · {repoTools.path}</span> : null}</p>
      <div className="toolsp__repo-ctl">
        <label className="toolsp__check" title={t('tools.repo.requireApprovalHint')}>
          <input type="checkbox" checked={!!repoTools?.requireApproval} disabled={busy} onChange={(e) => setApproval(e.target.checked)} data-repo-approval />
          <span>{t('tools.repo.requireApproval')}</span>
        </label>
        {sum.pending > 0 && (
          <button type="button" className="toolsp__btn" disabled={busy} onClick={() => ack(null)} data-repo-ack-all>
            {repoTools?.requireApproval ? t('tools.repo.approveAll', { n: sum.pending }) : t('tools.repo.markSeen', { n: sum.pending })}
          </button>
        )}
      </div>
      {err && <div className="toolsp__err" role="alert">{err}</div>}
      {sum.problem && <div className="toolsp__err" role="alert" data-repo-problem>⚠ {sum.problem}</div>}
      {!sum.exists && !sum.problem && <div className="toolsp__empty" data-repo-empty>{t('tools.repo.none')}</div>}
      {tools.map((tool) => {
        const badge = stateBadge(tool);
        return (
          <div className={`arch-tools__tool toolsp__repo-tool${tool.problem ? ' toolsp__repo-tool--invalid' : ''}${tool.callable ? '' : ' toolsp__repo-tool--off'}`} key={tool.name} data-tools-repo-tool={tool.name} data-repo-state={tool.state} data-repo-callable={tool.callable ? 'yes' : 'no'}>
            <div className="arch-tools__toolhead">
              <b className="arch-tools__name">{tool.name}</b>
              <span className="toolsp__kind" data-repo-kind={tool.kind}>{tool.kind}</span>
              {badge && <span className={`toolsp__badge toolsp__badge--${badge.tone}`} data-repo-badge-state={badge.word}>{badge.word}</span>}
              {!tool.problem && tool.state !== 'acknowledged' && (
                <button type="button" className="toolsp__btn toolsp__btn--small" disabled={busy} onClick={() => ack([tool.name])} data-repo-ack={tool.name}>
                  {repoTools?.requireApproval ? t('tools.repo.approve') : t('tools.repo.seen')}
                </button>
              )}
            </div>
            <p className="arch-tools__desc">{tool.description}</p>
            {tool.problem && <div className="toolsp__err" role="alert" data-repo-tool-problem>⚠ {tool.problem}</div>}
            {!tool.problem && tool.why && <div className="toolsp__dim" data-repo-tool-why>⏸ {tool.why}</div>}
            <div className="toolsp__run"><span className="toolsp__dim">{t('tools.repo.runs')}</span> <code>{describeRun(tool)}</code>{tool.kind === 'command' ? <span className="toolsp__dim"> · {t('tools.repo.timeout', { s: tool.timeoutSec })}</span> : null}</div>
            {tool.env && Object.keys(tool.env).length > 0 && <div className="toolsp__dim" data-repo-env>env: {envWords(tool.env).join(' · ')}</div>}
            <HarnessParams schema={tool.inputSchema} />
          </div>
        );
      })}
    </section>
  );
}

function HarnessTools({ harness, t }) {
  if (!harness) return null;
  const server = harness.server || {};
  const tools = harness.tools || [];
  return (
    <section className="toolsp__tool toolsp__harness" data-tools-harness data-tools-harness-count={tools.length}>
      <div className="toolsp__toolhead arch-tools__toolhead">
        <b><span className="toolsp__badge toolsp__badge--common" data-common-badge>COMMON</span> {t('tools.harness.title', { name: server.name || 'claude-web' })}</b>
        <span className="arch-tools__usage">{t('tools.harness.count', { n: tools.length })}</span>
      </div>
      <p className="toolsp__intro">{t('tools.harness.intro')} <code>{server.url}</code></p>
      {tools.map((tool) => (
        <div className="arch-tools__tool toolsp__harness-tool" key={tool.name} data-tools-harness-tool={tool.name}>
          <div className="arch-tools__toolhead"><b className="arch-tools__name">{tool.name}</b></div>
          <p className="arch-tools__desc">{tool.description}</p>
          <HarnessParams schema={tool.inputSchema} />
        </div>
      ))}
    </section>
  );
}

export default function ToolsPanel({ repoId }) {
  const { t } = useT();
  const [view, setView] = useState(null); // last GET/PUT response
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [pf, setPf] = useState(null); // null | {running} | {error} | preflight result

  // Draft state, seeded from the loaded view.
  const [enabled, setEnabled] = useState(false);
  const [apiKey, setApiKey] = useState(''); // '' = keep stored
  const [clearKey, setClearKey] = useState(false);
  const [apiUrl, setApiUrl] = useState('');
  const [companies, setCompanies] = useState([]); // {name, apiKey:'', apiKeySet, apiKeyHint, url}
  const [serverEntry, setServerEntry] = useState('');

  const seed = useCallback((data) => {
    setView(data);
    setEnabled(!!data.birokrat.enabled);
    setApiKey('');
    setClearKey(false);
    setApiUrl(data.birokrat.apiUrl || '');
    setCompanies((data.birokrat.companies || []).map((c) => ({ ...c, apiKey: '' })));
    setServerEntry(data.host.birokratServerEntry || '');
  }, []);

  useEffect(() => {
    let alive = true;
    setView(null);
    setError(null);
    (async () => {
      try {
        const data = await apiGet(`/tools?repoId=${encodeURIComponent(repoId)}`, { repoId });
        if (alive) seed(data);
      } catch {
        if (alive) setError(t('tools.loadError'));
      }
    })();
    return () => {
      alive = false;
    };
  }, [repoId, seed, t]);

  const save = async () => {
    setSaving(true);
    setSaved(false);
    setError(null);
    try {
      // Host path first so the response's server check reflects it.
      if (serverEntry !== (view?.host.birokratServerEntry || '')) {
        await apiPut(`/tools/host?repoId=${encodeURIComponent(repoId)}`, { birokratServerEntry: serverEntry }, { repoId });
      }
      const data = await apiPut(
        `/tools/birokrat?repoId=${encodeURIComponent(repoId)}`,
        {
          enabled,
          apiKey: clearKey ? '' : apiKey || null,
          apiUrl,
          companies: companies.map((c) => ({ name: c.name, apiKey: c.apiKey || null, url: c.url || null })),
        },
        { repoId }
      );
      seed(data);
      setSaved(true);
    } catch (e) {
      setError(t('tools.saveError', { error: e.message || String(e) }));
    } finally {
      setSaving(false);
    }
  };

  // Preflight (repo-mcp-tools spec): server-side readiness check of the SAVED
  // config — five pass/fail conditions incl. a live authenticated API probe.
  const preflight = async () => {
    setPf({ running: true });
    try {
      const data = await apiGet(`/tools/birokrat/preflight?repoId=${encodeURIComponent(repoId)}`, { repoId });
      setPf(data);
    } catch (e) {
      setPf({ error: e.message || String(e) });
    }
  };

  const setCompany = (i, patch) =>
    setCompanies((cur) => cur.map((c, j) => (j === i ? { ...c, ...patch } : c)));

  if (!view && !error) return <div className="toolsp"><div className="toolsp__empty">{t('tools.loading')}</div></div>;
  if (!view) return <div className="toolsp"><div className="toolsp__err" role="alert">{error}</div></div>;

  const host = view.host;
  // The spec's enable-time error: enabled but the effective server script is
  // missing on disk — runs refuse the broken config, and we say so here.
  const serverBroken = enabled && !host.serverEntryExists;

  return (
    <div className="toolsp">
      <div className="toolsp__head">
        <h2>{t('tools.title')}</h2>
      </div>
      <p className="toolsp__intro">{t('tools.intro')}</p>

      <RepoTools repoTools={view.repoTools} repoId={repoId} t={t} onView={seed} />
      <HarnessTools harness={view.harness} t={t} />

      <section className="toolsp__tool" data-tools-birokrat>
        <label className="toolsp__toolhead">
          <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
          <b>{t('tools.birokrat')}</b>
        </label>

        {serverBroken && (
          <div className="toolsp__err" role="alert">
            {t('tools.serverMissing', { path: host.effectiveServerEntry || t('tools.serverUnset') })}
          </div>
        )}
        {enabled && !host.nodeAvailable && (
          <div className="toolsp__err" role="alert">{t('tools.nodeMissing')}</div>
        )}

        <label className="toolsp__field">
          <span>{t('tools.apiKey')}</span>
          <span className="toolsp__keyrow">
            <input
              type="password"
              value={apiKey}
              disabled={clearKey}
              placeholder={
                clearKey
                  ? t('tools.apiKeyCleared')
                  : view.birokrat.apiKeySet
                    ? t('tools.apiKeyKept', { hint: view.birokrat.apiKeyHint })
                    : t('tools.apiKeyEmpty')
              }
              onChange={(e) => setApiKey(e.target.value)}
              autoComplete="off"
            />
            {view.birokrat.apiKeySet && (
              <button
                type="button"
                className={`toolsp__clear${clearKey ? ' toolsp__clear--on' : ''}`}
                title={t('tools.apiKeyClear')}
                aria-pressed={clearKey}
                onClick={() => setClearKey((v) => !v)}
              >
                ✕
              </button>
            )}
          </span>
        </label>

        <label className="toolsp__field">
          <span>{t('tools.apiUrl')}</span>
          <input type="text" value={apiUrl} onChange={(e) => setApiUrl(e.target.value)} spellCheck={false} />
        </label>

        <div className="toolsp__companies">
          <div className="toolsp__companies-head">{t('tools.companies')}</div>
          {companies.map((c, i) => (
            <div className="toolsp__company" key={i}>
              <input
                type="text"
                className="toolsp__company-name"
                value={c.name}
                placeholder={t('tools.companyName')}
                onChange={(e) => setCompany(i, { name: e.target.value })}
                spellCheck={false}
              />
              <input
                type="password"
                className="toolsp__company-key"
                value={c.apiKey}
                placeholder={c.apiKeySet ? t('tools.apiKeyKept', { hint: c.apiKeyHint }) : t('tools.companyKey')}
                onChange={(e) => setCompany(i, { apiKey: e.target.value })}
                autoComplete="off"
              />
              <input
                type="text"
                className="toolsp__company-url"
                value={c.url || ''}
                placeholder={t('tools.companyUrl')}
                onChange={(e) => setCompany(i, { url: e.target.value })}
                spellCheck={false}
              />
              <button
                type="button"
                className="toolsp__clear"
                title={t('tools.companyRemove')}
                onClick={() => setCompanies((cur) => cur.filter((_, j) => j !== i))}
              >
                ✕
              </button>
            </div>
          ))}
          <button
            type="button"
            className="toolsp__add"
            onClick={() => setCompanies((cur) => [...cur, { name: '', apiKey: '', url: '' }])}
          >
            {t('tools.companyAdd')}
          </button>
        </div>

        <label className="toolsp__field">
          <span>{t('tools.serverPath')}</span>
          <input
            type="text"
            value={serverEntry}
            placeholder={host.effectiveServerEntry || t('tools.serverPathHint')}
            onChange={(e) => setServerEntry(e.target.value)}
            spellCheck={false}
          />
        </label>
        {!serverBroken && host.serverEntryExists && (
          <div className="toolsp__ok">{t('tools.serverOk')}</div>
        )}
      </section>

      <div className="toolsp__actions">
        <button type="button" className="toolsp__save" onClick={save} disabled={saving}>
          {saving ? t('tools.saving') : t('tools.save')}
        </button>
        <button type="button" className="toolsp__pfbtn" onClick={preflight} disabled={!!pf?.running || saving}>
          {pf?.running ? t('tools.preflighting') : t('tools.preflight')}
        </button>
        {saved && <span className="toolsp__ok" role="status">{t('tools.saved')}</span>}
        {error && <span className="toolsp__err" role="alert">{error}</span>}
      </div>

      {pf && !pf.running && (
        <div className="toolsp__pf" role="status">
          {pf.error ? (
            <div className="toolsp__err" role="alert">{t('tools.pfError', { error: pf.error })}</div>
          ) : (
            <>
              <div className={pf.ready ? 'toolsp__ok' : 'toolsp__err'}>
                {pf.ready ? t('tools.pfReady') : t('tools.pfNotReady')}
              </div>
              <div className="toolsp__pf-hint">{t('tools.pfHint')}</div>
              {(pf.checks || []).map((c) => (
                <div className="toolsp__pf-row" key={c.id}>
                  <span className={c.ok ? 'toolsp__ok' : c.skipped ? 'toolsp__pf-skip' : 'toolsp__err'}>
                    {c.ok ? '✓' : c.skipped ? '○' : '✕'}
                  </span>
                  <span className="toolsp__pf-name">{t(`tools.pf.${c.id}`)}</span>
                  {c.detail && <span className="toolsp__pf-detail">{c.detail}</span>}
                </div>
              ))}
            </>
          )}
        </div>
      )}
    </div>
  );
}
