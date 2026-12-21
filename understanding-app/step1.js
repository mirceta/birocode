// Babysitter, step 1: a sweep on the hub that reads every repo agent and writes a report.
// The fleet below is invented for the demo. Nothing here talks to the harness.
(function () {
  const host = document.querySelector('#step1'); if (!host) return;
  const el = (t, c, h) => { const e = document.createElement(t); if (c) e.className = c; if (h != null) e.innerHTML = h; return e; };
  const STATES = {
    working: ['g', 'Working', 'A turn is running right now'],
    question: ['r', 'Needs you', 'Loop state is "escalate": the agent wrote NEEDS_HUMAN'],
    error: ['r', 'Errored', 'Loop state is "error"'],
    capped: ['r', 'Turn limit', 'Loop state is "capped"'],
    stuck: ['r', 'Stuck', 'Loop says it is looping, but no turn has run for 10 minutes (cut by a deploy, or hung)'],
    done: ['y', 'Finished', 'Loop state is "done", or a plain turn ended and nothing runs'],
    byyou: ['m', 'Stopped by you', 'Loop state is "stopped", reason "by-operator"'],
    dark: ['r', 'Machine dark', 'The hub cannot reach the machine'],
  };
  const badge = s => '<span class="badge ' + (STATES[s][0] === 'm' ? '' : STATES[s][0]) + '"' + (STATES[s][0] === 'm' ? ' style="background:#2a3340;color:#93a0b0"' : '') + '>' + STATES[s][1] + '</span>';

  host.innerHTML = `
  <div class="verdict"><div class="big">The Babysitter, step 1: look and report</div>
  <div>A small program on the hub. Every 5 minutes it looks at every repo agent on every machine and writes down who is working and who is asleep, and why. It tells nobody and touches nothing yet. Switch it off and the harness is exactly as before.</div></div>

  <h2>Where it sits</h2>
  <div class="topo">
    <div class="tm hub"><div class="tt">Hub PC</div><div class="bs">Babysitter<br><small>every 5 min</small></div><div class="ag">birocode</div><div class="ag">machine-cockpit</div><div class="tf">writes <code>babysitter.json</code><br>shows the <b>Babysitter</b> tab</div></div>
    <div class="tl2"><div>reads loop state<br>and last words</div><div class="arr">⟶</div><div class="mut">sends nothing</div></div>
    <div class="tcol"><div class="tm"><div class="tt">fvm1</div><div class="ag">birocode</div><div class="ag">msg-platform-agent</div></div>
    <div class="tm"><div class="tt">fvm2</div><div class="ag">phone-agent</div></div></div>
  </div>

  <h2>One pass, step by step</h2>
  <div class="pass">
    <div class="ps"><b>1</b>Timer fires<small>every 5 min, or you press "Run now"</small></div><div class="ar">→</div>
    <div class="ps"><b>2</b>List every repo agent<small>this machine and every fleet machine</small></div><div class="ar">→</div>
    <div class="ps"><b>3</b>Read each one<small>turn running? loop state? stop reason? last words?</small></div><div class="ar">→</div>
    <div class="ps"><b>4</b>Sort it by rule<small>the table below. No model call, no tokens.</small></div><div class="ar">→</div>
    <div class="ps"><b>5</b>Compare with last pass<small>new stop: note the time. Still stopped: the clock runs on.</small></div><div class="ar">→</div>
    <div class="ps ok"><b>6</b>Write the report<small>one file, one tab</small></div>
  </div>

  <div class="demo"><h3>Try it</h3><p class="hint">An invented fleet of five agents. Run a pass, let time go by, run again. The report on the right is what the Babysitter tab would show.</p>
    <button class="btn pri" id="s1run">Run a pass</button><button class="btn" id="s1time">Let 30 minutes go by</button><button class="btn" id="s1reset">Reset</button>
    <span id="s1clock" style="margin-left:10px;color:#f0c675"></span>
    <div class="row" style="margin-top:10px"><div style="flex:1;min-width:300px"><div class="mut" style="font-size:12px">What is really going on (the Babysitter cannot see this column, only read it)</div><table class="mock" id="s1truth"></table><div class="log" id="s1log"></div></div>
    <div style="flex:1.3;min-width:340px"><div class="mut" style="font-size:12px">The report</div><div id="s1rep" class="box"><span class="mut">No pass yet.</span></div></div></div>
  </div>

  <h2>How it sorts an agent</h2>
  <p class="note">Checked from top to bottom; the first line that fits wins. Everything in the "What it reads" column exists in the harness today.</p>
  <div class="scroll"><table class="facts wide" id="s1rules"></table></div>

  <div class="grid2">
    <div class="box"><h3>What is to be built</h3><table class="todo" id="s1todo"></table></div>
    <div><div class="box"><h3>Not in step 1, on purpose</h3><table class="todo">
      <tr><td>Phone</td><td>No message leaves the harness. You read the tab, also from the phone browser.</td></tr>
      <tr><td>Acting</td><td>It never sends a prompt, never arms a loop, never touches a card.</td></tr>
      <tr><td>The arch</td><td>Not involved. No wake-ups, no events needed.</td></tr>
      <tr><td>Model calls</td><td>None. Sorting is by rule, so a pass costs nothing.</td></tr></table></div>
    <div class="box" style="margin-top:14px"><h3>Later, on top of the report</h3><table class="todo">
      <tr><td>Step 2</td><td>Alert: a message to your phone when a row turns red. Needs the channel decision.</td></tr>
      <tr><td>Step 3</td><td>Answer from the tab: a box per row that sends your words to the agent.</td></tr>
      <tr><td>Step 4</td><td>Actions: nudge after an error, take the next task. Each one is a separate add-on.</td></tr></table></div>
    <div class="box" style="margin-top:14px"><h3>To check before building</h3><table class="todo">
      <tr><td>1</td><td>That a peer machine reports "a turn is running" to the hub, not only its loop state.</td></tr>
      <tr><td>2</td><td>That reading goes through for machines where "allow sends" is off. Reading is not sending, but the existing code path refuses both.</td></tr>
      <tr><td>3</td><td>Agents the Operator has claimed: their last words may be refused to the reader.</td></tr></table></div></div>
  </div>

  <h2>Yours to decide</h2>
  <table class="facts">
    <tr><td class="k">How often</td><td>5 minutes is my suggestion. A pass is cheap, so 1 minute is possible too.</td></tr>
    <tr><td class="k">Who is watched</td><td>Every repo agent in the fleet by default, with a tick box per agent to leave one out.</td></tr>
    <tr><td class="k">When is "finished" a problem</td><td>An agent that finished and has nothing next is asleep too. I would show it amber, not red.</td></tr>
  </table>`;

  // rules + todo tables
  const R = [
    ['Machine dark', 'dark', 'The hub\'s fleet list', 'The machine does not answer'],
    ['Working', 'working', 'The run slot ("busy")', 'A turn is running now'],
    ['Needs you', 'question', 'Loop state + stop detail', 'State "escalate". The detail is the agent\'s question'],
    ['Errored', 'error', 'Loop state', 'State "error"'],
    ['Turn limit', 'capped', 'Loop state, turns done, limit', 'State "capped"'],
    ['Stuck', 'stuck', 'Loop state + time of last send', 'State "looping", no turn running, last send over 10 min ago'],
    ['Stopped by you', 'byyou', 'Loop state + stop reason', 'State "stopped", reason "by-operator"'],
    ['Finished', 'done', 'Loop state, or last message', 'State "done"; or no loop and the last message is the agent\'s'],
  ];
  const rt = host.querySelector('#s1rules');
  rt.append(el('tr', '', '<th>#</th><th>Verdict</th><th>What it reads</th><th>Rule</th>'));
  R.forEach((r, i) => rt.append(el('tr', '', '<td>' + (i + 1) + '</td><td>' + badge(r[1]) + '</td><td>' + r[2] + '</td><td>' + r[3] + '</td>')));
  const T = [
    ['1', 'The sweep, modelled on the Policeman\'s', 'new <code>Services/Babysitter/</code>', 'medium'],
    ['2', 'Read local agents: loop state and busy', '<code>Services/Autopilot/LoopConfigStore.cs</code>, run slot', 'small'],
    ['3', 'Read peer agents: loops and last words', '<code>Services/Arch/FleetClient.cs</code> (peer loops), <code>IAgentDirectory.ReadTranscript</code>', 'small'],
    ['4', 'Its own file: verdict and "asleep since" per agent', '<code>%APPDATA%\\ClaudeWeb\\babysitter.json</code>', 'small'],
    ['5', 'Read endpoint, "Run now", on/off switch', 'new controller', 'small'],
    ['6', 'The Babysitter tab', '<code>client/src/manage/ManageApp.jsx</code> + one component', 'small'],
    ['7', 'OpenSpec change first, own branch', '<code>openspec/changes/babysitter-report/</code>', ''],
  ];
  const tt = host.querySelector('#s1todo');
  tt.append(el('tr', '', '<th>#</th><th>Piece</th><th>Where</th><th>Size</th>'));
  T.forEach(r => tt.append(el('tr', '', r.map(c => '<td>' + c + '</td>').join(''))));

  // demo
  const SCRIPT = [ // per agent: state at t=0,30,60,90,... (last one holds)
    { m: 'hub', a: 'birocode', s: ['working', 'working', 'capped', 'capped'], d: { capped: 'goal loop, 10 of 10 turns, step 4 of 7' } },
    { m: 'hub', a: 'machine-cockpit', s: ['working', 'question', 'question', 'question'], d: { question: '"May I delete the resource group cockpit-fvm2?"' } },
    { m: 'fvm1', a: 'birocode', s: ['working', 'working', 'stuck', 'stuck'], d: { stuck: 'loop says "looping"; last send 34 min ago' } },
    { m: 'fvm1', a: 'msg-platform-agent', s: ['error', 'error', 'error', 'error'], d: { error: 'run errored: build failed twice' } },
    { m: 'fvm2', a: 'phone-agent', s: ['working', 'done', 'done', 'dark'], d: { done: 'last words: "All steps complete, PR opened."', dark: 'fvm2 does not answer' } },
  ];
  let t, seen, passes;
  const q = s => host.querySelector(s);
  const cur = x => x.s[Math.min(t / 30, x.s.length - 1)];
  const clock = () => { const m = 10 * 60 + t; return ('0' + Math.floor(m / 60)).slice(-2) + ':' + ('0' + (m % 60)).slice(-2); };
  function truth() {
    q('#s1clock').textContent = 'Clock: ' + clock();
    q('#s1truth').innerHTML = '<tr><th>Machine</th><th>Agent</th><th>Really</th></tr>' + SCRIPT.map(x => '<tr><td>' + x.m + '</td><td>' + x.a + '</td><td>' + badge(cur(x)) + '</td></tr>').join('');
  }
  function run() {
    passes++; const log = q('#s1log'); log.innerHTML += '<span class="m">' + clock() + ' pass ' + passes + '</span>\n';
    const rows = SCRIPT.map(x => {
      const s = cur(x), k = x.m + '/' + x.a, was = seen[k];
      if (!was || was.s !== s) { seen[k] = { s, since: t, isNew: !!was || s !== 'working' }; log.innerHTML += '  ' + k + ': <span class="' + (s === 'working' ? 'g' : 'y') + '">' + (was ? STATES[was.s][1] + ' → ' : '') + STATES[s][1] + '</span>\n'; }
      else seen[k].isNew = false;
      return { x, s, k, since: seen[k].since, isNew: seen[k].isNew };
    });
    log.scrollTop = 1e6;
    const asleep = rows.filter(r => r.s !== 'working'), order = { r: 0, y: 1, m: 2, g: 3 };
    rows.sort((a, b) => order[STATES[a.s][0]] - order[STATES[b.s][0]] || a.since - b.since);
    const mins = asleep.reduce((n, r) => n + (t - r.since), 0);
    q('#s1rep').innerHTML = '<div style="font-size:15px;margin-bottom:6px"><b>' + clock() + '</b> · ' + (rows.length - asleep.length) + ' working · <b style="color:#f0a09b">' + asleep.length + ' asleep</b> · ' + (mins / 60).toFixed(1) + ' agent-hours lost so far</div>' +
      '<table class="mock"><tr><th>Agent</th><th>Verdict</th><th>Asleep</th><th>Why</th></tr>' + rows.map(r => '<tr><td>' + r.x.a + '<br><small class="mut">' + r.x.m + '</small></td><td>' + badge(r.s) + (r.isNew ? ' <span class="badge y">new</span>' : '') + '</td><td>' + (r.s === 'working' ? '—' : (t - r.since) + ' min') + '</td><td>' + (r.x.d[r.s] || '') + '</td></tr>').join('') + '</table>' +
      '<div class="mut" style="font-size:12px;margin-top:6px">"Asleep" counts from the pass that first saw the stop, so it can be up to one interval short.</div>';
  }
  function reset() { t = 0; seen = {}; passes = 0; q('#s1log').innerHTML = ''; q('#s1rep').innerHTML = '<span class="mut">No pass yet.</span>'; truth(); }
  q('#s1run').onclick = run; q('#s1time').onclick = () => { t += 30; truth(); }; q('#s1reset').onclick = reset; reset();
})();
