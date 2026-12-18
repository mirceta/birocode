// The same decision table as kanbanDrop.js, replayed locally (no API calls).
const MIME = 'application/x-birocode-agent';
let current = null;
const keyOf = (a) => `${a.sourceId || ''}|${a.repoId}`;
function plan(agent, card, column, label) {
  if (card) {
    const ref = '#' + card.dataset.id;
    if (card.dataset.owner) return { kind: 'refuse', msg: `${ref} is owned by ${card.dataset.owner} (external) — not ours to assign; nothing changed` };
    if (card.dataset.manual) return { kind: 'refuse', msg: `${ref} is manual — you drive it by hand, the board does not add legs to it; nothing changed` };
    const legs = JSON.parse(card.dataset.legs || '[]');
    if (agent && legs.includes(keyOf(agent))) return { kind: 'noop', msg: `${agent.handle} is already a leg of ${ref} — nothing changed` };
    return { kind: 'add-leg', msg: `Add ${agent ? agent.handle : 'this agent'} as a leg of ${ref}` };
  }
  return { kind: 'create-card', msg: `Create a DEFAULT card in ${label} with ${agent ? agent.handle : 'this agent'} as its leg` };
}
const banner = document.getElementById('banner');
const say = (cls, text) => { banner.className = 'banner ' + cls; banner.textContent = text; };
const clearOver = () => document.querySelectorAll('.over, .refuse, .ghost').forEach((el) => (el.classList.contains('ghost') ? el.remove() : el.classList.remove('over', 'refuse')));

document.querySelectorAll('.chip').forEach((chip) => {
  chip.addEventListener('dragstart', (e) => {
    current = JSON.parse(chip.dataset.agent);
    e.dataTransfer.setData(MIME, JSON.stringify(current));
    e.dataTransfer.effectAllowed = 'copy';
    chip.classList.add('dragging');
    say('hover', `Picked up ${current.handle} — hover a card or a column`);
  });
  chip.addEventListener('dragend', () => { current = null; chip.classList.remove('dragging'); clearOver(); });
});

document.querySelectorAll('.col').forEach((col) => {
  const label = col.dataset.label;
  col.addEventListener('dragover', (e) => {
    if (!Array.from(e.dataTransfer.types).includes(MIME)) return;
    e.preventDefault();
    const card = e.target.closest('.card');
    clearOver();
    const p = plan(current, card, col.dataset.column, label);
    if (card) card.classList.add(p.kind === 'refuse' ? 'refuse' : 'over');
    else { col.classList.add('over'); const g = document.createElement('div'); g.className = 'ghost'; g.textContent = '＋ DEFAULT · ' + p.msg; col.appendChild(g); }
    say(p.kind === 'refuse' ? 'bad' : 'hover', (p.kind === 'refuse' ? '⛔ ' : '🎯 ') + p.msg);
  });
  col.addEventListener('dragleave', (e) => { if (!col.contains(e.relatedTarget)) clearOver(); });
  col.addEventListener('drop', (e) => {
    if (!Array.from(e.dataTransfer.types).includes(MIME)) return;
    e.preventDefault();
    const agent = JSON.parse(e.dataTransfer.getData(MIME));
    const card = e.target.closest('.card');
    clearOver();
    const p = plan(agent, card, col.dataset.column, label);
    if (p.kind === 'refuse') { say('bad', '⛔ ' + p.msg); card.classList.add('flash-bad'); setTimeout(() => card.classList.remove('flash-bad'), 1600); return; }
    if (p.kind === 'noop') { say('', '• ' + p.msg); return; }
    if (p.kind === 'add-leg') {
      const legs = JSON.parse(card.dataset.legs || '[]'); legs.push(keyOf(agent)); card.dataset.legs = JSON.stringify(legs);
      card.querySelector('small').textContent += ` · leg ${agent.handle}`;
      card.classList.add('flash'); setTimeout(() => card.classList.remove('flash'), 1600);
      say('ok', `✓ Added ${agent.handle} as a leg of #${card.dataset.id} — no ping was sent (POST …/assign mode add)`);
      return;
    }
    const id = Math.random().toString(16).slice(2, 10);
    const n = document.createElement('article'); n.className = 'card flash'; n.dataset.id = id; n.dataset.legs = JSON.stringify([keyOf(agent)]);
    n.innerHTML = `DEFAULT <small>#${id} · ${label} · leg ${agent.handle}</small>`;
    col.querySelector('.empty')?.remove(); col.appendChild(n); setTimeout(() => n.classList.remove('flash'), 1600);
    say('ok', `✓ Created #${id} “DEFAULT” in ${label} with ${agent.handle} as its leg — no ping was sent (POST nodes → PATCH status → assign add)`);
  });
});

// Step player
const steps = document.querySelectorAll('#steps li'); let timer = null, i = -1;
const show = (k) => steps.forEach((li, j) => li.classList.toggle('on', j === k));
document.getElementById('play').onclick = () => { clearInterval(timer); i = -1; timer = setInterval(() => { i++; if (i >= steps.length) { clearInterval(timer); return; } show(i); }, 1400); };
document.getElementById('reset').onclick = () => { clearInterval(timer); show(-1); };
