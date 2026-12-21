// A live mock of the Babysitter tab in the Management dashboard. Invented fleet, simulated clock.
// Nothing here talks to the harness.
(function () {
  const host = document.querySelector('#tabmock'); if (!host) return;
  const el = (t, c, h) => { const e = document.createElement(t); if (c) e.className = c; if (h != null) e.innerHTML = h; return e; };
  const hm = m => { m = 600 + m; return ('0' + (Math.floor(m / 60) % 24)).slice(-2) + ':' + ('0' + (m % 60)).slice(-2); };
  const dur = m => m < 60 ? m + ' min' : Math.floor(m / 60) + ' h ' + (m % 60) + ' min';

  // ---- the invented fleet: what is REALLY going on at simulated minute m -------------
  // each returns { busy, loop: {kind,status,done,max,detail} | null, msgs: [{at,role,text,read}], dark }
  const turns = (m, every, until, texts) => { const out = []; for (let t = 0, i = 0; t <= Math.min(m, until); t += every, i++) out.push({ at: t, role: 'agent', text: texts[i % texts.length], read: 'mid-task' }); return out; };
  const AGENTS = [
    { m: 'hub', a: 'birocode', at(m) {
        const done = Math.min(10, 6 + Math.floor(m / 25)), capped = done >= 10;
        const msgs = turns(m, 25, 100, ['Step 3 done: endpoint added. Starting step 4.', 'Step 4: tests written, two fail. Fixing.', 'Step 4: one test still fails. Continuing.', 'Step 4 done. Starting step 5 of 7.', 'Step 5 half done: tab renders, data missing.']);
        if (capped) msgs[msgs.length - 1] = { at: 100, role: 'agent', text: 'Step 5 half done: tab renders, data missing. I will continue with the data next.', read: 'mid-task' };
        return { busy: !capped, loop: { kind: 'goal', status: capped ? 'capped' : 'looping', done, max: 10, detail: capped ? 'cap' : null }, msgs };
      } },
    { m: 'hub', a: 'machine-cockpit', at(m) {
        const asked = m >= 40, msgs = turns(m, 20, 20, ['Reading the Azure job scripts.', 'Stop job works. Checking leftovers.']);
        if (asked) msgs.push({ at: 40, role: 'agent', text: 'The old group cockpit-fvm2 still holds a disk and an address. NEEDS_HUMAN: may I delete the resource group cockpit-fvm2?', read: 'asked a question' });
        return { busy: !asked, loop: { kind: 'goal', status: asked ? 'escalate' : 'looping', done: asked ? 3 : 1 + Math.floor(m / 20), max: 20, detail: asked ? 'may I delete the resource group cockpit-fvm2?' : null }, msgs };
      } },
    { m: 'fvm1', a: 'birocode', at(m) { // a deploy at minute 22 cut the turn: the loop still says looping
        return { busy: m < 22, loop: { kind: 'goal', status: 'looping', done: 2, max: 15, detail: null, lastSent: 20 }, msgs: turns(m, 20, 20, ['Merged main. Rebuilding.', 'Build green. Running the browser checks.']) };
      } },
    { m: 'fvm1', a: 'msg-platform-agent', at(m) { // one plain long turn, no loop
        const fin = m >= 70, msgs = [{ at: 0, role: 'you', text: 'Port the WhatsApp adapter to the new queue and open a PR.' }];
        if (fin) msgs.push({ at: 70, role: 'agent', text: 'Done. The adapter runs on the new queue, all 41 tests pass, PR #88 is open.', read: 'says it is done' });
        return { busy: !fin, loop: null, msgs };
      } },
    { m: 'fvm1', a: 'tax-forms', at(m) {
        const err = m >= 55, msgs = turns(m, 18, 36, ['Form A parsed.', 'Form B parsed.', 'Form C: the PDF library throws.']);
        if (err) msgs.push({ at: 55, role: 'agent', text: 'The run ended with an error: exit code 1 (out of memory in the PDF step).', read: 'errored' });
        return { busy: !err, loop: { kind: 'recipe', status: err ? 'error' : 'looping', done: err ? 4 : 1 + Math.floor(m / 18), max: 30, detail: err ? 'the agent\'s run errored' : null }, msgs };
      } },
    { m: 'fvm2', a: 'phone-agent', at(m) {
        if (m >= 150) return { dark: true, busy: false, loop: null, msgs: [] };
        return { busy: true, loop: { kind: 'queue', status: 'looping', done: 1 + Math.floor(m / 15), max: 40, detail: null }, msgs: turns(m, 15, 1e9, ['Queue item done. Taking the next.', 'Tests pass. Committed.', 'Next item: call screen layout.']) };
      } },
  ];
  const V = { working: ['g', 'Working'], question: ['r', 'Needs you'], error: ['r', 'Errored'], capped: ['r', 'Turn limit'], stuck: ['r', 'Stuck'], done: ['y', 'Finished'], dark: ['r', 'Machine dark'] };
  const badge = (k, t) => '<span class="badge ' + k + '">' + t + '</span>';

  // ---- the Babysitter: one pass ---------------------------------------------------------
  let now = 0, playing = true, every = 5, mem = {}, rows = [], tot, lastPass = null, open = null, passLog = [];
  function pass() {
    const p = { reads: 0, model: 0, at: now };
    rows = AGENTS.map(A => {
      const k = A.m + '/' + A.a, s = A.at(now), why = []; let v, reading = '—', how = 'rule';
      p.reads++; // loop state + busy: one read
      if (s.dark) { v = 'dark'; why.push('The machine did not answer the read.'); }
      else {
        p.reads++; // last turns: one read
        const last = s.msgs[s.msgs.length - 1], quiet = last ? now - last.at : 0, L = s.loop;
        why.push('Loop: ' + (L ? L.kind + ', state "' + L.status + '", ' + L.done + ' of ' + L.max + ' turns' : 'none armed') + '. Turn running: ' + (s.busy ? 'yes' : 'no') + '. Last turn: ' + (last ? hm(last.at) : 'none') + '.');
        if (s.busy) { v = 'working'; reading = 'mid-task'; why.push('A turn is running → Working. No model call needed.'); }
        else if (L && L.status === 'escalate') { v = 'question'; why.push('Loop state "escalate" → Needs you. The stop detail is the question.'); }
        else if (L && L.status === 'error') { v = 'error'; why.push('Loop state "error" → Errored.'); }
        else if (L && L.status === 'capped') { v = 'capped'; why.push('Loop state "capped" → Turn limit.'); }
        else if (L && L.status === 'looping' && quiet >= 10) { v = 'stuck'; reading = 'stalled'; why.push('Loop says "looping", no turn running, last turn ' + quiet + ' min ago → Stuck. No model call needed.'); }
        else if (L && L.status === 'looping') { v = 'working'; reading = 'between turns'; why.push('Between two turns of the loop (under 10 min) → Working.'); }
        else { v = 'done'; why.push('No loop, no turn running, the last message is the agent\'s → Finished.'); }
        // the model reads the last words only when they are new, and only for an agent that is not working
        if (v !== 'working' && v !== 'stuck' && last && last.role === 'agent') {
          const old = mem[k];
          if (!old || old.readAt !== last.at) { p.model++; how = 'model, this pass'; why.push('The last words are new since the previous pass → one small model call on the hub reads the last 4 turns.'); }
          else { how = 'model, at ' + hm(old.readPass); why.push('The last words are unchanged → the earlier reading is kept. No model call.'); }
          reading = last.read;
          if (v === 'capped' && reading === 'mid-task') why.push('Reading "mid-task" + Turn limit → the work is unfinished, not done.');
        }
        var lastAt = last ? last.at : null, readAt = last ? last.at : null;
      }
      const old = mem[k];
      const since = old && old.v === v ? old.since : now, isNew = !!old && old.v !== v && v !== 'working';
      mem[k] = { v, since, readAt: v !== 'working' && v !== 'stuck' ? readAt : (old && old.readAt), readPass: how === 'model, this pass' ? now : (old && old.readPass) };
      return { k, A, s, v, reading, how, why, since, isNew, lastAt };
    });
    tot.reads += p.reads; tot.model += p.model; tot.passes++; lastPass = p;
    rows.filter(r => r.isNew).forEach(r => passLog.unshift(hm(now) + '  ' + r.k + ' → ' + V[r.v][1]));
  }

  // ---- render ------------------------------------------------------------------------
  host.innerHTML = `
  <p class="note">A mock of the tab as it would sit in the Management dashboard. The fleet is invented and the clock is simulated: one second is five minutes. Click a row to see the last turns and how the verdict was reached.</p>
  <div class="mgframe">
    <div class="mgtabs"><span>Kanban</span><span>Arch</span><span>Status</span><span>Recurring</span><span>Events</span><span class="on">Babysitter</span><span>Memory</span><span>Settings</span></div>
    <div class="mgbar">
      <span class="sw2 on" id="tmOn">● On</span>
      <span>Every <select id="tmEvery"><option>1</option><option selected>5</option><option>10</option></select> min</span>
      <span id="tmLast"></span>
      <button class="btn" id="tmRun">Run now</button>
      <span style="margin-left:auto" class="simctl">simulation: <button class="btn" id="tmPlay">Pause</button><button class="btn" id="tmReset">Restart day</button> <b id="tmClock"></b></span>
    </div>
    <div class="tiles" id="tmTiles"></div>
    <div class="scroll"><table class="mgt" id="tmTable"></table></div>
    <div class="row" style="margin-top:12px">
      <div class="box" style="flex:1;min-width:260px"><h3>What changed</h3><div class="log" id="tmLog" style="min-height:90px;margin-top:0"></div></div>
      <div class="box" style="flex:1;min-width:260px"><h3>What the Babysitter has cost today</h3><table class="todo" id="tmCost"></table></div>
    </div>
  </div>

  <h2>What one pass does to one agent</h2>
  <div class="pass">
    <div class="ps"><b>1</b>Read the loop<small>state, turns done, limit, stop reason, is a turn running.<br><i>Hub agent: the loop file on disk. Other machine: one request to that harness.</i></small></div><div class="ar">→</div>
    <div class="ps"><b>2</b>Read the last 4 turns<small>each with its time.<br><i>Read from the saved conversation. The agent is not prompted.</i></small></div><div class="ar">→</div>
    <div class="ps"><b>3</b>Verdict by rule<small>working, needs you, errored, turn limit, stuck, finished, machine dark. Free.</small></div><div class="ar">→</div>
    <div class="ps new"><b>4</b>Only if the last words are new<small>one small model call on the hub: completed, mid-task, asked a question, blocked, errored. Skipped while the agent works.</small></div><div class="ar">→</div>
    <div class="ps ok"><b>5</b>Write the row<small>verdict, reading, "asleep since"</small></div>
  </div>

  <div class="grid2">
    <div class="box"><h3>Does it disturb the agent?</h3><table class="todo">
      <tr><td>New message in the agent's conversation</td><td>${badge('g', 'never')}</td></tr>
      <tr><td>Takes the agent's run slot</td><td>${badge('g', 'never')}</td></tr>
      <tr><td>Uses the agent's tokens or context</td><td>${badge('g', 'never')}</td></tr>
      <tr><td>Load on the other machine</td><td>two small read requests per agent per pass</td></tr>
      <tr><td>Model calls</td><td>on the hub only, one per agent per <b>new</b> stop, not per pass</td></tr></table></div>
    <div class="box"><h3>What exists for this today, from the code</h3><table class="todo">
      <tr><td>Read the last turns, with times</td><td>${badge('g', 'exists')} the arch's "read transcript". Local: reads the saved conversation. Other machine: one read request. <code>Services/Arch/ArchAgentService.cs</code>, <code>FleetClient.cs</code></td></tr>
      <tr><td>Read a loop on another machine</td><td>${badge('g', 'exists')} <code>FleetClient.cs</code> (peer loops)</td></tr>
      <tr><td>A small model call that reads last words</td><td>${badge('g', 'exists')} the Policeman's reader: no tools, no repo, fixed question. <code>Services/Policeman/CliCardReader.cs</code></td></tr>
      <tr><td>Limits of the reader today</td><td>${badge('y', 'to solve')} only agents the arch manages; an agent you have claimed is refused; every read is written to the arch's audit log.</td></tr>
      <tr><td>Time a turn <i>started</i></td><td>${badge('y', 'not checked')} I confirmed a time per message, not a start and end per turn.</td></tr></table></div>
  </div>`;

  const q = s => host.querySelector(s);
  function draw() {
    q('#tmClock').textContent = hm(now);
    q('#tmLast').innerHTML = lastPass ? 'Last pass ' + hm(lastPass.at) + ' · next ' + hm(lastPass.at + every) : '';
    const asleep = rows.filter(r => r.v !== 'working'), red = asleep.filter(r => V[r.v][0] === 'r');
    const lost = asleep.reduce((n, r) => n + now - r.since, 0);
    q('#tmTiles').innerHTML = [[rows.length - asleep.length, 'working', 'g'], [red.length, 'need attention', 'r'], [asleep.length - red.length, 'finished, nothing next', 'y'], [(lost / 60).toFixed(1) + ' h', 'agent-hours asleep', 'r']]
      .map(t => '<div class="tile"><b class="' + t[2] + '">' + t[0] + '</b><span>' + t[1] + '</span></div>').join('');
    const ord = { r: 0, y: 1, g: 2 }, list = rows.slice().sort((a, b) => ord[V[a.v][0]] - ord[V[b.v][0]] || a.since - b.since);
    const tb = q('#tmTable'); tb.innerHTML = '<tr><th>Agent</th><th>State</th><th>What is going on</th><th>Loop</th><th>Last turn</th><th>Asleep for</th></tr>';
    list.forEach(r => {
      const L = r.s.loop, pct = L ? Math.round(L.done / L.max * 100) : 0;
      const tr = el('tr', 'r' + (open === r.k ? ' open' : ''),
        '<td><b>' + r.A.a + '</b><br><small>' + r.A.m + '</small></td>' +
        '<td>' + badge(V[r.v][0], V[r.v][1]) + (r.isNew ? ' ' + badge('y', 'new') : '') + '</td>' +
        '<td>' + r.reading + (r.v === 'question' ? '<br><small>"' + L.detail + '"</small>' : '') + '<br><small class="how">' + r.how + '</small></td>' +
        '<td>' + (r.s.dark ? '—' : L ? L.kind + ' · ' + L.status + '<div class="lp"><div style="width:' + pct + '%"></div></div><small>' + L.done + ' of ' + L.max + ' turns</small>' : '<small>none armed</small>') + '</td>' +
        '<td>' + (r.lastAt == null ? '—' : hm(r.lastAt) + '<br><small>' + dur(now - r.lastAt) + ' ago</small>') + '</td>' +
        '<td>' + (r.v === 'working' ? '—' : '<b>' + dur(now - r.since) + '</b><br><small>since ' + hm(r.since) + '</small>') + '</td>');
      tr.onclick = () => { open = open === r.k ? null : r.k; draw(); };
      tb.append(tr);
      if (open === r.k) {
        const d = el('tr', 'det'), td = el('td'); td.colSpan = 6;
        td.innerHTML = '<div class="row"><div style="flex:1.2;min-width:280px"><h4>Last turns (read, not asked)</h4>' +
          (r.s.msgs.slice(-4).map(m => '<div class="turn ' + m.role + '"><small>' + hm(m.at) + ' · ' + m.role + '</small>' + m.text + '</div>').join('') || '<small>nothing could be read</small>') +
          '</div><div style="flex:1;min-width:260px"><h4>How this was decided</h4><ol>' + r.why.map(w => '<li>' + w + '</li>').join('') + '</ol></div></div>';
        d.append(td); tb.append(d);
      }
    });
    q('#tmLog').innerHTML = passLog.slice(0, 12).map(l => '<span class="y">' + l + '</span>').join('\n') || '<span class="m">nothing yet</span>';
    q('#tmCost').innerHTML = '<tr><td>Passes</td><td><b>' + tot.passes + '</b></td></tr><tr><td>Read requests</td><td><b>' + tot.reads + '</b> <small>(this pass: ' + (lastPass ? lastPass.reads : 0) + ')</small></td></tr>' +
      '<tr><td>Model calls on the hub</td><td><b>' + tot.model + '</b> <small>(this pass: ' + (lastPass ? lastPass.model : 0) + ')</small></td></tr><tr><td>Prompts sent to agents</td><td><b style="color:#7fe0ad">0</b></td></tr>';
    q('#tmPlay').textContent = playing ? 'Pause' : 'Play';
  }
  function reset() { now = 0; mem = {}; passLog = []; open = null; tot = { reads: 0, model: 0, passes: 0 }; pass(); draw(); }
  q('#tmRun').onclick = () => { pass(); draw(); };
  q('#tmPlay').onclick = () => { playing = !playing; draw(); };
  q('#tmReset').onclick = () => { playing = true; reset(); };
  q('#tmEvery').onchange = e => { every = +e.target.value; draw(); };
  reset();
  setInterval(() => {
    if (!playing || !host.classList.contains('on')) return;
    if (now >= 720) { playing = false; return draw(); }
    now += 5; if (!lastPass || now - lastPass.at >= every) pass(); draw();
  }, 1000);
})();
