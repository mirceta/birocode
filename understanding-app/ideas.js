// The top 10 ideas, written out. All demo data is invented for illustration; nothing here talks to the harness.
(function () {
  const $ = (s, r) => (r || document).querySelector(s);
  const el = (t, c, h) => { const e = document.createElement(t); if (c) e.className = c; if (h != null) e.innerHTML = h; return e; };
  const KINDS = [['q', 'Asks a question'], ['e', 'Loop error'], ['c', 'Turn limit'], ['d', 'Task finished'], ['r', 'Cut by a deploy'], ['h', 'Hangs silently']];
  const COV = { go: ['c-go', 'keeps moving'], tell: ['c-tell', 'you are told'], rec: ['c-rec', 'recorded'], no: ['c-no', '—'] };
  const now = () => new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  const logTo = (box) => (cls, t) => { box.innerHTML += '<span class="m">' + now() + '</span> <span class="' + cls + '">' + t + '</span>\n'; box.scrollTop = 1e6; };

  const TOP = [
    { n: 13, name: 'Arch Wake Rules', score: 62,
      line: 'No new agent. One pinned rule in the Memory tab tells the arch what to do each time a stop wakes it.',
      cov: { q: 'tell', e: 'go', c: 'go', d: 'go', r: 'no', h: 'no' },
      today: [['Agent stops', ''], ['Event published', ''], ['Arch is woken', ''], ['Arch reports in its own chat', 'bad'], ['Nobody reads it for 8 h', 'bad']],
      after: [['Agent stops', ''], ['Event published', ''], ['Arch is woken', ''], ['Arch reads the pinned rule', 'new'], ['Sends "continue", arms the loop again, or sends the next card', 'ok']],
      todo: [
        ['1', 'Check that a stop wakes the arch for conversations it did not start itself', '<code>Services/Arch/ArchAgentService.cs</code> (wake composer)', 'read only'],
        ['2', 'Write one pinned principle in the Memory tab: errors and turn limits only', 'Management → Memory', 'no code'],
        ['3', 'Watch one night. Read what the arch did on each wake', 'Management → Arch, Events', 'no code'],
        ['4', 'Add the rules for "finished" and "question" once the first two behave', 'Management → Memory', 'no code'],
        ['5', 'Only if step 1 fails: widen the wake to every watched conversation', '<code>ArchAgentService.cs</code>', 'small'],
      ],
      weak: 'The arch guesses. A wrong "continue" on an agent that is truly stuck burns tokens until the turn limit. It sees nothing when a deploy cuts a turn or an agent hangs.',
      demo: demoWakeRules },
    { n: 15, name: 'Boot Reconciler', score: 62,
      line: 'At startup the harness finds every turn the last deploy cut, says so, and sends the prompt again.',
      cov: { q: 'no', e: 'no', c: 'no', d: 'no', r: 'go', h: 'no' },
      today: [['Deploy kills the harness', 'bad'], ['Running turn dies, no event', 'bad'], ['Harness restarts', ''], ['Loop still says "running"', 'bad'], ['It waits forever', 'bad']],
      after: [['Deploy kills the harness', ''], ['Harness restarts', ''], ['Start with no finish found in the activity log', 'new'], ['"turn cut" event published', 'new'], ['Loop sends its prompt again', 'ok']],
      todo: [
        ['1', 'At startup, list starts with no finish', '<code>Services/Analytics/ActivityLog.cs</code>', 'small'],
        ['2', 'Cross-check loops marked running with no live run', '<code>Services/Autopilot/LoopConfigStore.cs</code>', 'small'],
        ['3', 'Publish a "turn cut" event and add it to the arch wake list', '<code>Services/Events/HarnessEventFeed.cs</code>, <code>ArchLoopTools.cs</code>', 'small'],
        ['4', 'First release stops here: report only', '', ''],
        ['5', 'Later: clear the loop\'s "last sent" stamp so it re-sends', '<code>AutopilotService.cs</code>', 'small, risky'],
      ],
      weak: 'A re-sent prompt may repeat half-done work. It only covers one stop reason, but that reason is invisible to every other idea.',
      demo: demoBoot },
    { n: 12, name: 'Stopped List', score: 61,
      line: 'A Management tab with one row per stopped conversation: who, why, how long asleep, and a box to answer.',
      cov: { q: 'tell', e: 'tell', c: 'tell', d: 'tell', r: 'no', h: 'no' },
      today: [['You come back', ''], ['Open each agent dock one by one', 'bad'], ['Scroll to find why it stopped', 'bad'], ['Type an answer', '']],
      after: [['You open one tab (also on the phone)', 'new'], ['Every stop, worst first', 'new'], ['Answer in the row', 'ok'], ['Agent runs again', 'ok']],
      todo: [
        ['1', 'Keep stops in a file (the event history is lost on restart)', 'new, next to <code>Services/Autopilot/AutopilotAuditLog.cs</code>', 'small'],
        ['2', 'One read endpoint: stopped conversations with reason and time', 'new controller', 'small'],
        ['3', 'New tab "Stopped" in the tab list', '<code>client/src/manage/ManageApp.jsx</code>', 'small'],
        ['4', 'Answer box posts to the agent\'s existing chat route', 'existing <code>POST /api/chat</code>', 'small'],
        ['5', 'Rebuild the Management bundle', '<code>npm --prefix client run build:manage</code>', ''],
      ],
      weak: 'It moves nothing by itself. It only helps when you look, so on its own it does not shorten the 8 hours while you are fishing.',
      demo: demoStoppedList },
    { n: 20, name: 'Watch Card', score: 61,
      line: 'A new kind of Recurring card. It fires when an agent\'s loop has stopped, and sends your own fixed nudge.',
      cov: { q: 'no', e: 'go', c: 'go', d: 'no', r: 'go', h: 'no' },
      today: [['Recurring engine ticks every minute', ''], ['Fires only on the clock', 'bad'], ['A stopped agent is not its business', 'bad']],
      after: [['Recurring engine ticks', ''], ['Watch card asks: has this loop stopped?', 'new'], ['Limit or error: send your nudge', 'ok'], ['Question: never nudged', ''], ['Run logged in the Recurring tab', 'ok']],
      todo: [
        ['1', 'Add the kind "watch" beside the two existing kinds', '<code>Services/Recurring/RecurringModels.cs</code>', 'small'],
        ['2', 'One trigger branch: loop ended on limit or error', '<code>Services/Recurring/RecurringEngine.cs</code>', 'medium'],
        ['3', 'A nudge limit per night', 'same file', 'small'],
        ['4', 'Form fields in the Recurring tab', '<code>client/src/manage/RecurringTab.jsx</code>', 'small'],
        ['5', 'First release: turn limit only, this machine only, one nudge per stop', '', ''],
      ],
      weak: 'A nudge after a turn limit can burn tokens on an agent that is truly stuck. It does nothing for a real question.',
      demo: demoWatchCard },
    { n: 21, name: 'Policeman Knocks', score: 60,
      line: 'The Policeman already reads each agent\'s last words. Make that reading wake the arch, and knock again every 30 minutes.',
      cov: { q: 'tell', e: 'go', c: 'go', d: 'tell', r: 'tell', h: 'no' },
      today: [['Agent says something', ''], ['Policeman reads and sorts it', ''], ['Reading lands on the Kanban card', ''], ['Flag after 2 hours', 'bad'], ['No card: not read at all', 'bad']],
      after: [['Agent says something', ''], ['Policeman reads and sorts it', ''], ['Reading published as an event', 'new'], ['Arch woken with the reading', 'ok'], ['Knocks again every 30 min', 'new']],
      todo: [
        ['1', 'Publish each new reading as an event', '<code>Services/Policeman/PolicemanSweep.cs</code>', 'small'],
        ['2', 'Add that event to the arch wake list', '<code>Services/Arch/ArchLoopTools.cs</code>', 'one line'],
        ['3', 'First release stops here: agents with a card, no repeat', '', ''],
        ['4', 'A "knock again" stamp per agent', '<code>PolicemanSweep.cs</code>', 'small'],
        ['5', 'Read agents that have no card', '<code>PolicemanSweep.cs</code>', 'medium'],
      ],
      weak: 'It only helps if the arch can act. A real question still waits for you. Each reading costs one model call.',
      demo: demoKnocks },
    { n: 22, name: 'Runs-Dry Forecast', score: 59,
      line: 'A "Leaving now" panel. Per agent: at what time it will stop, and why. You fix it before you walk out.',
      cov: { q: 'no', e: 'no', c: 'go', d: 'tell', r: 'no', h: 'no' },
      today: [['You leave at 11:00', ''], ['Loop has 3 turns left', 'bad'], ['Limit reached at 14:00', 'bad'], ['Asleep until 22:00', 'bad']],
      after: [['You press "Leaving now"', 'new'], ['"Dry at 14:00: turn limit"', 'new'], ['You raise the limit', 'ok'], ['Agent works until you are back', 'ok']],
      todo: [
        ['1', 'Read every loop: kind, turns done, limit, state', '<code>Services/Autopilot/LoopConfigStore.cs</code>', 'small'],
        ['2', 'Median turn length per agent from start and finish pairs', '<code>Services/Analytics/ActivityLog.cs</code>', 'small'],
        ['3', 'One read endpoint with the forecast and the flags', 'new controller', 'small'],
        ['4', 'A panel in the dashboard', '<code>client/src/manage/</code>', 'medium'],
        ['5', 'First release: the limit arithmetic and the "no loop armed" flag', '', ''],
      ],
      weak: 'It only helps if you click it. It forecasts limits well but cannot foresee a question or an error.',
      demo: demoForecast },
    { n: 23, name: 'Stop Cause Ledger', score: 57,
      line: 'Keep every stop in a file. Show the real hours asleep, by cause.',
      cov: { q: 'rec', e: 'rec', c: 'rec', d: 'rec', r: 'rec', h: 'no' },
      today: [['Loop stops', ''], ['Reason kept in one slot', ''], ['Loop armed again: reason overwritten', 'bad'], ['Harness restarts: event history gone', 'bad']],
      after: [['Loop stops', ''], ['One line appended to a file', 'new'], ['Joined with the activity log', 'new'], ['"61% of lost hours were turn limits"', 'ok']],
      todo: [
        ['1', 'Subscribe to the event feed, append each loop ending to a file', 'new, modelled on <code>Services/Autopilot/AutopilotAuditLog.cs</code>', 'small'],
        ['2', 'First release stops here. Read the file by hand after two weeks', '', ''],
        ['3', 'One endpoint: hours from stop to next start, by cause', 'new controller', 'small'],
        ['4', 'A small chart panel', '<code>client/src/manage/</code>', 'small'],
      ],
      weak: 'It reduces nothing on day one. But without it nobody can say whether any other idea worked.',
      demo: demoLedger },
    { n: 16, name: 'Silence Clock', score: 56,
      line: 'A minute sweep that turns "nothing is happening" into an event, and keeps the PC awake while agents run.',
      cov: { q: 'no', e: 'no', c: 'no', d: 'no', r: 'no', h: 'tell' },
      today: [['Agent\'s process hangs', 'bad'], ['Harness waits with no time limit', 'bad'], ['No event, no flag', 'bad'], ['Or: the PC goes to sleep', 'bad']],
      after: [['Sweep checks each running turn', 'new'], ['No output for N minutes', ''], ['"turn stalled" event', 'new'], ['Arch is woken', 'ok'], ['Windows kept awake while agents run', 'ok']],
      todo: [
        ['1', 'Hold a Windows stay-awake request while any run is busy', 'new, small system call', 'small'],
        ['2', 'A "last output at" stamp on each run', '<code>Services/Chat/RunSessionService.cs</code>', 'small'],
        ['3', 'A minute sweep that publishes "turn stalled"', 'new, modelled on <code>PolicemanSweep.cs</code>', 'medium'],
        ['4', 'Later: arm the loop again when the usage limit resets', '<code>Services/Accounts/ClaudeUsageService.cs</code>, <code>LoopArmer.cs</code>', 'medium'],
      ],
      weak: 'A long quiet build looks like a hang. N must be generous and the sweep must never kill anything.',
      demo: demoSilence },
    { n: 1, name: 'The Babysitter', score: 55,
      line: 'Your idea. An arch agent that babysits the conversations you choose and escalates to your phone.',
      cov: { q: 'tell', e: 'tell', c: 'tell', d: 'tell', r: 'no', h: 'no' },
      today: [['Agent stops', ''], ['Arch is woken', ''], ['Nothing leaves the harness', 'bad'], ['You find out at 22:00', 'bad']],
      after: [['You tick the conversations to watch', 'new'], ['Agent stops', ''], ['Babysitter decides: act or ask you', 'new'], ['Message on your phone', 'new'], ['You answer, agent runs', 'ok']],
      todo: [
        ['1', 'A watch list: which conversations are babysat', 'new store + a Management tab', 'medium'],
        ['2', 'Its rules for each kind of stop (this is idea 13)', 'Management → Memory', 'no code'],
        ['3', 'A sender. None exists in the harness today', 'new: email, WhatsApp, or a GitHub mention (idea 18)', 'the big part'],
        ['4', 'A way for your reply to reach the right agent', 'existing <code>POST /api/chat</code> + a small router', 'medium'],
        ['5', 'There is no "agent kind" to copy. The Policeman is a sweep plus a panel', '<code>Services/Policeman/</code>', ''],
      ],
      weak: 'Built in one piece it is the largest job on this page. Ideas 13, 12 and a sender are the same thing in three small steps.',
      demo: demoBabysitter },
    { n: 5, name: 'Standing Orders Ledger', score: 55,
      line: 'Most questions get answered without you: from your past answers, or from a rule you wrote once.',
      cov: { q: 'go', e: 'no', c: 'no', d: 'no', r: 'no', h: 'no' },
      today: [['Agent: "NEEDS_HUMAN: may I…?"', ''], ['Loop stops', 'bad'], ['You answered the same thing last week', 'bad']],
      after: [['Agent asks', ''], ['Arch is woken with the question', ''], ['Looks it up in Memory', 'new'], ['Match: sends your answer, marked for review', 'ok'], ['No match: flags the card for you', '']],
      todo: [
        ['1', 'Write your standing answers as Memory entries', 'Management → Memory', 'no code'],
        ['2', 'A rule: answer only from an entry, never invent', 'Management → Memory', 'no code'],
        ['3', 'A list of answers given in your name, to review', 'new small panel', 'small'],
        ['4', 'Never for money, deleting, publishing or deploying', 'in the rule', ''],
      ],
      weak: 'A wrong match answers a question you would have answered differently, and the agent builds on it for hours.',
      demo: demoOrders },
  ];
  const STOPWORD = { q: 'asked a question', e: 'loop errored', c: 'hit its turn limit', d: 'finished its task', r: 'was cut by a deploy', h: 'hangs silently' };

  // ---------- demos ----------
  function demoWakeRules(root) {
    root.innerHTML = '<p class="hint">Tick the rules you would pin in Memory, then make an agent stop. Invented data.</p>' +
      '<div><label><input type="checkbox" data-r="e" checked> Error → send "continue"</label><label><input type="checkbox" data-r="c" checked> Turn limit → arm the loop again</label>' +
      '<label><input type="checkbox" data-r="d"> Finished → send the next waiting card</label><label><input type="checkbox" data-r="q"> Question → answer from Memory, else flag</label></div>' +
      '<div>' + KINDS.map(k => '<button class="btn" data-k="' + k[0] + '">' + k[1] + '</button>').join('') + '</div><div class="log"></div>';
    const log = logTo($('.log', root));
    const ACT = { e: 'arch sends "continue" → agent working again', c: 'arch arms the loop again → agent working again', d: 'arch sends the next waiting card → agent working again', q: 'no matching answer in Memory → card flagged "needs a human". Agent still asleep.' };
    root.querySelectorAll('[data-k]').forEach(b => b.onclick = () => {
      const k = b.dataset.k;
      if (k === 'r' || k === 'h') return log('r', 'birocode ' + STOPWORD[k] + ' → no event is published. The arch never wakes. Asleep.');
      log('m', 'birocode ' + STOPWORD[k] + ' → event → arch woken');
      const on = $('[data-r="' + k + '"]', root).checked;
      if (!on) log('r', 'no rule pinned for this → arch only reports in its own chat. Asleep.');
      else log(k === 'q' ? 'y' : 'g', ACT[k]);
    });
  }
  function demoBoot(root) {
    root.innerHTML = '<p class="hint">Three agents are mid-turn. Deploy, then compare. Invented data.</p>' +
      '<label><input type="checkbox" id="brOn"> With Boot Reconciler</label> <button class="btn pri" id="brGo">Deploy now (kills the harness)</button> <button class="btn" id="brRe">Reset</button>' +
      '<table class="mock" style="margin-top:8px"><thead><tr><th>Agent</th><th>Loop state on disk</th><th>Really</th></tr></thead><tbody></tbody></table><div class="log"></div>';
    const tb = $('tbody', root), log = logTo($('.log', root)), A = ['birocode', 'machine-cockpit', 'msg-platform-agent'];
    const draw = (st) => { tb.innerHTML = A.map(a => '<tr><td>' + a + '</td><td>running</td><td>' + st + '</td></tr>').join(''); };
    const reset = () => { draw('<span class="badge g">working</span>'); $('.log', root).innerHTML = ''; }; reset();
    $('#brRe', root).onclick = reset;
    $('#brGo', root).onclick = () => {
      log('m', 'swap.ps1: harness process killed. 3 turns die. No event.'); log('m', 'harness restarted, health check passes');
      if ($('#brOn', root).checked) {
        A.forEach(a => log('y', 'boot: ' + a + ' has a start with no finish → "turn cut" published'));
        log('g', 'loops send their prompt again → 3 agents working'); draw('<span class="badge g">working again</span>');
      } else { log('r', 'loops still say "running". Nothing is sent. Nothing reports it.'); draw('<span class="badge r">asleep, forever</span>'); }
    };
  }
  function demoStoppedList(root) {
    const rows = [
      { a: 'machine-cockpit', why: 'Question', d: '"May I delete the old resource group cockpit-fvm2?"', m: 312 },
      { a: 'birocode', why: 'Turn limit', d: 'goal loop stopped at 10 of 10 turns, step 4 of 7', m: 187 },
      { a: 'msg-platform-agent', why: 'Error', d: 'run errored: build failed twice', m: 64 },
      { a: 'phone-agent', why: 'Finished', d: 'task done, nothing queued behind it', m: 22 },
    ];
    root.innerHTML = '<p class="hint">What the tab would look like. Type an answer and send. Invented data; the clocks tick.</p><table class="mock"><thead><tr><th>Agent</th><th>Why</th><th>Detail</th><th>Asleep</th><th>Answer</th></tr></thead><tbody></tbody></table><div class="warnline"></div>';
    const tb = $('tbody', root);
    const draw = () => {
      tb.innerHTML = '';
      rows.forEach(r => {
        const tr = el('tr', '', '<td>' + r.a + '</td><td>' + (r.up ? '<span class="badge g">working</span>' : '<span class="badge ' + (r.why === 'Finished' ? 'y' : 'r') + '">' + r.why + '</span>') + '</td><td>' + (r.up ? 'you: ' + r.up : r.d) + '</td><td>' + (r.up ? '—' : Math.floor(r.m / 60) + ' h ' + (r.m % 60) + ' min') + '</td><td></td>');
        if (!r.up) { const i = el('input'); i.type = 'text'; i.placeholder = 'your answer'; const b = el('button', 'btn', 'Send'); b.onclick = () => { r.up = i.value || 'continue'; draw(); }; tr.lastChild.append(i, b); }
        tb.append(tr);
      });
      const lost = rows.filter(r => !r.up).reduce((s, r) => s + r.m, 0);
      $('.warnline', root).textContent = 'Agent-hours asleep right now: ' + (lost / 60).toFixed(1) + ' h';
    };
    draw(); const t = setInterval(() => { if (!root.isConnected) return clearInterval(t); rows.forEach(r => { if (!r.up) r.m++; }); if (document.activeElement.tagName !== 'INPUT') draw(); }, 3000);
  }
  function demoWatchCard(root) {
    root.innerHTML = '<p class="hint">Fill the card as you would in the Recurring tab, then run one night. Invented data.</p><div class="row"><div>' +
      '<label>Watch <select id="wcA"><option>birocode</option><option>machine-cockpit</option></select></label><br>' +
      '<label><input type="checkbox" id="wcC" checked> on turn limit</label><label><input type="checkbox" id="wcE" checked> on error</label><br>' +
      '<label>Nudge <input type="text" id="wcN" value="continue where you stopped" size="30"></label><br>' +
      '<label>At most <input type="number" id="wcM" value="2" min="1" max="9" style="width:55px"> nudges a night</label><br><button class="btn pri" id="wcGo">Run the night</button></div><div style="flex:1;min-width:260px"><div class="log"></div></div></div>';
    $('#wcGo', root).onclick = () => {
      const box = $('.log', root); box.innerHTML = ''; const a = $('#wcA', root).value, n = $('#wcN', root).value, max = +$('#wcM', root).value; let used = 0;
      const ev = [['14:00', 'c', 'hit its turn limit'], ['16:20', 'e', 'loop errored'], ['18:05', 'q', 'asked: "may I force-push?"'], ['19:40', 'c', 'hit its turn limit']];
      const L = (cls, t) => box.innerHTML += '<span class="' + cls + '">' + t + '</span>\n';
      let asleepFrom = null;
      ev.forEach(([t, k, w]) => {
        if (asleepFrom) return;
        L('m', t + '  ' + a + ' ' + w);
        const on = (k === 'c' && $('#wcC', root).checked) || (k === 'e' && $('#wcE', root).checked);
        if (k === 'q') { L('y', '        a question is never nudged → waits for you'); asleepFrom = t; }
        else if (!on) { L('r', '        not watched → asleep'); asleepFrom = t; }
        else if (used >= max) { L('r', '        nudge limit reached → asleep'); asleepFrom = t; }
        else { used++; L('g', '        watch card sends "' + n + '" (' + used + ' of ' + max + ')'); }
      });
      L('m', asleepFrom ? '22:00  you come back. Asleep since ' + asleepFrom + ' instead of 14:00.' : '22:00  you come back. Worked the whole day.');
    };
  }
  function demoKnocks(root) {
    const S = [
      ['"Should I keep the old endpoint or remove it? NEEDS_HUMAN: which one?"', 'asked a question', 'arch tries Memory; else flags the card at once'],
      ['"The build fails with CS0246 and I cannot find the package."', 'blocked', 'arch asks a peer agent, or flags the card'],
      ['"Run errored: exit code 1"', 'errored', 'arch sends "continue"'],
      ['"All seven steps are complete. PR #212 is open."', 'says it is done', 'arch checks the PR, sends the next card'],
      ['(no reply for 50 minutes after a deploy)', 'idle', 'arch sends the last prompt again'],
    ];
    root.innerHTML = '<p class="hint">Pick what the agent last said. Compare when somebody hears of it. Invented data.</p>' + S.map((s, i) => '<button class="btn" data-i="' + i + '">' + s[1] + '</button>').join('') +
      '<div class="box" style="margin-top:8px"><div id="knSaid" style="font-style:italic"></div><div id="knRead" style="margin-top:6px"></div></div>' +
      '<div style="margin-top:10px;font-size:13px">Today</div><div class="tl" id="knT"></div><div style="font-size:13px">With Policeman Knocks</div><div class="tl" id="knA"></div>';
    const mk = (m, t) => '<div class="mk" style="left:' + (m / 180 * 100) + '%"><span>' + t + '</span></div>';
    const show = i => {
      $('#knSaid', root).textContent = S[i][0];
      $('#knRead', root).innerHTML = 'Policeman reads: <b>' + S[i][1] + '</b> → ' + S[i][2];
      $('#knT', root).innerHTML = '<div class="seg" style="left:0;width:100%;background:#4a2a2a"></div>' + mk(120, 'flag on the card, 2 h');
      $('#knA', root).innerHTML = '<div class="seg" style="left:0;width:1%;background:#4a2a2a"></div><div class="seg" style="left:1%;width:99%;background:' + (i === 0 || i === 1 ? '#5a4a1c' : '#1d5a3c') + '"></div>' + mk(1, 'arch woken') + mk(31, 'knock') + mk(61, 'knock') + mk(91, 'knock');
    };
    root.querySelectorAll('[data-i]').forEach(b => b.onclick = () => show(+b.dataset.i)); show(0);
  }
  function demoForecast(root) {
    root.innerHTML = '<p class="hint">Move the sliders. This is the arithmetic the panel would do for each agent.</p>' +
      '<label>Turn limit <input type="range" id="fcCap" min="5" max="60" value="10"> <b id="fcCapV"></b></label>' +
      '<label>Turns used <input type="range" id="fcUsed" min="0" max="60" value="4"> <b id="fcUsedV"></b></label>' +
      '<label>Minutes a turn <input type="range" id="fcMin" min="5" max="60" value="30"> <b id="fcMinV"></b></label>' +
      '<label>You are back in <input type="range" id="fcBack" min="1" max="12" value="11"> <b id="fcBackV"></b> h</label>' +
      '<div class="tl" id="fcT"></div><div id="fcOut" style="font-size:15px"></div>' +
      '<table class="mock" style="margin-top:12px"><thead><tr><th>Agent</th><th>Loop</th><th>Forecast</th></tr></thead><tbody>' +
      '<tr><td>machine-cockpit</td><td>none armed</td><td><span class="badge r">stops when this turn ends</span></td></tr>' +
      '<tr><td>msg-platform-agent</td><td>goal, suggest mode</td><td><span class="badge r">nobody will press send</span></td></tr>' +
      '<tr><td>phone-agent</td><td>queue, 1 item left</td><td><span class="badge y">dry after the next task</span></td></tr></tbody></table>';
    const g = id => +$('#' + id, root).value;
    const calc = () => {
      let cap = g('fcCap'), used = Math.min(g('fcUsed'), cap), min = g('fcMin'), back = g('fcBack');
      ['Cap', 'Used', 'Min', 'Back'].forEach(k => $('#fc' + k + 'V', root).textContent = k === 'Used' ? used : g('fc' + k));
      const dryH = (cap - used) * min / 60, w = Math.min(dryH, back);
      $('#fcT', root).innerHTML = '<div class="seg" style="left:0;width:' + (w / back * 100) + '%;background:#1d5a3c"></div><div class="seg" style="left:' + (w / back * 100) + '%;width:' + ((back - w) / back * 100) + '%;background:#4a2a2a"></div>' +
        (dryH < back ? '<div class="mk" style="left:' + (w / back * 100) + '%"><span>dry</span></div>' : '');
      const need = Math.ceil(used + back * 60 / min);
      $('#fcOut', root).innerHTML = dryH < back
        ? '<span class="badge r">runs dry in ' + dryH.toFixed(1) + ' h</span> then asleep for ' + (back - dryH).toFixed(1) + ' h. To last until you are back, raise the limit to <b>' + need + '</b>.'
        : '<span class="badge g">lasts until you are back</span> ' + (dryH - back).toFixed(1) + ' h to spare.';
    };
    root.querySelectorAll('input[type=range]').forEach(i => i.oninput = calc); calc();
  }
  function demoLedger(root) {
    const D = { 'Turn limit': 31, 'Question': 22, 'Finished, nothing next': 14, 'Error': 9, 'Cut by a deploy': 6 };
    root.innerHTML = '<p class="hint">What the ledger would show after a month. The numbers are invented: nobody has this data today. Click a cause to record one more stop.</p><div id="ldB"></div><div class="warnline" id="ldS"></div>';
    const draw = () => {
      const tot = Object.values(D).reduce((a, b) => a + b, 0), mx = Math.max(...Object.values(D)), b = $('#ldB', root); b.innerHTML = '';
      Object.entries(D).sort((x, y) => y[1] - x[1]).forEach(([k, v]) => {
        const r = el('div', 'hbar', '<div>' + k + '</div><div class="t"><div style="width:' + (v / mx * 100) + '%"></div></div><div>' + v + ' h · ' + Math.round(v / tot * 100) + '%</div>');
        r.style.cursor = 'pointer'; r.onclick = () => { D[k] += 3; draw(); }; b.append(r);
      });
      const top = Object.entries(D).sort((x, y) => y[1] - x[1])[0];
      $('#ldS', root).textContent = tot + ' agent-hours asleep. Biggest cause: ' + top[0] + '. That is the one to fix first.';
    };
    draw();
  }
  function demoSilence(root) {
    const C = [['Agent thinking between tool calls', 3, false], ['Running the test suite', 12, false], ['Long build, no output', 40, false], ['Waiting on a permission prompt', 55, true], ['Process hung', 90, true]];
    root.innerHTML = '<p class="hint">Choose N, the quiet minutes before the alarm. See which cases it catches and which it gets wrong. Invented cases.</p>' +
      '<label>Alarm after <input type="range" id="scN" min="5" max="90" value="30"> <b id="scV"></b> quiet minutes</label>' +
      '<table class="mock"><thead><tr><th>Situation</th><th>Quiet for</th><th>Really stuck?</th><th>Alarm</th></tr></thead><tbody></tbody></table><div class="warnline" id="scS"></div>';
    const calc = () => {
      const n = +$('#scN', root).value; $('#scV', root).textContent = n; let fa = 0, miss = 0;
      $('tbody', root).innerHTML = C.map(([s, q, stuck]) => {
        const al = q >= n; if (al && !stuck) fa++; if (!al && stuck) miss++;
        return '<tr><td>' + s + '</td><td>' + q + ' min</td><td>' + (stuck ? 'yes' : 'no') + '</td><td>' + (al ? (stuck ? '<span class="badge g">caught after ' + n + ' min</span>' : '<span class="badge r">false alarm</span>') : (stuck ? '<span class="badge y">not yet</span>' : '—')) + '</td></tr>';
      }).join('');
      $('#scS', root).textContent = fa + ' false alarm(s), ' + miss + ' stuck case(s) not caught yet. A low N cries wolf; a high N wastes the first ' + n + ' minutes.';
    };
    $('#scN', root).oninput = calc; calc();
  }
  function demoBabysitter(root) {
    const A = ['birocode', 'machine-cockpit', 'msg-platform-agent'];
    root.innerHTML = '<p class="hint">Tick who is babysat, then make an agent stop. The phone is a mock; the harness cannot send anything today. Invented data.</p><div class="row"><div>' +
      A.map((a, i) => '<label><input type="checkbox" data-a="' + a + '"' + (i < 2 ? ' checked' : '') + '> ' + a + '</label><br>').join('') +
      '<div style="margin-top:8px">' + A.map(a => '<button class="btn" data-s="' + a + '">' + a + ' stops</button>').join('<br>') + '</div></div>' +
      '<div class="phone" id="bsP"><div class="m" style="color:#55606e;font-size:12px;text-align:center">your phone</div></div><div style="flex:1;min-width:220px"><div class="log"></div></div></div>';
    const log = logTo($('.log', root)), Q = ['asks: "may I merge PR #212?"', 'hit its turn limit at step 4 of 7', 'errored: build failed'];
    root.querySelectorAll('[data-s]').forEach((b, i) => b.onclick = () => {
      const a = b.dataset.s;
      if (!$('[data-a="' + a + '"]', root).checked) return log('r', a + ' stopped. Not on the watch list → nobody is told.');
      log('y', a + ' stopped → Babysitter → message sent');
      const m = el('div', 'msg', '<b>' + a + '</b>' + Q[i] + '<br>'); const r = el('button', 'btn', 'Reply "go on"');
      r.onclick = () => { m.remove(); log('g', 'your reply reaches ' + a + ' → working again'); }; m.append(r); $('#bsP', root).append(m);
    });
  }
  function demoOrders(root) {
    const MEM = [['merge', 'May merge a PR when all checks are green and it touches only its own repo.'], ['branch', 'May switch a clean, already merged branch back to main.'], ['test', 'May skip a flaky test once, and must say so in the PR.']];
    const QS = ['May I merge PR #212? All checks are green.', 'May I switch this merged branch back to main?', 'May I delete the resource group cockpit-fvm2?', 'May I deploy this to live?'];
    root.innerHTML = '<p class="hint">Your standing orders on the left. Pick the question an agent stops on. Invented data.</p><div class="row"><div class="box" style="flex:1;min-width:260px"><h3>Memory: standing orders</h3>' +
      MEM.map(m => '<div style="font-size:13px;margin-bottom:6px">• ' + m[1] + '</div>').join('') + '<div style="font-size:13px;color:#f0a09b">• Never without you: money, deleting, publishing, deploying.</div></div>' +
      '<div style="flex:1;min-width:260px">' + QS.map((q, i) => '<button class="btn" data-q="' + i + '" style="display:block;text-align:left">' + q + '</button>').join('') + '<div class="log"></div></div></div>';
    const log = logTo($('.log', root));
    root.querySelectorAll('[data-q]').forEach(b => b.onclick = () => {
      const q = QS[+b.dataset.q].toLowerCase();
      if (/delete|deploy/.test(q)) return log('r', 'forbidden kind → card flagged for you. Agent waits.');
      const m = MEM.find(x => q.includes(x[0]));
      log(m ? 'g' : 'y', m ? 'matches a standing order → "yes" sent in your name, listed for review → agent working' : 'no match → card flagged for you. Agent waits.');
    });
  }

  // ---------- render ----------
  const host = $('#top10'); if (!host) return;
  host.append(el('h2', '', 'Which stop does each idea catch?'));
  host.append(el('p', 'note', 'Six ways an agent stops, ten ideas. No single idea covers the row. Click an idea to open it.'));
  const cw = el('div', 'scroll'), ct = el('table', 'cov');
  ct.append(el('tr', '', '<th>Idea</th>' + KINDS.map(k => '<th>' + k[1] + '</th>').join('') + '<th>Score</th>'));
  TOP.forEach((t, i) => { const tr = el('tr', 'r', '<td>' + t.n + ' · ' + t.name + '</td>' + KINDS.map(k => { const c = COV[t.cov[k[0]]]; return '<td><span class="' + c[0] + '">' + c[1] + '</span></td>'; }).join('') + '<td><b>' + t.score + '</b></td>'); tr.onclick = () => open(i, true); ct.append(tr); });
  cw.append(ct); host.append(cw);
  host.append(el('div', 'legend', '<span class="sw" style="background:#15382a"></span>the agent keeps moving without you <span class="sw" style="background:#3d2f12"></span>you or the arch are told <span class="sw" style="background:#232b46"></span>only recorded'));
  const st = el('div', 'subtabs'), body = el('div'); host.append(st, body);
  TOP.forEach((t, i) => { const b = el('button', '', '<b>' + t.n + '</b>' + t.name); b.onclick = () => open(i); st.append(b); });
  const lane = (who, steps) => '<div class="lane"><div class="who">' + who + '</div>' + steps.map((s, i) => (i ? '<div class="ar">→</div>' : '') + '<div class="node ' + s[1] + '">' + s[0] + '</div>').join('') + '</div>';
  function open(i, scroll) {
    const t = TOP[i];
    st.querySelectorAll('button').forEach((b, x) => b.classList.toggle('on', x === i));
    body.innerHTML = '<div class="ihead"><div><h2>' + t.n + ' · ' + t.name + '</h2><div class="line">' + t.line + '</div></div><div class="sc"><b>' + t.score + '</b>/75<br>rank ' + (i + 1) + ' of 23</div></div>' +
      '<div class="box" style="margin-top:14px"><h3>How it works</h3>' + lane('Today', t.today) + lane('With it', t.after) + '</div>' +
      '<div class="demo"><h3>Try it</h3><div class="d"></div></div>' +
      '<div class="grid2"><div class="box"><h3>What is to be done</h3><table class="todo"><tr><th>#</th><th>Step</th><th>Where</th><th>Size</th></tr>' + t.todo.map(r => '<tr>' + r.map(c => '<td>' + c + '</td>').join('') + '</tr>').join('') + '</table></div>' +
      '<div><div class="box"><h3>Catches</h3>' + KINDS.map(k => { const c = COV[t.cov[k[0]]]; return '<div style="font-size:13px;margin:3px 0">' + k[1] + ' <span class="badge ' + ({ 'c-go': 'g', 'c-tell': 'y', 'c-rec': 'y', 'c-no': 'r' })[c[0]] + '">' + (c[1] === '—' ? 'not covered' : c[1]) + '</span></div>'; }).join('') + '</div>' +
      '<div class="box" style="margin-top:14px"><h3>The honest objection</h3><div style="font-size:14px">' + t.weak + '</div></div></div></div>';
    t.demo($('.d', body));
    if (scroll) st.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  open(0);
})();
