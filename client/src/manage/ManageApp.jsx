import { useCallback, useEffect, useRef, useState } from 'react';
import { apiGet } from '../api/client';
import { useT } from '../i18n/LanguageContext';
import Arch from '../pages/Arch';
import Tasks from '../pages/Tasks';
import IdeasPanel from '../components/ideas/IdeasPanel';
import FleetStatus from './FleetStatus';
import ManageSettings from './ManageSettings';
import BabysitterTab from './BabysitterTab';
import { GROUPS, groupOf, tabsOf, tabForGroup, rememberTab, cleanLast, groupBadge } from './manageGroups.js';
import { attentionCount } from './recurringCards';
import FileSystem from './FileSystem';
import AgentRequests from './AgentRequests';
import ArchExamples from './ArchExamples';
import PromptsTab from './PromptsTab';
import MemoryTab from './MemoryTab';
import ElaborateTab from './ElaborateTab';
import VisualizationsTab from './VisualizationsTab';
import FleetTopology from './FleetTopology';
import OpenAgentNotice from '../components/shared/OpenAgentNotice';
import SubagentsPanel from '../components/arch/SubagentsPanel';
import ArchConversationsPanel from '../components/arch/ArchConversationsPanel';
import { goalConversationList, tabOfConversation } from '../components/arch/archConversations';
import FleetSubagents from './FleetSubagents';
import { activeSubagentCount } from '../components/arch/subagents';
import { OPEN_TAB_EVENT, OPEN_GOAL_EVENT, OPEN_ARCH_CONV_EVENT, conversationOfGoal } from '../components/arch/goalRefs';
import PresetsBar from './PresetsBar';
import { currentView, applyPlan } from './viewPresets';
import { showToast } from '../components/shared/toast';
import './manage.css';

// The Management App (openspec management-app): the fleet-scoped, direction-
// setting surface — Arch agent, Ideas, and the events feed — as ONE static page
// that speaks REST to its home harness only. The Arch and Ideas components are
// the harness's own, lifted unchanged (phase 1 made their mounts movable). The
// events feed is the sibling vanilla page (../index.html) embedded as-is.
//
// Two layouts (openspec management-app-panes): "tabs" shows one view at a time;
// "panes" renders the views side by side like the harness's own multi-pane strip,
// with draggable dividers and a hide button per pane. Both persist per device.
//
// Ideas, Task graph and Kanban are separate tabs (openspec management-split-tabs), and
// the side-by-side panes can be moved left/right from their bars; the order persists
// per device and the tab strip follows it.
//
// URL-addressable tabs: ?tab=arch|tasks|ideas|elaborate|graph|kanban|visualizations|events|status|topology|files|requests|examples|prompts|memory|settings wins, else
// the device's last choice, else arch. The harness API root is derived from our own path, the same
// trick the events page uses, so the app works wherever the proxy mounts it.
const TABS = ['arch', 'subagents', 'tasks', 'ideas', 'elaborate', 'graph', 'kanban', 'visualizations', 'babysitter', 'events', 'status', 'topology', 'files', 'requests', 'examples', 'prompts', 'memory', 'settings'];
// Exactly TWO arch tabs (openspec arch-subagents-tab, fleet task 592abffb): "Arch agent"
// and "Subagents", each a vertical selector on the left with the selected conversation on
// the right (openspec arch-tab-conversation-list): the Arch tab lists the conversations the
// Operator talks in (the default one and every plain one), Subagents lists the goal
// conversations. No conversation is ever its own toolbar tab. The old
// "arch:<conversation id>" tab keys survive only as a migration: a saved or deep-linked
// one lands on the tab that lists that conversation, with it selected.
const CONV_PREFIX = 'arch:';
const isConvTab = (k) => typeof k === 'string' && k.startsWith(CONV_PREFIX);
const convOf = (k) => (isConvTab(k) ? k.slice(CONV_PREFIX.length) : '@arch');
const ORDER_KEY = 'manageapp.paneOrder';
const TAB_KEY = 'manageapp.tab';
const LAYOUT_KEY = 'manageapp.layout';
const HIDDEN_KEY = 'manageapp.hidden';
const WEIGHTS_KEY = 'manageapp.paneWeights';
// Two-tier navigation (openspec manage-tab-groups): the tab last open in each group, per device.
const GROUP_LAST_KEY = 'manageapp.groupLast';
// Panes layout: which group's pane toggles the second row shows (the panes themselves are not filtered).
const PANE_GROUP_KEY = 'manageapp.paneGroup';
// Below this width side-by-side panes are unreadable: the choice is kept, tabs
// are rendered until the window is wide enough again.
const MIN_PANES_WIDTH = 720;
const MIN_PANE_PX = 220;
const DEFAULT_WEIGHTS = { arch: 2, subagents: 2, tasks: 1, ideas: 1, elaborate: 1, graph: 1, kanban: 1, visualizations: 1, babysitter: 1, events: 1, status: 1, topology: 1, files: 1, requests: 1, examples: 1, prompts: 1, memory: 1, settings: 1 };

function harnessRoot() {
  const m = window.location.pathname.match(/^(.*?)\/api\/localview\//);
  return m ? m[1] : '';
}

function readTab() {
  try {
    // The Recurring tab became a section of the Babysitter tab (openspec babysitter-recurring-section).
    const moved = (k) => (k === 'recurring' ? 'babysitter' : k);
    const q = moved(new URLSearchParams(window.location.search).get('tab'));
    if (TABS.includes(q) || isConvTab(q)) return q;
    const saved = moved(localStorage.getItem(TAB_KEY));
    return TABS.includes(saved) || isConvTab(saved) ? saved : 'arch';
  } catch {
    return 'arch';
  }
}

function readJson(key, fallback) {
  try {
    const v = JSON.parse(localStorage.getItem(key));
    return v === null || v === undefined ? fallback : v;
  } catch {
    return fallback;
  }
}

function readLayout() {
  try {
    const q = new URLSearchParams(window.location.search).get('layout');
    if (q === 'tabs' || q === 'panes') return q;
    const saved = localStorage.getItem(LAYOUT_KEY);
    return saved === 'panes' ? 'panes' : 'tabs';
  } catch {
    return 'tabs';
  }
}

function readHidden(tabs = TABS) {
  const v = readJson(HIDDEN_KEY, []);
  return Array.isArray(v) ? v.filter((k) => tabs.includes(k)) : [];
}

// The pane/tab order: the saved order (unknown keys dropped), then any tab the saved
// order does not know yet, slotted right after its default predecessor — so a new tab
// (or a new arch conversation) appears without a reset.
function readOrder(tabs = TABS) {
  const v = readJson(ORDER_KEY, []);
  const out = Array.isArray(v) ? v.filter((k) => tabs.includes(k)) : [];
  for (const k of tabs) {
    if (out.includes(k)) continue;
    const prev = tabs[tabs.indexOf(k) - 1];
    const at = prev ? out.indexOf(prev) : -1;
    out.splice(at < 0 ? out.length : at + 1, 0, k);
  }
  return out;
}

function readWeights(tabs = TABS) {
  const v = readJson(WEIGHTS_KEY, {});
  const out = { ...DEFAULT_WEIGHTS };
  for (const k of tabs) if (typeof v?.[k] === 'number' && v[k] > 0) out[k] = v[k];
  return out;
}

function save(key, value) {
  try { localStorage.setItem(key, typeof value === 'string' ? value : JSON.stringify(value)); } catch { /* private mode */ }
}

export default function ManageApp() {
  const { t } = useT();
  const [tab, setTabState] = useState(readTab);
  // The tab the page opened on counts as its group's last tab too (a deep link, a saved choice): clicking away and back returns to it.
  const [groupLast, setGroupLast] = useState(() => rememberTab(cleanLast(readJson(GROUP_LAST_KEY, {})), readTab()));
  const [paneGroup, setPaneGroupState] = useState(() => { try { const v = localStorage.getItem(PANE_GROUP_KEY); return GROUPS.some((g) => g.id === v) ? v : groupOf(readTab()); } catch { return 'agents'; } });
  const setPaneGroup = (id) => { setPaneGroupState(id); save(PANE_GROUP_KEY, id); };
  const [layout, setLayoutState] = useState(readLayout);
  const [hidden, setHidden] = useState(readHidden);
  const [weights, setWeights] = useState(readWeights);
  const [order, setOrder] = useState(readOrder);
  const [wide, setWide] = useState(() => window.innerWidth >= MIN_PANES_WIDTH);
  const [dragging, setDragging] = useState(false);
  const [label, setLabel] = useState('');
  const [authed, setAuthed] = useState(null);
  const [convs, setConvs] = useState(null); // null until the harness answered
  // Which conversation the Subagents tab should select (a freshly started goal, a
  // migrated arch:<id> tab key, the ＋ button's new conversation).
  const [subagentSel, setSubagentSel] = useState(null);
  // Which conversation the Arch tab should select (a migrated arch:<id> key of a plain conversation).
  const [archSel, setArchSel] = useState(null);
  const bodyRef = useRef(null);
  const allTabs = TABS;

  // The conversations are no longer tabs, but the strip still needs them: the Subagents
  // label counts the goals that run or wait on the Operator, polled so the count moves
  // whichever tab is open (and newly started goals surface without a reload).
  const loadConvs = useCallback(async () => {
    try {
      const r = await apiGet('/arch/conversations');
      setConvs(Array.isArray(r?.conversations) ? r.conversations : []);
    } catch {
      setConvs((c) => c || []);
    }
  }, []);
  useEffect(() => {
    loadConvs();
    const t = setInterval(() => { if (!document.hidden) loadConvs(); }, 10000);
    return () => clearInterval(t);
  }, [loadConvs]);

  const setTab = (next) => {
    setTabState(next);
    save(TAB_KEY, next);
    setGroupLast((prev) => { const n = rememberTab(prev, next); if (n !== prev) save(GROUP_LAST_KEY, n); return n; });
    try {
      const u = new URL(window.location.href);
      u.searchParams.set('tab', next);
      window.history.replaceState(null, '', u);
    } catch {
      /* private mode / opaque origin */
    }
  };

  const setLayout = (next) => {
    setLayoutState(next);
    save(LAYOUT_KEY, next);
    try {
      const u = new URL(window.location.href);
      u.searchParams.set('layout', next);
      window.history.replaceState(null, '', u);
    } catch {
      /* ignore */
    }
  };

  // Hide/show a pane. The last visible pane cannot be hidden — an empty
  // management surface helps nobody; hide the others or switch to tabs instead.
  const toggleHidden = (key) => {
    setHidden((prev) => {
      const isHidden = prev.includes(key);
      const next = isHidden ? prev.filter((k) => k !== key) : [...prev, key];
      if (!isHidden && allTabs.every((k) => next.includes(k))) return prev;
      save(HIDDEN_KEY, next);
      return next;
    });
  };

  // Move a visible pane one step left/right among the VISIBLE panes (hidden ones keep
  // their slot), persisted per device; the tab strip follows the same order.
  const move = (key, dir) => {
    setOrder((prev) => {
      const shown = prev.filter((k) => !hidden.includes(k));
      const vi = shown.indexOf(key);
      const target = shown[vi + dir];
      if (vi < 0 || !target) return prev;
      const next = [...prev];
      const a = next.indexOf(key);
      const b = next.indexOf(target);
      [next[a], next[b]] = [next[b], next[a]];
      save(ORDER_KEY, next);
      return next;
    });
  };

  useEffect(() => {
    const onResize = () => setWide(window.innerWidth >= MIN_PANES_WIDTH);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Who am I managing: the home harness's label (the arch state carries it),
  // and whether the session cookie is good (the only credential this app uses).
  useEffect(() => {
    let alive = true;
    apiGet('/auth/check')
      .then((r) => { if (alive) setAuthed(!!r?.authenticated); })
      .catch(() => { if (alive) setAuthed(false); });
    apiGet('/arch')
      .then((s) => { if (alive && s?.fleet?.selfLabel) setLabel(s.fleet.selfLabel); })
      .catch(() => {});
    return () => { alive = false; };
  }, []);

  // Divider drag: the two panes either side of the gutter trade width; the
  // weights are re-derived from their pixel widths so the flex layout stays
  // proportional after a window resize. Pointer capture keeps the drag alive
  // over the iframes (which also get pointer-events:none while dragging).
  const startDrag = useCallback((e, leftKey, rightKey) => {
    const body = bodyRef.current;
    if (!body) return;
    const leftEl = body.querySelector(`[data-pane="${leftKey}"]`);
    const rightEl = body.querySelector(`[data-pane="${rightKey}"]`);
    if (!leftEl || !rightEl) return;
    e.preventDefault();
    const startX = e.clientX;
    const leftW = leftEl.getBoundingClientRect().width;
    const rightW = rightEl.getBoundingClientRect().width;
    const pair = leftW + rightW;
    const pairWeight = (weights[leftKey] || 1) + (weights[rightKey] || 1);
    const gutter = e.currentTarget;
    gutter.setPointerCapture?.(e.pointerId);
    setDragging(true);
    let latest = weights;
    const onMove = (ev) => {
      const dx = ev.clientX - startX;
      const newLeft = Math.max(MIN_PANE_PX, Math.min(pair - MIN_PANE_PX, leftW + dx));
      const share = newLeft / pair;
      latest = { ...weights, [leftKey]: pairWeight * share, [rightKey]: pairWeight * (1 - share) };
      setWeights(latest);
    };
    const onUp = () => {
      gutter.removeEventListener('pointermove', onMove);
      gutter.removeEventListener('pointerup', onUp);
      gutter.removeEventListener('pointercancel', onUp);
      setDragging(false);
      save(WEIGHTS_KEY, latest);
    };
    gutter.addEventListener('pointermove', onMove);
    gutter.addEventListener('pointerup', onUp);
    gutter.addEventListener('pointercancel', onUp);
  }, [weights]);

  // The Babysitter tab's label counts the recurring cards that need the Operator's eyes (openspec
  // recurring-tasks) — polled here so the count shows whichever tab is open.
  const [recurringAttention, setRecurringAttention] = useState(0);
  useEffect(() => {
    let dead = false;
    const poll = () => { if (!document.hidden) apiGet('/recurring').then((d) => { if (!dead) setRecurringAttention(attentionCount(d?.tasks)); }).catch(() => {}); };
    poll();
    const id = setInterval(poll, 15000);
    return () => { dead = true; clearInterval(id); };
  }, []);
  // What waits for the Operator on the Agent to agent tab (pending, failed, needs-your-OK rows), for its label
  // and the Agents group badge (openspec manage-tab-groups). The same cheap route the Requests tab's card uses.
  const [openRequests, setOpenRequests] = useState(0);
  useEffect(() => {
    let dead = false;
    const poll = () => { if (!document.hidden) apiGet('/arch/requests/open').then((d) => { if (!dead) setOpenRequests(Array.isArray(d?.requests) ? d.requests.length : 0); }).catch(() => {}); };
    poll();
    const id = setInterval(poll, 15000);
    return () => { dead = true; clearInterval(id); };
  }, []);
  const root = harnessRoot();
  const openHarness = () => { window.top.location.href = `${root}/studio`; };
  // Running + needs-human goals, on the Subagents tab label (openspec arch-subagents-tab).
  // The badge counts what the Subagents tab's Active filter shows (fleet task 64dcb229).
  const subagentCount = activeSubagentCount(goalConversationList(convs));
  const labelOf = (k) => (
    k === 'subagents' ? `${t('manage.subagents')}${subagentCount ? ` ${subagentCount}` : ''}`
    : k === 'arch' ? t('nav.arch')
      : k === 'tasks' ? t('nav.tasks')
        : k === 'ideas' ? t('nav.ideas')
        : k === 'elaborate' ? t('manage.elaborate')
          : k === 'graph' ? t('manage.graph')
            : k === 'kanban' ? t('manage.kanban')
            : k === 'visualizations' ? t('manage.visualizations')
              : k === 'babysitter' ? `${t('manage.babysitter')}${recurringAttention ? ` ${recurringAttention}` : ''}`
              : k === 'status' ? t('manage.status')
                : k === 'settings' ? t('manage.settings')
                  : k === 'topology' ? t('manage.topology')
                  : k === 'files' ? t('manage.files')
                  : k === 'requests' ? `${t('manage.requests')}${openRequests ? ` ${openRequests}` : ''}`
                  : k === 'examples' ? t('manage.examples')
                  : k === 'prompts' ? t('manage.prompts')
                  : k === 'memory' ? t('manage.memory')
                    : t('manage.events'));
  const panes = layout === 'panes' && wide;
  // Migration (openspec arch-subagents-tab): a saved or deep-linked per-conversation tab
  // key ("arch:<id>") from before this change lands on Subagents with that conversation
  // selected — the old tabs are gone for old goals too.
  useEffect(() => {
    if (!isConvTab(tab) || convs === null) return; // route once the harness said what it is
    const id = convOf(tab);
    if (tabOfConversation(convs, id) === 'arch') { setArchSel(id); setTab('arch'); }
    else { setSubagentSel(id); setTab('subagents'); }
  }, [tab, convs]); // eslint-disable-line react-hooks/exhaustive-deps
  const visible = panes ? order.filter((k) => !hidden.includes(k)) : [isConvTab(tab) ? 'subagents' : tab];
  // Two-tier strip (openspec manage-tab-groups): the group row on top and only that group's tabs below — in
  // both layouts. Tabs mode: the group follows the active tab. Panes mode: the group is the Operator's own
  // pick and the second row holds that group's pane toggles; panes of other groups stay on screen as they are
  // (a group button says how many of its panes are showing).
  const group = panes ? paneGroup : groupOf(tab);
  const stripTabs = tabsOf(group, order);
  const shownIn = (gid) => tabsOf(gid, order).filter((k) => !hidden.includes(k)).length;
  const badgeCounts = { openRequests, subagents: subagentCount, attention: recurringAttention };

  // Layout presets (fleet task d6e499cd, openspec manage-view-presets): the view on screen, and
  // applying a saved one onto the same per-device state the strip, dividers and hide buttons use.
  // Nothing here runs until a preset is clicked, so the existing view is untouched until then.
  const view = currentView({ layout, wide, tab: isConvTab(tab) ? 'subagents' : tab, order, hidden, weights });
  const applyPreset = (p) => {
    const plan = applyPlan(p, allTabs, order);
    if (plan.empty) {
      showToast({ text: t('presets.nothingLeft', { name: p.name, tabs: plan.missing.join(', ') }), sticky: true, data: { 'preset-missing': plan.missing.join(',') } });
      return;
    }
    const nextWeights = { ...weights, ...plan.weights };
    setOrder(plan.order); save(ORDER_KEY, plan.order);
    setHidden(plan.hidden); save(HIDDEN_KEY, plan.hidden);
    setWeights(nextWeights); save(WEIGHTS_KEY, nextWeights);
    setTab(plan.tab);
    setLayout(plan.layout);
    if (plan.sel) setSubagentSel(plan.sel);
    if (plan.missing.length) showToast({ text: t('presets.missing', { name: p.name, tabs: plan.missing.join(', ') }), data: { 'preset-missing': plan.missing.join(',') } });
  };

  // Other surfaces ask for a tab (a goal "💬 mention" → the Arch tab) or for a goal (a goal #ref chip in the Arch chat
  // → that goal in Subagents) — fleet task 64dcb229. In panes mode the pane is un-hidden instead.
  useEffect(() => {
    const showTab = (k) => {
      if (!TABS.includes(k)) return;
      if (panes) setHidden((prev) => { const next = prev.filter((x) => x !== k); save(HIDDEN_KEY, next); return next; });
      else setTab(k);
    };
    const onTab = (e) => showTab(e?.detail?.tab);
    const onGoal = (e) => {
      const c = conversationOfGoal(convs, e?.detail?.goalId);
      if (c) openSubagent(c.id); else showTab('subagents');
    };
    // A card's associated-arch-conversation chip (fleet task d59a8068): open that conversation
    // in the Arch tab (its kept transcript, read-only when ended/archived).
    const onArchConv = (e) => {
      const id = e?.detail?.id;
      if (!id) return;
      setArchSel(id);
      showTab('arch');
    };
    window.addEventListener(OPEN_TAB_EVENT, onTab);
    window.addEventListener(OPEN_GOAL_EVENT, onGoal);
    window.addEventListener(OPEN_ARCH_CONV_EVENT, onArchConv);
    return () => { window.removeEventListener(OPEN_TAB_EVENT, onTab); window.removeEventListener(OPEN_GOAL_EVENT, onGoal); window.removeEventListener(OPEN_ARCH_CONV_EVENT, onArchConv); };
  }); // eslint-disable-line react-hooks/exhaustive-deps

  // Open the Subagents tab on a conversation (a new goal, the ＋ button's conversation).
  const openSubagent = (id) => {
    setSubagentSel(id);
    if (panes) setHidden((prev) => { const next = prev.filter((k) => k !== 'subagents'); save(HIDDEN_KEY, next); return next; });
    else setTab('subagents');
  };

  // A new arch conversation is started from the Arch tab's own list ("＋ New"), not from
  // the toolbar (openspec arch-tab-conversation-list).
  // The Arch page tells us when a conversation was renamed, removed, or started by a goal.
  const onConversationChanged = ({ id, removed, created }) => {
    loadConvs();
    if (removed && subagentSel === id) setSubagentSel(null);
    // A goal conversation just started (openspec arch-goal-conversations): show it in Subagents.
    if (created && id) openSubagent(id);
  };

  // The Arch tab is the conversation with its lanes (Chat · Tools · History · Loops);
  // the fleet-wide cards are split by purpose (openspec management-settings-tab): the
  // Managed-agents scope and the Fleet posture are Settings, the Home repo and the goal
  // conversations stay on Status.
  const renderPane = (k) => (
    k === 'arch' ? <ArchConversationsPanel select={archSel} onOpenDock={openHarness} onConversationChanged={onConversationChanged} />
      : k === 'subagents' ? <SubagentsPanel select={subagentSel} onOpenDock={openHarness} onConversationChanged={onConversationChanged} header={<FleetSubagents />} />
      : k === 'tasks' ? <Tasks popup />
      : k === 'ideas' ? <IdeasPanel view="ideas" />
      : k === 'elaborate' ? <ElaborateTab />
      : k === 'graph' ? <IdeasPanel view="graph" />
      : k === 'kanban' ? <IdeasPanel view="kanban" />
      : k === 'visualizations' ? <VisualizationsTab />
      : k === 'babysitter' ? <BabysitterTab />
        : k === 'status' ? (
          <div className="mg__status" data-status-pane>
            <FleetStatus root={root} />
            <section className="mg__status-arch" aria-label={t('manage.archStatus')}>
              <h3 className="mg__status-h">🏛 {t('manage.archStatus')}</h3>
              <Arch popup view="cards" cards="status" onOpenDock={openHarness} />
            </section>
          </div>
        )
        : k === 'settings' ? <ManageSettings root={root} openHarness={openHarness} />
        : k === 'topology' ? <FleetTopology />
        : k === 'files' ? <FileSystem root={root} />
        : k === 'requests' ? <AgentRequests />
        : k === 'examples' ? <ArchExamples />
        : k === 'prompts' ? <PromptsTab />
        : k === 'memory' ? <MemoryTab />
        : <iframe className="mg__events" title={t('manage.events')} src="../index.html" />
  );

  return (
    <div className={`mg${panes ? ' mg--panes' : ''}${dragging ? ' mg--dragging' : ''}`}>
      <header className="mg__head mg__head--grouped">
        <span className="mg__brand">🏛 {t('manage.title')}{label ? <span className="mg__label"> · {label}</span> : null}</span>
        <nav className="mg__groups" role="tablist" aria-label={t('manage.groups')}>
          {GROUPS.map((g) => {
            const on = g.id === group;
            const n = groupBadge(g.id, badgeCounts);
            const showing = panes ? shownIn(g.id) : 0;
            return (
              <button
                key={g.id}
                type="button"
                role="tab"
                aria-selected={on}
                className={`mg__group${on ? ' mg__group--on' : ''}`}
                data-group={g.id}
                data-group-badge={n || undefined}
                data-group-showing={panes ? showing : undefined}
                title={panes ? `${t(`manage.group.hint.${g.id}`)} — ${showing} ${t('manage.panesShowing')}` : t(`manage.group.hint.${g.id}`)}
                onClick={() => (panes ? setPaneGroup(g.id) : setTab(tabForGroup(g.id, groupLast)))}
              >
                {t(`manage.group.${g.id}`)}{n ? <span className="mg__group-badge">{n}</span> : null}{panes && showing ? <span className="mg__group-showing">{showing}</span> : null}
              </button>
            );
          })}
        </nav>
        <nav className="mg__tabs" role={panes ? 'group' : 'tablist'} aria-label={t('manage.tabs')}>
          {stripTabs.map((k) => {
            const on = panes ? !hidden.includes(k) : tab === k;
            return (
              <button
                key={k}
                type="button"
                role={panes ? 'button' : 'tab'}
                aria-selected={panes ? undefined : on}
                aria-pressed={panes ? on : undefined}
                className={`mg__tab${on ? ' mg__tab--on' : ''}`}
                data-tab={k}
                data-subagent-count={k === 'subagents' ? subagentCount : undefined}
                title={panes ? (on ? t('manage.hidePane') : t('manage.showPane')) : (k === 'subagents' && subagentCount ? `${subagentCount} active goal conversation(s): running, waiting on you, or active in the last hour` : undefined)}
                onClick={() => (panes ? toggleHidden(k) : setTab(k))}
              >
                {labelOf(k)}
              </button>
            );
          })}
        </nav>
        <div className="mg__layout" role="group" aria-label={t('manage.layout')}>
          <button
            type="button"
            className={`mg__layout-btn${layout === 'tabs' ? ' mg__layout-btn--on' : ''}`}
            aria-pressed={layout === 'tabs'}
            data-layout="tabs"
            onClick={() => setLayout('tabs')}
          >
            ▭ {t('manage.layoutTabs')}
          </button>
          <button
            type="button"
            className={`mg__layout-btn${layout === 'panes' ? ' mg__layout-btn--on' : ''}`}
            aria-pressed={layout === 'panes'}
            data-layout="panes"
            title={wide ? undefined : t('manage.layoutTooNarrow')}
            onClick={() => setLayout('panes')}
          >
            ⊞ {t('manage.layoutPanes')}
          </button>
        </div>
        <a className="mg__open" href={`${root}/studio`} target="_top" title={t('manage.openHarness')}>
          {t('manage.openHarness')} ↗
        </a>
      </header>
      <PresetsBar view={view} allTabs={allTabs} labelOf={labelOf} sel={subagentSel} onApply={applyPreset} />
      <OpenAgentNotice />

      {authed === false && (
        <div className="mg__banner">{t('manage.notLoggedIn')} <a href={`${root}/studio`} target="_top">{t('manage.openHarness')}</a></div>
      )}
      {layout === 'panes' && !wide && (
        <div className="mg__note">{t('manage.layoutTooNarrow')}</div>
      )}

      <main className={`mg__body${panes ? ' mg__body--panes' : ''}`} ref={bodyRef}>
        {visible.map((k, i) => (
          <div key={k} className="mg__slot" style={panes ? { flex: `${weights[k] || 1} 1 0px` } : undefined} data-pane={k}>
            {i > 0 && panes && (
              <div
                className="mg__gutter"
                role="separator"
                aria-orientation="vertical"
                aria-label={t('manage.resize')}
                data-gutter={`${visible[i - 1]}|${k}`}
                onPointerDown={(e) => startDrag(e, visible[i - 1], k)}
              />
            )}
            <section className={`mg__pane mg__pane--${k}`} aria-label={labelOf(k)}>
              {panes && (
                <div className="mg__pane-bar">
                  <span className="mg__pane-label">{labelOf(k)}</span>
                  <span className="mg__pane-tools">
                  <button
                    type="button"
                    className="mg__pane-move"
                    title={t('manage.moveLeft')}
                    aria-label={`${t('manage.moveLeft')}: ${labelOf(k)}`}
                    disabled={i === 0}
                    onClick={() => move(k, -1)}
                    data-move-left
                  >
                    ◀
                  </button>
                  <button
                    type="button"
                    className="mg__pane-move"
                    title={t('manage.moveRight')}
                    aria-label={`${t('manage.moveRight')}: ${labelOf(k)}`}
                    disabled={i === visible.length - 1}
                    onClick={() => move(k, 1)}
                    data-move-right
                  >
                    ▶
                  </button>
                  <button
                    type="button"
                    className="mg__pane-hide"
                    title={t('manage.hidePane')}
                    aria-label={`${t('manage.hidePane')}: ${labelOf(k)}`}
                    disabled={visible.length <= 1}
                    onClick={() => toggleHidden(k)}
                  >
                    ×
                  </button>
                  </span>
                </div>
              )}
              <div className="mg__pane-body">{renderPane(k)}</div>
            </section>
          </div>
        ))}
      </main>
    </div>
  );
}
