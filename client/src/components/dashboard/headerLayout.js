// The agent view's header layouts (openspec agent-view-compact-header, fleet task e9e24b52):
// the rows above the chat / the rendered local app — the lane tabs, the local apps, the
// discover buttons, ask-for-understanding + update-goal, the engine selector and the git
// block — can be arranged six ways. "classic" is today's vertical stack; "columns" is the
// default (the Operator's pick, 2026-12-27, after seeing all six measured); every layout is
// switchable at run time from the picker and remembered per browser. Pure: the plan says WHERE every section goes, the JSX
// renders each section once from that plan, so a test can prove no layout loses a section.

export const HEADER_LAYOUTS = ['classic', 'columns', 'toolbar', 'collapsible', 'rail', 'merged'];
export const DEFAULT_HEADER_LAYOUT = 'columns';
/** Today's stack, kept as a selectable layout. */
export const CLASSIC_HEADER_LAYOUT = 'classic';
export const HEADER_LAYOUT_KEY = 'claudeweb_dock_header_layout';
export const HEADER_LAYOUT_EVENT = 'claudeweb:header-layout';

/** The six sections, in their classic top-to-bottom order. */
export const HEADER_SECTIONS = ['lanes', 'apps', 'discover', 'understanding', 'provider', 'git'];

/** The slots a plan may place a section in. */
export const HEADER_SLOTS = ['top', 'left', 'right', 'bar', 'barMenu', 'rail', 'collapsed', 'menu'];

export function isHeaderLayout(v) {
  return HEADER_LAYOUTS.includes(v);
}

export function readHeaderLayout(storage = globalThis.localStorage) {
  try {
    const v = storage?.getItem(HEADER_LAYOUT_KEY);
    return isHeaderLayout(v) ? v : DEFAULT_HEADER_LAYOUT;
  } catch {
    return DEFAULT_HEADER_LAYOUT;
  }
}

export function writeHeaderLayout(layout, storage = globalThis.localStorage) {
  const v = isHeaderLayout(layout) ? layout : DEFAULT_HEADER_LAYOUT;
  try {
    if (v === DEFAULT_HEADER_LAYOUT) storage?.removeItem(HEADER_LAYOUT_KEY);
    else storage?.setItem(HEADER_LAYOUT_KEY, v);
  } catch {
    /* storage blocked — the choice stays session-local */
  }
  return v;
}

/**
 * Which sections exist for this dock right now. A section that is off (no apps, no git
 * status, feature gated away) is simply not placed — same as today, where its row does
 * not render.
 */
export function presentSections({ hasApps, canDiscover, hasUnderstanding, showProvider, hasGit }) {
  const out = ['lanes'];
  if (hasApps) out.push('apps');
  if (canDiscover) out.push('discover');
  if (hasUnderstanding) out.push('understanding');
  if (showProvider) out.push('provider');
  if (hasGit) out.push('git');
  return out;
}

/**
 * The placement plan for a layout: { slots: { <slot>: [sections...] }, collapsed? }.
 *
 *  classic      top: everything, stacked (today's look).
 *  columns      top: lanes; left column: apps + discover + understanding; right column (wider):
 *               provider + git. The two columns fall back to one below ~640px of dock width.
 *  toolbar      bar: lanes, apps, git (as a status chip with a popover); barMenu: discover,
 *               understanding, provider (inline on a wide dock, behind one ⋯ menu otherwise).
 *  collapsible  one thin summary line; collapsed: every section (shown only when expanded).
 *  rail         top: lanes; rail: apps, discover, understanding, provider, git as icon
 *               buttons in a narrow vertical rail beside the chat (popovers for the forms).
 *  merged       top: lanes; menu: apps (dropdown), discover (in the apps dropdown),
 *               understanding (dropdown), provider (inline), git (status chip + popover) —
 *               all on the lane row itself.
 */
export function planHeader(layout, sections) {
  const has = (s) => sections.includes(s);
  const pick = (...names) => names.filter(has);
  const l = isHeaderLayout(layout) ? layout : DEFAULT_HEADER_LAYOUT;
  switch (l) {
    case 'columns':
      return { layout: l, slots: { top: pick('lanes'), left: pick('apps', 'discover', 'understanding'), right: pick('provider', 'git') } };
    case 'toolbar':
      return { layout: l, slots: { bar: pick('lanes', 'apps', 'git'), barMenu: pick('discover', 'understanding', 'provider') } };
    case 'collapsible':
      return { layout: l, collapsible: true, slots: { collapsed: pick(...HEADER_SECTIONS) } };
    case 'rail':
      return { layout: l, slots: { top: pick('lanes'), rail: pick('apps', 'discover', 'understanding', 'provider', 'git') } };
    case 'merged':
      return { layout: l, slots: { top: pick('lanes'), menu: pick('apps', 'discover', 'understanding', 'provider', 'git') } };
    case 'classic':
    default:
      return { layout: 'classic', slots: { top: pick(...HEADER_SECTIONS) } };
  }
}

/** Every section placed by a plan, in slot order — what a layout actually renders. */
export function placedSections(plan) {
  return HEADER_SLOTS.flatMap((slot) => plan.slots[slot] || []);
}

/** The one-line summary the collapsible layout shows: "Builder · 2 apps (Admin open) · ⎇ main 1↑0↓ · claude". */
export function summaryParts({ laneLabel, appCount, openAppName, git, provider }) {
  const parts = [];
  if (laneLabel) parts.push(laneLabel);
  if (appCount > 0) parts.push(openAppName ? `${appCount} apps · ${openAppName}` : `${appCount} app${appCount === 1 ? '' : 's'}`);
  if (git?.branch) parts.push(`⎇ ${git.branch}${Number.isFinite(git.ahead) && Number.isFinite(git.behind) ? ` ${git.ahead}↑${git.behind}↓` : ''}${git.dirty ? ' ●' : ''}`);
  if (provider) parts.push(provider);
  return parts;
}

/** The git status chip's text (toolbar / merged / rail): branch + position, dirty dot. */
export function gitChipText(git) {
  if (!git?.branch) return '';
  const pos = Number.isFinite(git.ahead) && Number.isFinite(git.behind) ? ` ${git.ahead}↑${git.behind}↓` : '';
  return `⎇ ${git.branch}${pos}${git.dirty ? ' ●' : ''}`;
}

// Every compact layout also folds the three rows above the lanes (the bar, the loop row,
// the briefing row: 35 + 30 + 19 px) into the one bar row; Classic keeps them as they are.
export function foldsTopRows(layout) {
  return isHeaderLayout(layout) && layout !== CLASSIC_HEADER_LAYOUT;
}
