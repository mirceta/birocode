import ProviderCapabilities from '../chat/ProviderCapabilities';
import { defaultModelFor } from '../chat/models';
import { getModelCatalog } from '../chat/modelCatalogStore';
import { useState, useEffect, useRef, useCallback } from 'react';
import Chat from '../../pages/Chat';
import { apiGet, apiPost } from '../../api/client';
import { useChatFor } from '../../context/ChatContext';
import { useRepo } from '../../context/RepoContext';
import { useT } from '../../i18n/LanguageContext';
import { useFeature } from '../../context/UiModeContext';
import GitStatusSummary from '../git/GitStatusSummary';
import HandToArch from './HandToArch';
import DockIdentityRows from './DockIdentityRows';
import { LANE_EVENT, LAYOUT_EVENT, PUSH_APP_EVENT, DOCK_LAYOUT_EVENT, sofaLayout, pickApp } from '../remote/remoteDispatch.js';
import { deriveGitActions, pullMainPath } from '../git/gitActions';
import ProductFrame from '../app/ProductFrame';
import { appTooltip, isAgentSet } from '../app/localAppMeta';
import FilesBrowser from '../files/FilesBrowser';
import EventConsole from './EventConsole';
import Cockpit from '../../pages/Cockpit';
import ToolsPanel from './ToolsPanel';
import SubagentsLane from '../arch/SubagentsLane';
import CopyPath from './CopyPath';
import ImportantStar from './ImportantStar';
import WideToggle from './WideToggle';
import WaitingBadge from './WaitingBadge';
import WaitingOnField from './WaitingOnField';
import DependsOnPicker from './DependsOnPicker';
import DockLoopControl from './DockLoopControl';
import BriefingRules from './BriefingRules';
import DockFlags from './DockFlags';
import useLocalAppDiscovery from './useLocalAppDiscovery';
import useAppBuild from './useAppBuild';
import DiscoverAppsPanel from './DiscoverAppsPanel';
import { findApp } from '../shared/agentLink';
import { showToast } from '../shared/toast';
import { useDock } from '../../context/DockContext';

// Per-dock local-app view memory (openspec persist-dock-split-view): which app
// is open, split on/off, and the divider ratio survive the dock being hidden
// and re-shown (hiding unmounts the dock by design) and page reloads. Device-
// local like the dock-hidden set itself — never backend state, never cross-
// device (the ratio is viewport-specific).
const dockViewKey = (dockId) => `claudeweb_dock_appview:${dockId}`;

function readDockAppView(dockId) {
  try {
    const v = JSON.parse(localStorage.getItem(dockViewKey(dockId)));
    return {
      appId: typeof v?.appId === 'string' ? v.appId : null,
      split: !!v?.split,
      ratio: Number.isFinite(v?.ratio) ? Math.min(80, Math.max(20, v.ratio)) : 50,
    };
  } catch {
    return { appId: null, split: false, ratio: 50 };
  }
}

function writeDockAppView(dockId, view) {
  try {
    localStorage.setItem(dockViewKey(dockId), JSON.stringify(view));
  } catch {
    // Storage full or blocked — the view simply stays session-local.
  }
}

// One "phone" in the Agent Dashboard's wall of phones (plans/agent-dashboard.md):
// a single agent's live Chat view, pinned to that agent's repo regardless of
// which dock tab is active. useChatFor drives one background conversation by
// key; <Chat embedded> renders it without the app-level chrome.
//
// The header is the maximize affordance — tapping it opens this agent in the
// full /studio view (the same flow as a dashboard card / Agents-tab row).
export default function PinnedAgent({
  tab,
  status,
  recency,
  contentZoom = 1,
  repoPath,
  localApps,
  git,
  gitRefreshing = false,
  onRefreshGit,
  onMaximize,
  onToggleImportant,
  onToggleWide,
  onToggleWaiting,
  onSetWaitingOn,
  dependsOn,
  dependsCandidates = [],
  onSetDependsOn,
  loop,
  loopRecipes = [],
  loopGoal = null,
  onLoopChanged,
  // false = a dock the Agent tab keeps mounted but hidden (idea #33, projector agent tabs): it does not
  // answer the phone remote's unnamed commands and does not report its layout to the big screen.
  remoteActive = true,
}) {
  const { t } = useT();
  // Per-dock lane toggle (plans/repo-ask-chat.md slice 3): each phone can switch
  // its embedded chat between the agent's builder conversation and a read-only
  // Ask side conversation on the SAME repo. The ask lane uses its own key and
  // passes tabId null so it never patches the builder dock's badge/session.
  const [laneView, setLaneView] = useState('builder');
  const isAsk = laneView === 'ask';
  // The phone remote's `lane` command (openspec sofa-mode) switches the shown dock's lane.
  useEffect(() => {
    if (!remoteActive) return undefined;
    const onLane = (e) => { const l = e?.detail?.lane; if (l === 'ask' || l === 'builder') setLaneView(l); };
    window.addEventListener(LANE_EVENT, onLane);
    return () => window.removeEventListener(LANE_EVENT, onLane);
  }, [remoteActive]);
  const chat = useChatFor({
    key: isAsk ? `ask:${tab.repoId}` : tab.id,
    repoId: tab.repoId,
    tabId: isAsk ? null : tab.id,
    sessionId: isAsk ? null : tab.sessionId,
    lane: isAsk ? 'ask' : 'builder',
  });

  // Per-app switcher (plans/dock-multi-local-app.md): one button per local app the
  // repo defines (mirrors the Local tab), instead of dock-local-app's single
  // default-app toggle. Clicking an app shows ProductFrame at
  // /api/localview/{repoId}/app/{appId}/ over the chat's bar and messages (the
  // composer stays below it — see altViewActive); clicking the active one
  // returns to the full chat. One app at a time, off by default so the wall stays
  // light (a frame only mounts once an app is picked). Gated like the Local tab.
  const canLocalApp = useFeature('localAppTab');
  const apps = canLocalApp ? (localApps || []) : [];
  // View memory (openspec persist-dock-split-view): read once per mount; the
  // remembered app restores optimistically — openApp stays null (chat shows)
  // until the async apps list actually contains it.
  const [initialView] = useState(() => readDockAppView(tab.id));
  const [openAppId, setOpenAppId] = useState(initialView.appId);
  const openApp = apps.find((a) => a.id === openAppId) || null;

  // Split view (openspec dock-app-split-view): per-dock choice to show the
  // opened app BESIDE the chat instead of over it — left pane is the dock
  // exactly as with no app open, right pane is the app frame. Effective only
  // while an app is open, so closing the app / switching to Files or Console
  // needs no extra bookkeeping. Advanced-gated toggle; Basic always gets cover
  // (without erasing the remembered choice — persist-dock-split-view).
  const canSplit = useFeature('dockAppSplit');
  const [splitApp, setSplitApp] = useState(initialView.split);
  const split = !!(canSplit && splitApp && openApp);

  // Draggable divider (openspec split-divider-drag): percent of the row given to
  // the chat pane. Dock-local and device-persistent like splitApp itself, so it
  // survives split off/on, hide/re-show, and reload. Ratio math is done in
  // visual coordinates (clientX vs the row's rect), where the contentZoom on the
  // row cancels out — but the CSS min-width floors are LAYOUT px, so they are
  // scaled by the zoom before converting to a percent of the visual width.
  const [splitRatio, setSplitRatio] = useState(initialView.ratio);
  const [dividerDrag, setDividerDrag] = useState(false);

  // Write-through (openspec persist-dock-split-view): every committed view
  // change lands in storage — app open/close (incl. the Files/Console/OpenSpec
  // paths that close it), split toggle, ratio commit. Skipped mid-drag so the
  // ratio writes once on release, not per pointer-move; an explicit close
  // writes appId:null, so hide/re-show is the only path that restores.
  useEffect(() => {
    if (dividerDrag) return;
    writeDockAppView(tab.id, { appId: openAppId, split: splitApp, ratio: splitRatio });
  }, [tab.id, openAppId, splitApp, splitRatio, dividerDrag]);

  // Guarded rehydration (openspec persist-dock-split-view): once the repo's
  // app list has actually loaded (undefined = still unknown — Dashboard passes
  // the fetched array through untouched), a remembered app that is absent has
  // vanished: fall back to chat and drop the stale memory via the write-through
  // above. Skipped in Basic mode (gate rules degrade, they don't erase).
  useEffect(() => {
    if (!openAppId || !canLocalApp || !Array.isArray(localApps)) return;
    if (!localApps.some((a) => a.id === openAppId)) setOpenAppId(null);
  }, [openAppId, canLocalApp, localApps]);
  // "Open harness" with an app (openspec recurring-open-local-app): a deep link / open-agent message
  // named one of this repo's local apps — select it exactly as clicking its app tab does, once the
  // app list has loaded. An app that is not there opens the agent without it and says so.
  const { pendingApp, clearPendingApp } = useDock();
  useEffect(() => {
    if (!pendingApp || pendingApp.repoId !== tab.repoId || !Array.isArray(localApps)) return;
    const app = canLocalApp ? findApp(localApps, pendingApp.app) : null;
    clearPendingApp();
    if (!app) { showToast({ text: t('dashboard.appNotFound', { app: pendingApp.app, agent: tab.repoName || pendingApp.repoName || tab.repoId }), sticky: true, data: { 'app-not-found': pendingApp.app } }); return; }
    setShowFiles(false); setShowConsole(false); setShowOpenspec(false); setShowTools(false);
    setOpenAppId(app.id);
  }, [pendingApp, tab.repoId, tab.repoName, localApps, canLocalApp, clearPendingApp, t]);
  const screenRef = useRef(null);
  const moveDivider = useCallback(
    (clientX) => {
      const rect = screenRef.current?.getBoundingClientRect();
      if (!rect || !rect.width) return;
      const z = contentZoom || 1;
      // Floors mirror the CSS min(px, %) rule (openspec split-no-forced-wide):
      // px on wide rows, proportional on narrow ones — 45 + 38 < 100, so
      // lo < hi at every width and the panes always fit the row.
      const lo = Math.min(((300 * z) / rect.width) * 100, 45);
      const hi = 100 - Math.min(((260 * z) / rect.width) * 100, 38);
      const pct = ((clientX - rect.left) / rect.width) * 100;
      setSplitRatio(Math.min(hi, Math.max(lo, pct)));
    },
    [contentZoom]
  );

  // Files tab on the dock (plans/agent-dock-files-tab.md): a third screen the
  // phone can show — the SAME browse-and-view surface as the routed Files tab
  // (tree · viewer · pins · live poll · doc-links), scoped to THIS agent's repo.
  // It is a sibling of the Builder/Ask lanes and the local-app buttons: picking
  // it shows the FilesBrowser over the chat (composer stays below); picking a
  // lane or app swaps back. Gated on the filesDock feature (Advanced by default).
  const filesOn = useFeature('filesDock');
  const [showFiles, setShowFiles] = useState(false);

  // Event Console lane (openspec agent-dock-event-console): a sibling screen that
  // shows the per-repo log of harness-owned background operations (discovery / run
  // / check). Like Files, picking it shows <EventConsole> over the chat (composer
  // stays below); picking a lane / app swaps back. Gated on the eventConsole
  // feature (Advanced default).
  const consoleOn = useFeature('eventConsole');
  const [showConsole, setShowConsole] = useState(false);

  // OpenSpec lane (openspec add-dock-openspec-lane): a sibling overlay screen that
  // shows the read-only OpenSpec Cockpit scoped to THIS agent's repo. Like Files /
  // Console, picking it shows <Cockpit> over the chat (composer stays below);
  // picking a lane / app swaps back. Gated on the openspecDock feature (Advanced).
  const openspecOn = useFeature('openspecDock');
  const [showOpenspec, setShowOpenspec] = useState(false);

  // Tools lane (openspec add-dock-tools-lane): a sibling overlay screen with the
  // per-repo MCP tool configuration (Birokrat first), scoped to THIS agent's
  // repo. Like Files / Console / OpenSpec, picking it shows <ToolsPanel> over
  // the chat (composer stays below); picking a lane / app swaps back. Gated on
  // the toolsDock feature (Advanced default).
  const toolsOn = useFeature('toolsDock');
  const [showTools, setShowTools] = useState(false);

  // Subagents lane (openspec repo-agent-subagents): THIS agent's own goal-driven subagent
  // conversations — the Management Subagents tab's panel with the repo agent as owner. The
  // label counts running ones (amber when one waits on an answer), polled lightly.
  const subagentsOn = useFeature('subagentsDock');
  const [showSubagents, setShowSubagents] = useState(false);
  const [subCounts, setSubCounts] = useState(null);
  useEffect(() => {
    if (!subagentsOn || !tab?.repoId) return undefined;
    let alive = true;
    const poll = async () => {
      if (document.hidden) return;
      try { const r = await apiGet(`/goal-conversations?repo=${encodeURIComponent(tab.repoId)}`); if (alive) setSubCounts(r?.counts || null); } catch { /* next poll */ }
    };
    poll();
    const t = setInterval(poll, 10000);
    return () => { alive = false; clearInterval(t); };
  }, [subagentsOn, tab?.repoId]);

  // Loop badge + control (openspec adopt-autopilot-loops), Advanced-gated.
  const canLoop = useFeature('dockLoopControls');

  // Maximize chat to fill the dock (openspec add-maximize-chat-dock): an ephemeral,
  // per-dock toggle that collapses the non-chat chrome (bar, lanes, apps, git,
  // discover) so the embedded chat gets the dock's full height. State lives here
  // because this component owns the .phone__* chrome being hidden; the toggle is
  // passed down into <Chat> so its button can sit in the chat toolbar. Not
  // persisted — resets to normal on reload. Only meaningful while the chat lane is
  // showing (not Files / a local app), so we gate the modifier on that.
  const [chatMaximized, setChatMaximized] = useState(false);
  const toggleChatMaximized = () => setChatMaximized((v) => !v);

  // Sofa view from the phone remote (openspec sofa-mode): `layout sofa` flips THIS dock's own
  // switches — ⤢ on, and split at 30 / 70 when an app is pushed; `layout normal` restores both.
  // `push-app` pushes one of the repo's local apps here; with sofa view on that splits at once. The
  // commands name an agent only optionally — the shown dock answers (the Agent tab shows one).
  const matchesMe = (agent) => (!agent ? remoteActive : String(agent).toLowerCase() === String(tab.repoId).toLowerCase() || String(agent).toLowerCase() === String(tab.repoName || '').toLowerCase());
  useEffect(() => {
    const onLayout = (e) => {
      if (!matchesMe(e?.detail?.agent)) return;
      const l = sofaLayout(e?.detail?.mode, !!openApp);
      setChatMaximized(l.maximize);
      setSplitApp(l.split);
      if (l.ratio) setSplitRatio(l.ratio);
    };
    const onPush = (e) => {
      if (!matchesMe(e?.detail?.agent)) return;
      const app = pickApp(apps, e?.detail?.app);
      if (!app) return;
      setOpenAppId(app.id);
      if (chatMaximized) { setSplitApp(true); setSplitRatio(sofaLayout('sofa', true).ratio); }
    };
    window.addEventListener(LAYOUT_EVENT, onLayout);
    window.addEventListener(PUSH_APP_EVENT, onPush);
    return () => { window.removeEventListener(LAYOUT_EVENT, onLayout); window.removeEventListener(PUSH_APP_EVENT, onPush); };
  }, [tab.repoId, tab.repoName, openApp, apps, chatMaximized, remoteActive]);
  // What this dock looks like, for the big screen's heartbeat (the phone's button shows it).
  useEffect(() => {
    if (!remoteActive) return; // a kept, hidden dock: the shown one reports (and this one re-reports when shown)
    try { window.dispatchEvent(new CustomEvent(DOCK_LAYOUT_EVENT, { detail: { repoId: tab.repoId, layout: chatMaximized ? 'sofa' : 'normal', split: !!(canSplit && splitApp && openApp) } })); } catch { /* no CustomEvent */ }
  }, [tab.repoId, chatMaximized, splitApp, openApp, canSplit, remoteActive]);
  // Split counts as "chat showing": the left pane holds the full chat, so the
  // composer-only collapse and the chrome-hiding below only apply to cover mode.
  const chatShowing = !showFiles && !showConsole && !showOpenspec && !showTools && !showSubagents && (!openApp || split);
  const maximized = chatMaximized && chatShowing;
  // Any alternate view open? (openspec local-app-overlay-keep-composer) The view
  // no longer REPLACES the chat in phone__screen — it renders above one shared
  // <Chat embedded composerOnly>, so the composer stays usable and the chat
  // never remounts when opening/closing/switching views.
  const altViewActive = !chatShowing;

  // "Discover local apps" (openspec discover-apps-panel): the dock keeps exactly
  // TWO affordances — a Discover button (shows the scan's running state) and an
  // opener for the DiscoverAppsPanel overlay, which hosts everything else
  // (findings with register / Run / Check / delete, cache state, job state). All
  // discovery state lives in the shared useLocalAppDiscovery hook so the dock
  // button's spinner and the panel render from ONE server-driven state (backend-
  // owned scan, reattach on mount/repo-change, 5s poll — see the hook).
  // Advanced-mode only.
  const canDiscover = useFeature('localAppDiscovery');
  const disc = useLocalAppDiscovery({ repoId: tab.repoId, enabled: canDiscover });
  const [showDiscoverPanel, setShowDiscoverPanel] = useState(false);

  // "Ask for understanding" (openspec add-ask-for-understanding) and its twin
  // "Update goal" (openspec goal-app): the two agentic dock buttons that hand this
  // dock's builder conversation to a subagent which (re)builds an app at the repo
  // root — the Understanding app explaining the latest reply, the Goal app showing
  // the goal of what we are building as the chat has set it. Both runs are
  // backend-owned (survive a refresh) and each has a per-repo SERVER-persisted Auto
  // flag that re-runs it after every completed builder turn; the whole start / poll /
  // reattach / auto / nudge state machine lives ONCE in useAppBuild. Disabled until
  // the builder lane has a conversation (a sessionId). Advanced-mode only, each
  // behind its own capability; progress also shows in the Console lane
  // (op="understanding" / op="goal").
  const canUnderstand = useFeature('understandingAgent');
  const canGoal = useFeature('goalAgent');

  // Agent engine (openspec provider-agnostic-runner): claude | codex, a per-repo
  // SERVER-persisted choice — which CLI runs this dock's turns. Loaded from the
  // repo listing; optimistic change, reverted on error.
  const showProvider = useFeature('agentProvider');
  const { repos: providerRepos, reloadRepos } = useRepo();
  const [provider, setProvider] = useState('claude');
  useEffect(() => {
    if (!showProvider) return undefined;
    setProvider(providerRepos.find((r) => r.id === tab.repoId)?.provider || 'claude');
  }, [showProvider, tab.repoId, providerRepos]);
  const changeProvider = async (next) => {
    const prev = provider;
    setProvider(next);
    try {
      await apiPost(`/repos/${tab.repoId}/provider`, { provider: next, model: defaultModelFor(next, getModelCatalog()) });
      reloadRepos(); // the composer's model picker reads the shared list
    } catch {
      setProvider(prev); // revert the optimistic change
    }
  };

  // Inward-sync git actions in the dock's git row (plans/dock-git-actions.md):
  // the SAME merge / pull-main / pull-branch actions as the Git tab, scoped to
  // THIS dock's repo via repoId → X-Repo-Id, reusing the Git tab's act() flow
  // (disable while acting, refresh status when done). Push is intentionally
  // omitted — publishing stays a deliberate Git-tab action.
  const showGitActions = useFeature('dockGitActions');
  // Identity rows (openspec add-git-identity-surface): who this repo commits as +
  // which GitHub account it pushes as. Advanced-only.
  const showIdentityRows = useFeature('gitIdentityRows');
  const showHandover = useFeature('archHandover');
  const [gitActing, setGitActing] = useState(''); // which action is in flight
  const [gitActMsg, setGitActMsg] = useState(null); // { ok, text }
  const ga = git ? deriveGitActions(git) : null;

  const runGitAction = async (name, path) => {
    setGitActing(name);
    setGitActMsg(null);
    try {
      const r = await apiPost(path, undefined, { repoId: tab.repoId });
      setGitActMsg({ ok: true, text: r.updated ? t('git.actUpdated') : t('git.actNoop') });
    } catch (err) {
      let text = err.message;
      try {
        text = JSON.parse(err.message).error || text;
      } catch { /* raw text */ }
      setGitActMsg({ ok: false, text });
    } finally {
      setGitActing('');
      onRefreshGit?.(); // re-fetch this dock's status (hits origin) like the Git tab
    }
  };

  // --- The two conversation-app builds, one state machine each (useAppBuild): the
  // understanding run (openspec add-ask-for-understanding) and the goal run
  // (openspec goal-app). The nudge is off on the Ask lane: it has no builder turn.
  const understanding = useAppBuild({ repoId: tab.repoId, base: '/understanding', enabled: canUnderstand, sessionId: tab.sessionId, chatStatus: status, nudge: !isAsk });
  const goal = useAppBuild({ repoId: tab.repoId, base: '/goal', enabled: canGoal, sessionId: tab.sessionId, chatStatus: status, nudge: !isAsk });

  return (
    <div
      className={`phone phone--${status}${tab.important ? ' phone--important' : ''}${tab.waiting ? ' phone--waiting' : ''}${tab.stash?.length ? ' phone--queued' : ''}${maximized ? ' phone--chat-max' : ''}${split ? ' phone--split' : ''}`}
      data-colored={tab.color ? 'true' : undefined}
      data-recency={recency}
      style={tab.color ? { '--agent-color': tab.color } : undefined}
    >
      <button
        type="button"
        className="phone__bar"
        onClick={() => onMaximize(tab.id)}
        title={t('dashboard.maximize')}
      >
        <span className="phone__dot" />
        <span className="phone__name">{tab.repoName}</span>
        {repoPath && <CopyPath path={repoPath} className="phone__path" />}
        <span className="phone__status">{t(`agents.status.${status}`)}</span>
        <ImportantStar
          important={!!tab.important}
          onToggle={() => onToggleImportant?.(tab.id)}
          className="phone__important"
        />
        <WideToggle
          wide={!!tab.wide}
          onToggle={() => onToggleWide?.(tab.id)}
          className="phone__wide"
        />
        <WaitingBadge
          waiting={!!tab.waiting}
          onToggle={() => onToggleWaiting?.(tab.id)}
          className="phone__waiting"
        />
      </button>
      {tab.waiting && (
        <WaitingOnField
          value={tab.waitingOn}
          onCommit={(text) => onSetWaitingOn?.(tab.id, text)}
          className="phone__waiting-on"
        />
      )}
      {/* This agent's open FLAG: entries (⚑ n + inline dismiss) — attributable
          on the card itself, not only via the repo name in the global footer.
          Renders nothing while the repo is flag-free. */}
      <DockFlags repoId={tab.repoId} />
      {/* Autopilot loop badge + start/stop control (openspec adopt-autopilot-loops):
          header-area furniture like the waiting field. Badge state arrives via the
          Dashboard's poll of the read-only /autopilot/loops projection, so a
          terminal state (done / escalated + the agent's question) stays visible
          even while the operator gate is closed. Advanced-gated. */}
      {canLoop && (
        <DockLoopControl
          repoId={tab.repoId}
          repoName={tab.repoName}
          sessionId={chat.sessionId || tab.sessionId || null}
          tabId={tab.id}
          stash={tab.stash || []}
          loop={loop}
          recipes={loopRecipes}
          drivenBy={loopGoal}
          onChanged={onLoopChanged}
          onUsePending={(text) => chat.setDraft(text)}
        />
      )}
      {/* The GLOBAL briefing rules, always in reach beside the loop section
          (openspec loop-agent-briefing, D5): capture a rule idea the moment it
          occurs; enabled rules frame every agent's driven sends. */}
      {canLoop && <BriefingRules />}
      {onSetDependsOn && dependsCandidates.length > 0 && (
        <DependsOnPicker
          value={dependsOn}
          candidates={dependsCandidates}
          onChange={(primaryId) => onSetDependsOn(tab.id, primaryId)}
          className="phone__depends"
        />
      )}
      <div className="phone__lanes" role="tablist" aria-label={t('chat.scopesAria')}>
        <button
          type="button"
          role="tab"
          aria-selected={!isAsk && !showFiles && !showConsole && !showOpenspec && !showTools && !showSubagents}
          className={`phone__lane${!isAsk && !showFiles && !showConsole && !showOpenspec && !showTools && !showSubagents ? ' phone__lane--on' : ''}`}
          onClick={() => {
            setShowFiles(false);
            setShowConsole(false);
            setShowOpenspec(false);
            setShowTools(false);
            setShowSubagents(false);
            setLaneView('builder');
          }}
        >
          {t('chat.laneBuilder')}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={isAsk && !showFiles && !showConsole && !showOpenspec && !showTools && !showSubagents}
          className={`phone__lane${isAsk && !showFiles && !showConsole && !showOpenspec && !showTools && !showSubagents ? ' phone__lane--on' : ''}`}
          title={t('chat.askHint')}
          onClick={() => {
            setShowFiles(false);
            setShowConsole(false);
            setShowOpenspec(false);
            setShowTools(false);
            setShowSubagents(false);
            setLaneView('ask');
          }}
        >
          {t('chat.tabAsk')}
        </button>
        {filesOn && (
          <button
            type="button"
            role="tab"
            aria-selected={showFiles}
            className={`phone__lane${showFiles ? ' phone__lane--on' : ''}`}
            title={t('files.tabHint')}
            onClick={() => {
              setOpenAppId(null);
              setShowConsole(false);
              setShowOpenspec(false);
              setShowTools(false);
            setShowSubagents(false);
              setShowFiles(true);
            }}
          >
            {t('files.tab')}
          </button>
        )}
        {consoleOn && (
          <button
            type="button"
            role="tab"
            aria-selected={showConsole}
            className={`phone__lane${showConsole ? ' phone__lane--on' : ''}`}
            title={t('console.hint')}
            onClick={() => {
              setOpenAppId(null);
              setShowFiles(false);
              setShowOpenspec(false);
              setShowTools(false);
            setShowSubagents(false);
              setShowConsole(true);
            }}
          >
            {t('console.tab')}
          </button>
        )}
        {/* OpenSpec lane (openspec add-dock-openspec-lane): the read-only Cockpit
            scoped to THIS dock's repo, over the chat like Files/Console. */}
        {openspecOn && (
          <button
            type="button"
            role="tab"
            aria-selected={showOpenspec}
            className={`phone__lane${showOpenspec ? ' phone__lane--on' : ''}`}
            title={t('openspec.hint')}
            onClick={() => {
              setOpenAppId(null);
              setShowFiles(false);
              setShowConsole(false);
              setShowTools(false);
            setShowSubagents(false);
              setShowOpenspec(true);
            }}
          >
            {t('openspec.tab')}
          </button>
        )}
        {/* Tools lane (openspec add-dock-tools-lane): per-repo MCP tool config
            scoped to THIS dock's repo, over the chat like Files/Console/OpenSpec. */}
        {toolsOn && (
          <button
            type="button"
            role="tab"
            aria-selected={showTools}
            className={`phone__lane${showTools ? ' phone__lane--on' : ''}`}
            title={t('tools.hint')}
            onClick={() => {
              setOpenAppId(null);
              setShowFiles(false);
              setShowConsole(false);
              setShowOpenspec(false);
              setShowSubagents(false);
              setShowTools(true);
            }}
          >
            {t('tools.tab')}
          </button>
        )}
        {subagentsOn && (
          <button
            type="button"
            role="tab"
            aria-selected={showSubagents}
            className={`phone__lane${showSubagents ? ' phone__lane--on' : ''}`}
            title={t('subagents.hint')}
            data-lane-subagents={tab.repoId}
            onClick={() => {
              setOpenAppId(null);
              setShowFiles(false);
              setShowConsole(false);
              setShowOpenspec(false);
              setShowTools(false);
              setShowSubagents(true);
            }}
          >
            {t('subagents.tab')}
            {subCounts?.running > 0 && (
              <span className={`phone__lane-badge${subCounts.needsHuman ? ' phone__lane-badge--wait' : ''}`} data-subagents-badge={subCounts.running} title={`${subCounts.running} running${subCounts.needsHuman ? `, ${subCounts.needsHuman} waiting on an answer` : ''}`}>{subCounts.running}</span>
            )}
          </button>
        )}
      </div>
      {/* Local-app switcher (plans/dock-multi-local-app.md): one button per local
          app the repo defines (incl. the always-on Understanding app), mirroring the
          Local tab. The active app renders in phone__screen; clicking it again — or
          picking another — toggles back to chat / switches. */}
      {apps.length > 0 && (
        <div className="phone__apps" role="tablist" aria-label={t('dashboard.localApps')}>
          {apps.map((a) => (
            <button
              key={a.id}
              type="button"
              role="tab"
              aria-selected={a.id === openAppId}
              className={`phone__app${a.id === openAppId ? ' phone__app--on' : ''}`}
              onClick={() => {
                setShowFiles(false);
                setShowConsole(false);
                setShowOpenspec(false);
                setShowTools(false);
            setShowSubagents(false);
                setOpenAppId((cur) => (cur === a.id ? null : a.id));
              }}
              title={appTooltip(a)}
              data-set-by={a.updatedBy || undefined}
            >
              {/* An agent registered this app itself (openspec agent-local-apps-self-service). */}
              {isAgentSet(a) && <span className="phone__app-agent" aria-label={t('localapp.setByAgent')}>🤖</span>}
              {a.name}{a.kind === 'repo' && <span className="phone__app-port"> :{a.port}</span>}
            </button>
          ))}
          {/* Split toggle (openspec dock-app-split-view): only while an app is
              open — flips the SAME open app between cover and side-by-side. */}
          {canSplit && openApp && (
            <button
              type="button"
              className={`phone__app phone__split${split ? ' phone__app--on' : ''}`}
              aria-pressed={split}
              aria-label={t('dashboard.splitToggle')}
              title={split ? t('dashboard.splitExitHint') : t('dashboard.splitHint')}
              onClick={() => setSplitApp((v) => !v)}
            >
              ◫
            </button>
          )}
        </div>
      )}
      {/* Discover local apps (openspec discover-apps-panel): the dock's ONLY two
          affordances — run a scan, open the panel. Findings, cache state, and all
          per-row actions live in the DiscoverAppsPanel overlay below. Chat-context
          furniture like the git block; hidden while Files / a local app is open. */}
      {canDiscover && !showFiles && (!openApp || split) && !showConsole && !showOpenspec && !showTools && !showSubagents && (
        <div className="phone__discover">
          <div className="phone__discover-buttons">
            <button
              type="button"
              className="phone__discover-btn"
              onClick={disc.discover}
              disabled={disc.discovering}
              title={t('dashboard.discoverHint')}
            >
              {disc.discovering ? t('dashboard.discovering') : `🛰️ ${t('dashboard.discoverLocalApps')}`}
            </button>
            <button
              type="button"
              className="phone__discover-btn phone__discover-btn--panel"
              onClick={() => setShowDiscoverPanel(true)}
              title={t('dashboard.discoverPanelOpenHint')}
            >
              {`📋 ${t('dashboard.discoverPanelOpen')}`}
            </button>
          </div>
        </div>
      )}
      {/* Ask for understanding (openspec add-ask-for-understanding): the second
          agentic button — fork the conversation → build the Understanding app.
          Sibling of Discover; reuses the .phone__discover furniture styling. Hidden
          while Files / a local app / the Console is open; disabled until the builder
          lane has a conversation. */}
      {(canUnderstand || canGoal) && !showFiles && (!openApp || split) && !showConsole && !showOpenspec && !showTools && !showSubagents && (
        <div className="phone__discover phone__understanding">
          {/* ONE row: 🧠 Ask for understanding + its Auto, then 🎯 Update goal + its
              Auto right next to it (openspec goal-app). Each button+Auto is a pair
              that wraps together on a narrow dock. */}
          <div className="phone__understanding-row">
            {canUnderstand && (
              <span className="phone__understanding-pair" data-understanding-row>
                <button
                  type="button"
                  className="phone__discover-btn"
                  onClick={understanding.ask}
                  disabled={understanding.busy || !tab.sessionId}
                  title={tab.sessionId ? t('dashboard.understandingHint') : t('dashboard.understandingDisabled')}
                  data-understanding-btn
                >
                  {understanding.busy ? t('dashboard.understandingAsking') : `🧠 ${t('dashboard.understanding')}`}
                </button>
                {/* Auto-mode toggle (openspec auto-understanding-after-turn): views/flips
                    the repo's SERVER-persisted flag — the backend re-runs understanding
                    by itself after every completed builder turn, browser or not. */}
                <label
                  className={`phone__understanding-auto${understanding.auto ? ' phone__understanding-auto--on' : ''}`}
                  title={t('dashboard.understandingAutoHint')}
                >
                  <input
                    type="checkbox"
                    checked={understanding.auto}
                    onChange={understanding.toggleAuto}
                    data-understanding-auto
                  />
                  {t('dashboard.understandingAuto')}
                </label>
              </span>
            )}
            {canGoal && (
              <span className="phone__understanding-pair" data-goal-row>
                <button
                  type="button"
                  className="phone__discover-btn"
                  onClick={goal.ask}
                  disabled={goal.busy || !tab.sessionId}
                  title={tab.sessionId ? t('dashboard.goalHint') : t('dashboard.goalDisabled')}
                  data-goal-btn
                >
                  {goal.busy ? t('dashboard.goalAsking') : `🎯 ${t('dashboard.goal')}`}
                </button>
                <label
                  className={`phone__understanding-auto${goal.auto ? ' phone__understanding-auto--on' : ''}`}
                  title={t('dashboard.goalAutoHint')}
                >
                  <input
                    type="checkbox"
                    checked={goal.auto}
                    onChange={goal.toggleAuto}
                    data-goal-auto
                  />
                  {t('dashboard.goalAuto')}
                </label>
              </span>
            )}
          </div>
          {understanding.run?.status === 'done' && (
            <div className="phone__discover-msg" role="status">
              {t('dashboard.understandingDone')}
              {understanding.run.summary ? <span className="phone__understanding-summary"> · {understanding.run.summary}</span> : null}
            </div>
          )}
          {understanding.run?.status === 'error' && (
            <div className="phone__discover-msg phone__discover-msg--err" role="status">
              {t('dashboard.understandingError', { error: understanding.run.error })}
            </div>
          )}
          {goal.run?.status === 'done' && (
            <div className="phone__discover-msg" role="status" data-goal-msg>
              {/* The subagent's verdict first (openspec goal-app): "GOAL UNCHANGED — …"
                  or "goal changed: …" — the generic line alone read as if nothing ran. */}
              {goal.run.summary ? <span className="phone__understanding-summary" data-goal-summary>{goal.run.summary}</span> : null}
              {goal.run.summary ? ' · ' : ''}{t('dashboard.goalDone')}
            </div>
          )}
          {goal.run?.status === 'error' && (
            <div className="phone__discover-msg phone__discover-msg--err" role="status" data-goal-msg>
              {t('dashboard.goalError', { error: goal.run.error })}
            </div>
          )}
        </div>
      )}
      {/* Engine selector (openspec provider-agnostic-runner): which CLI runs
          this dock's turns — claude (default) or codex. Per-repo, server-
          persisted; takes effect on the next turn. */}
      {showProvider && !showFiles && (!openApp || split) && !showConsole && !showOpenspec && !showTools && !showSubagents && (
        <><div className="phone__provider" title={t('dashboard.providerHint')} data-provider={provider}>
          <span className="phone__provider-label">{t('dashboard.provider')}</span>
          <select className="phone__provider-select" value={provider} onChange={(e) => changeProvider(e.target.value)}>
            <option value="claude">claude</option>
            <option value="codex">codex</option>
          </select>
        </div><ProviderCapabilities provider={provider} onChooseClaude={() => changeProvider('claude')} /></>
      )}
      {/* The git block is chat-context furniture; hide it while the Files tab OR
          a local app is open so that surface gets the full dock height (not just
          the strip below git) — plans/agent-dock-files-tab.md (Files) and
          plans/dock-local-app-full-height.md (local app). */}
      {git && !showFiles && (!openApp || split) && !showConsole && !showOpenspec && !showTools && !showSubagents && (
        <div className="phone__git">
          <div className="phone__git-top">
            <GitStatusSummary status={git} compact />
            {/* Whose branch is this — and hand it to the arch / take it back / pin
                (openspec arch-branch-handover). */}
            {showHandover && <HandToArch repoId={tab.repoId} compact />}
            {showIdentityRows && (
              <DockIdentityRows
                commitIdentity={git.commitIdentity}
                repoId={tab.repoId}
                onSaved={onRefreshGit}
              />
            )}
            {showGitActions && ga && (
              <div className="phone__git-actions" role="group" aria-label={t('dashboard.gitActions')}>
                {!ga.onBase && (
                  <button
                    type="button"
                    className="phone__git-action"
                    disabled={!ga.canMerge || !!gitActing || gitRefreshing}
                    onClick={() => runGitAction('merge', '/git/merge-base')}
                  >
                    {gitActing === 'merge'
                      ? t('dashboard.gitActing')
                      : t('dashboard.gitMerge', { base: ga.base || 'main' })}
                  </button>
                )}
                <button
                  type="button"
                  className="phone__git-action"
                  disabled={!ga.canPullMain || !!gitActing || gitRefreshing}
                  onClick={() => runGitAction('pullMain', pullMainPath(ga.onBase))}
                >
                  {gitActing === 'pullMain'
                    ? t('dashboard.gitActing')
                    : t('dashboard.gitPullMain', { base: ga.base || 'main' })}
                </button>
                {!ga.onBase && (
                  <button
                    type="button"
                    className="phone__git-action"
                    disabled={!ga.canPullBranch || !!gitActing || gitRefreshing}
                    onClick={() => runGitAction('pullBranch', '/git/pull-current')}
                  >
                    {gitActing === 'pullBranch'
                      ? t('dashboard.gitActing')
                      : t('dashboard.gitPullBranch')}
                  </button>
                )}
              </div>
            )}
            {onRefreshGit && (
              <button
                type="button"
                className={`phone__git-refresh${gitRefreshing ? ' is-spinning' : ''}`}
                onClick={onRefreshGit}
                disabled={gitRefreshing}
                title={t('dashboard.refreshGit')}
                aria-label={t('dashboard.refreshGit')}
              >
                ↻
              </button>
            )}
          </div>
          {showGitActions && ga?.busy && (
            <div className="phone__git-hint">{t('git.actBusy')}</div>
          )}
          {gitActMsg && (
            <div
              className={`phone__git-msg phone__git-msg--${gitActMsg.ok ? 'ok' : 'err'}`}
              role="status"
            >
              {gitActMsg.text}
            </div>
          )}
        </div>
      )}
      {/* Two stable panes (openspec dock-app-split-view, design D2): phone__main
          always exists and always holds the Chat as its LAST child, so toggling
          split only adds/removes the sibling phone__side — the chat subtree keeps
          its position and never remounts (the keep-composer contract). The app
          frame renders in main (cover) or side (split) with the SAME frameKey, so
          the keep-alive host keeps one iframe and just tracks the moved slot. */}
      <div
        ref={screenRef}
        className={`phone__screen${split ? ' phone__screen--split' : ''}${dividerDrag ? ' phone__screen--dragging' : ''}`}
        style={contentZoom !== 1 ? { zoom: contentZoom } : undefined}
      >
        <div
          className="phone__main"
          style={split ? { flex: `1 1 ${splitRatio}%` } : undefined}
        >
          {showConsole ? (
            <EventConsole repoId={tab.repoId} />
          ) : showOpenspec ? (
            <Cockpit repoId={tab.repoId} repoName={tab.repoName} />
          ) : showTools ? (
            <ToolsPanel repoId={tab.repoId} />
          ) : showSubagents ? (
            <SubagentsLane repoId={tab.repoId} repoName={tab.repoName} tabId={tab.id} onCounts={setSubCounts} />
          ) : showFiles ? (
            <FilesBrowser repoId={tab.repoId} />
          ) : openApp && !split ? (
            // Hosted keep-alive frame (openspec local-app-state-preserve): keyed
            // per (dock, app), so closing the app view / switching dock views
            // only unregisters the slot — the live frame waits for the reopen.
            <ProductFrame
              url={`/api/localview/${tab.repoId}/app/${openApp.id}/`}
              port={openApp.port}
              zoomable
              frameKey={`dock:${tab.id}:${tab.repoId}:${openApp.id}`}
              frameMeta={{ kind: 'dock', dockId: tab.id, repoId: tab.repoId, appId: openApp.id }}
            />
          ) : null}
          <Chat
            chat={chat}
            embedded
            composerOnly={altViewActive}
            stashTabId={tab.id}
            chatMaximized={maximized}
            toggleChatMaximized={toggleChatMaximized}
            queueLoop={canLoop ? loop : undefined}
          />
        </div>
        {/* Divider (openspec split-divider-drag): a separator BETWEEN the two
            stable panes, so dragging never touches their DOM identity. Pointer
            capture keeps the stream on the divider; the --dragging class
            additionally blanks pointer-events on the app pane so the iframe
            can't swallow a stray move if capture is ever lost. */}
        {split && (
          <div
            className="phone__divider"
            role="separator"
            aria-orientation="vertical"
            aria-label={t('dashboard.splitDivider')}
            title={t('dashboard.splitDividerHint')}
            tabIndex={0}
            onPointerDown={(e) => {
              e.preventDefault();
              e.currentTarget.setPointerCapture(e.pointerId);
              setDividerDrag(true);
            }}
            onPointerMove={(e) => {
              if (dividerDrag) moveDivider(e.clientX);
            }}
            onPointerUp={() => setDividerDrag(false)}
            onPointerCancel={() => setDividerDrag(false)}
            onDoubleClick={() => setSplitRatio(50)}
            onKeyDown={(e) => {
              if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
              e.preventDefault();
              const step = e.key === 'ArrowLeft' ? -2 : 2;
              setSplitRatio((r) => Math.min(80, Math.max(20, r + step)));
            }}
          />
        )}
        {split && (
          <div
            className="phone__side"
            style={{ flex: `1 1 ${100 - splitRatio}%` }}
          >
            <ProductFrame
              url={`/api/localview/${tab.repoId}/app/${openApp.id}/`}
              port={openApp.port}
              zoomable
              frameKey={`dock:${tab.id}:${tab.repoId}:${openApp.id}`}
              frameMeta={{ kind: 'dock', dockId: tab.id, repoId: tab.repoId, appId: openApp.id }}
            />
          </div>
        )}
      </div>
      {/* Discover Local Apps panel (openspec discover-apps-panel): a dock-contained
          overlay (the .phone is position:relative), so the repo context stays
          implicit — no routing, no global modal. Renders from the SAME hook state
          as the Discover button above. */}
      {canDiscover && showDiscoverPanel && (
        <DiscoverAppsPanel
          disc={disc}
          localApps={localApps}
          repoId={tab.repoId}
          onClose={() => setShowDiscoverPanel(false)}
        />
      )}
    </div>
  );
}
