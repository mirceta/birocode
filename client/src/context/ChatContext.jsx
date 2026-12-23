import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { apiGet, apiPost, apiStream, apiStreamGet, apiUpload } from '../api/client';
import { hubAttach, hubSupported } from '../api/chatStreamHub';
import { appendThinking, applyToolEvent, settleSteps } from '../components/chat/turnSteps';
import { createSseParser } from '../components/chat/sseParser';
import { getModel, setModel as persistModel } from '../components/chat/ModelSelector';
import { providerOf, effectiveModelFor } from '../components/chat/models';
import { useModelCatalog } from '../components/chat/modelCatalogStore';
import { agentKeyFor, bootstrapBrowserAgents, isBrowserOn, saveBrowserAgents, sendCarriesBrowser, withBrowserOn } from '../components/chat/browserMode';
import { useDock } from './DockContext';
import { useFooterClauses } from './FooterClausesContext';
import { useRepo } from './RepoContext';
import { appendFooterClauses } from '../components/chat/footerClauses';
import { useFeature, useUiMode } from './UiModeContext';
import { useT } from '../i18n/LanguageContext';

// Holds per-tab chat conversations. Each Dock tab gets its own independent
// conversation state (messages, sessionId, streaming, draft, etc.). The active
// tab's state is surfaced through useChat() so existing consumers (Chat page,
// ChatInput) work without changes.
//
// When no Dock tabs exist, a "default" conversation keyed by the global repo
// selector is used, preserving the pre-Dock single-conversation experience.
//
// Dual chat (plans/dual-chat.md): next to 'default' lives a second fixed
// conversation key, 'harness', permanently pinned to the self repo (Claude
// Web itself). Which surface is visible is the device-local chatView in
// DockContext: 'agent' (dock tab / plain default — the pre-dual behavior),
// 'project' (the project-following chat) or 'harness'.
const ChatContext = createContext(null);

export function useChat() {
  const ctx = useContext(ChatContext);
  if (!ctx) throw new Error('useChat must be used within a <ChatProvider>');
  return ctx;
}

// Flatten a conversation's messages into a chronological list of tool calls,
// shaped like GET /sessions/{id}/tools so the Tool calls panel can render the
// live stream and the reconstructed transcript history uniformly. Only tool
// steps are pulled (thinking is left in the message stream). See the
// add-tool-call-history OpenSpec change.
function flattenToolCalls(messages) {
  const calls = [];
  for (const m of messages || []) {
    if (m.role !== 'assistant' || !m.steps) continue;
    for (const s of m.steps) {
      if (s.kind !== 'tool' || !s.id) continue;
      calls.push({
        id: s.id,
        name: s.name || 'tool',
        summary: s.summary || '',
        detail: s.detail || '',
        preview: s.preview || '',
        // null = still running (no result yet); matches the backend's Ok = null.
        ok: s.status === 'running' ? null : s.ok !== false,
        startedAt: s.startedAt || null,
      });
    }
  }
  return calls;
}

function emptyConversation(greeting) {
  return {
    messages: [greeting],
    sessionId: null,
    draft: '',
    attachment: null,
    streaming: false,
    error: '',
    contextTokens: null,
  };
}

export function ChatProvider({ children }) {
  const { t } = useT();
  const { currentRepoId, repos, reloadRepos } = useRepo();
  const { tabs, activeTab, activeTabId, updateTab, loaded: dockLoaded, chatView, setChatView } = useDock();
  const dualChat = useFeature('dualChat');
  const { isAdvanced } = useUiMode();
  // Footer clauses (openspec prompt-footer-clauses): read at send time so every
  // composer send — typed or approved queue chip — carries the active clauses.
  const { clauses: footerClauses } = useFooterClauses();
  // The harness's own repo — the backend pins it and flags it isSelf.
  const selfRepoId = repos.find((r) => r.isSelf)?.id || null;
  const greeting = () => ({ role: 'assistant', text: t('chat.greeting') });

  // Per-tab conversation map: tabId -> conversation state.
  // "default" key is used when no Dock tabs exist.
  const [convos, setConvos] = useState(() => ({
    default: emptyConversation(greeting()),
  }));

  // Per-tab abort controllers (not in React state — refs to avoid re-renders).
  const abortRefs = useRef({});
  // Highest event seq seen per conversation. The backend tags every SSE event
  // with a seq so a reattach (GET /api/chat/stream?after=N) never duplicates
  // or misses events (see plans/detached-runs.md).
  const seqRefs = useRef({});
  // Set while the user explicitly stopped a run, so reattach logic stands down.
  const stopRefs = useRef({});

  // The stored model choice is device-local and shared across repos; what a repo
  // actually receives is the EFFECTIVE model for its engine (openspec
  // codex-account-and-models): a Claude id on a codex repo becomes the codex
  // default and vice versa, so the picker and the repo's Engine never disagree.
  const [storedModel, setModelState] = useState(getModel);
  // The harness's live model catalogue (openspec editable-model-list): the family defaults
  // the effective model falls back to come from it, so an edited default is honoured.
  const modelCatalog = useModelCatalog();
  // While a cross-family model pick is being persisted (and the repo listing reloads),
  // remember the engine we asked for so the picker updates synchronously instead of
  // snapping back to the old engine's default for a beat.
  const [provOverride, setProvOverride] = useState({});
  const [modelErrors, setModelErrors] = useState({});
  const repoProviderOf = useCallback(
    (repoId) => provOverride[repoId]?.provider
      ?? (repos.find((r) => r.id === repoId)?.provider === 'codex' ? 'codex' : 'claude'),
    [repos, provOverride],
  );

  // Browser mode (openspec chrome-per-agent-mode): a PER-AGENT choice, not a device
  // flag. The map { agentKey: true } lives in localStorage; the agent key is the dock
  // tab, else the repo (browserMode.js). Only the agent whose own 🌐 is on sends
  // `browser: true`, so the spawned CLI gets --chrome for that agent alone. The old
  // device-global flag — the one bit every dock attached to every send, which let one
  // agent's browser run block prompts to all the others — is retired on first load.
  const [browserAgents, setBrowserAgentsState] = useState(() => bootstrapBrowserAgents(localStorage).map);
  const browserAgentsRef = useRef(browserAgents);
  const setBrowserOnFor = useCallback((agentKey, on) => {
    const next = withBrowserOn(browserAgentsRef.current, agentKey, !!on);
    browserAgentsRef.current = next;
    setBrowserAgentsState(next);
    saveBrowserAgents(localStorage, next);
  }, []);
  const browserOnFor = useCallback((agentKey) => isBrowserOn(browserAgents, agentKey), [browserAgents]);

  const [pickerOpen, setPickerOpen] = useState(false);
  const [sessions, setSessions] = useState([]);
  const [sessionsLoading, setSessionsLoading] = useState(false);
  const [sessionsError, setSessionsError] = useState(false);

  // Resolve which chat surface is visible. 'agent' is the pre-dual behavior
  // (active dock tab, else the plain default chat). The harness view degrades
  // to 'project' while repos are loading or when no self repo is registered.
  let view = dualChat ? chatView : 'agent';
  if (view === 'harness' && !selfRepoId) view = 'project';
  // Basic (End User) chat is always the project-following conversation, scoped
  // to currentRepoId (which RepoContext keeps off the self repo). The agent
  // dock and the dual "Claude Web" harness chat are Advanced-only, so a Basic
  // user must never have the chat driven by a (possibly self-repo) dock tab or
  // land on the harness conversation (openspec: hide-self-repo-from-basic).
  if (!isAdvanced) view = 'project';

  // Determine which conversation key is active, and the dock tab actually
  // backing it (null when a fixed Project/Claude Web chat is showing, so tab
  // status patches never hit a background agent).
  const visibleTab = view === 'agent' ? activeTab : null;
  const visibleTabId = view === 'agent' ? activeTabId : null;
  const activeKey =
    view === 'harness' ? 'harness'
      : view === 'ask' ? 'ask'
        : view === 'project' ? 'default' : activeTabId || 'default';
  // The repo to target for API calls. The Ask side conversation
  // (plans/repo-ask-chat.md) follows the active project, like the Project chat.
  const activeRepoId =
    view === 'harness' ? selfRepoId : visibleTab ? visibleTab.repoId : currentRepoId;
  // The run lane: the read-only "ask" lane can run concurrently with the
  // builder on the same repo; everything else is the full-capability builder.
  const activeLane = view === 'ask' ? 'ask' : 'builder';

  // A conversation "target" bundles the three things every chat action needs:
  // which conversation key, which repo to scope API calls to, and which dock
  // tab's badge to patch (null for the fixed Project/Claude Web chats). The
  // active target reproduces the pre-existing single-conversation behaviour;
  // useChatFor() (below) builds a target for a *background* agent so the Agent
  // Dashboard can render several agents' chats live at once (the "wall of
  // phones", plans/agent-dashboard.md). Every action takes an explicit target,
  // so a background phone never touches the active conversation.
  const activeTarget = { key: activeKey, repoId: activeRepoId, tabId: visibleTabId, lane: activeLane };

  // The picker shows the effective model for the active repo. Picking a model from
  // the OTHER family switches the repo's Engine on the server (the same POST the
  // dock's Engine select makes) and reloads the listing, so the next send runs on
  // that engine with that model. Management chats have no repo provider: the POST
  // fails harmlessly and the server drops a mismatched model anyway.
  const modelForRepo = (repoId) => effectiveModelFor(provOverride[repoId]?.model ?? repos.find((r) => r.id === repoId)?.model ?? storedModel, repoProviderOf(repoId), modelCatalog);
  const model = modelForRepo(activeRepoId);
  const changeModel = useCallback(async (id, targetRepoId = activeRepoId) => {
    persistModel(id);
    setModelState(id);
    const family = providerOf(id);
    if (family && targetRepoId) {
      setProvOverride((m) => ({ ...m, [targetRepoId]: { provider: family, model: id } }));
      setModelErrors((m) => ({ ...m, [targetRepoId]: '' }));
      try {
        await apiPost(`/repos/${targetRepoId}/provider`, { provider: family, model: id }); // route base is api/repos (plural)
        await reloadRepos();
      } catch (e) {
        setModelErrors((m) => ({ ...m, [targetRepoId]: `Could not save the agent model: ${e.message}` }));
      } finally {
        setProvOverride((m) => { const n = { ...m }; delete n[targetRepoId]; return n; });
      }
    }
  }, [activeRepoId, repoProviderOf, reloadRepos]);

  // Ensure a conversation entry exists for the active key. If the tab was
  // restored from localStorage with a stored sessionId (page reload), resume
  // it: seed the sessionId so the next send() uses --resume, and load the
  // transcript.
  useEffect(() => {
    if (convos[activeKey]) return;
    // Tabs arrive async from the backend (plans/dock-sync.md): wait for the
    // dock before seeding a tab conversation, so the tab's stored sessionId
    // is actually known here. The fixed keys don't depend on the dock.
    if (activeKey !== 'default' && activeKey !== 'harness' && activeKey !== 'ask' && !dockLoaded) return;
    const storedSessionId = visibleTab?.sessionId || null;
    setConvos((prev) => {
      if (prev[activeKey]) return prev;
      const fresh = emptyConversation(greeting());
      if (storedSessionId) {
        fresh.sessionId = storedSessionId;
        fresh.messages = [{ role: 'assistant', text: t('chat.loadingConversation') }];
      }
      return { ...prev, [activeKey]: fresh };
    });
    if (storedSessionId) loadTranscript(activeKey, storedSessionId, visibleTab.repoId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeKey, dockLoaded]);

  // When the global repo changes, reset the project-following default
  // conversation. The harness chat is pinned and never resets here; an
  // active agent view means the switch came from agent-repo-sync — leave
  // the default chat alone, as before.
  const prevRepoRef = useRef(currentRepoId);
  useEffect(() => {
    if (view === 'agent' && activeTabId) return; // Dock tabs manage their own repos.
    if (prevRepoRef.current === currentRepoId) return;
    prevRepoRef.current = currentRepoId;
    resetConversation('default');
    // The Ask side conversation also follows the active project — start it
    // fresh for the new repo so its context isn't carried across projects.
    resetConversation('ask');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentRepoId, activeTabId, view]);

  // Get the current conversation (safe fallback).
  const conv = convos[activeKey] || emptyConversation(greeting());

  // The active conversation's live tool calls (flattened from its message steps),
  // for the Tool calls panel. The panel merges these with the durable history it
  // fetches from /sessions/{id}/tools (add-tool-call-history).
  const liveToolCalls = useMemo(() => flattenToolCalls(conv.messages), [conv.messages]);

  // Update a specific conversation's state.
  const updateConvo = useCallback((key, updater) => {
    setConvos((prev) => {
      const current = prev[key];
      if (!current) return prev;
      const updated = typeof updater === 'function' ? updater(current) : { ...current, ...updater };
      return { ...prev, [key]: updated };
    });
  }, []);

  // Update the last assistant message in a specific conversation.
  const updateAssistant = useCallback((key, updater) => {
    updateConvo(key, (c) => {
      const msgs = c.messages.slice();
      const i = msgs.length - 1;
      if (i >= 0 && msgs[i].role === 'assistant') msgs[i] = updater(msgs[i]);
      return { ...c, messages: msgs };
    });
  }, [updateConvo]);

  const appendToken = useCallback(
    (key, text) => updateAssistant(key, (m) => ({ ...m, text: m.text + text })),
    [updateAssistant],
  );

  const addThinking = useCallback(
    (key, text) => updateAssistant(key, (m) => ({ ...m, steps: appendThinking(m.steps, text) })),
    [updateAssistant],
  );

  // A server-initiated (autopilot loop) send never passes through the composer,
  // so the backend emits the prompt as a 'user' stream event and this draws the
  // bubble the composer would have drawn. attachToRun appends an empty assistant
  // bubble before replay starts, so the user bubble slots in above it; without
  // one (already-attached client), append it plus a fresh assistant bubble for
  // the reply that follows.
  const addServerPrompt = useCallback(
    (key, text, actor) =>
      updateConvo(key, (c) => {
        const msgs = c.messages.slice();
        const last = msgs[msgs.length - 1];
        // actor (openspec: add-arch-agent): "loop" | "arch" | "wake" — the
        // bubble renders the tag so provenance is visible live, not only on reload.
        const user = actor ? { role: 'user', text, actor } : { role: 'user', text };
        if (
          last && last.role === 'assistant' && last.text === '' &&
          (!last.steps || last.steps.length === 0)
        ) {
          msgs.splice(msgs.length - 1, 0, user);
        } else {
          msgs.push(user, { role: 'assistant', text: '', steps: [] });
        }
        return { ...c, messages: msgs, streaming: true };
      }),
    [updateConvo],
  );

  const handleTool = useCallback(
    (key, evt) => updateAssistant(key, (m) => ({ ...m, steps: applyToolEvent(m.steps, evt) })),
    [updateAssistant],
  );

  function makeEventHandler(key, tabId) {
    return function handleEvent(evt) {
      // Dedup across reattaches: skip anything we already applied.
      if (evt.seq != null) {
        if (evt.seq <= (seqRefs.current[key] || 0)) return;
        seqRefs.current[key] = evt.seq;
      }
      switch (evt.type) {
        case 'handoff':
          updateConvo(key, (c) => ({ ...c, messages: [...c.messages.slice(0, -2), { role: 'assistant', text: evt.message }, ...c.messages.slice(-2)] }));
          break;
        case 'session':
          reloadRepos();
          if (evt.sessionId) {
            updateConvo(key, { sessionId: evt.sessionId });
            if (tabId) updateTab(tabId, { sessionId: evt.sessionId });
          }
          break;
        case 'user':
          // Autopilot loop prompt (openspec fix-loop-prompt-render). Composer
          // sends never receive this event, so no duplicate bubbles. The text is
          // the EXACT composition the CLI received (openspec
          // queue-loop-prompt-transparency) — the chat renders it verbatim, the
          // same way the transcript reload does.
          if (evt.text) addServerPrompt(key, evt.text, evt.actor);
          break;
        case 'thinking':
          addThinking(key, evt.text);
          break;
        case 'tool':
          handleTool(key, evt);
          break;
        case 'token':
          if (evt.text) appendToken(key, evt.text);
          break;
        case 'usage':
          // Raw context size in tokens for the ctx pill (plans/context-meter.md).
          if (evt.contextTokens > 0) updateConvo(key, { contextTokens: evt.contextTokens });
          break;
        case 'done':
          // The turn may have changed the repo's own records — a repo agent registers /
          // removes its local apps through its harness tools (openspec
          // agent-local-apps-self-service) — so the dock's app tiles and the Local tab
          // re-read /repos the moment it ends, with no step from the Operator.
          reloadRepos();
          if (evt.sessionId) {
            updateConvo(key, { sessionId: evt.sessionId });
            if (tabId) updateTab(tabId, { sessionId: evt.sessionId, status: 'done' });
          }
          break;
        case 'error':
          updateConvo(key, { error: evt.message || t('chat.genericError') });
          if (tabId) updateTab(tabId, { status: 'error' });
          break;
        default:
          break;
      }
    };
  }

  async function sendTo(text, { key, repoId, tabId, lane = 'builder' }) {
    updateConvo(key, { error: '' });
    const pendingFile = convos[key]?.attachment;
    updateConvo(key, { draft: '', attachment: null });

    let fullText = text;
    if (pendingFile) {
      try {
        const result = await apiUpload('/upload', pendingFile, { repoId });
        const suffix = `\n\n[Attached file: ${result.path}]`;
        fullText = text ? text + suffix : suffix;
      } catch {
        updateConvo(key, { error: t('chat.uploadError'), draft: text });
        return;
      }
    }

    // Active footer clauses ride along on every composer send — after the
    // attachment suffix, so the footer stays the last thing the agent reads.
    // No active clauses -> fullText untouched (openspec prompt-footer-clauses).
    fullText = appendFooterClauses(fullText, footerClauses);

    updateConvo(key, (c) => ({
      ...c,
      messages: [...c.messages, { role: 'user', text: fullText }, { role: 'assistant', text: '', steps: [] }],
      streaming: true,
    }));
    if (tabId) updateTab(tabId, { status: 'running' });

    const controller = new AbortController();
    abortRefs.current[key] = controller;
    // New turn = new run = new event buffer. Reset the dedup watermark or the
    // new run's low seq numbers get discarded as replays of the previous turn.
    seqRefs.current[key] = 0;
    const handleEvent = makeEventHandler(key, tabId);
    const parse = createSseParser(handleEvent);
    let handedOff = false;

    try {
      // The model of the target repo's engine family. The engine itself is NOT sent:
      // the server's persisted Engine is the source of truth (a page whose repo list
      // is stale after an Engine flip elsewhere must not override it), and the server
      // drops a model from the other family anyway.
      const body = { message: fullText, model: modelForRepo(repoId) };
      const currentConvo = convos[key];
      if (currentConvo?.sessionId) body.sessionId = currentConvo.sessionId;
      if (lane && lane !== 'builder') body.lane = lane;
      // Browser mode rides a builder send only when THIS agent's own 🌐 is on (openspec
      // chrome-per-agent-mode) — never another agent's; the server coerces it off for
      // the ask lane anyway (defense in depth).
      if (sendCarriesBrowser({ map: browserAgentsRef.current, agentKey: agentKeyFor({ tabId, repoId }), lane, provider: repoProviderOf(repoId) })) body.browser = true;
      // The send does not hold a connection for the turn (openspec one-connection-per-browser): the
      // run is detached on the server, so as soon as its first event has arrived this response is
      // dropped and the turn is followed over the shared stream — which costs this tab nothing.
      // Only when that stream is available; otherwise the response is read to the end, as before.
      const parseThenHandOff = (chunk) => {
        parse(chunk);
        if (!handedOff && hubSupported() && (seqRefs.current[key] || 0) > 0 && !stopRefs.current[key]) {
          handedOff = true;
          controller.abort();
        }
      };
      await apiStream('/chat', body, parseThenHandOff, { signal: controller.signal, repoId });
    } catch (err) {
      if (err.name === 'AbortError') {
        // User stop or tab close — nothing to recover. Our own hand-over: follow the run.
        if (handedOff && !stopRefs.current[key]) {
          const followed = await streamRun(key, tabId, repoId, lane);
          if (!followed && !stopRefs.current[key]) {
            updateConvo(key, { error: t('chat.sendError') });
            if (tabId) updateTab(tabId, { status: 'error' });
          }
        }
      } else if (err.status === undefined) {
        // Connection lost (screen lock, network drop) — the backend run is
        // still alive. Reattach instead of declaring failure.
        const recovered = await streamRun(key, tabId, repoId, lane);
        if (!recovered && !stopRefs.current[key]) {
          updateConvo(key, { error: t('chat.sendError') });
          if (tabId) updateTab(tabId, { status: 'error' });
        }
      } else {
        // Real HTTP error from the backend. 409 = the repo's single run slot
        // is taken — with dual chat two conversations can share a repo, so
        // say which problem this is instead of a generic failure. The browser
        // gate's 409 carries code "browser-busy" + the holder repo
        // (openspec claude-in-chrome) — name the culprit.
        let msg = err.status === 409 ? t('chat.busyError') : t('chat.sendError');
        if (err.status === 409) {
          try {
            const parsed = JSON.parse(err.message);
            if (parsed?.code === 'browser-busy') {
              msg = t('chat.browserBusy').replace('{repo}', parsed.repo || '?');
            }
          } catch { /* not our structured 409 — keep the generic text */ }
        }
        updateConvo(key, { error: msg });
        if (tabId) updateTab(tabId, { status: 'error' });
      }
    } finally {
      finishStream(key);
      delete abortRefs.current[key];
      delete stopRefs.current[key];
    }
  }

  // Active-conversation send — the API existing consumers (Chat page) use.
  const send = (text) => sendTo(text, activeTarget);

  // Close out a conversation's streaming state: drop an untouched assistant
  // bubble, settle any tool steps left "running", clear the streaming flag.
  function finishStream(key) {
    updateConvo(key, (c) => {
      const msgs = c.messages.slice();
      const last = msgs[msgs.length - 1];
      if (last && last.role === 'assistant') {
        if (last.text === '' && (!last.steps || last.steps.length === 0)) {
          return { ...c, streaming: false, messages: msgs.slice(0, -1) };
        }
        if (last.steps?.some((s) => s.kind === 'tool' && s.status === 'running')) {
          msgs[msgs.length - 1] = { ...last, steps: settleSteps(last.steps) };
        }
      }
      return { ...c, streaming: false, messages: msgs };
    });
  }

  // Attach (or reattach) to the backend run for a repo, resuming after the
  // last seq we saw. Returns true when the stream ended normally or the user
  // stopped it; false when there is no run (or reattaching gave up).
  //
  // Normal path (openspec reduce-connection-appetite): ride the SHARED
  // multiplexed connection — all conversations together hold ONE socket
  // instead of one each (the 6-per-origin browser limit made per-run readers
  // wedge the UI). The legacy per-run loop below stays as the automatic
  // fallback when the multi endpoint is unavailable (old server after a
  // rollback) or persistently failing.
  async function streamRun(key, tabId, repoId, lane = 'builder', attempts = 5) {
    if (hubSupported()) {
      const handle = hubAttach({
        repoId,
        lane,
        getAfter: () => seqRefs.current[key] || 0,
        onEvent: makeEventHandler(key, tabId),
      });
      abortRefs.current[key] = handle; // .abort() keeps the existing contract
      try {
        const outcome = await handle.done;
        if (outcome === 'ended' || outcome === 'aborted') return true;
        if (outcome === 'none') return false;
        // 'unsupported' -> fall through to the legacy per-run stream.
      } finally {
        if (abortRefs.current[key] === handle) delete abortRefs.current[key];
      }
      if (stopRefs.current[key]) return true;
    }
    const laneQs = lane && lane !== 'builder' ? `&lane=${lane}` : '';
    for (let attempt = 0; attempt < attempts; attempt++) {
      if (attempt > 0) await new Promise((r) => setTimeout(r, 2000));
      if (stopRefs.current[key]) return true;
      const controller = new AbortController();
      abortRefs.current[key] = controller;
      const parse = createSseParser(makeEventHandler(key, tabId));
      try {
        const after = seqRefs.current[key] || 0;
        await apiStreamGet(`/chat/stream?after=${after}${laneQs}`, parse, {
          signal: controller.signal, repoId,
        });
        return true;
      } catch (err) {
        if (err.name === 'AbortError') return true;
        if (err.status === 404) return false; // no run on the backend
        // transient — retry
      } finally {
        if (abortRefs.current[key] === controller) delete abortRefs.current[key];
      }
    }
    return false;
  }

  // Reattach a conversation that has no live reader to its backend run
  // (after a page reload or phone unlock).
  async function attachToRun(key, tabId, repoId, run, lane = 'builder') {
    if (abortRefs.current[key]) return;

    const existing = convos[key];
    const fresh = !existing || existing.messages.length <= 1;
    if (!existing) {
      setConvos((prev) => (prev[key] ? prev : { ...prev, [key]: emptyConversation(greeting()) }));
    }
    if (tabId) {
      updateTab(tabId, {
        status: 'running',
        ...(run?.sessionId ? { sessionId: run.sessionId } : {}),
      });
    }
    // A fresh conversation (page reload) has lost the turn's messages: pull
    // the transcript from disk first so the user's prompt is visible, then
    // let the replay stream the in-progress answer on top of it.
    if (fresh && run?.sessionId) {
      await loadTranscript(key, run.sessionId, repoId);
      updateConvo(key, { sessionId: run.sessionId });
      // Re-check the reader guard AFTER the await: the 5 s reconcile can enter
      // this function again while the transcript loads (both callers pass the
      // top guard), and a second streamRun would register a duplicate hub sub
      // that no abortRefs entry can ever cancel. The window between this check
      // and streamRun's synchronous abortRefs write contains no awaits, so two
      // resumers can't slip past each other. A Stop during the load stands
      // down the same way.
      if (abortRefs.current[key]) return;
      if (stopRefs.current[key]) {
        delete stopRefs.current[key];
        return;
      }
    }

    updateConvo(key, (c) => {
      const msgs = c.messages.slice();
      const last = msgs[msgs.length - 1];
      if (!(c.streaming && last && last.role === 'assistant')) {
        msgs.push({ role: 'assistant', text: '', steps: [] });
      }
      return { ...c, messages: msgs, streaming: true, error: '' };
    });
    const recovered = await streamRun(key, tabId, repoId, lane);
    finishStream(key);
    if (!recovered && !stopRefs.current[key]) {
      updateConvo(key, { error: t('chat.sendError') });
      if (tabId) updateTab(tabId, { status: 'error' });
    }
    delete stopRefs.current[key];
  }

  // Reconcile local state with backend runs: on load and whenever the page
  // becomes visible again (phone unlock), ask GET /api/runs which repos are
  // still running and reattach / fix stale tab badges.
  async function reconcile() {
    // The dock list now arrives from the backend; until it lands we don't
    // know which tabs exist, so reconciling would mis-target 'default'.
    if (!dockLoaded) return;
    let runs;
    try {
      runs = await apiGet('/runs');
    } catch {
      return;
    }
    let targets = tabs.length > 0
      ? tabs.map((tab) => ({ key: tab.id, tabId: tab.id, repoId: tab.repoId, tab, lane: 'builder' }))
      : [{ key: 'default', tabId: null, repoId: currentRepoId, tab: null, lane: 'builder' }];
    if (dualChat) {
      if (selfRepoId) targets.push({ key: 'harness', tabId: null, repoId: selfRepoId, tab: null, lane: 'builder' });
      // The read-only Ask side conversation (plans/repo-ask-chat.md) on its own
      // lane — its run is keyed repoId#ask, independent of the builder, so it
      // never collides with the dedup below.
      if (currentRepoId) targets.push({ key: 'ask', tabId: null, repoId: currentRepoId, tab: null, lane: 'ask' });
      // One BUILDER run per repo: when another builder conversation also targets
      // the self repo, only one may reattach. Prefer the one already carrying the
      // run's sessionId; otherwise the harness yields. (Ask is excluded — it's a
      // separate lane with its own run.)
      const shared = targets.filter((tg) => tg.repoId === selfRepoId && tg.lane !== 'ask');
      if (shared.length > 1) {
        const run = runs?.[selfRepoId];
        const match = run?.sessionId
          ? shared.find((tg) => convos[tg.key]?.sessionId === run.sessionId)
          : null;
        const keep = match || shared.find((tg) => tg.key !== 'harness');
        targets = targets.filter((tg) => tg.repoId !== selfRepoId || tg.lane === 'ask' || tg === keep);
      }
    }
    for (const { key, tabId, repoId, tab, lane = 'builder' } of targets) {
      const run = runs?.[lane === 'ask' ? `${repoId}#ask` : repoId];
      if (run?.status === 'running') {
        attachToRun(key, tabId, repoId, run, lane);
      } else if (tab && tab.status === 'running' && !abortRefs.current[key]) {
        // The run finished while no client was attached (page was closed):
        // fix the badge and restore the finished turn from the transcript.
        // A backend 'stopped' run (operator Stop) badges as idle, the same
        // state a local Stop leaves behind.
        updateTab(tabId, {
          status: run ? (run.status === 'stopped' ? 'idle' : run.status) : 'idle',
          ...(run?.sessionId ? { sessionId: run.sessionId } : {}),
        });
        if (run?.sessionId) {
          const c = convos[key];
          if (!c || c.messages.length <= 1) {
            setConvos((prev) => (prev[key] ? prev : { ...prev, [key]: emptyConversation(greeting()) }));
            loadTranscript(key, run.sessionId, repoId);
            updateConvo(key, { sessionId: run.sessionId });
          }
        }
      }
    }
  }

  // Refresh ONE docked conversation on demand (the dashboard dock's per-dock
  // chat-refresh button): a single-key version of reconcile(). Re-pull this
  // agent's latest state from the backend — reattach if its run is live and we
  // have no reader, otherwise fix a stale badge and re-fetch the transcript so
  // the dock shows the finished turn. A no-op while a live stream is already
  // attached (it's already delivering).
  async function refreshOne(key, tabId, repoId, sessionId, lane = 'builder') {
    let runs;
    try {
      runs = await apiGet('/runs');
    } catch {
      return;
    }
    const run = runs?.[lane === 'ask' ? `${repoId}#ask` : repoId];
    if (run?.status === 'running') {
      if (!abortRefs.current[key]) attachToRun(key, tabId, repoId, run, lane);
      return;
    }
    // Not running: correct a stale 'running' badge, then re-pull the transcript.
    if (tabId && run) {
      updateTab(tabId, {
        status: run.status === 'stopped' ? 'idle' : (run.status || 'idle'),
        ...(run.sessionId ? { sessionId: run.sessionId } : {}),
      });
    }
    const id = run?.sessionId || sessionId || convos[key]?.sessionId;
    if (id) {
      await loadTranscript(key, id, repoId);
      updateConvo(key, { sessionId: id });
    }
  }

  const reconcileRef = useRef(reconcile);
  reconcileRef.current = reconcile;
  useEffect(() => {
    reconcileRef.current();
    const onVisible = () => {
      if (document.visibilityState === 'visible') reconcileRef.current();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, []);
  // First reconcile happens once the backend dock list has loaded.
  useEffect(() => {
    if (dockLoaded) reconcileRef.current();
  }, [dockLoaded]);
  // Visible-page run discovery (openspec: fix-loop-conversation-identity, D6):
  // a backend-started run (an autopilot loop send) must show up on an OPEN
  // page too, not only on mount/visibility/own-send/manual refresh. Poll the
  // in-memory GET /api/runs snapshot and reattach through the same reconcile
  // path; attachToRun no-ops while a reader is attached (abortRefs guard), so
  // the poll is idempotent. Skipped while hidden — the visibilitychange
  // reconcile above covers the return.
  useEffect(() => {
    if (!dockLoaded) return undefined;
    const id = setInterval(() => {
      if (!document.hidden) reconcileRef.current();
    }, 5000);
    return () => clearInterval(id);
  }, [dockLoaded]);

  function stopTo({ key, repoId, tabId, lane = 'builder' }) {
    stopRefs.current[key] = true;
    abortRefs.current[key]?.abort();
    // The run is backend-owned now: aborting the local stream detaches us but
    // leaves the CLI working, so an explicit stop call is required. Stop the
    // matching lane so an ask stop never cancels the builder.
    const laneQs = lane && lane !== 'builder' ? `?lane=${lane}` : '';
    apiPost(`/chat/stop${laneQs}`, undefined, { repoId }).catch(() => {});
    if (tabId) updateTab(tabId, { status: 'idle' });
  }
  const stop = () => stopTo(activeTarget);

  function resetConversation(key) {
    const controller = abortRefs.current[key];
    if (controller) controller.abort();
    seqRefs.current[key] = 0;
    delete stopRefs.current[key];
    setConvos((prev) => ({
      ...prev,
      [key]: emptyConversation(greeting()),
    }));
  }

  function startNewIn({ key, tabId }) {
    resetConversation(key);
    if (tabId) updateTab(tabId, { sessionId: null, status: 'idle' });
  }
  const startNewConversation = () => {
    setPickerOpen(false);
    startNewIn(activeTarget);
  };

  async function resumeIn(id, { key, repoId, tabId }) {
    const controller = abortRefs.current[key];
    if (controller) controller.abort();
    seqRefs.current[key] = 0;

    updateConvo(key, {
      sessionId: id, error: '', streaming: false,
      messages: [{ role: 'assistant', text: t('chat.loadingConversation') }],
    });
    if (tabId) updateTab(tabId, { sessionId: id, status: 'idle' });
    await loadTranscript(key, id, repoId);
  }
  const resumeConversation = (id) => {
    setPickerOpen(false);
    return resumeIn(id, activeTarget);
  };

  // Seed a background conversation (a dashboard phone for an agent that isn't
  // the active tab). Running agents are already seeded by reconcile(); this
  // covers idle agents whose transcript the active-tab effect hasn't loaded.
  // Idempotent: skips if the conversation exists, and only requests each
  // transcript once (a ref watermark, since setConvos's guard runs async).
  const transcriptRequested = useRef(new Set());
  function seedConvo(key, repoId, sessionId) {
    setConvos((prev) => {
      if (prev[key]) return prev;
      const fresh = emptyConversation(greeting());
      if (sessionId) {
        fresh.sessionId = sessionId;
        fresh.messages = [{ role: 'assistant', text: t('chat.loadingConversation') }];
      }
      return { ...prev, [key]: fresh };
    });
    if (sessionId && !transcriptRequested.current.has(key)) {
      transcriptRequested.current.add(key);
      loadTranscript(key, sessionId, repoId);
    }
  }

  // Fetch a repo's saved sessions for a session picker, scoped to that repo
  // (used by the active picker and by each dashboard phone's own picker).
  async function loadSessionsFor(repoId) {
    const data = await apiGet('/sessions', { repoId });
    return Array.isArray(data) ? data : [];
  }

  // One transcript fetch per (conversation, session) at a time (openspec:
  // reduce-transcript-io, D2): the 5 s reconcile re-enters attachToRun while a
  // first load is still streaming a multi-MB transcript, and its `fresh` test
  // (messages <= 1) stays true until that load lands — without this guard every
  // tick issued another full GET /sessions/{id}/messages.
  const transcriptLoads = useRef(new Map());
  function loadTranscript(key, id, repoId) {
    const inflight = transcriptLoads.current.get(key);
    if (inflight && inflight.id === id) return inflight.promise;
    const entry = { id, promise: null };
    entry.promise = (async () => {
      try {
        const data = await apiGet(`/sessions/${id}/messages`, { repoId });
        // Keep the stored per-message time (fleet task 1169c526) so the chat can stamp each
        // bubble; `timestamp` rides the transcript endpoint already (null for a synthetic line).
        const loaded = Array.isArray(data)
          ? data.map((m) => ({ role: m.role, text: m.text, ...(m.actor ? { actor: m.actor } : {}), ...(m.timestamp ? { timestamp: m.timestamp } : {}) }))
          : [];
        updateConvo(key, {
          messages: loaded.length > 0
            ? loaded
            : [greeting(), { role: 'assistant', text: t('chat.resumed') }],
        });
      } catch {
        updateConvo(key, { error: t('chat.resumeError'), messages: [greeting()] });
      } finally {
        if (transcriptLoads.current.get(key) === entry) transcriptLoads.current.delete(key);
      }
    })();
    transcriptLoads.current.set(key, entry);
    return entry.promise;
  }

  async function openPicker() {
    setPickerOpen(true);
    setSessionsLoading(true);
    setSessionsError(false);
    try {
      setSessions(await loadSessionsFor(activeRepoId));
    } catch {
      setSessionsError(true);
    } finally {
      setSessionsLoading(false);
    }
  }

  // Clean up when an agent tab is closed: abort any in-flight stream and
  // drop its conversation entry.
  useEffect(() => {
    // Until the backend dock list lands, tabs=[] means "unknown", not "all
    // closed" — deleting here would wipe the active tab's conversation.
    if (!dockLoaded) return;
    const live = new Set(tabs.map((tab) => tab.id));
    const stale = Object.keys(convos).filter(
      // Keep the fixed keys and any per-dock ask conversation (key `ask:<repoId>`,
      // plans/repo-ask-chat.md slice 3) — those aren't dock-tab ids.
      (k) => k !== 'default' && k !== 'harness' && k !== 'ask' && !k.startsWith('ask:') && !live.has(k),
    );
    if (stale.length === 0) return;
    for (const k of stale) {
      abortRefs.current[k]?.abort();
      delete abortRefs.current[k];
      delete seqRefs.current[k];
      delete stopRefs.current[k];
    }
    setConvos((prev) => {
      const next = { ...prev };
      for (const k of stale) delete next[k];
      return next;
    });
  }, [tabs, convos, dockLoaded]);

  const value = {
    messages: conv.messages,
    sessionId: conv.sessionId,
    draft: conv.draft,
    setDraft: (d) => updateConvo(activeKey, { draft: d }),
    attachment: conv.attachment,
    setAttachment: (a) => updateConvo(activeKey, { attachment: a }),
    streaming: conv.streaming,
    error: conv.error || modelErrors[activeRepoId],
    contextTokens: conv.contextTokens,
    pickerOpen,
    setPickerOpen,
    sessions,
    sessionsLoading,
    sessionsError,
    model,
    changeModel,
    modelForRepo,
    modelErrors,
    changeModelForRepo: (id, repoId) => changeModel(id, repoId),
    // Browser mode (openspec chrome-per-agent-mode): the ACTIVE agent's own toggle —
    // the visible dock tab's, else the repo's; flipping it never touches another agent.
    browserOn: browserOnFor(agentKeyFor({ tabId: visibleTabId, repoId: activeRepoId })),
    setBrowserOn: (on) => setBrowserOnFor(agentKeyFor({ tabId: visibleTabId, repoId: activeRepoId }), on),
    browserOnFor,
    setBrowserOnFor,
    send,
    stop,
    startNewConversation,
    resumeConversation,
    openPicker,
    // Dual chat (plans/dual-chat.md): the resolved surface, the device-local
    // selector, and whether a self repo exists to pin the harness chat to.
    chatView: view,
    setChatView,
    hasSelfRepo: !!selfRepoId,
    // Tool calls panel (add-tool-call-history): the active conversation's live
    // tool calls + the repo to scope the durable-history fetch to.
    liveToolCalls,
    activeRepoId,
    // Drop text into the PROJECT chat's composer and switch to it (the Exposure
    // check's "Fix with an agent", plans/product-onboarding.md). Targets the
    // 'default' conversation explicitly so it lands on the project chat
    // regardless of the current view.
    prefillProjectChat: (text) => {
      updateConvo('default', { draft: text });
      setChatView('project');
    },
    // Per-key primitives for background conversations (the Agent Dashboard's
    // wall of phones). useChatFor() composes these into a facade shaped like
    // the active value above, but bound to a specific agent's target.
    convos,
    updateConvo,
    seedConvo,
    loadSessionsFor,
    sendTo,
    stopTo,
    startNewIn,
    resumeIn,
    refreshOne,
  };

  return <ChatContext.Provider value={value}>{children}</ChatContext.Provider>;
}

// Read + drive ONE agent's conversation by key, regardless of which tab is
// active. The Agent Dashboard renders several of these at once — each a
// "phone" showing one agent's live chat (plans/agent-dashboard.md). The
// returned object matches the shape <Chat> consumes, so the same view renders
// either the active conversation (useChat) or a background one (useChatFor).
//
// All API calls are scoped to `repoId`, so a background phone never reads or
// writes another agent's repo. The session picker state is kept LOCAL here so
// each phone has its own, rather than sharing the provider's single picker.
export function useChatFor({ key, repoId, tabId, sessionId, lane = 'builder' }) {
  const ctx = useContext(ChatContext);
  if (!ctx) throw new Error('useChatFor must be used within a <ChatProvider>');
  const { t } = useT();
  const greeting = useMemo(() => ({ role: 'assistant', text: t('chat.greeting') }), [t]);

  // Seed this conversation once (idle agents reconcile() didn't attach). The
  // provider guards against clobbering an existing/running conversation.
  useEffect(() => {
    ctx.seedConvo(key, repoId, sessionId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, repoId, sessionId]);

  const conv = ctx.convos[key] || {
    messages: [greeting], sessionId: null, draft: '', attachment: null,
    streaming: false, error: '', contextTokens: null,
  };

  // This agent's own live tool calls (add-tool-call-history). Flattened from its
  // conversation's steps so the dock's Tool calls overlay is bound to THIS agent,
  // not the active chat. Same shape as the active conversation exposes.
  const liveToolCalls = useMemo(() => flattenToolCalls(conv.messages), [conv.messages]);

  // `lane` lets a dock drive a read-only Ask conversation on the same repo as its
  // builder (plans/repo-ask-chat.md slice 3); tabId is passed null for the ask
  // lane by the caller so the builder dock's badge/session aren't touched.
  const target = useMemo(() => ({ key, repoId, tabId, lane }), [key, repoId, tabId, lane]);

  // This phone's own session picker (not the provider's shared one).
  const [pickerOpen, setPickerOpen] = useState(false);
  const [sessions, setSessions] = useState([]);
  const [sessionsLoading, setSessionsLoading] = useState(false);
  const [sessionsError, setSessionsError] = useState(false);
  const openPicker = async () => {
    setPickerOpen(true);
    setSessionsLoading(true);
    setSessionsError(false);
    try {
      setSessions(await ctx.loadSessionsFor(repoId));
    } catch {
      setSessionsError(true);
    } finally {
      setSessionsLoading(false);
    }
  };

  return {
    messages: conv.messages,
    sessionId: conv.sessionId,
    draft: conv.draft,
    setDraft: (d) => ctx.updateConvo(key, { draft: d }),
    attachment: conv.attachment,
    setAttachment: (a) => ctx.updateConvo(key, { attachment: a }),
    streaming: conv.streaming,
    error: conv.error || ctx.modelErrors[repoId],
    contextTokens: conv.contextTokens,
    model: ctx.modelForRepo(repoId),
    changeModel: (id) => ctx.changeModelForRepo(id, repoId),
    // Browser mode (openspec chrome-per-agent-mode): THIS agent's own toggle — the
    // dock tab's, else its repo's — never a device-wide flag, so one dock's 🌐 leaves
    // every other dock off and sendTo() attaches the flag to this agent's sends only.
    // `lane` lets the embedded <Chat> hide the toggle on the dock's Ask lane.
    browserOn: ctx.browserOnFor(agentKeyFor({ tabId, repoId })),
    setBrowserOn: (on) => ctx.setBrowserOnFor(agentKeyFor({ tabId, repoId }), on),
    lane,
    send: (text) => ctx.sendTo(text, target),
    stop: () => ctx.stopTo(target),
    refresh: () => ctx.refreshOne(key, tabId, repoId, sessionId, lane),
    startNewConversation: () => {
      setPickerOpen(false);
      ctx.startNewIn(target);
    },
    resumeConversation: (id) => {
      setPickerOpen(false);
      ctx.resumeIn(id, target);
    },
    openPicker,
    pickerOpen,
    setPickerOpen,
    sessions,
    sessionsLoading,
    sessionsError,
    // A per-agent phone has no project/harness scope selector.
    chatView: 'agent',
    setChatView: () => {},
    hasSelfRepo: false,
    // Tool calls overlay (add-tool-call-history): this agent's live calls + the
    // repo to scope the durable-history fetch to. activeRepoId mirrors the active
    // conversation's field name so <Chat> can read it uniformly.
    liveToolCalls,
    activeRepoId: repoId,
  };
}
