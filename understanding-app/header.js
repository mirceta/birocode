// Same decision table as client/src/components/dashboard/headerLayout.js, replayed locally.
const LAYOUTS = ['classic', 'columns', 'toolbar', 'collapsible', 'rail', 'merged'];
const ALL = ['lanes', 'apps', 'discover', 'understanding', 'provider', 'git'];
const NAMES = { classic: 'Classic', columns: 'Two columns', toolbar: 'Toolbar', collapsible: 'Collapsible', rail: 'Side rail', merged: 'Merged' };
const DESC = {
  classic: 'Today\'s stack: one row per section. Nothing hidden, 311 px of header below the briefing.',
  columns: 'Tabs on top, then two columns: apps + discover + understanding on the left, engine + git on the right. Nothing hidden.',
  toolbar: 'One dense row: lane chips, app chips, a git status chip (popover). Discover, understanding and engine inline when wide, behind ⋯ when narrow.',
  collapsible: 'One summary line (lane · apps · branch · engine) with an Expand button that unfolds the Classic stack.',
  rail: 'Tabs on top; everything else is a 40 px icon rail beside the screen: app letters, split, discover, 🧠, engine, ⎇ with ahead/behind badge.',
  merged: 'Merge by meaning: the tab row carries Local apps ▾, 🧠 ▾, the engine select and the git status chip with its popover.',
};
const HEIGHT = { classic: 395, columns: 281, toolbar: 142, collapsible: 112, rail: 120, merged: 120 };
const SECTIONS_PX = { classic: 311, columns: 197, toolbar: 58, collapsible: 28, rail: 36, merged: 36 };
const HARDER = {
  classic: 'nothing — the baseline',
  columns: 'nothing hidden; git block is narrower',
  toolbar: 'git details, discover, understanding, engine: one click',
  collapsible: 'everything incl. lane tabs while folded: one click',
  rail: 'apps are letters; 🧠, git, engine behind rail icons; chat 40 px narrower',
  merged: 'apps + discover in a menu, 🧠 in a menu, git behind the chip: one click each',
};

function planHeader(layout, sections) {
  const has = (s) => sections.includes(s);
  const pick = (list) => list.filter(has);
  switch (layout) {
    case 'columns': return { layout, top: pick(['lanes']), left: pick(['apps', 'discover', 'understanding']), right: pick(['provider', 'git']) };
    case 'toolbar': return { layout, bar: pick(['lanes', 'apps', 'git']), barMenu: pick(['discover', 'understanding', 'provider']) };
    case 'collapsible': return { layout, collapsible: true, slots: { collapsed: pick(ALL) } };
    case 'rail': return { layout, top: pick(['lanes']), rail: pick(['apps', 'discover', 'understanding', 'provider', 'git']) };
    case 'merged': return { layout, top: pick(['lanes']), menu: pick(['apps', 'discover', 'understanding', 'provider', 'git']) };
    default: return { layout: 'classic', top: pick(ALL) };
  }
}

const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
const sec = (name, label, pop, extra) => { const s = el('span', `sec s-${name}${pop ? ' pop' : ''}${extra ? ' ' + extra : ''}`, label || name); return s; };
const row = (cls) => el('div', 'row' + (cls ? ' ' + cls : ''));

let current = 'classic';
let narrow = false;

function renderPhone() {
  const phone = document.getElementById('phone');
  phone.innerHTML = '';
  const dim = (t) => { const r = row('dim'); r.textContent = t; phone.appendChild(r); };
  dim('● Claude Web (this app) · bar (35 px, unchanged)');
  dim('Loop: none · Drive (30 px, unchanged)');
  dim('Briefing · 2/2 (19 px, unchanged)');
  const p = planHeader(current, ALL);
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
  merged: [['header-merged-1366-open-apps.png', 'Local apps ▾ open'], ['header-merged-1366-open-ask.png', '🧠 ▾ open'], ['header-merged-1366-open-git.png', 'git chip open']],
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
t.innerHTML = '<tr><th>layout</th><th>header @1366×768</th><th>header @1920×1080</th><th>gained vs Classic</th><th>six sections only</th><th>harder to reach</th></tr>' +
  LAYOUTS.map((l) => `<tr><td>${NAMES[l]}</td><td class="n">${HEIGHT[l]} px</td><td class="n">${HEIGHT[l]} px</td><td class="n">${HEIGHT.classic - HEIGHT[l]} px</td><td class="n">${SECTIONS_PX[l]} px</td><td>${HARDER[l]}</td></tr>`).join('');
const bars = document.getElementById('bars');
LAYOUTS.forEach((l) => { bars.appendChild(el('div', null, NAMES[l])); const b = el('div', 'b'); const i = el('i'); i.style.width = (HEIGHT[l] / HEIGHT.classic * 100) + '%'; b.appendChild(i); b.appendChild(el('b', null, HEIGHT[l] + ' px')); bars.appendChild(b); });

document.querySelectorAll('.tabs button').forEach((b) => b.onclick = () => {
  document.querySelectorAll('.tabs button').forEach((x) => x.classList.toggle('on', x === b));
  document.querySelectorAll('.view').forEach((v) => v.classList.toggle('on', v.id === b.dataset.view));
});
renderPhone();
