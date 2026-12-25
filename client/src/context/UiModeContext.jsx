import { createContext, useCallback, useContext, useState } from 'react';

// UI Modes — Basic / Advanced (see plans/ui-modes.md).
//
// Basic Mode is the End User's clean messaging-app view; Advanced Mode exposes
// the Operator/developer features. The mode is device-local (localStorage),
// default Basic. Components never compare uiMode directly — they ask
// useFeature('name') against the Capability Map below, so moving a feature
// between modes is a one-line change here.
//
// Convention: new features default to 'advanced' unless their plan explicitly
// promotes them to 'basic'.
export const FEATURES = {
  chat: 'basic',
  files: 'basic',
  history: 'basic',
  saveButton: 'basic',
  languageToggle: 'basic',
  appTab: 'advanced',
  projectsTab: 'basic', // projects list + add + header chip (plans/projects-tab.md) — promoted to basic 2026-06-11 at End User request
  modelSelector: 'advanced',
  agentDock: 'advanced', // and the future Agents tab
  requestApprovals: 'advanced', // the approve card above an agent's composer (openspec send-as-written)
  agentDashboard: 'advanced', // top-bar full-screen grid overview of all dock agents (plans/agent-dashboard.md)
  agentTab: 'advanced', // the tabbed view's full-screen Agent tab = one dashboard phone; the ?agent= landing tab (openspec tabbed-agent-tab)
  buildStamp: 'advanced',
  contextMeter: 'advanced', // ctx pill in the chat header (plans/context-meter.md)
  gitTab: 'advanced', // git status tab (plans/git-tab.md)
  gitActions: 'advanced', // inward-sync buttons in the Git tab (plans/git-actions.md)
  dockGitActions: 'advanced', // same inward-sync buttons in each dashboard agent dock's git row (plans/dock-git-actions.md)
  gitBranchList: 'advanced', // other-branches overview in the Git tab (plans/git-branches.md)
  gitGraphView: 'advanced', // mermaid history graph in the Git tab (plans/git-graph.md)
  gitBranchReview: 'advanced', // branch "PR preview" in the Git tab (plans/git-pr-preview.md)
  screenTab: 'advanced', // host-desktop snapshots (plans/screen-tab.md)
  machineName: 'advanced', // header title shows "machine · project · branch"
  multiPane: 'advanced', // side-by-side desktop panes (plans/multi-pane.md)
  promptStash: 'advanced', // stash prompt ideas mid-run in the composer (plans/prompt-stash.md)
  terminalTab: 'advanced', // live PowerShell on a ConPTY (plans/terminal-tab.md) — real Administrator shell, never promote to basic
  guestsTab: 'advanced', // IP allowlist inspection: view + unlist only, never approve (plans/auth-ip-filter.md)
  helloButton: 'advanced', // inert HELLO header button (user request 2026-06-12, no plan file)
  settingsTab: 'advanced', // app preferences incl. tab order (plans/settings-tab.md)
  docLinks: 'advanced', // doc links + history in the Files viewer (plans/doc-viewer.md slice 2)
  dualChat: 'advanced', // Project | Claude Web chat switcher (plans/dual-chat.md)
  localAppTab: 'basic', // direct-iframe Local tab, per-project port (plans/local-app-tab.md) — promoted to basic 2026-06-27 (view-only in Basic; authoring stays Advanced)
  ideasTab: 'advanced', // per-project notes (plans/ideas-tab.md)
  ideasSync: 'advanced', // shared ideas board via Apps Script web app (openspec: ideas-drive-sync)
  autopilotTab: 'advanced', // loop-autopilot: discover recurring routine prompts (plans/loop-autopilot.md)
  loopDrafts: 'advanced', // 📝 Drafts root in the Autopilot console: per-repo fill-the-loop drafts (openspec: add-loop-drafts)
  taskGraph: 'advanced', // task dependency graph dashboard section (plans/task-dependency-graph.md)
  filesDock: 'advanced', // Files browse/view tab INSIDE each agent dock, scoped to that agent's repo (plans/agent-dock-files-tab.md)
  eventConsole: 'advanced', // Console lane in each agent dock: per-repo log of harness-owned background ops (openspec: agent-dock-event-console)
  openspecDock: 'advanced', // OpenSpec lane in each agent dock: the read-only Cockpit scoped to that agent's repo (openspec: add-dock-openspec-lane)
  subagentsDock: 'advanced', // Subagents lane in each agent dock: that agent's own goal-driven subagent conversations (openspec: repo-agent-subagents)
  toolsDock: 'advanced', // Tools lane in each agent dock: per-repo MCP tool config, Birokrat first (openspec: add-dock-tools-lane)
  filesIdeMode: 'advanced', // IDE split: tree left + viewer right + fuzzy search + collapsible browser (plans/files-ide-mode.md)
  understandingPanel: 'advanced', // restatement-of-request panel atop chat (plans/understanding-panel.md)
  featureKickoff: 'advanced', // composer button that prefills the "start a new feature" ritual (plans/feature-kickoff.md)
  customPrompts: 'advanced', // user-defined composer prompt presets + manager (plans/custom-prompts.md)
  deploysTab: 'advanced', // deploy status + rollback control (plans/deployments-tab.md)
  toolCallHistory: 'advanced', // Tool calls drawer: consolidated tool-call list for the active conversation (openspec: add-tool-call-history)
  promptExpand: 'advanced', // composer button that opens the current draft in a large editor popup (openspec: add-prompt-expand-popup)
  footerClauses: 'advanced', // composer button + popup: standing instructions appended to every send while active (openspec: prompt-footer-clauses)
  localAppDiscovery: 'advanced', // Discover local apps in each agent dock: Discover + panel-opener buttons and the findings panel overlay (openspec: discover-local-apps, discover-apps-panel)
  understandingAgent: 'advanced', // "Ask for understanding" button in each agent dock: fork the conversation → build the Understanding app (openspec: add-ask-for-understanding)
  goalAgent: 'advanced', // "Update goal" button + Auto in each agent dock, next to Ask for understanding: read the conversation → keep the Goal app current (openspec: goal-app)
  agentProvider: 'advanced', // per-repo engine selector in each agent dock: claude | codex (openspec: provider-agnostic-runner)
  cockpitTab: 'advanced', // read-only OpenSpec Cockpit tab, scoped to the selected repo (openspec: openspec-cockpit-in-harness)
  paneSpanButtons: 'advanced', // -/+ span steppers in each multi-pane top bar; reuses the Settings tabWidths span (openspec: add-pane-span-buttons)
  operatorMessages: 'advanced', // Operator messages drawer: consolidated list of the active conversation's user-role messages (openspec: add-operator-message-history)
  codeHighlight: 'advanced', // IDE line-number gutter for code/text files + C# token coloring in the Files viewer (openspec: add-cs-syntax-highlighting)
  accountChips: 'advanced', // dashboard GitHub + Claude account-status chips beside the Scoreboard (openspec: add-account-status)
  gitIdentityRows: 'advanced', // per-dock "commits as / pushes as" identity rows in the git section (openspec: add-git-identity-surface)
  githubTokenControl: 'advanced', // write-only PAT control in the GitHub chip to set the global credential (openspec: add-git-identity-surface)
  codexKeyControl: 'advanced', // write-only OpenAI API-key control under the Codex chip -> `codex login --with-api-key` (openspec: codex-real-run)
  hostClock: 'advanced', // dashboard host-clock chip: the host box's wall time beside the Scoreboard (openspec: add-dashboard-host-clock)
  headerStatusStrip: 'advanced', // collapsible status strip under the app header hosting Scoreboard + account chips + host clock (openspec: add-header-status-strip)
  agenticAudit: 'advanced', // read-only agentic-call audit trail panel on the dashboard (openspec: add-agent-audit-trail)
  trafficPanel: 'advanced', // harness HTTP throughput monitor panel on the dashboard (openspec: traffic-monitor)
  dockLoopControls: 'advanced', // loop badge + arm-from-recipe control on dock agent cards (openspec: adopt-autopilot-loops)
  dockAppSplit: 'advanced', // dock split view: opened local app beside the chat instead of over the dock (openspec: dock-app-split-view)
  adminStatus: 'advanced', // always-admin status tile in the header strip: UAC-off state + enabler (openspec: add-always-admin-status)
  watchdogStatus: 'advanced', // harness keep-alive watchdog tile in the header strip: OS auto-start/restart state + one-click scheduled-task create (fleet task c96de7ae)
  chromeReadiness: 'advanced', // Claude-for-Chrome readiness tile in the header strip: preflight checks + live probe (openspec chrome-readiness-preflight)
  loopEvalsTab: 'advanced', // Operator-facing golden-example curation for loop evals (openspec: loop-evals)
  flagsFooter: 'advanced', // agent-flags footer strip: undismissed FLAG: lines from driven-loop replies (docs/loop-driven-agent-convention.md; no openspec — user opted out 2026-07-31)
  flagsDockBadge: 'advanced', // per-dock ⚑ badge + inline dismiss for that agent's open flags (same opt-out as flagsFooter)
  loopEvalRunner: 'advanced', // Tests tab E2E eval section: start/watch/stop live-mode loop-eval runs (openspec: add-loop-eval-ui-runner)
  archTab: 'advanced', // the arch agent's own surface: Arch tab + dashboard pop-up (openspec: add-arch-agent)
  tasksAgent: 'advanced', // the Tasks agent's surface: Tasks tab + Management App tab (openspec: tasks-agent)
  ideasBreakUp: 'advanced', // "Break into tasks" on the Ideas composer -> Tasks agent (openspec: tasks-agent)
  ideasElaborate: 'advanced', // "Elaborate" on an idea card + the Management "Elaborate ideas" tab: a document + whiteboard per idea (openspec: elaborate-ideas)
  visualizationsTab: 'advanced', // Management Visualizations tab: arch-authored pages with live repo-agent buttons (openspec visualizations-tab)
  kanbanAgentDrop: 'advanced', // Drag a Fleet Status chip onto the Kanban: add a leg / create a DEFAULT card (openspec kanban-drop-agent-leg)
  browserMode: 'advanced', // 🌐 chat toolbar toggle: run builder turns with Claude-in-Chrome browser tools (openspec: claude-in-chrome)
  archHandover: 'advanced', // dock "Hand to arch" / take back / pin control for the repo's branch (openspec: arch-branch-handover)
  archPrompts: 'advanced', // the Arch composer's 📋 Prompts picker + placeholder chips (openspec: arch-custom-prompts; the library moved to the Management Prompts tab, openspec arch-prompts-tab)
  bigScreen: 'advanced', // the "📺 big screen" header pill: this tab takes the phone remote's commands + mints the pairing PIN (openspec: sofa-mode)
  remoteView: 'advanced', // the phone remote at /remote — its own page, reached by URL + pairing; listed per the convention, the page itself is not mode-gated (openspec: sofa-mode)
};

const MODE_KEY = 'claudeweb_ui_mode';
const UiModeContext = createContext(null);

export function useUiMode() {
  const ctx = useContext(UiModeContext);
  if (!ctx) throw new Error('useUiMode must be used within a <UiModeProvider>');
  return ctx;
}

// True when the feature is visible in the current mode.
export function useFeature(name) {
  const { uiMode } = useUiMode();
  return FEATURES[name] === 'basic' || uiMode === 'advanced';
}

export function UiModeProvider({ children }) {
  const [uiMode, setUiModeState] = useState(() => {
    try {
      return localStorage.getItem(MODE_KEY) === 'advanced' ? 'advanced' : 'basic';
    } catch {
      return 'basic';
    }
  });

  const setUiMode = useCallback((mode) => {
    try {
      localStorage.setItem(MODE_KEY, mode);
    } catch {
      /* private mode */
    }
    setUiModeState(mode);
  }, []);

  const value = { uiMode, isAdvanced: uiMode === 'advanced', setUiMode };
  return <UiModeContext.Provider value={value}>{children}</UiModeContext.Provider>;
}
