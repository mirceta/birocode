// Repo-specific tools (openspec repo-agent-tools): how a tool declared in repo-tools.json reaches
// exactly one repo agent, and how the Operator's marks / approval setting gate it. Relative URLs only.
const $ = (s, r = document) => r.querySelector(s); const $$ = (s, r = document) => [...r.querySelectorAll(s)];
// ---- tabs ----
$$('.tabs button').forEach((b) => b.addEventListener('click', () => {
  $$('.tabs button').forEach((x) => x.classList.toggle('on', x === b));
  $$('.view').forEach((v) => v.classList.toggle('on', v.id === b.dataset.view));
}));
// ---- flow animation: lights the five steps in order ----
let step = 0, timer = null;
const steps = $$('.step');
function light(i) { steps.forEach((s, k) => s.classList.toggle('lit', k === i)); $('#flowtext').textContent = steps[i]?.dataset.say || ''; }
function play() { clearInterval(timer); step = 0; light(0); timer = setInterval(() => { step = (step + 1) % steps.length; light(step); if (step === 0) clearInterval(timer); }, 1700); }
$('#play').addEventListener('click', play); play();
// ---- the gate simulator: states × setting → callable? ----
const tools = [
  { name: 'openspec_changes', kind: 'command', fp: 'a1', acked: null, problem: null },
  { name: 'ping_console', kind: 'http', fp: 'b7', acked: 'b7', problem: null },
  { name: 'db', kind: 'mcp', fp: 'c3', acked: 'c2', problem: null },
  { name: 'my_effort', kind: 'command', fp: 'd9', acked: null, problem: 'shadows a common harness tool' },
];
const state = (t) => t.problem ? 'invalid' : t.acked === null ? 'new' : t.acked === t.fp ? 'acknowledged' : 'changed';
function render() {
  const require = $('#require').checked;
  const list = $('#tools'); list.innerHTML = '';
  let exposed = 0;
  for (const t of tools) {
    const st = state(t);
    const callable = !t.problem && (!require || st === 'acknowledged');
    if (callable && t.kind !== 'mcp') exposed++;
    const badge = st === 'invalid' ? '<span class="badge bad">INVALID</span>' : (require && st !== 'acknowledged') ? '<span class="badge wait">AWAITING APPROVAL</span>' : st === 'new' ? '<span class="badge new">NEW</span>' : st === 'changed' ? '<span class="badge chg">CHANGED</span>' : '';
    const why = t.problem ? `problem: ${t.problem} — never exposed` : callable ? (t.kind === 'mcp' ? 'declared as MCP server <code>repo:' + t.name + '</code> in the turn config' : 'on this agent\'s <code>tools/list</code>') : 'not on the list; a call answers <code>awaiting-approval</code>';
    const ack = (!t.problem && st !== 'acknowledged') ? `<button data-ack="${t.name}">${require ? 'Approve' : 'Seen'}</button>` : '';
    list.insertAdjacentHTML('beforeend', `<div class="tool${callable ? '' : ' off'}"><code>${t.name}</code> <small>${t.kind}</small> ${badge} ${ack}<div class="why">${why}</div></div>`);
  }
  $('#exposed').textContent = exposed;
  $$('[data-ack]').forEach((b) => b.addEventListener('click', () => { const t = tools.find((x) => x.name === b.dataset.ack); t.acked = t.fp; render(); }));
}
$('#require').addEventListener('change', render);
$('#edit').addEventListener('click', () => { const t = tools[1]; t.fp = t.fp === 'b7' ? 'b8' : 'b7'; render(); });
$('#reset').addEventListener('click', () => { tools[0].acked = null; tools[1].acked = 'b7'; tools[1].fp = 'b7'; tools[2].acked = 'c2'; render(); });
render();
