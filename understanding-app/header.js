// Same decision table as client/src/components/dashboard/headerLayout.js, replayed locally.
const LAYOUTS = ['classic', 'columns', 'toolbar', 'collapsible', 'rail', 'merged'];
const ALL = ['lanes', 'apps', 'discover', 'understanding', 'provider', 'git'];
const NAMES = { classic: 'Classic', columns: 'Two columns (default)', toolbar: 'Toolbar', collapsible: 'Collapsible', rail: 'Side rail', merged: 'Merged' };
const DESC = {
  classic: 'Today\'s stack: bar, loop row, briefing row, then one row per section. Nothing hidden, 395 px above the chat.',
  columns: 'Tabs on top, then two columns: apps + discover + understanding on the left, engine + git on the right. Nothing hidden.',
  toolbar: 'One dense row: lane chips, app chips, a git status chip (popover). Discover, understanding and engine inline when wide, behind ⋯ when narrow.',
  collapsible: 'One summary line (lane · apps · branch · engine) with an Expand button that unfolds the Classic stack.',
  rail: 'Tabs on top; everything else is a 40 px icon rail beside the screen: app letters, split, discover, 🧠, engine, ⎇ with ahead/behind badge.',
  merged: 'Merge by meaning: the tab row carries Local apps ▾, 🧠 ▾, the engine select and the git status chip with its popover.',
};
// Measured in headless Chromium, identical at 1366×768 and 1920×1080 (second run, after the
// bar + loop + briefing rows were folded into one row in every compact layout).
const HEIGHT = { classic: 395, columns: 232, toolbar: 93, collapsible: 63, rail: 71, merged: 71 };
const BEFORE_FOLD = { classic: 395, columns: 281, toolbar: 142, collapsible: 112, rail: 120, merged: 120 };
const SECTIONS_PX = { classic: 311, columns: 197, toolbar: 58, collapsible: 28, rail: 36, merged: 36 };
const HARDER = {
  classic: 'nothing — the baseline',
  columns: 'nothing hidden; git block is narrower; loop / briefing popovers drop down instead of pushing',
  toolbar: 'git details, discover, understanding, engine: one click',
  collapsible: 'everything incl. lane tabs while folded: one click',
  rail: 'apps are letters; 🧠, git, engine behind rail icons; chat 40 px narrower',
  merged: 'apps + discover in a menu, 🧠 in a menu, git behind the chip: one click each',
};

function planHeader(layout, sections) {
  const has = (s) => sections.includes(s);
  const pick = (list) => list.filter(has);
  switch (layout) {
    case 'columns': return { layout, foldsTopRows: true, top: pick(['lanes']), left: pick(['apps', 'discover', 'understanding']), right: pick(['provider', 'git']) };
    case 'toolbar': return { layout, foldsTopRows: true, bar: pick(['lanes', 'apps', 'git']), barMenu: pick(['discover', 'understanding', 'provider']) };
    case 'collapsible': return { layout, foldsTopRows: true, collapsible: true, slots: { collapsed: pick(ALL) } };
    case 'rail': return { layout, foldsTopRows: true, top: pick(['lanes']), rail: pick(['apps', 'discover', 'understanding', 'provider', 'git']) };
    case 'merged': return { layout, foldsTopRows: true, top: pick(['lanes']), menu: pick(['apps', 'discover', 'understanding', 'provider', 'git']) };
    default: return { layout: 'classic', foldsTopRows: false, top: pick(ALL) };
  }
}

const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
const sec = (name, label, pop, extra) => el('span', `sec s-${name}${pop ? ' pop' : ''}${extra ? ' ' + extra : ''}`, label || name);
const row = (cls) => el('div', 'row' + (cls ? ' ' + cls : ''));

let current = 'columns';
let narrow = false;

function topRows(phone, folded) {
  if (!folded) {
    const dim = (t) => { const r = row('dim'); r.textContent = t; phone.appendChild(r); };
    dim('● Claude Web (this app) · C:\\…\\birocode · Idle ☆ ⤢ ⌛ — bar (35 px)');
    dim('⟳ Loop: none · ☐ Drive — loop row (30 px)');
    dim('📝 Briefing · 2/2 — briefing row (19 px)');
    return;
  }
  const r = row('dim');
  r.appendChild(el('span', null, '● Claude Web (this app) · C:\\…\\birocode · Idle ☆ ⤢ ⌛'));
  r.appendChild(el('span', 'spacer'));
  r.appendChild(sec('top', '⟳ Loop: none · ☐ Drive', true));
  r.appendChild(sec('top', '📝 Briefing · 2/2', true));
  r.appendChild(el('small', null, ' one row, 35 px'));
  phone.appendChild(r);
}

function renderPhone() {
  const phone = document.getElementById('phone');
  phone.innerHTML = '';
  const p = planHeader(current, ALL);
  topRows(phone, p.foldsTopRows);
  const lanesRow = (tail) => {
    const r = row(); r.appendChild(sec('lanes', 'Builder · Ask · Files · Console · OpenSpec · Tools · Goal conv.'));
    if (tail) tail.forEach((t) => r.appendChild(t));
    r.appendChild(el('span', 'spacer')); r.appendChild(el('span', 'sec', '⊞ picker')); return r;
  };
  const full = (name) => {
    const r = row(); const labels = { apps: 'Homepage :5300 · Lab preview :5400 · Understanding · Goal · …', discover: 'Discover local apps · Local apps', understanding: 'Ask for understanding · Auto · Update goal · Auto', provider: 'Engine [claude ▾] + Claude capabilities & switching', git: '⎇ branch · ahead/behind · commits as · Merge main · Pull main · Pull branch (105 px)' };
    r.appendChild(sec(name, labels[name], false, name === 'git' ? 'tall' : '')); return r;
  };
  if (p.layout === 'classic') {
    phone.appendChild(lanesRow()); p.top.slice(1).forEach((s) => phone.appendChild(full(s)));
  } else if (p.layout === 'columns') {
    phone.appendChild(lanesRow());
    const cols = el('div', 'cols' + (narrow ? ' one' : ''));
    const l = el('div', 'col'); p.left.forEach((s) => l.appendChild(sec(s, { apps: 'Homepage · Lab preview · Understanding · Goal', discover: 'Discover local apps · Local apps', understanding: 'Ask for understanding · Auto · Update goal · Auto' }[s])));
    const r = el('div', 'col'); p.right.forEach((s) => r.appendChild(sec(s, { provider: 'Engine [claude ▾] · capabilities', git: '⎇ branch · ahead/behind · commits as · Merge · Pull · Pull branch' }[s], false, s === 'git' ? 'tall' : '')));
    cols.appendChild(l); cols.appendChild(r); phone.appendChild(cols);
  } else if (p.layout === 'toolbar') {
    const r = row(); r.appendChild(sec('lanes', 'Builder · Ask · Files · Console · OpenSpec · Tools · Goal'));
    r.appendChild(sec('apps', 'Homepage · Lab · Understanding · Goal')); r.appendChild(sec('git', '⎇ feat/… 64↑ ●', true));
    if (narrow) r.appendChild(sec('discover', '⋯ discover · understanding · engine', true));
    else p.barMenu.forEach((s) => r.appendChild(sec(s, { discover: 'Discover · Local apps', understanding: 'Ask · Goal', provider: '[claude ▾]' }[s])));
    r.appendChild(el('span', 'spacer')); r.appendChild(el('span', 'sec', '⊞')); phone.appendChild(r);
  } else if (p.layout === 'collapsible') {
    const r = row(); r.appendChild(el('span', 'sec', 'Builder · 4 apps · ⎇ feat/… 64↑ ● · claude'));
    r.appendChild(sec('lanes', '▸ Expand (lanes, apps, discover, understanding, engine, git)', true));
    r.appendChild(el('span', 'spacer')); r.appendChild(el('span', 'sec', '⊞')); phone.appendChild(r);
  } else if (p.layout === 'rail') {
    phone.appendChild(lanesRow());
  } else if (p.layout === 'merged') {
    phone.appendChild(lanesRow([sec('apps', 'Local apps ▾', true), sec('understanding', '🧠 ▾', true), sec('provider', '[claude ▾]'), sec('git', '⎇ feat/… 64↑ ●', true)]));
  }
  const body = el('div', 'body');
  if (p.layout === 'rail') {
    const rail = el('div', 'rail');
    rail.appendChild(sec('apps', 'H')); rail.appendChild(sec('apps', 'L')); rail.appendChild(sec('apps', 'U')); rail.appendChild(sec('apps', 'G')); rail.appendChild(sec('apps', '⫿'));
    rail.appendChild(sec('discover', '🛰️')); rail.appendChild(sec('discover', '📋')); rail.appendChild(sec('understanding', '🧠', true)); rail.appendChild(sec('provider', 'CL')); rail.appendChild(sec('git', '⎇', true));
    body.appendChild(rail);
  }
  body.appendChild(el('div', 'screen', 'chat / local app screen'));
  phone.appendChild(body);
  const h = HEIGHT[current];
  document.getElementById('gauge').style.width = Math.round((h / HEIGHT.classic) * 100) + '%';
  document.getElementById('gaugeText').textContent = `${NAMES[current]}: ${h} px above the screen (Classic 395) · ${HEIGHT.classic - h} px gained`;
  document.getElementById('desc').textContent = DESC[current] + ' Harder to reach: ' + HARDER[current] + '.';
  document.getElementById('plan').textContent = JSON.stringify(planHeader(current, ALL), null, 2);
  document.querySelectorAll('#picker button').forEach((b) => b.classList.toggle('on', b.dataset.l === current));
  renderShots();
}

// Real screenshots (copied from openspec/changes/agent-view-compact-header/screenshots)
const OPEN = {
  toolbar: [['header-toolbar-1366-open-git.png', 'git chip open']],
  collapsible: [['header-collapsible-1366-open-git.png', 'expanded']],
  rail: [['header-rail-1366-open-ask.png', '🧠 open'], ['header-rail-1366-open-git.png', 'git open']],
  merged: [['header-merged-1366-open-apps.png', 'Local apps ▾ open'], ['header-merged-1366-open-ask.png', '🧠 ▾ open'], ['header-merged-1366-open-git.png', 'git chip open'], ['header-merged-1366-open-loop.png', 'loop popover from the folded top row'], ['header-merged-1366-open-brief.png', 'briefing popover from the folded top row']],
};
const lightbox = el('div', 'lightbox'); const lbImg = el('img'); lightbox.appendChild(lbImg); document.body.appendChild(lightbox);
lightbox.onclick = () => lightbox.classList.remove('on');
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') lightbox.classList.remove('on'); });
const fig = (file, caption) => {
  const f = el('figure'); const img = el('img'); img.src = './img/header/' + file; img.alt = caption; img.loading = 'lazy';
  img.onclick = () => { lbImg.src = img.src; lightbox.classList.add('on'); };
  f.appendChild(img); const c = el('figcaption'); c.innerHTML = caption; f.appendChild(c); return f;
};
function renderShots() {
  const box = document.getElementById('shots'); box.innerHTML = '';
  box.appendChild(fig(`${current}-1366.png`, `${NAMES[current]} · 1366×768 · header ${HEIGHT[current]} px`));
  box.appendChild(fig(`${current}-1920.png`, `${NAMES[current]} · 1920×1080 · header ${HEIGHT[current]} px`));
  (OPEN[current] || []).forEach(([file, cap]) => box.appendChild(fig(file, `${NAMES[current]} · 1366×768 · ${cap} (one click)`)));
}
const gallery = document.getElementById('gallery');
LAYOUTS.forEach((l) => gallery.appendChild(fig(`${l}-1366.png`, `<b>${NAMES[l]}</b> · ${HEIGHT[l]} px · gained ${HEIGHT.classic - HEIGHT[l]} px`)));

const picker = document.getElementById('picker');
LAYOUTS.forEach((l) => { const b = el('button', null, NAMES[l]); b.dataset.l = l; b.onclick = () => { current = l; renderPhone(); }; picker.appendChild(b); });
document.getElementById('narrow').onchange = (e) => { narrow = e.target.checked; renderPhone(); };

// Measurements
const t = document.getElementById('mtable');
t.innerHTML = '<tr><th>layout</th><th>header @1366×768</th><th>header @1920×1080</th><th>gained vs Classic</th><th>before the top rows were folded</th><th>six sections only</th><th>harder to reach</th></tr>' +
  LAYOUTS.map((l) => `<tr><td>${NAMES[l]}</td><td class="n">${HEIGHT[l]} px</td><td class="n">${HEIGHT[l]} px</td><td class="n">${HEIGHT.classic - HEIGHT[l]} px</td><td class="n">${BEFORE_FOLD[l]} px</td><td class="n">${SECTIONS_PX[l]} px</td><td>${HARDER[l]}</td></tr>`).join('');
const bars = document.getElementById('bars');
LAYOUTS.forEach((l) => { bars.appendChild(el('div', null, NAMES[l])); const b = el('div', 'b'); const i = el('i'); i.style.width = (HEIGHT[l] / HEIGHT.classic * 100) + '%'; b.appendChild(i); b.appendChild(el('b', null, HEIGHT[l] + ' px')); bars.appendChild(b); });

// ---- Five more ideas (not built: schematics with estimated heights) ------------------------
const IDEAS = [
  { id: 'statusbar', name: 'A · Status bar at the bottom', est: 70, harder: 'nothing hidden, but git / engine / loop / briefing move to the foot of the chat, where an IDE keeps them; the composer sits 24 px higher',
    why: 'The eye expects branch, engine and loop state at the bottom edge (VS Code, JetBrains). The header keeps only what you click often: the bar and the lane tabs.',
    draw(ph) { topRows(ph, true); ph.appendChild(simpleLanes()); const body = el('div', 'body'); body.appendChild(el('div', 'screen', 'chat / local app screen')); ph.appendChild(body); const f = row(); f.appendChild(sec('git', '⎇ feat/… 64↑ ●', true)); f.appendChild(sec('provider', 'claude ▾')); f.appendChild(sec('top', '⟳ none', true)); f.appendChild(sec('top', '📝 2/2', true)); f.appendChild(el('span', 'spacer')); f.appendChild(sec('apps', 'Local apps ▾', true)); f.appendChild(sec('understanding', '🧠 ▾', true)); f.appendChild(el('small', null, ' status bar, 24 px')); ph.appendChild(f); } },
  { id: 'onerow', name: 'B · Everything in the bar', est: 35, harder: 'the lane tabs become a "Builder ▾" dropdown: switching lane is one click more; the repo path is hidden behind the name\'s tooltip',
    why: 'The absolute minimum: a single 35 px row holds name, status, lane dropdown, Local apps ▾, 🧠 ▾, engine, git chip, loop, briefing and the picker. Nothing else above the chat.',
    draw(ph) { const r = row('dim'); r.appendChild(el('span', null, '● Claude Web · Idle')); r.appendChild(sec('lanes', 'Builder ▾', true)); r.appendChild(sec('apps', 'Local apps ▾', true)); r.appendChild(sec('understanding', '🧠 ▾', true)); r.appendChild(sec('provider', 'claude ▾')); r.appendChild(sec('git', '⎇ 64↑ ●', true)); r.appendChild(el('span', 'spacer')); r.appendChild(sec('top', '⟳ · 📝', true)); r.appendChild(el('span', 'sec', '⊞')); ph.appendChild(r); const body = el('div', 'body'); body.appendChild(el('div', 'screen', 'chat / local app screen')); ph.appendChild(body); } },
  { id: 'peek', name: 'C · Peek header (auto-hide)', est: 41, harder: 'everything but the bar is behind a hover or a key press; the header slides over the chat as an overlay, so nothing moves, but a touch user needs the handle',
    why: 'Like a hidden taskbar: a 6 px handle under the bar; hover it, focus it or press a key and the whole Classic header slides down over the chat, then hides again.',
    draw(ph) { topRows(ph, true); const h = row(); h.style.minHeight = '8px'; h.style.padding = '0'; h.style.justifyContent = 'center'; h.appendChild(el('small', null, '▾ handle (6 px) — hover / focus to reveal')); ph.appendChild(h); const body = el('div', 'body'); body.style.position = 'relative'; body.appendChild(el('div', 'screen', 'chat / local app screen')); const ov = el('div', 'overlay'); ['lanes', 'apps', 'discover', 'understanding', 'provider', 'git'].forEach((s) => ov.appendChild(sec(s, s))); ov.appendChild(el('small', null, ' ← the Classic stack, as an overlay while peeking')); body.appendChild(ov); ph.appendChild(body); } },
  { id: 'palette', name: 'D · Command palette', est: 70, harder: 'apps, discover, understanding, engine and git actions are reached by typing their name (or by one click on the 🔍 button then one on the result): one click more than the chips, but no hunting',
    why: 'One search box ("/" or Ctrl+K) lists every header action by name: "homepage", "pull main", "engine codex", "update goal". The header keeps the bar and the lane tabs; the rest is a verb away.',
    draw(ph) { topRows(ph, true); const r = simpleLanes(); r.insertBefore(sec('top', '🔍 Search actions… (Ctrl+K)', true), r.lastChild); ph.appendChild(r); const body = el('div', 'body'); body.style.position = 'relative'; body.appendChild(el('div', 'screen', 'chat / local app screen')); const ov = el('div', 'overlay palette'); ov.appendChild(el('div', 'pal-in', '> pul')); ['⎇ Pull main', '⎇ Pull branch', '▶ Open Homepage :5300', '🧠 Ask for understanding', '⚙ Engine → codex'].forEach((x) => ov.appendChild(el('div', 'pal-row', x))); body.appendChild(ov); ph.appendChild(body); } },
  { id: 'sidebar', name: 'E · Left sidebar', est: 35, harder: 'the chat is 160 px narrower (40 px when the window is under 1100 px and the sidebar shows icons only); lanes read vertically, which is unusual for tabs',
    why: 'Lanes and apps as a vertical sidebar with headings (LANES, APPS, TOOLS), git / engine / loop pinned at its bottom; the header is only the bar. Width is cheap on a 1920 screen, height is not.',
    draw(ph) { topRows(ph, true); const body = el('div', 'body'); const sb = el('div', 'sidebar'); const grp = (t, items, name, pop) => { sb.appendChild(el('small', 'sb-h', t)); items.forEach((i) => sb.appendChild(sec(name, i, pop))); }; grp('LANES', ['Builder', 'Ask', 'Files', 'Console', 'OpenSpec', 'Tools', 'Goal conv.'], 'lanes'); grp('APPS', ['Homepage', 'Lab preview', 'Understanding', 'Goal'], 'apps'); grp('TOOLS', ['Discover', '🧠 Ask / Goal'], 'understanding', true); sb.appendChild(el('span', 'spacer')); sb.appendChild(sec('provider', 'claude ▾')); sb.appendChild(sec('git', '⎇ feat/… 64↑ ●', true)); body.appendChild(sb); body.appendChild(el('div', 'screen', 'chat / local app screen (160 px narrower)')); ph.appendChild(body); } },
];
function simpleLanes() { const r = row(); r.appendChild(sec('lanes', 'Builder · Ask · Files · Console · OpenSpec · Tools · Goal conv.')); r.appendChild(el('span', 'spacer')); r.appendChild(el('span', 'sec', '⊞')); return r; }
const ideasBox = document.getElementById('ideas');
IDEAS.forEach((idea) => {
  const card = el('div', 'idea');
  card.appendChild(el('h3', null, idea.name));
  const ph = el('div', 'phone phone--mini'); idea.draw(ph); card.appendChild(ph);
  const g = el('div', 'gauge'); const gb = el('div', 'gauge__bar'); gb.style.width = Math.round(idea.est / HEIGHT.classic * 100) + '%'; g.appendChild(gb); g.appendChild(el('span', null, `≈ ${idea.est} px above the chat (estimate, not measured) · ≈ ${HEIGHT.classic - idea.est} px gained`)); card.appendChild(g);
  card.appendChild(el('p', 'note', idea.why));
  const hp = el('p', 'note'); hp.innerHTML = '<b>Harder to reach:</b> ' + idea.harder; card.appendChild(hp);
  ideasBox.appendChild(card);
});

document.querySelectorAll('.tabs button').forEach((b) => b.onclick = () => {
  document.querySelectorAll('.tabs button').forEach((x) => x.classList.toggle('on', x === b));
  document.querySelectorAll('.view').forEach((v) => v.classList.toggle('on', v.id === b.dataset.view));
});
renderPhone();
