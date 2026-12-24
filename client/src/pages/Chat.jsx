import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import MessageBubble, { MessageGap, ElapsedTotal } from '../components/chat/MessageBubble';
import { messageTimeMs } from '../components/chat/messageTime';
import ChatInput from '../components/chat/ChatInput';
import ThinkingIndicator from '../components/chat/ThinkingIndicator';
import WorkingBar from '../components/chat/WorkingBar';
import ActivitySteps from '../components/chat/ActivitySteps';
import SessionPicker from '../components/chat/SessionPicker';
import UnderstandingPanel from '../components/chat/UnderstandingPanel';
import { toggleHint } from '../components/dashboard/chromeReadiness';
import ToolCallsPanel from '../components/chat/ToolCallsPanel';
import OperatorMessagesPanel from '../components/chat/OperatorMessagesPanel';
import ErrorBanner from '../components/shared/ErrorBanner';
import ClaudeViewToggle from '../components/shared/ClaudeViewToggle';
import ModelSelector from '../components/chat/ModelSelector';
import ProviderCapabilities from '../components/chat/ProviderCapabilities';
import { providerOf, defaultModelFor } from '../components/chat/models';
import { getModelCatalog } from '../components/chat/modelCatalogStore';
import { TRANSCRIPT_WINDOW, windowOf } from '../components/chat/transcriptWindow';
import { apiGet, apiPost } from '../api/client';
import { useChat } from '../context/ChatContext';
import { useDock } from '../context/DockContext';
import { useFeature } from '../context/UiModeContext';
import RequestApprovals from '../components/chat/RequestApprovals';
import useQueueLoopStatus from '../hooks/useQueueLoopStatus';
import { useT } from '../i18n/LanguageContext';
import '../components/chat/chat.css';

// The chat screen. Conversation state + streaming live in ChatContext (mounted
// in Layout) so they survive navigating to other tabs. This component is the
// view: it renders the messages and owns only the scroll behavior.
//
// Long chats are slow because every turn mounts a heavy markdown bubble, and we
// almost never scroll up — so we render only the recent TAIL by default
// (plans/chat-windowing.md). Older messages stay in state; a "Show earlier"
// button reveals them in chunks. WINDOW/CHUNK are render-only caps, not data —
// ONE definition shared with the arch conversation (transcriptWindow.js, openspec
// arch-chat-window), so both surfaces window identically.
const { WINDOW, REVEAL_CHUNK } = TRANSCRIPT_WINDOW;
//
// Normally it drives the ACTIVE conversation (useChat). The Agent Dashboard's
// "wall of phones" reuses this same view for a BACKGROUND agent by passing a
// `chat` facade from useChatFor + `embedded` (drops the app-level chrome —
// Claude/Term toggle, project/harness scopes, understanding panel — that only
// makes sense for the one active conversation). See plans/agent-dashboard.md.
export default function Chat({
  chat: injected,
  embedded = false,
  stashTabId,
  // Queue-armed strip marking (openspec: queue-loop-visibility, D2): the dock
  // chat receives its agent's loop projection row from the Dashboard's
  // existing poll (Dashboard → PinnedAgent → here); the main chat page polls
  // its own via useQueueLoopStatus below.
  queueLoop: queueLoopProp,
  // Per-dock "maximize chat" toggle (openspec add-maximize-chat-dock): owned by
  // PinnedAgent (which collapses the .phone__* chrome). Only passed in the
  // embedded dock chat context, so the button below renders only there.
  chatMaximized = false,
  toggleChatMaximized,
  // Composer-only mode (openspec local-app-overlay-keep-composer): while a dock
  // shows an alternate view (local app / Event Console / Files) the chat stays
  // MOUNTED below it with everything but the composer hidden via CSS — so the
  // operator can keep prompting and stream/scroll state survives the view.
  composerOnly = false,
}) {
  const { t } = useT();
  const active = useChat();
  const {
    messages,
    sessionId,
    draft,
    setDraft,
    attachment,
    setAttachment,
    streaming,
    error,
    pickerOpen,
    setPickerOpen,
    sessions,
    sessionsLoading,
    sessionsError,
    model,
    changeModel,
    browserOn,
    setBrowserOn,
    contextTokens,
    send,
    stop,
    startNewConversation,
    resumeConversation,
    openPicker,
    refresh,
    chatView,
    setChatView,
    hasSelfRepo,
    liveToolCalls,
    activeRepoId,
  } = injected || active;
  const provider = providerOf(model) || 'claude';

  // Main-page counterpart of the dock's queueLoop prop: poll the ungated loop
  // projection only while an agent tab is active with a non-empty stash — the
  // exact condition under which the strip could mark anything.
  const { activeTabId: dockActiveTabId, activeTab: dockActiveTab } = useDock();
  const canDockLoops = useFeature('dockLoopControls');
  const polledQueueLoop = useQueueLoopStatus({
    enabled:
      !embedded && canDockLoops && !!dockActiveTabId && (dockActiveTab?.stash?.length || 0) > 0,
    repoId: dockActiveTab?.repoId,
  });
  const queueLoop = embedded ? queueLoopProp : polledQueueLoop;

  const showContextMeter = useFeature('contextMeter');
  const showRequestApprovals = useFeature('requestApprovals');
  const showDualChat = useFeature('dualChat');
  const showBrowserMode = useFeature('browserMode');
  const showUnderstanding = useFeature('understandingPanel');
  const showToolCalls = useFeature('toolCallHistory');
  const showOperators = useFeature('operatorMessages');
  const [toolsOpen, setToolsOpen] = useState(false);
  const [operatorsOpen, setOperatorsOpen] = useState(false);

  // Browser mode (openspec claude-in-chrome): the 🌐 toggle appears on every
  // builder-lane chat surface — the main chat AND embedded dashboard docks —
  // and is hidden only in the read-only Ask view (the dock's Ask lane reports
  // itself via the facade's `lane`). When toggled on we fetch
  // /api/chrome/status once so a host that can't do browser work is explained
  // next to the toggle rather than failing silently.
  const [chromeStatus, setChromeStatus] = useState(null);
  const [chromePreflight, setChromePreflight] = useState(null);
  const browserVisible =
    showBrowserMode && provider === 'claude' && (embedded ? injected?.lane !== 'ask' : chatView !== 'ask');
  useEffect(() => {
    if (!browserVisible || !browserOn) {
      setChromeStatus(null);
      return;
    }
    let alive = true;
    apiGet('/chrome/status')
      .then((s) => { if (alive) setChromeStatus(s); })
      .catch(() => { if (alive) setChromeStatus(null); });
    // The same preflight the status strip shows (openspec chrome-readiness-preflight): a cached
    // read, shared by every dock that has the toggle on, refreshed while it stays on.
    const readPreflight = () => apiGet('/chrome/preflight')
      .then((p) => { if (alive) setChromePreflight(p); })
      .catch(() => {});
    readPreflight();
    const timer = setInterval(() => { if (!document.hidden) readPreflight(); }, 30000);
    return () => { alive = false; clearInterval(timer); };
  }, [browserVisible, browserOn]);
  const chromeHint = !chromeStatus
    ? ''
    : !chromeStatus.available
      ? (chromeStatus.hostRegistered ? t('chat.browserNoCli') : t('chat.browserNoHost'))
      // Held by ANOTHER agent (openspec chrome-per-agent-mode): this agent's own
      // browser run is not a conflict, so the hint names only a different holder.
      : chromeStatus.busy && chromeStatus.busyRepoId !== activeRepoId
        ? t('chat.browserBusy').replace('{repo}', chromeStatus.busyRepo || '?')
        : '';
  const readinessHint = browserOn ? toggleHint(chromePreflight) : null;

  // The tool-calls and operator-messages panels both overlay the chat area, so
  // only one can be open at a time — opening either closes the other.
  function toggleTools() {
    setToolsOpen((v) => !v);
    setOperatorsOpen(false);
  }
  function toggleOperators() {
    setOperatorsOpen((v) => !v);
    setToolsOpen(false);
  }

  const scrollRef = useRef(null);
  const stickToBottom = useRef(true);

  // Only the last `visibleCount` messages are rendered; the rest stay in state.
  const [visibleCount, setVisibleCount] = useState(WINDOW);

  // Conversation refresh — only the per-agent dock facade (useChatFor) exposes
  // `refresh`; the main chat doesn't, so the button only appears on docks. It
  // re-pulls this agent's latest transcript / reattaches a live run.
  const [refreshing, setRefreshing] = useState(false);
  async function handleRefresh() {
    if (refreshing || !refresh) return;
    setRefreshing(true);
    try {
      await refresh();
    } finally {
      setRefreshing(false);
    }
  }
  const { start, hidden } = windowOf(messages.length, visibleCount);

  // Pin the user's most recent prompt at the top so it stays visible no matter
  // how much the agent writes (plans/pin-last-prompt.md). Clamped, click to
  // expand. A copy — the message still renders in the transcript below.
  const lastUserText = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      if (messages[i].role === 'user' && (messages[i].text || '').trim()) return messages[i].text;
    }
    return '';
  }, [messages]);
  const [pinnedExpanded, setPinnedExpanded] = useState(false);

  // Switching conversations (resume / new / dashboard agent swap) snaps the
  // window back to the tail so we never mount a huge history up front.
  useEffect(() => {
    setVisibleCount(WINDOW);
  }, [sessionId]);

  // Revealing earlier messages prepends content above the viewport; keep the
  // user's reading position by restoring distance-from-bottom after the render.
  const revealAnchor = useRef(null);
  useLayoutEffect(() => {
    if (revealAnchor.current == null) return;
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight - revealAnchor.current;
    revealAnchor.current = null;
  }, [visibleCount]);

  function revealEarlier() {
    const el = scrollRef.current;
    if (el) revealAnchor.current = el.scrollHeight - el.scrollTop;
    setVisibleCount((n) => n + REVEAL_CHUNK);
  }

  const scrollToBottom = useCallback(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, []);

  function handleScroll() {
    const el = scrollRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    stickToBottom.current = distanceFromBottom < 40;
  }

  // Follow new content while streaming (unless the user scrolled up to read).
  useEffect(() => {
    if (stickToBottom.current) scrollToBottom();
  }, [messages, streaming, scrollToBottom]);

  // Brief "starting" dots before the first event of a turn arrives.
  const last = messages[messages.length - 1];
  // The prompt that started the running turn — its stored time anchors the
  // working strip's elapsed counter (no findLast: older phone browsers lack it).
  let lastUserMessage = null;
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i].role === 'user') { lastUserMessage = messages[i]; break; }
  }
  const awaitingFirst =
    streaming && last && last.role === 'assistant' && !last.text && (!last.steps || last.steps.length === 0);

  // On (re)mount -- e.g. coming back from the Files tab -- jump to the latest.
  useEffect(() => {
    scrollToBottom();
  }, [scrollToBottom]);

  // Leaving composer-only mode: while the body was display:none its scroll
  // metrics were zero, so every autoscroll during that time was a no-op and the
  // position is lost on re-show — snap back to the tail (where any turn that
  // streamed behind the alternate view now ends).
  useEffect(() => {
    if (!composerOnly) {
      stickToBottom.current = true;
      scrollToBottom();
    }
  }, [composerOnly, scrollToBottom]);

  function handleSend(text) {
    stickToBottom.current = true;
    setVisibleCount(WINDOW);
    send(text);
  }

  return (
    <div className={`chat${embedded ? ' chat--embedded' : ''}${composerOnly ? ' chat--composer-only' : ''}`}>
      {!embedded && showDualChat && (
        <div className="chat__scopes" role="tablist" aria-label={t('chat.scopesAria')}>
          <button
            type="button"
            role="tab"
            aria-selected={chatView === 'project'}
            className={`chat__scope${chatView === 'project' ? ' chat__scope--on' : ''}`}
            onClick={() => setChatView('project')}
          >
            {t('chat.tabProject')}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={chatView === 'harness'}
            className={`chat__scope${chatView === 'harness' ? ' chat__scope--on' : ''}`}
            disabled={!hasSelfRepo}
            title={hasSelfRepo ? undefined : t('chat.noSelfRepo')}
            onClick={() => setChatView('harness')}
          >
            {t('chat.tabClaudeWeb')}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={chatView === 'ask'}
            className={`chat__scope${chatView === 'ask' ? ' chat__scope--on' : ''}`}
            title={t('chat.askHint')}
            onClick={() => setChatView('ask')}
          >
            {t('chat.tabAsk')}
          </button>
        </div>
      )}
      {!embedded && showDualChat && chatView === 'ask' && (
        <p className="chat__ask-note">{provider === 'codex' ? 'Codex Ask blocks filesystem writes. Connected MCP services may still perform external actions.' : t('chat.askHint')}</p>
      )}
      {!embedded && <ProviderCapabilities provider={provider} onChooseClaude={() => changeModel(defaultModelFor('claude', getModelCatalog()))} />}
      <div className="chat__bar">
        {!embedded && <ClaudeViewToggle />}
        <button type="button" className="chat__conversations" onClick={openPicker}>
          {t('chat.yourConversations')}
        </button>
        {showContextMeter && contextTokens > 0 && (
          <span className="chat__ctx" title={provider === 'codex' ? `${contextTokens.toLocaleString()} turn input tokens, including cached input. Context occupancy is not reported.` : `${contextTokens.toLocaleString()} context tokens`}>
            {provider === 'codex' ? 'turn input' : 'ctx'} {Math.round(contextTokens / 1000)}K
          </span>
        )}
        <ModelSelector value={model} onChange={changeModel} />
        {browserVisible && (
          <button
            type="button"
            className={`chat__browser${browserOn ? ' chat__browser--on' : ''}`}
            onClick={() => setBrowserOn(!browserOn)}
            title={browserOn ? t('chat.browserOnTitle') : t('chat.browserOffTitle')}
            aria-label={t('chat.browserToggle')}
            aria-pressed={browserOn}
          >
            🌐
          </button>
        )}
        {browserVisible && browserOn && chromeHint && (
          <span className="chat__browser-hint" title={chromeHint}>
            ⚠ {chromeHint}
          </span>
        )}
        {browserVisible && browserOn && !chromeHint && readinessHint && (
          <span className="chat__browser-hint" title={readinessHint.text} data-chrome-hint={readinessHint.kind}>
            {readinessHint.kind === 'blocked' ? `⚠ ${t('chat.browserBlocked')}: ${readinessHint.short}` : `🔧 ${readinessHint.short} — ${t('chat.browserRepairs')}`}
          </span>
        )}
        {toggleChatMaximized && (
          <button
            type="button"
            className={`chat__maximize${chatMaximized ? ' chat__maximize--on' : ''}`}
            onClick={toggleChatMaximized}
            title={chatMaximized ? t('chat.restoreChat') : t('chat.maximizeChat')}
            aria-label={chatMaximized ? t('chat.restoreChat') : t('chat.maximizeChat')}
            aria-pressed={chatMaximized}
          >
            {chatMaximized ? '⤡' : '⤢'}
          </button>
        )}
        {showToolCalls && (
          <button
            type="button"
            className={`chat__tools${toolsOpen ? ' chat__tools--on' : ''}`}
            onClick={toggleTools}
            title={t('chat.toolCalls')}
            aria-label={t('chat.toolCalls')}
            aria-pressed={toolsOpen}
          >
            {t('chat.toolCalls')}
          </button>
        )}
        {showOperators && (
          <button
            type="button"
            className={`chat__operators${operatorsOpen ? ' chat__operators--on' : ''}`}
            onClick={toggleOperators}
            title={t('chat.operatorMessages')}
            aria-label={t('chat.operatorMessages')}
            aria-pressed={operatorsOpen}
          >
            {t('chat.operatorMessages')}
          </button>
        )}
        {refresh && (
          <button
            type="button"
            className={`chat__refresh${refreshing ? ' is-spinning' : ''}`}
            onClick={handleRefresh}
            disabled={refreshing}
            title={t('chat.refresh')}
            aria-label={t('chat.refresh')}
          >
            ↻
          </button>
        )}
        <button type="button" className="chat__new" onClick={startNewConversation}>
          {t('chat.new')}
        </button>
      </div>

      {!embedded && showUnderstanding && <UnderstandingPanel />}

      {lastUserText && (
        <button
          type="button"
          className={`chat__pinned${pinnedExpanded ? ' chat__pinned--expanded' : ''}`}
          onClick={() => setPinnedExpanded((v) => !v)}
          title={pinnedExpanded ? t('chat.pinnedCollapse') : t('chat.pinnedExpand')}
          aria-expanded={pinnedExpanded}
        >
          <span className="chat__pinned-label">{t('chat.lastPrompt')}</span>
          <span className="chat__pinned-text">{lastUserText}</span>
        </button>
      )}

      <div className="chat__body">
        <div className="chat__scroll" ref={scrollRef} onScroll={handleScroll}>
          {hidden > 0 && (
            <button type="button" className="chat__earlier" onClick={revealEarlier}>
              {t('chat.showEarlier')} ({hidden})
            </button>
          )}
          {messages.slice(start).map((m, i, arr) => {
            const key = start + i; // absolute index — stable as the window slides
            const t = messageTimeMs(m);
            return (
              <div key={key} className="turn">
                <MessageGap prev={messageTimeMs(arr[i - 1])} cur={t} />
                {m.role === 'assistant' && m.steps?.length > 0 && <ActivitySteps steps={m.steps} />}
                {(m.text || m.role === 'user') && <MessageBubble role={m.role} text={m.text} actor={m.actor} time={t} />}
              </div>
            );
          })}
          {awaitingFirst && <ThinkingIndicator />}
          {error && <ErrorBanner message={error} />}
          <ElapsedTotal messages={messages} className="chat__elapsed" />
        </div>

        {/* Tool-call history overlays the chat message area (not a separate
            drawer); the same toolbar button toggles it back to the chat. Works
            for the active chat and an embedded dashboard dock alike — the data
            comes from whichever chat source drives this view. */}
        {showToolCalls && (
          <ToolCallsPanel
            open={toolsOpen}
            onClose={() => setToolsOpen(false)}
            sessionId={sessionId}
            streaming={streaming}
            liveToolCalls={liveToolCalls}
            repoId={activeRepoId}
          />
        )}

        {/* Operator messages overlay the same chat area as the tool-call drawer
            (mutually exclusive). Purely client-side over the loaded messages. */}
        {showOperators && (
          <OperatorMessagesPanel
            open={operatorsOpen}
            onClose={() => setOperatorsOpen(false)}
            messages={messages}
          />
        )}
      </div>

      {/* What this agent asked for and the Operator has not decided yet (openspec send-as-written):
          the same card in the main chat and in an embedded dock chat. Nothing waiting = nothing shown. */}
      {showRequestApprovals && !composerOnly && activeRepoId && <RequestApprovals repoId={activeRepoId} />}

      <ChatInput
        value={draft}
        onChange={setDraft}
        onSend={handleSend}
        onStop={stop}
        streaming={streaming}
        // Pinned, always-moving working strip for the whole turn (openspec
        // chat-working-indicator). It rides the composer — fixed on the page,
        // static in the dock — so it stays visible wherever the transcript is
        // scrolled and never disappears between events like the step spinner.
        working={streaming ? (
          <WorkingBar
            steps={last?.role === 'assistant' ? last.steps : null}
            startedAt={messageTimeMs(lastUserMessage) || undefined}
          />
        ) : null}
        attachment={attachment}
        onAttach={setAttachment}
        embedded={embedded}
        stashTabId={stashTabId}
        repoId={activeRepoId}
        queueLoop={queueLoop}
      />

      <SessionPicker
        open={pickerOpen}
        sessions={sessions}
        loading={sessionsLoading}
        error={sessionsError}
        activeId={sessionId}
        onSelect={resumeConversation}
        onNew={startNewConversation}
        onClose={() => setPickerOpen(false)}
        onMakeMain={activeRepoId ? async (id) => { try { await apiPost('/main-conversation', { sessionId: id }, { repoId: activeRepoId }); setPickerOpen(false); } catch (e) { window.alert(e?.message || String(e)); } } : undefined}
      />
    </div>
  );
}
