// Honest delivery (PR #196) — the before/after walk-through and the outcome simulator.
const $ = (id) => document.getElementById(id);
document.querySelectorAll('#nav button').forEach((b) => b.addEventListener('click', () => {
  document.querySelectorAll('#nav button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
  document.querySelectorAll('main section').forEach((s) => s.classList.toggle('on', s.id === b.dataset.s));
}));

// ---- walk-through ------------------------------------------------------------------------------
const STEPS = {
  before: [
    { lit: ['arch'], arch: 'send_task → web-flow-autodev#2: "upload the 3 files"' },
    { lit: ['harness'], harness: 'Looks up the old note first → 5acfe5fd', pick: 'old' },
    { lit: ['harness', 'arch'], harness: 'Starts Claude… and IMMEDIATELY answers', arch: '← "sent — you will be woken when its turn ends" <span class="lie">not true</span>' },
    { lit: [], bad: ['claude'], claude: 'claude --resume 5acfe5fd → "the source conversation is missing". Refuses. No turn.' },
    { lit: [], bad: ['dock'], dock: 'Nothing. The message never appears.' },
    { lit: [], bad: ['arch'], arch: 'read_transcript → "ok, 0 messages" (it read the missing file). Tells you: "it went through".',
      verdict: ['bad', 'The arch believed it sent. Nothing arrived. Every look at the agent said "0 messages".'] },
  ],
  after: [
    { lit: ['arch'], arch: 'send_task → web-flow-autodev#2: "upload the 3 files"' },
    { lit: ['harness'], harness: 'Picks the conversation YOUR DOCK shows → 81439bee. The old note names a deleted one → corrected to 81439bee.', pick: 'dock' },
    { lit: ['harness'], good: ['claude'], harness: 'Starts Claude on 81439bee and WAITS…', claude: 'claude --resume 81439bee → the message is written into the conversation' },
    { lit: ['harness'], good: ['dock'], harness: 'Finds the message in 81439bee at position #812 = proof', dock: 'The arch\'s message is there, the agent is working on it' },
    { good: ['arch', 'dock', 'claude'], arch: '← "sent: in its conversation 81439bee (message #812); you will be woken when the turn ends" ✓',
      verdict: ['good', 'Sent means arrived, with proof. If it can\'t arrive, the arch is told so and why. Your Subagents list shows it.'] },
  ],
};
let mode = 'before'; let step = 0; let timer = null;
function render() {
  const list = STEPS[mode];
  for (const k of ['arch', 'harness', 'claude', 'dock']) { $(`n-${k}`).className = 'node'; $(`s-${k}`).innerHTML = ''; }
  $('c-old').className = mode === 'before' ? '' : 'dead';
  $('c-dock').className = 'live';
  if (mode === 'before') $('c-old').className = step >= 3 ? 'dead' : '';
  for (let i = 0; i <= step; i++) {
    const s = list[i];
    for (const k of ['arch', 'harness', 'claude', 'dock']) if (s[k]) $(`s-${k}`).innerHTML = s[k];
    if (s.pick === 'old') $('c-old').classList.add('pick');
    if (s.pick === 'dock') $('c-dock').classList.add('pick');
  }
  const cur = list[step];
  for (const k of cur.lit || []) $(`n-${k}`).classList.add('lit');
  for (const k of cur.good || []) $(`n-${k}`).classList.add('good');
  for (const k of cur.bad || []) $(`n-${k}`).classList.add('bad');
  const v = list.slice(0, step + 1).map((s) => s.verdict).filter(Boolean).pop();
  $('verdict').className = `verdict${v ? ` show ${v[0]}` : ''}`;
  $('verdict').textContent = v ? v[1] : '';
  $('stepno').textContent = `step ${step + 1} of ${list.length}`;
  $('prev').disabled = step === 0; $('next').disabled = step === list.length - 1;
  $('m-before').classList.toggle('on', mode === 'before'); $('m-after').classList.toggle('on', mode === 'after');
}
const stop = () => { clearInterval(timer); timer = null; $('play').textContent = '▶ Play'; };
$('m-before').onclick = () => { stop(); mode = 'before'; step = 0; render(); };
$('m-after').onclick = () => { stop(); mode = 'after'; step = 0; render(); };
$('prev').onclick = () => { stop(); step = Math.max(0, step - 1); render(); };
$('next').onclick = () => { stop(); step = Math.min(STEPS[mode].length - 1, step + 1); render(); };
$('play').onclick = () => {
  if (timer) return stop();
  step = 0; render(); $('play').textContent = '⏸ Pause';
  timer = setInterval(() => { if (step >= STEPS[mode].length - 1) return stop(); step += 1; render(); }, 1700);
};
render();

// ---- outcome simulator ---------------------------------------------------------------------------
const SITS = [
  { key: 'stale', label: 'Old note dead, dock live (this bug)', status: 'sent', ok: true,
    detail: 'Delivered into the dock\'s conversation 81439bee, message #812. The old note is corrected. The arch is woken when the turn ends.',
    line: 'in conversation 81439bee · message #812', before: '"sent", but nothing arrived' },
  { key: 'none', label: 'No usable conversation at all', status: 'no-session', ok: false,
    detail: 'Nothing started. It lists the conversations it checked (all deleted or not this agent\'s). Open the agent\'s dock and start one.',
    line: 'none of its recorded conversations can be resumed: 5acfe5fd, 00000000', before: '"sent", but nothing arrived' },
  { key: 'login', label: 'Claude can\'t start (login expired)', status: 'undelivered', ok: false,
    detail: 'The turn died before the message landed. The arch gets Claude\'s error and no wake-up promise.',
    line: 'Invalid API key - Please run /login (session 81439bee)', before: '"sent", but nothing arrived' },
  { key: 'hang', label: 'Claude hangs', status: 'unconfirmed', ok: false, warn: true,
    detail: 'The turn started but the message wasn\'t seen in the conversation within 30 s. The arch is told not to count it as delivered.',
    line: 'not seen in session 81439bee within 30 s', before: '"sent"' },
  { key: 'busy', label: 'The agent is busy', status: 'busy', ok: false, warn: true,
    detail: 'Unchanged: nothing queued. The arch is woken when the agent\'s current turn ends and decides then.',
    line: 'busy; nothing was queued', before: '"busy" (same as now)' },
];
const history = [];
function renderSim(s) {
  document.querySelectorAll('#sit .btn').forEach((b) => b.classList.toggle('on', b.dataset.k === s.key));
  $('sim-status').innerHTML = `<span class="pill ${s.ok ? 'ok' : s.warn ? 'warn' : 'bad'}">${s.ok ? '✓ ' : '✗ '}${s.status}</span>`;
  $('sim-detail').textContent = s.detail;
  $('sim-before').innerHTML = `<span class="pill ${s.key === 'busy' ? 'warn' : 'bad'}">${s.before}</span>`;
  history.unshift(s); if (history.length > 6) history.pop();
  const landed = history.filter((h) => h.ok).length;
  $('sim-list').innerHTML = `<div class="sub" style="margin-bottom:4px"><b>Sends</b> ${landed} of ${history.length} landed</div>`
    + history.map((h, i) => `<div class="row"><span class="m">13:${String(24 - i).padStart(2, '0')}</span><span>→ web-flow-autodev#2</span><span class="${h.ok ? 'ok' : 'bad'}">${h.ok ? '✓ sent' : '✗ ' + h.status}</span><span class="m">${h.line}</span></div>`).join('');
}
for (const s of SITS) {
  const b = document.createElement('button');
  b.className = 'btn'; b.dataset.k = s.key; b.textContent = s.label;
  b.onclick = () => renderSim(s);
  $('sit').appendChild(b);
}
renderSim(SITS[0]);
