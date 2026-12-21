// Data: a repo agent's ratings from reading the harness code on 2026-12-20. Nothing measured.
const DIMS = [
  { k: 'Agents untouched', g: 'fit', w: 2, d: 'Repo agents and the way tasks are written stay exactly as they are. One or two stars breaks the Operator\'s rule.' },
  { k: 'Reuses what exists', g: 'fit', w: 2, d: 'How much is already in the harness: loop end states, arch wake-ups, the card\'s "needs a human" flag, Memory, Recurring, Management tabs.' },
  { k: 'Little new code', g: 'fit', w: 2, d: 'How little harness code must be written or changed.' },
  { k: 'Small steps in the dashboard', g: 'fit', w: 2, d: 'It can arrive one small piece at a time, and you use it where you already work.' },
  { k: 'Solves the problem', g: 'rest', w: 2, d: 'The main task keeps moving through a question, an error and a finished task.' },
  { k: 'Works without you', g: 'rest', w: 1, d: 'What it achieves when you never touch the phone.' },
  { k: 'Easy for you', g: 'rest', w: 1, d: 'How little it asks of you.' },
  { k: 'Few parts that can break', g: 'rest', w: 1, d: 'Channels, machines and new processes it depends on.' },
  { k: 'Safe', g: 'rest', w: 1, d: 'How unlikely a wrong guess or an action that cannot be undone.' },
  { k: 'Cheap to run', g: 'rest', w: 1, d: 'Tokens and machines per day.' },
];
const IDEAS = [
  { n: 1, name: 'The Babysitter', s: [5,4,3,5,3,2,4,2,4,3], what: 'The Operator\'s idea. A new arch agent kind with a Management tab. It watches chosen conversations and escalates by email or WhatsApp. Leaves agents alone, but needs a sender that does not exist today.' },
  { n: 2, name: 'Pre-Flight Decision Bank', out: 1, s: [2,2,3,2,4,4,2,3,3,4], what: 'Before you leave, each agent lists the questions it might stop on and your answers go into the brief. Out of scope: it changes how tasks are written.' },
  { n: 3, name: 'The Work Ladder', out: 1, s: [3,4,3,3,3,4,3,3,4,3], what: 'Every agent leaves with an ordered list of work and gets the next item when it stops. The queue loop already does part of this. Out of scope: every task must be written as a ladder.' },
  { n: 4, name: 'Restart Ladder Runtime', out: 1, s: [1,1,1,1,4,5,2,1,3,4], what: 'Every run executes under a new supervisor process with checkpoints. Out of scope: it changes how repo agents run.' },
  { n: 5, name: 'Standing Orders Ledger', s: [4,4,3,4,4,5,4,2,2,4], what: 'Most questions get answered from your past answers or a written mandate. The Memory store already holds such rules. A natural next rule for idea 13.' },
  { n: 6, name: 'Assume And Branch', out: 1, s: [1,2,2,2,4,5,4,3,2,3], what: 'A blocking question becomes an assumption on its own git branch. Out of scope: agents must behave differently.' },
  { n: 7, name: 'One-Thumb Stop Cards', s: [5,2,2,3,5,2,5,2,3,4], what: 'Every stop becomes a multiple-choice card on your phone. Solves the problem best, but needs the most new parts: a message route, a voice call, a router.' },
  { n: 8, name: 'Stall-Proof Work Orders', out: 1, s: [1,2,4,2,4,4,2,4,3,4], what: 'Every task is rewritten into a work order with defaults and a backlog. Led the old table. Out of scope: it is a new way of writing tasks.' },
  { n: 9, name: 'Idle Ledger and Runway', s: [5,4,3,4,2,4,3,3,4,3], what: 'Log every agent-hour as working or idle, and let an idle agent pull the next Kanban card. Keeps agents busy, but not on the main task.' },
  { n: 10, name: 'Peer Relay Board', out: 1, s: [1,3,2,2,3,5,4,1,2,2], what: 'Every agent ends its turn with a handoff note and idle agents pick up stalled cards. Out of scope: every agent must change how it ends a turn.' },
  { n: 11, name: 'Two Boats', s: [4,3,3,2,3,4,4,2,2,1], what: 'Run every important task twice on two machines. Agents stay as they are, but the token cost doubles.' },
  { n: 12, name: 'Stopped List', mine: 1, s: [5,5,4,5,2,1,3,5,5,5], what: 'New idea. A Management tab that lists every stopped conversation: why, how long asleep, and a box to answer. Reads only events the harness already records.' },
  { n: 13, name: 'Arch Wake Rules', mine: 1, s: [5,5,5,4,3,4,4,4,3,3], what: 'New idea. No new agent. A pinned rule in the Memory tab tells the arch what to do each time a stop wakes it.' },
  { n: 14, name: 'Phone Ping', mine: 1, s: [5,3,3,4,3,1,5,3,4,5], what: 'New idea. One small sender that messages your phone when a watched conversation stops, with a link to answer.' },
  { n: 15, name: 'Boot Reconciler', r2: 1, s: [5,5,4,4,2,5,5,4,3,5], what: 'Round 2. A deploy kills the harness hard, so a cut turn leaves its loop marked "running" forever and nothing reports it. At startup the harness finds those turns (a start with no finish in the activity log), publishes "turn cut", and sends the loop\'s prompt again. First step: publish only. Weakness: a re-sent prompt may repeat half-done work.' },
  { n: 16, name: 'Silence Clock', r2: 1, s: [5,4,3,4,2,4,4,3,4,5], what: 'Round 2 (two subagents proposed it). A minute sweep that turns "nothing is happening" into an event: a running turn with no output for N minutes, a gap that means the PC slept, a usage limit. It also keeps Windows awake while an agent runs, and arms the loop again when the usage limit resets. Weakness: a long quiet build looks like a hang.' },
  { n: 17, name: 'Peer Night Watch', r2: 1, s: [5,4,3,3,1,1,3,2,5,4], what: 'Round 2. Each harness watches a fleet peer and speaks up when the peer goes dark. The status board already marks a peer dark after 5 minutes but only shows it on a tab. Covers a dead PC. Weakness: needs a second machine awake, and a sound reaches nobody in an empty room.' },
  { n: 18, name: 'GitHub Stop Thread', r2: 1, s: [5,4,3,3,4,1,4,3,2,5], what: 'Round 2. No new sender needed: every stop becomes a GitHub issue that mentions you, so the GitHub phone app buzzes. Your reply there goes back to the agent as its next prompt. The box is logged in to GitHub as a separate agents account, so a mention should notify you (not tested). Weakness: agent questions land on GitHub, and a comment typed on a phone becomes a prompt nobody reviewed.' },
  { n: 19, name: 'Outside Heartbeat Watch', r2: 1, s: [5,3,4,2,2,1,4,2,4,5], what: 'Round 2. The harness writes a heartbeat to GitHub every few minutes. A scheduled check on GitHub\'s side mentions you when the heartbeat goes stale. The only idea that still works when the harness or the PC is dead. Weakness: GitHub\'s scheduler is often 5 to 30 minutes late.' },
  { n: 20, name: 'Watch Card', r2: 1, s: [5,5,3,5,3,5,4,4,3,3], what: 'Round 2. A new kind of card in the Recurring tab. It fires when an agent\'s loop has stopped, not when the clock says so, and sends your own fixed nudge, for example "continue where you stopped". Never nudges a real question. Reuses the Recurring engine, its run log and its auto-pause. Weakness: a nudge after a turn limit can burn tokens on an agent that is truly stuck.' },
  { n: 21, name: 'Policeman Knocks', r2: 1, s: [5,5,4,4,3,4,4,3,4,3], what: 'Round 2. The Policeman already reads each agent\'s last words and sorts them: asked a question, blocked, errored, says done, idle. Today that only lands on a card after a fixed 2 hours. Make each reading wake the arch, knock again every 30 minutes, and read agents that have no card. Weakness: a real question still waits for you.' },
  { n: 22, name: 'Runs-Dry Forecast', r2: 1, s: [5,4,3,5,3,2,3,4,5,5], what: 'Round 2. A "Leaving now" panel. Per agent it says at what time it will stop and why: "limit 10, 7 used, about 25 minutes a turn, dry at 23:40". It flags sure deaths: no loop armed, loop in suggest mode, one item left in the queue. You fix it with the controls you already have. Weakness: only helps if you click it, and it cannot foresee a question.' },
  { n: 23, name: 'Stop Cause Ledger', r2: 1, s: [5,4,4,4,1,3,3,5,5,5], what: 'Round 2. Today the reason a loop stopped is overwritten when the loop is armed again, and the event history is lost on restart. Keep every stop in a file, and show real hours asleep by cause. Reduces nothing on day one, but it is the only way to measure whether anything else worked.' },
];
IDEAS.forEach(i => {
  i.fit = 0; i.rest = 0;
  i.s.forEach((v, x) => { i[DIMS[x].g] += v * DIMS[x].w; });
  i.total = i.fit + i.rest;
});

const $ = s => document.querySelector(s);
const el = (t, c, h) => { const e = document.createElement(t); if (c) e.className = c; if (h != null) e.innerHTML = h; return e; };

// tabs
document.querySelectorAll('#tabs button').forEach(b => b.onclick = () => {
  document.querySelectorAll('#tabs button').forEach(x => x.classList.toggle('on', x === b));
  document.querySelectorAll('.tab').forEach(x => x.classList.toggle('on', x.id === b.dataset.tab));
});

// example day: 12 hours, 10:00-22:00
const DAYS = [
  { lab: 'Today', segs: [['work', 4], ['sleep', 8]], h: '4 h of 12' },
  { lab: '+ Step 1 · wake rules', segs: [['work', 4], ['maybe', 7], ['sleep', 1]], h: 'up to 11 h' },
  { lab: '+ Step 2 · stopped list', segs: [['work', 4], ['maybe', 7], ['sleep', 1]], h: 'same; you see why' },
  { lab: '+ Step 3 · phone ping', segs: [['work', 4], ['sleep', 0.5], ['work', 7.5]], h: 'about 11.5 h' },
];
const days = $('#days');
days.append(el('div', 'axis', '<span></span><span class="t"><span>10:00</span><span>14:00 stop</span><span>18:00</span><span>22:00</span></span><span></span>'));
DAYS.forEach(d => {
  const row = el('div', 'day');
  row.append(el('div', 'lab', d.lab));
  const t = el('div', 'track');
  d.segs.forEach(([c, h]) => { const s = el('div', c); s.style.width = (h / 12 * 100) + '%'; s.title = h + ' h'; t.append(s); });
  row.append(t, el('div', 'h', d.h));
  days.append(row);
});

// compare
let open = null;
const dots = v => '<span class="dots">' + '●'.repeat(v) + '<i>' + '●'.repeat(5 - v) + '</i></span>';
function render() {
  const key = $('#sort').value, hide = $('#hideOut').checked;
  const list = IDEAS.filter(i => !(hide && i.out)).sort((a, b) => b[key] - a[key] || b.total - a.total);
  const bars = $('#bars'); bars.innerHTML = '';
  list.forEach(i => {
    const b = el('div', 'bar' + (i.out ? ' out' : '') + (i.mine ? ' mine' : '') + (i.r2 ? ' r2' : ''));
    b.title = i.what;
    b.append(el('div', 'nm', i.n + ' · ' + i.name + (i.out ? '<span class="oos">out of scope</span>' : '')));
    const t = el('div', 'trk');
    const f = el('div', 'f'); f.style.width = (i.fit / 75 * 100) + '%'; f.title = 'fit ' + i.fit + '/40';
    const r = el('div', 'r'); r.style.width = (i.rest / 75 * 100) + '%'; r.title = 'rest ' + i.rest + '/35';
    t.append(f, r);
    b.append(t, el('div', 'tot', key === 'total' ? i.total : i[key]));
    bars.append(b);
  });
  const tb = $('#stars'); tb.innerHTML = '';
  const head = el('tr');
  head.append(el('th', '', '#'), el('th', '', 'Idea'));
  DIMS.forEach(d => head.append(el('th', 'g-' + d.g, d.k + '<small>' + (d.g === 'fit' ? 'fit ' : '') + '×' + d.w + '</small>')));
  head.append(el('th', 'g-fit', 'Fit<small>/40</small>'), el('th', 'g-rest', 'Rest<small>/35</small>'), el('th', '', 'Score<small>/75</small>'));
  tb.append(head);
  list.forEach((i, x) => {
    const tr = el('tr', 'row' + (i.out ? ' out' : '') + (x === 0 ? ' top' : ''));
    tr.append(el('td', '', x + 1), el('td', 'idea' + (i.mine ? ' mine' : '') + (i.r2 ? ' r2' : ''), i.n + ' · ' + i.name + (i.out ? '<span class="oos">out of scope</span>' : '')));
    i.s.forEach(v => { const td = el('td', '', dots(v)); td.title = v + ' of 5'; tr.append(td); });
    tr.append(el('td', '', i.fit), el('td', '', i.rest), el('td', '', '<b>' + i.total + '</b>'));
    tr.onclick = () => { open = open === i.n ? null : i.n; render(); };
    tb.append(tr);
    if (open === i.n) { const dr = el('tr', 'detail'); const td = el('td', '', i.what); td.colSpan = DIMS.length + 5; dr.append(td); tb.append(dr); }
  });
}
$('#sort').onchange = render; $('#hideOut').onchange = render; render();
const dims = $('#dims');
DIMS.forEach(d => dims.append(el('div', '', '<b>' + (d.g === 'fit' ? 'Fit: ' : '') + d.k + ' (×' + d.w + ')</b><br>' + d.d)));

// today
const pill = (c, t) => '<span class="pill ' + c + '">' + t + '</span>';
const STOPS = [
  ['The agent asks for a human', 'Reply contains <code>NEEDS_HUMAN:</code>', 'escalate', '<code>loop.escalated</code>', pill('yes', 'arch is woken'), pill('no', 'nothing leaves the harness')],
  ['An error in the loop', 'The run errored', 'error', '<code>loop.error</code>', pill('yes', 'arch is woken'), pill('no', 'no retry')],
  ['Turn limit reached', 'The loop hit its cap', 'capped', '<code>loop.capped</code>', pill('yes', 'arch is woken'), pill('no', 'not armed again')],
  ['The goal is done', '<code>LOOP_DONE</code>, then <code>GOAL_VERIFIED</code>', 'done', '<code>loop.done</code>', pill('yes', 'arch is woken'), pill('no', 'no next work')],
  ['You pressed stop', 'Operator stopped the run', 'stopped', '<code>loop.stopped</code>', pill('yes', 'arch is woken'), pill('part', 'by design')],
  ['A plain long turn finishes', 'No loop armed', '—', '<code>turn.ended</code> (done or error)', pill('part', 'arch is woken; not checked for turns it did not send'), pill('no', 'no next work')],
  ['A restart cuts a running turn', '—', '—', '—', pill('no', 'no code found'), pill('no', 'not resumed')],
];
const st = $('#stops');
st.append(el('tr', '', '<th>Why it stops</th><th>How the harness sees it</th><th>Recorded state</th><th>Event</th><th>Who hears of it</th><th>What happens next</th>'));
STOPS.forEach(r => st.append(el('tr', '', r.map(c => '<td>' + c + '</td>').join(''))));

const PIECES = [
  ['Loop end states', pill('yes', 'exists'), '<code>Services/Autopilot/ILoop.cs</code>, <code>AutopilotService.cs</code>', 'The Babysitter reads these. No agent has to change.'],
  ['Events for every stop', pill('yes', 'exists'), '<code>LoopConfigStore.cs</code>, <code>Services/Chat/CliRunnerService.cs</code>', 'Feed for a Stopped List tab.'],
  ['Arch woken on a stop', pill('yes', 'exists'), '<code>Services/Arch/ArchLoopTools.cs</code>', 'The hook for wake rules.'],
  ['Card flag "needs a human"', pill('yes', 'exists'), '<code>Services/TaskGraph/TaskGraphService.cs</code>', 'Already shown on Kanban cards.'],
  ['The Policeman', pill('yes', 'exists'), '<code>Services/Policeman/PolicemanSweep.cs</code>', 'A sweep on a minute timer plus a panel in Kanban. The pattern to copy. It is not an agent kind: the word "specialization" is nowhere in code or specs.'],
  ['Management tabs', pill('yes', 'exists'), '<code>client/src/manage/ManageApp.jsx</code>', 'A new tab is one entry in the tab list plus a component.'],
  ['Memory', pill('yes', 'exists'), '<code>Services/Memory/MemoryStore.cs</code>', 'Loaded into every arch turn. Where wake rules and standing answers live.'],
  ['Recurring tasks', pill('yes', 'exists'), '<code>Services/Recurring/</code>', 'Interval or daily. Could run a periodic check.'],
  ['Phone remote', pill('part', 'local only'), '<code>Services/Remote/</code>', 'A paired phone can read and write to agents. It does not notify.'],
  ['Sound on the host PC', pill('part', 'local only'), '<code>Services/Events/HostEventSound.cs</code>', 'Useless when you are fishing.'],
  ['Email, WhatsApp, push', pill('no', 'not found'), 'searched <code>ClaudeWeb.App</code> and <code>client/src</code>', 'The one part that must be built new.'],
];
const pc = $('#pieces');
pc.append(el('tr', '', '<th>Piece</th><th>Today</th><th>Where</th><th>Use for the Babysitter</th>'));
PIECES.forEach(r => pc.append(el('tr', '', r.map(c => '<td>' + c + '</td>').join(''))));
