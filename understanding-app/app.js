// The Arch tab's conversation list (openspec arch-tab-conversation-list) — a small working model.
const $ = (id) => document.getElementById(id);
document.querySelectorAll('#nav button').forEach((b) => b.addEventListener('click', () => {
  document.querySelectorAll('#nav button').forEach((x) => x.classList.toggle('on', x === b));
  document.querySelectorAll('main section').forEach((s) => s.classList.toggle('on', s.id === b.dataset.s));
}));

const HOUR = 60;
let convs = [
  { id: 'main', name: 'Arch agent', isDefault: true, quietMin: 0, archived: false },
  { id: 'a', name: 'Release notes draft', quietMin: 4, archived: false },
  { id: 'b', name: 'Fleet naming', quietMin: 5 * HOUR, archived: false },
  { id: 'c', name: 'Pricing ideas', quietMin: 26 * HOUR, archived: false },
];
let filter = 'active';
let sel = 'main';
let n = 0;

const isActive = (c) => !c.archived && (c.isDefault || c.quietMin < HOUR);
const shownRows = () => convs.filter((c) => (filter === 'archived' ? c.archived : filter === 'all' ? !c.archived : isActive(c)));
const ago = (m) => (m < 1 ? 'now' : m < HOUR ? `${m} min ago` : m < 48 * HOUR ? `${Math.floor(m / HOUR)} h ago` : `${Math.floor(m / HOUR / 24)} d ago`);

function render(hint) {
  const more = convs.filter((c) => !c.archived).length - convs.filter(isActive).length;
  const archived = convs.filter((c) => c.archived).length;
  const seg = [['active', 'Active'], ['all', `All${more ? ` · ${more} more` : ''}`]];
  if (archived || filter === 'archived') seg.push(['archived', `Archived${archived ? ` · ${archived}` : ''}`]);
  $('seg').innerHTML = seg.map(([k, l]) => `<button data-f="${k}" class="${filter === k ? 'on' : ''}">${l}</button>`).join('');
  const rows = shownRows();
  $('count').textContent = rows.length;
  $('rows').innerHTML = rows.map((c) => `
    <div class="row ${sel === c.id ? 'on' : ''}" data-row="${c.id}">
      <span class="dot"></span>
      <span class="t">${c.name}<div class="m"><span class="badge">${c.isDefault ? 'main' : c.archived ? 'archived' : 'idle'}</span>${c.isDefault ? '' : ' ' + ago(c.quietMin)}</div></span>
      ${c.isDefault ? '' : `<button class="act" data-arch="${c.id}">${c.archived ? 'unarchive' : 'archive'}</button>`}
    </div>`).join('') || '<div class="ghost" style="padding:10px">Nothing here.</div>';
  const cur = convs.find((c) => c.id === sel) || convs[0];
  $('conv').innerHTML = `<h3>${cur.name}</h3>
    <div class="ghost">${cur.isDefault ? 'The default conversation: always first, never archived.' : cur.archived ? 'Archived. It stays open here until you pick another; sending a message brings it back.' : 'The same Arch view as before: chat, tools, history, loops.'}</div>
    <div class="composer">Tell the arch agent… <button class="act" data-send="${cur.id}" style="float:right">Send a message</button></div>`;
  $('hint').textContent = hint || 'Click a row to open it. Try: archive “Release notes draft”, look under Archived, then send a message to it.';
}

document.addEventListener('click', (e) => {
  const t = e.target;
  if (t.dataset.f) { filter = t.dataset.f; render(); return; }
  if (t.dataset.arch) {
    const c = convs.find((x) => x.id === t.dataset.arch);
    c.archived = !c.archived;
    render(c.archived ? `“${c.name}” is archived: it left Active and All and shows only under Archived. Nothing was deleted.` : `“${c.name}” is back in the list.`);
    return;
  }
  if (t.dataset.send) {
    const c = convs.find((x) => x.id === t.dataset.send);
    const was = c.archived;
    c.quietMin = 0; c.archived = false;
    if (filter === 'archived') filter = 'active';
    render(was ? `A new turn in an archived conversation brings it back: “${c.name}” is Active again.` : `“${c.name}” was just used, so it counts as Active for the next hour.`);
    return;
  }
  if (t.id === 'new') {
    const c = { id: 'n' + (++n), name: `New conversation ${n}`, quietMin: 0, archived: false };
    convs = [convs[0], c, ...convs.slice(1)];
    sel = c.id; filter = filter === 'archived' ? 'active' : filter;
    render('＋ New creates the conversation and opens it on the right. It used to be a ＋ in the toolbar.');
    return;
  }
  const row = t.closest('[data-row]');
  if (row) { sel = row.dataset.row; render(); }
});
render();
