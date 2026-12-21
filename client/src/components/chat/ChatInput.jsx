import { useEffect, useRef, useState } from 'react';
import { apiPost } from '../../api/client';
import { useDock } from '../../context/DockContext';
import { useFeature } from '../../context/UiModeContext';
import { usePrompts } from '../../context/PromptsContext';
import { usePromptPlans } from '../../context/PromptPlansContext';
import { usePromptNotes } from '../../context/PromptNotesContext';
import { useT } from '../../i18n/LanguageContext';
import { useFooterClauses } from '../../context/FooterClausesContext';
import PromptManager from './PromptManager';
import PromptExpandModal from './PromptExpandModal';
import FooterClausesModal from './FooterClausesModal';

// Controlled composer. The draft text lives in ChatContext (so it persists
// across tab navigation and can be appended to by other tabs), and is passed
// in via value/onChange. An optional attachment (image/file) can be added via
// the paperclip button; it is uploaded on send and its path appended to the
// message so Claude can Read it.
//
// Typing stays ENABLED while the agent streams — you can draft the next idea
// mid-run and queue it (plans/queued-prompts.md, plans/prompt-stash.md): the
// bookmark button enqueues the draft (on the active agent tab; the main chat's
// global queue when no tab is active; or, inside a dashboard dock, that dock's
// OWN agent via stashTabId — all backend-synced and durable).
// Each chip above the row has a Send button (approve → send as the next turn,
// disabled while busy), an × to delete, and tapping its body loads it back into
// the composer to edit. Nothing ever auto-sends, and nothing is ever lost.

// chat.focus feed event (openspec add-chat-focus-event): a dock-embedded composer
// reports "the End User clicked into this dock's chat" so the sound system can cue
// it. Focus is a fidgety gesture, so emission is damped: per composer (repo + dock
// tab), at most one event per cooldown window. Module-level so remounts don't
// reset the window. Fire-and-forget — a failed publish must never disturb typing.
// 3s (down from 10s, openspec repo-sounds-and-latency): now that ingestion is
// immediate, a deliberate re-click after a few seconds should cue again.
const FOCUS_EVENT_COOLDOWN_MS = 3_000;
const lastFocusEmitAt = new Map();

export default function ChatInput({ value, onChange, onSend, onStop, streaming, attachment, onAttach, embedded = false, stashTabId, repoId, queueLoop, working = null }) {
  const { t } = useT();
  const { tabs, activeTabId, activeTab, addStash, removeStash, reorderStash, globalStash } = useDock();
  // The queue attaches to a specific agent tab. Normally that's the ACTIVE tab,
  // or — with no tab (the plain main chat) — the tab-independent global queue
  // (plans/queued-prompts.md). Inside a dashboard dock it must attach to THIS
  // dock's OWN agent (stashTabId), never the globally-active tab, or it would
  // cross-write a background agent (plans/agent-dashboard.md).
  const queueTabId = embedded ? (stashTabId || null) : activeTabId;
  const stashEnabled = useFeature('promptStash') && (!embedded || !!stashTabId);
  // Prompts (plans/custom-prompts.md): a single ⚙ button opens a modal that holds
  // BOTH the built-in prompts (understanding, kickoff — formerly their own toolbar
  // buttons) and the user's custom ones, each with a "Use" button that prefills
  // the composer. Available on the main composer AND the dashboard docks
  // (plans/dock-prompts-button.md) — the modal portals to <body>, so the small
  // dock window doesn't shrink it.
  const customPromptsEnabled = useFeature('customPrompts');
  // Prompt EXPAND (openspec: add-prompt-expand-popup): a composer button that
  // opens the current draft in a large editor popup. The popup edits the SAME
  // draft (value/onChange), so it's just a bigger view — nothing to merge on
  // close. Available on the main composer and the dashboard docks. It also
  // lists this surface's QUEUED prompts — the stash the strip shows and an
  // armed queue loop unloads — with insert + add-to-queue (openspec
  // expand-popup-prompt-list, amended), riding the same promptStash gate as
  // the strip.
  const promptExpandEnabled = useFeature('promptExpand');
  const [expandOpen, setExpandOpen] = useState(false);
  // Footer CLAUSES (openspec prompt-footer-clauses): standing instructions the
  // send path appends to every prompt while active. The composer button shows an
  // accent + count badge whenever any clause is active — sends are being amended,
  // and that must never be a surprise.
  const footerClausesEnabled = useFeature('footerClauses');
  const { clauses: footerClauses } = useFooterClauses();
  const activeClauseCount = footerClauses.filter((c) => c.active).length;
  const [clausesOpen, setClausesOpen] = useState(false);
  const { prompts, addPrompt, updatePrompt, deletePrompt } = usePrompts();
  // Prompt PLANS (plans/prompt-plans.md): named, ordered prompt-step sequences,
  // shown as a second tab in the SAME ⚙ modal. "Use" on a step composes its
  // details + expected result into the composer (same insertPrompt path).
  const { plans, addPlan, updatePlan, deletePlan } = usePromptPlans();
  // Prompt NOTES (openspec add-prompt-notes-tab): a single freeform canvas drafted
  // before being shaped into a plan, shown as a THIRD tab in the SAME ⚙ modal.
  const { text: notesText, loaded: notesLoaded, saveNotes } = usePromptNotes();
  const [mgrOpen, setMgrOpen] = useState(false);
  // The queue for the surface in play: this dock's own agent when embedded, else
  // the active tab's, else the global queue.
  const embeddedTab = embedded && stashTabId ? tabs.find((tb) => tb.id === stashTabId) : null;
  const stash = !stashEnabled
    ? []
    : embedded
      ? (embeddedTab?.stash || [])
      : (activeTabId ? (activeTab?.stash || []) : globalStash);
  const textareaRef = useRef(null);
  const fileRef = useRef(null);
  const sendDisabled = streaming;

  // Queue-armed strip (openspec: queue-loop-visibility, D2): while an armed 🗒️
  // queue loop is bound to THIS strip's tab, the stash IS the live queue — so
  // disclose it: chips numbered in unload order, the head badged in-flight
  // (work/verify phase — the engine is executing or verifying a step) or
  // next-up (idle between unloads). Derived from the ungated loop projection
  // only; unarmed tabs and the global stash render as plain chips.
  const queueArmed =
    !!queueLoop?.active && !!queueTabId && queueLoop.queueTabId === queueTabId;
  const headBusy =
    queueArmed && (queueLoop.phase === 'work' || queueLoop.phase === 'verify');

  // Auto-grow to fit the content. Runs on every value change -- including when
  // the draft is restored after navigating back, or cleared after sending.
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }, [value]);

  function submit() {
    const trimmed = (value || '').trim();
    if ((!trimmed && !attachment) || sendDisabled) return;
    onSend(trimmed);
  }

  function handleKeyDown(e) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      submit();
    }
  }

  // Emit chat.focus for a dock composer only — the main chat page stays silent.
  function handleFocus() {
    if (!embedded) return;
    const key = `${repoId || ''}:${stashTabId || ''}`;
    const now = Date.now();
    if (now - (lastFocusEmitAt.get(key) || 0) < FOCUS_EVENT_COOLDOWN_MS) return;
    lastFocusEmitAt.set(key, now);
    apiPost('events/chat-focus', { tabId: stashTabId || '' }, { repoId }).catch(() => {
      /* best-effort: the feed cue is observation, never worth an error */
    });
  }

  function handleFileChange(e) {
    const file = e.target.files?.[0];
    if (file) onAttach(file);
    // Reset so the same file can be re-selected.
    e.target.value = '';
  }

  function handleStash() {
    const trimmed = (value || '').trim();
    if (!trimmed || !stashEnabled) return;
    addStash(queueTabId, trimmed);
    onChange('');
  }

  // Insert a prompt's text into the composer (called from the manager modal's
  // "Use" buttons — built-in and custom alike). Appended so nothing is lost, no
  // auto-send: the user reviews and presses Enter, so it's an ordinary turn.
  function insertPrompt(promptText) {
    const current = (value || '').trim();
    onChange(current ? `${current}\n\n${promptText}` : promptText);
    requestAnimationFrame(() => textareaRef.current?.focus());
  }

  function handleChipTap(item) {
    // Swap: a non-empty draft is stashed before the chip replaces it.
    const trimmed = (value || '').trim();
    if (trimmed) addStash(queueTabId, trimmed);
    onChange(item.text);
    removeStash(queueTabId, item.id);
  }

  // Approve a queued prompt: send it as the next turn, then drop it from the
  // queue. Disabled while the agent is busy — you can queue mid-run, but a
  // queued prompt only sends once the agent is free (it never auto-sends).
  function handleChipSend(e, item) {
    e.stopPropagation();
    if (sendDisabled) return;
    // Sending clears the composer draft (ChatContext.sendTo); preserve whatever
    // the user was typing so approving a queued prompt never eats their draft.
    const draft = (value || '').trim();
    onSend(item.text);
    if (draft) onChange(draft);
    removeStash(queueTabId, item.id);
  }

  function handleChipRemove(e, item) {
    e.stopPropagation();
    removeStash(queueTabId, item.id);
  }

  // Reorder (openspec queue-based-loop): move a chip one place earlier/later in
  // the strip — the order IS what an armed queue loop unloads next. Tab stashes
  // only; the global queue feeds no loop and stays insertion-ordered.
  const canReorder = !!queueTabId && stash.length > 1;
  function handleChipMove(e, item, dir) {
    e.stopPropagation();
    if (!canReorder) return;
    const ids = stash.map((s) => s.id);
    const idx = ids.indexOf(item.id);
    const to = idx + dir;
    if (idx < 0 || to < 0 || to >= ids.length) return;
    ids.splice(idx, 1);
    ids.splice(to, 0, item.id);
    reorderStash(queueTabId, ids);
  }

  const canSend = ((value || '').trim().length > 0 || !!attachment) && !sendDisabled;
  const canStash = stashEnabled && (value || '').trim().length > 0;

  return (
    <div className="chat-input">
      {/* The working strip (openspec chat-working-indicator) sits on top of the
          composer so it is pinned wherever the composer is. */}
      {working}
      {customPromptsEnabled && mgrOpen && (
        <PromptManager
          prompts={prompts}
          onAdd={addPrompt}
          onUpdate={updatePrompt}
          onDelete={deletePrompt}
          plans={plans}
          onAddPlan={addPlan}
          onUpdatePlan={updatePlan}
          onDeletePlan={deletePlan}
          notesText={notesText}
          notesLoaded={notesLoaded}
          onSaveNotes={saveNotes}
          onInsert={insertPrompt}
          onClose={() => setMgrOpen(false)}
        />
      )}
      {footerClausesEnabled && clausesOpen && (
        <FooterClausesModal onClose={() => setClausesOpen(false)} />
      )}
      {promptExpandEnabled && expandOpen && (
        <PromptExpandModal
          value={value}
          onChange={onChange}
          stashEnabled={stashEnabled}
          stash={stash}
          onAddStash={(text) => addStash(queueTabId, text)}
          onClose={() => {
            setExpandOpen(false);
            requestAnimationFrame(() => textareaRef.current?.focus());
          }}
        />
      )}
      {stash.length > 0 && (
        <div
          className={`chat-stash${queueArmed ? ' chat-stash--queue' : ''}`}
          aria-label={queueArmed ? t('chat.queueStripAria') : t('chat.stashListAria')}
        >
          {stash.map((item, idx) => (
            <button
              key={item.id}
              type="button"
              className={`chat-stash__chip${queueArmed && idx === 0 ? ' chat-stash__chip--head' : ''}`}
              title={item.text}
              onClick={() => handleChipTap(item)}
            >
              {queueArmed && (
                <span className="chat-stash__num" aria-hidden="true">
                  {idx + 1}
                </span>
              )}
              {queueArmed && idx === 0 && (
                <span
                  className={`chat-stash__head-badge${headBusy ? ' chat-stash__head-badge--busy' : ''}`}
                >
                  {headBusy ? t('chat.queueInFlight') : t('chat.queueNextUp')}
                </span>
              )}
              {canReorder && (
                <span
                  className={`chat-stash__move${stash.indexOf(item) === 0 ? ' chat-stash__move--disabled' : ''}`}
                  role="button"
                  aria-disabled={stash.indexOf(item) === 0}
                  aria-label={t('chat.queueMoveEarlier')}
                  title={t('chat.queueMoveEarlier')}
                  onClick={(e) => handleChipMove(e, item, -1)}
                >
                  &lsaquo;
                </span>
              )}
              <span className="chat-stash__text">{item.text}</span>
              {canReorder && (
                <span
                  className={`chat-stash__move${stash.indexOf(item) === stash.length - 1 ? ' chat-stash__move--disabled' : ''}`}
                  role="button"
                  aria-disabled={stash.indexOf(item) === stash.length - 1}
                  aria-label={t('chat.queueMoveLater')}
                  title={t('chat.queueMoveLater')}
                  onClick={(e) => handleChipMove(e, item, 1)}
                >
                  &rsaquo;
                </span>
              )}
              <span
                className={`chat-stash__send${sendDisabled ? ' chat-stash__send--disabled' : ''}`}
                role="button"
                aria-disabled={sendDisabled}
                aria-label={t('chat.queueSend')}
                title={sendDisabled ? t('chat.queueSendBusy') : t('chat.queueSend')}
                onClick={(e) => handleChipSend(e, item)}
              >
                {t('chat.send')}
              </span>
              <span
                className="chat-stash__remove"
                role="button"
                aria-label={t('common.close')}
                onClick={(e) => handleChipRemove(e, item)}
              >
                &times;
              </span>
            </button>
          ))}
        </div>
      )}
      {attachment && (
        <div className="chat-input__preview">
          {attachment.type.startsWith('image/') ? (
            <img
              className="chat-input__thumb"
              src={URL.createObjectURL(attachment)}
              alt={attachment.name}
            />
          ) : (
            <span className="chat-input__file-name">{attachment.name}</span>
          )}
          <button
            type="button"
            className="chat-input__remove"
            onClick={() => onAttach(null)}
            aria-label={t('common.close')}
          >
            &times;
          </button>
        </div>
      )}
      <div className="chat-input__row">
        <button
          type="button"
          className="chat-input__attach"
          onClick={() => fileRef.current?.click()}
          disabled={streaming}
          aria-label={t('chat.attach')}
          title={t('chat.attach')}
        >
          +
        </button>
        <input
          ref={fileRef}
          type="file"
          accept="image/*,application/pdf,.zip,.7z,.tar,.gz,.rar,.txt,.md,.json,.csv,.xml,.html,.css,.js,.ts,.jsx,.tsx,.py,.cs,.java,.rb,.go,.rs,.c,.cpp,.h"
          className="chat-input__file-hidden"
          onChange={handleFileChange}
        />
        {footerClausesEnabled && (
          <button
            type="button"
            className={`chat-input__clauses${activeClauseCount > 0 ? ' chat-input__clauses--on' : ''}`}
            onClick={() => setClausesOpen((o) => !o)}
            aria-label={t('footerClauses.buttonAria')}
            title={
              activeClauseCount > 0
                ? t('footerClauses.buttonActiveTitle', { count: activeClauseCount })
                : t('footerClauses.buttonTitle')
            }
            aria-expanded={clausesOpen}
          >
            &#9745;
            {activeClauseCount > 0 && (
              <span className="chat-input__clauses-badge" aria-hidden="true">
                {activeClauseCount}
              </span>
            )}
          </button>
        )}
        {customPromptsEnabled && (
          <button
            type="button"
            className="chat-input__manage"
            onClick={() => setMgrOpen((o) => !o)}
            aria-label={t('prompts.manage')}
            title={t('prompts.manage')}
            aria-expanded={mgrOpen}
          >
            &#9881;
          </button>
        )}
        {promptExpandEnabled && (
          <button
            type="button"
            className="chat-input__expand"
            onClick={() => setExpandOpen(true)}
            aria-label={t('chat.expand')}
            title={t('chat.expand')}
            aria-expanded={expandOpen}
          >
            &#9974;
          </button>
        )}
        <textarea
          ref={textareaRef}
          className="chat-input__field"
          placeholder={t('chat.inputPlaceholder')}
          rows={1}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={handleKeyDown}
          onFocus={handleFocus}
          aria-label={t('chat.inputAria')}
        />
        {stashEnabled && (
          <button
            type="button"
            className="chat-input__stash"
            onClick={handleStash}
            disabled={!canStash}
            aria-label={t('chat.stash')}
            title={t('chat.stash')}
          >
            &#9873;
          </button>
        )}
        {streaming ? (
          <button
            type="button"
            className="chat-input__send chat-input__stop"
            onClick={onStop}
            aria-label={t('chat.stopAria')}
          >
            <span className="chat-input__stop-square" aria-hidden="true" />
            {t('chat.stop')}
          </button>
        ) : (
          <button
            type="button"
            className="chat-input__send"
            onClick={submit}
            disabled={!canSend}
            aria-label={t('chat.sendAria')}
          >
            {t('chat.send')}
          </button>
        )}
      </div>
    </div>
  );
}
