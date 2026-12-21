import { useEffect, useState } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { apiGet } from '../api/client';
import HeaderStatusStrip from '../components/header/HeaderStatusStrip';
import BigScreenPill from '../components/remote/BigScreenPill';
import SaveButton from '../components/shared/SaveButton';
import LanguageToggle from '../components/shared/LanguageToggle';
import ThemeToggle from '../components/shared/ThemeToggle';
import ModeToggle from '../components/shared/ModeToggle';
import ProjectChip from '../components/shared/ProjectChip';
import StaleVersionBanner from '../components/shared/StaleVersionBanner';
import FlagsFooter from '../components/shared/FlagsFooter';
import { FlagsProvider } from '../context/FlagsContext';
import { SaveProvider } from '../components/history/SaveHandler';
import { ChatProvider } from '../context/ChatContext';
import { RepoProvider, useRepo } from '../context/RepoContext';
import { DockProvider, useDock } from '../context/DockContext';
import { LocalAppFramesProvider } from '../context/LocalAppFramesContext';
import LocalAppFrameHost from '../components/app/LocalAppFrameHost';
import { PromptsProvider } from '../context/PromptsContext';
import { FooterClausesProvider } from '../context/FooterClausesContext';
import { PromptPlansProvider } from '../context/PromptPlansContext';
import { PromptNotesProvider } from '../context/PromptNotesContext';
import { UiModeProvider, useFeature } from '../context/UiModeContext';
import { UiSettingsProvider } from '../context/UiSettingsContext';
import { useT } from '../i18n/LanguageContext';
import { resolveTabTitle } from '../hostTitle';
import Dashboard from '../pages/Dashboard';
import BottomNav from './BottomNav';
import PaneStrip, { useMultiPane } from './PaneStrip';
import { isAgentPath, landingPathForAgentLink } from './tabOrder';

// Header title: in Advanced Mode shows "machine · project · branch" so the
// Operator always sees which host/repo/branch they are driving; Basic Mode
// keeps the friendly app title.
//
// The title doubles as the agent-dashboard entry point
// (plans/dashboard-title-button.md): when the dashboard is available (Advanced
// + 2+ agents — the same gate the old standalone button used) it renders as a
// button that toggles the overlay; otherwise it stays a plain label.
function HeaderTitle({ dashOpen, onToggleDash }) {
  const { t } = useT();
  const show = useFeature('machineName');
  const dashEnabled = useFeature('agentDashboard');
  const { current } = useRepo();
  const { tabs } = useDock();
  const [machineName, setMachineName] = useState(null);
  const [branch, setBranch] = useState(null);

  useEffect(() => {
    if (!show) return;
    apiGet('/health')
      .then((h) => setMachineName(h.machineName || null))
      .catch(() => setMachineName(null));
  }, [show]);

  useEffect(() => {
    if (!show || !current) {
      setBranch(null);
      return;
    }
    apiGet('/branch', { repoId: current.id })
      .then((b) => setBranch(b.branch || null))
      .catch(() => setBranch(null));
  }, [show, current]);

  const text = (!show || !machineName)
    ? t('app.title')
    : [machineName, current?.name, branch].filter(Boolean).join(' · ');

  if (dashEnabled && tabs.length >= 2) {
    return (
      <button
        type="button"
        className={`app-header__title app-header__title--btn${dashOpen ? ' app-header__title--active' : ''}`}
        onClick={onToggleDash}
        aria-pressed={dashOpen}
        title={t('dashboard.shortcutHint')}
      >
        {text}
      </button>
    );
  }
  return <h1 className="app-header__title">{text}</h1>;
}

// HELLO button (user request 2026-06-12, no plan file — flagged): inert,
// Advanced-only, text deliberately not i18n'd.
function HelloButton() {
  if (!useFeature('helloButton')) return null;
  return <button type="button" className="hello-btn">HELLO</button>;
}

// The build stamp is an Operator debugging aid — Advanced Mode only.
function BuildStamp() {
  if (!useFeature('buildStamp')) return null;
  return (
    <span className="build-stamp">
      {new Date(__BUILD_TIME__).toLocaleString()}
    </span>
  );
}

// Inner shell so it can use the provider hooks (UiMode for multi-pane).
// On a wide Advanced-mode window the content area becomes a pane strip
// (plans/multi-pane.md); otherwise the classic single-page Outlet.
function StudioShell() {
  const { t } = useT();
  const { multi, panes, activeKey } = useMultiPane();
  // The Agent tab (openspec tabbed-agent-tab) takes the whole screen whatever the pane /
  // span / order settings: no pane strip, no phone-column cap, no content padding.
  const agentRoute = isAgentPath(useLocation().pathname);
  // The landing tab (openspec tabbed-agent-tab): when DockContext consumed an ?agent= link
  // (the Management board's "open harness"), go to the Agent tab — replace, so back / refresh
  // do not re-steer. Only such a link lands there; a plain open of /studio is as before.
  const navigate = useNavigate();
  const { agentLink } = useDock();
  const agentTabOn = useFeature('agentTab');
  useEffect(() => {
    if (!agentLink) return;
    const landing = landingPathForAgentLink(agentTabOn);
    if (window.location.pathname.replace(/\/+$/, '') !== landing) navigate(landing + window.location.search + window.location.hash, { replace: true });
  }, [agentLink]); // eslint-disable-line react-hooks/exhaustive-deps
  const dashEnabled = useFeature('agentDashboard');
  const [dashOpen, setDashOpen] = useState(false);
  // The tab title is the machine this tab is connected to (board task c97579f3), not
  // the greeting: the server stamps it into the shell, and this keeps it there on
  // every render/navigation. Resolved once per page load.
  useEffect(() => {
    let alive = true;
    resolveTabTitle().then((title) => { if (alive) document.title = title; });
    return () => { alive = false; };
  }, []);
  // Keyboard: Ctrl/Cmd+Shift+D toggles the dashboard overlay <-> tab view
  // (plans/dashboard-shortcut.md); Escape closes it. Ignored while typing so it
  // never fires mid-message; preventDefault so it wins over any browser binding.
  useEffect(() => {
    const onKey = (e) => {
      const el = e.target;
      const typing = /^(input|textarea|select)$/i.test(el?.tagName || '') || el?.isContentEditable;
      if (dashEnabled && (e.metaKey || e.ctrlKey) && e.shiftKey && !e.altKey
          && (e.key === 'd' || e.key === 'D') && !typing) {
        e.preventDefault();
        setDashOpen((o) => !o);
        return;
      }
      if (e.key === 'Escape' && dashOpen) setDashOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [dashEnabled, dashOpen]);
  // Basic mode is always the plain tabbed view: if the dashboard feature goes
  // away while the overlay is open (Advanced → Basic), close it so stale
  // open-state can't keep it showing (plans/basic-mode-no-dashboard.md).
  useEffect(() => {
    if (!dashEnabled && dashOpen) setDashOpen(false);
  }, [dashEnabled, dashOpen]);
  return (
    <div className="app-shell">
      <div className={`app-frame${multi ? ' app-frame--multi' : ''}${agentRoute ? ' app-frame--agent' : ''}`}>
        <StaleVersionBanner />
        <header className="app-header">
          <HeaderTitle dashOpen={dashOpen} onToggleDash={() => setDashOpen((o) => !o)} />
          <div className="app-header__actions">
            <BigScreenPill />
            <HelloButton />
            <ProjectChip />
            <LanguageToggle />
            <SaveButton />
            <ThemeToggle />
            <ModeToggle />
          </div>
        </header>

        {/* Always-available status strip (openspec add-header-status-strip):
            sits between the header and the content branch so it shows on every
            screen, including while the dashboard overlay is open. */}
        <HeaderStatusStrip />

        {dashEnabled && dashOpen ? (
          // Full-screen overview: replaces the content area and hides the
          // bottom nav / pane strip (plans/agent-dashboard.md). Top bar stays
          // visible so the same button (or Escape, or the in-overlay ×) closes.
          // Requires dashEnabled too, so Basic mode never renders it.
          <main className="app-content app-content--dash">
            <Dashboard onClose={() => setDashOpen(false)} />
          </main>
        ) : multi && !agentRoute ? (
          <PaneStrip panes={panes} activeKey={activeKey} />
        ) : (
          <main className={`app-content${agentRoute ? ' app-content--agent' : ''}`} data-agent-route={agentRoute || undefined}>
            <Outlet />
          </main>
        )}

        {!dashOpen && <BottomNav />}
        {/* Agent-flags footer: rendered even while the dashboard overlay is
            open — an open complaint stays visible on every screen until
            dismissed (that is its whole point). Stacks above the fixed nav
            whenever the nav is showing. */}
        <FlagsFooter aboveNav={!dashOpen} />
        <BuildStamp />
      </div>
      {/* Keep-alive home of every embedded local-app iframe (openspec
          local-app-state-preserve): OUTSIDE the content branch above, so no
          tab switch, dashboard toggle, or pane eviction can unmount a frame. */}
      <LocalAppFrameHost />
    </div>
  );
}

export default function Layout() {
  return (
    <UiModeProvider>
      <UiSettingsProvider>
        <RepoProvider>
          <DockProvider>
            <LocalAppFramesProvider>
              <SaveProvider>
                {/* Above ChatProvider: sendTo reads active clauses at send time
                    (openspec prompt-footer-clauses). */}
                <FooterClausesProvider>
                <ChatProvider>
                  <FlagsProvider>
                    <PromptsProvider>
                      <PromptPlansProvider>
                        <PromptNotesProvider>
                          <StudioShell />
                        </PromptNotesProvider>
                      </PromptPlansProvider>
                    </PromptsProvider>
                  </FlagsProvider>
                </ChatProvider>
                </FooterClausesProvider>
              </SaveProvider>
            </LocalAppFramesProvider>
          </DockProvider>
        </RepoProvider>
      </UiSettingsProvider>
    </UiModeProvider>
  );
}
