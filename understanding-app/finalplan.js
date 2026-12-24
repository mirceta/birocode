// The final plan, made as easy to judge as I can make it — and honest about where it does NOT help.
// The Operator's own success story of 2026-12-24 (a goal conversation that updated the VM-lab agent
// on four machines and tested the fleet, unattended for five hours) is the reference case: the plan
// keeps that path and adds a second one beside it. Timings in the stories are illustrative; the
// request counts are this hub's real history, sorted by hand.
(function () {
  const host = document.querySelector('#t-final'); if (!host) return;
  const $ = (s) => document.querySelector(s);
  const P = (c, t) => `<span class="pill ${c}">${t}</span>`;
  const panel = (title, body, note, cls = '') => `<section class="panel ${cls}"><h2>${title}</h2>${note ? `<p class="note">${note}</p>` : ''}${body}</section>`;
  const table = (head, rows, cls = '') => `<div class="scroll"><table class="t ${cls}"><tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</table></div>`;
  const stars = (n) => `<span class="stars s${n}" title="${n} of 5">${'★'.repeat(n)}<i>${'★'.repeat(5 - n)}</i></span>`;
  const step = (n, title, items) => `<div class="fstepbox"><div class="fsn">${n}</div><div><b>${title}</b><ul>${items.map((x) => `<li>${x}</li>`).join('')}</ul></div></div>`;

  // ---------------------------------------------------------------- content
  const JOBS = [
    ['Ask one agent one question', 'Which SQL Server runs on razvoj2016?', [2, 2, 5], 'fast'],
    ['One clear task for one named agent', 'Add an endpoint; done when the PR is open', [2, 3, 5], 'fast'],
    ['Three independent tasks for three agents', 'The same change in three repos', [1, 3, 5], 'fast'],
    ['A bug or task for the harness\'s own agent', 'Queue-loop prompts are not shown in the dock', [3, 2, 5], 'fast'],
    ['Several steps where each depends on the last', 'Update four machines, join them to a coordinator, then test the fleet', [2, 5, 2], 'goal'],
    ['Work that needs driving for hours or days', 'Keep going until three concurrent runs are proven', [1, 5, 1], 'goal'],
    ['Nobody knows yet who should do it', 'Find a machine that can host this', [4, 4, 1], 'goal'],
    ['Move a file between machines', 'Send the database dump to another hub', [4, 3, 2], 'arch'],
  ];
  const DIMS = [
    ['Effort to start it', [3, 2, 5], 'Today you tell an agent to "send an arch request" and explain the whole plan; with the fast lane the agent writes one brief per agent and you click'],
    ['The other agent gets your exact words', [1, 2, 5], 'The arch chat rewrites once, a goal conversation twice; the fast lane not at all'],
    ['Runs for hours without you', [2, 5, 3], 'This is what the goal conversation is for, and it is the best at it'],
    ['Decides the next step by itself', [3, 5, 1], 'The fast lane delivers and returns; it does not think'],
    ['Time until the other agent starts', [2, 2, 5], 'Minutes of model turns today; seconds when it is delivered as written'],
    ['You can see where it is', [2, 3, 5], 'A row per brief with its state, against reading two conversations'],
    ['Cost in model turns to carry it', [3, 1, 5], 'About two, about six, and none'],
    ['Works when the other agent is busy', [2, 4, 5], 'The goal conversation retries on its timer; the fast lane waits and delivers'],
    ['Already built and proven here', [5, 5, 1], 'Today\'s two ways work. The fast lane is a plan'],
  ];
  const LANES = ['To the arch chat', 'Drive as goal', 'Send as written'];

  host.innerHTML =
    `<section class="panel phead"><div><div class="pn">The plan after five rounds of critique</div><h2>Keep what worked today. Add a fast lane beside it.</h2><p class="lead">What you saw on 24 December, one prompt, one approval, five hours later four machines updated and the fleet tested, is the goal conversation doing exactly what it is good at. <b>The plan does not touch that.</b> It adds a second, shorter path for the other kind of request: "this agent should do exactly this".</p></div><div class="prank">one new path<br><b>nothing removed</b></div></section>` +

    panel('Two lanes, and which job takes which', `<div class="lanes2">
        <div class="lane2 goal"><h3>The coordinator lane · stays as it is</h3><div class="lflow"><span>You tell an agent</span><i>→</i><span>request</span><i>→</i><span>you approve</span><i>→</i><span class="hl">a goal conversation plans, sends, checks, decides, repeats</span><i>→</i><span>done</span></div><p>For jobs where somebody has to decide the next step along the way. Your VM-lab fleet job is this.</p></div>
        <div class="lane2 fast"><h3>The fast lane · new</h3><div class="lflow"><span>You tell an agent</span><i>→</i><span>one brief per agent</span><i>→</i><span>you approve the exact text</span><i>→</i><span class="hl">delivered word for word when that agent is free</span><i>→</i><span>its answer comes back</span></div><p>For jobs where the asking agent already knows who should do what. No arch rewrite, no goal conversation.</p></div></div>
      <div class="decide"><b>How to tell them apart:</b> does somebody need to decide what happens next while the job runs? <span class="pill y">Yes → coordinator lane</span> <span class="pill g">No → fast lane</span></div>`) +

    `<section class="panel demo"><h2>Try it · three jobs, both ways, side by side</h2><p class="note">Pick a job and press Play. The third one is your own job from 24 December. Minutes are illustrative; the steps are how each path really works.</p><div id="fpRace"></div></section>` +

    panel('Which lane is better for which job', `<div class="scroll"><table class="t cmp"><tr><th>The job</th><th>For example</th>${LANES.map((l, i) => `<th class="wh${i === 2 ? ' mine' : ''}">${l}${i === 2 ? '<small>new</small>' : '<small>today</small>'}</th>`).join('')}<th>Use</th></tr>${JOBS.map((j) => `<tr><td>${j[0]}</td><td class="why">${j[1]}</td>${j[2].map((v) => `<td>${stars(v)}</td>`).join('')}<td>${j[3] === 'fast' ? P('g', 'fast lane') : j[3] === 'goal' ? P('y', 'coordinator') : P('b', 'the arch, as today')}</td></tr>`).join('')}</table></div>`,
      'Stars are my judgment. The point of the table: each lane wins somewhere, and the fast lane loses badly on exactly the kind of job that impressed you.') +

    panel('The same three ways, quality by quality', `<div class="scroll"><table class="t cmp"><tr><th>What matters</th>${LANES.map((l, i) => `<th class="wh${i === 2 ? ' mine' : ''}">${l}</th>`).join('')}<th>Why</th></tr>${DIMS.map((d) => `<tr><td>${d[0]}</td>${d[1].map((v) => `<td>${stars(v)}</td>`).join('')}<td class="why">${d[2]}</td></tr>`).join('')}<tr class="total"><td>Total, out of ${DIMS.length * 5}</td>${[0, 1, 2].map((i) => `<td><b>${DIMS.reduce((a, d) => a + d[1][i], 0)}</b></td>`).join('')}<td class="why">Not a ranking of which to keep. The fast lane scores highest on what is easy to measure and lowest on the two rows that made your five-hour job possible</td></tr></table></div>`) +

    panel('How much of your real traffic would take the fast lane', `<div id="fpTraffic"></div>`, 'All 43 requests your agents have made on this hub, sorted by me into what each one needed. A few may be misfiled.') +

    panel('What it costs to carry one simple hand-over', `<div class="cols"><div><h3>Steps from "do this" to the other agent starting</h3><div id="fpSteps"></div></div><div><h3>Model turns spent only on carrying the message</h3><div id="fpTurns"></div></div></div>`, 'For a single clear task to one named agent. Read from how each path works; not timed.') +

    panel('Your job of 24 December, honestly', table(['', 'What happened', 'What the plan would change'], [
      ['The start', 'You told an agent to send an arch request and explained the whole plan. The request store shows that job\'s request written five times between 23 Dec 18:13 and 24 Dec 10:23 before the run you describe', 'The approve card appears in the dock where you are, so no trip to another tab. The rewriting is not solved by this plan'],
      ['The run', 'A goal conversation drove four machines for five hours without you and tested the fleet', '<b>Nothing.</b> This is the coordinator lane and it stays exactly as it is'],
      ['Would the fast lane have done it?', '—', '<b>No, and worse.</b> After each agent replied, somebody would have had to decide the next step. That would have been you, clicking, or nobody'],
      ['Following it', 'You came back after five hours and it was done', 'Rows with a state, if you wanted to look in between'],
    ]), 'I am assuming the five lab-fleet requests in the store are the job you mean.') +

    panel('So what do you actually gain', table(['Gain', 'How big', 'For which requests'], [
      ['The other agent gets your agent\'s exact words', stars(5), 'About 17 of 43: plain hand-overs and questions'],
      ['No goal conversation spun up to carry one message', stars(5), 'The same 17'],
      ['You approve where you are, on the exact text', stars(4), 'All requests, both lanes'],
      ['You can see where each hand-over is', stars(4), 'Fast-lane requests'],
      ['An agent can check another agent\'s state without prompting it', stars(3), 'Any agent, any time'],
      ['Your five-hour unattended orchestration', stars(1), 'Unchanged. It already works'],
    ]), 'I was asked to convince you this will help massively. My honest claim is narrower: it removes the cumbersome part for the simple requests, which are about 40% of what your agents ask, and it does nothing for the job that impressed you, because that job needs no fixing.') +

    panel('What gets built, in order', step('0', 'One fleet upgrade, nothing visible', ['Every machine learns the new request fields and the extra state the hub needs. Done once; every later step is a deploy on the hub only']) +
      step('1', 'Send as written, and see where it is', ['A request can carry up to 5 briefs, each for a named agent', '"Send as written" becomes the default approve action for those', 'Busy agent: the brief waits and is delivered when it is free', 'Every row shows its state']) +
      step('2', 'Approve where you are', ['The approve card appears in the dock of the agent that asked. For every request, in both lanes']) +
      step('3', 'The answer comes back', ['The other agent\'s own reply is stored and passed once to the agent that asked'])) +

    panel('Risks, said plainly', table(['Risk', 'Why I accept it'], [
      ['Nothing re-reads the brief before it reaches the other agent', 'Today the arch rewrote it unseen. Now you approve the exact words'],
      ['The reply starts a turn in the asking agent without a second click', 'Today the arch\'s retelling did the same. Once per request, and you can switch it off'],
      ['An agent might use the fast lane for a job that needs a coordinator', 'Then it stalls after the first replies and you see it on the rows. The tool text tells agents which lane fits'],
      ['It is a plan, not a working system', 'Today\'s two ways are proven here. This would have to earn that'],
    ])) +

    panel('If you would rather not change anything yet', `<p>That is a reasonable choice, and step 2 alone is worth considering on its own: the approve card in the dock where you are. It changes nothing about how requests or goal conversations work, it removes the trip to the Requests tab, and it can be built without the fleet upgrade for requests made on the hub.</p>`);

  // ---------------------------------------------------------------- traffic chart (real data)
  const TR = [['Fast lane: plain hand-overs and questions', 17, 'var(--op)'], ['Coordinator lane: needed driving or decisions', 12, 'var(--arch)'], ['File moves between machines (the arch\'s job)', 7, 'var(--a)'], ['Needed you or an admin', 7, '#5b6b7d']];
  $('#fpTraffic').innerHTML = `<div class="stack tall">${TR.map((t) => `<div style="width:${(t[1] / 43) * 100}%;background:${t[2]}" title="${t[0]}: ${t[1]}">${t[1]}</div>`).join('')}</div>` + TR.map((t) => `<div class="hbar"><div>${t[0]}</div><div class="tr"><div style="width:${(t[1] / 17) * 100}%;background:${t[2]}"></div></div><div>${t[1]} · ${Math.round((t[1] / 43) * 100)}%</div></div>`).join('') +
    '<p class="note" style="margin-top:8px">So the fast lane is for roughly two requests in five. The coordinator lane, which you saw work, carries more than a quarter and keeps doing so.</p>';
  const bars = (el, rows, max) => { $(el).innerHTML = rows.map((r) => `<div class="hbar"><div>${r[0]}</div><div class="tr"><div style="width:${(r[1] / max) * 100}%;background:${r[2]}"></div></div><div>${r[1]}</div></div>`).join(''); };
  bars('#fpSteps', [['To the arch chat', 6, 'var(--arch)'], ['Drive as goal', 7, 'var(--bad)'], ['Send as written', 3, 'var(--op)']], 7);
  bars('#fpTurns', [['To the arch chat', 2, 'var(--arch)'], ['Drive as goal', 6, 'var(--bad)'], ['Send as written', 0, 'var(--op)']], 6);

  // ---------------------------------------------------------------- the race demo
  // each event: [minute, text, kind]  kind: w wait · t model turn · c your click · g good · x problem
  const STORY = [
    { name: 'One clear task for one agent', sub: '"Get web-flow-autodev to add this endpoint. Done when the PR is open."',
      a: { title: 'Today · drive as goal', ev: [[0, 'Your agent writes a request in its own words', 't'], [1, 'You go to the Requests tab and approve', 'c'], [2, 'The arch reads it and opens a goal conversation', 't'], [3, 'The goal conversation writes its own prompt for the other agent', 't'], [4, 'The other agent works', 'w'], [24, 'It is finished. The goal conversation is still waiting for its 5-minute timer', 'w'], [28, 'It reads the transcript', 't'], [29, 'It tells the arch chat, which tells your agent', 't'], [30, 'Your agent gets a retelling of the result', 'g']], tot: { min: 30, clicks: 1, turns: 6, rew: 2 } },
      b: { title: 'Fast lane · send as written', ev: [[0, 'Your agent writes one brief for the other agent', 't'], [1, 'The card appears in the dock you are in. You click', 'c'], [1, 'Delivered word for word', 'g'], [1, 'The other agent works', 'w'], [21, 'Its own reply is stored and passed back', 'g']], tot: { min: 21, clicks: 1, turns: 0, rew: 0 } },
      verdict: ['g', 'The fast lane is plainly better here: same click, nine minutes sooner, no rewriting, six model turns saved.'] },
    { name: 'Three tasks for three agents, one of them busy', sub: '"Make this change in prg, in msg-platform-agent and in web-flow-autodev."',
      a: { title: 'Today · drive as goal', ev: [[0, 'Your agent writes a request describing all three', 't'], [1, 'You approve in the Requests tab', 'c'], [2, 'The arch opens a goal conversation', 't'], [3, 'It writes three prompts in its own words', 't'], [4, 'Two agents start. The third is busy: the send is refused', 'x'], [9, 'Timer. It tries the third again: still busy', 't'], [14, 'Timer again', 't'], [64, 'The third is free at last and gets its prompt', 't'], [84, 'All three done; it reads three transcripts and retells them', 't'], [86, 'Your agent gets one summary', 'g']], tot: { min: 86, clicks: 1, turns: 15, rew: 2 } },
      b: { title: 'Fast lane · send as written', ev: [[0, 'Your agent writes three briefs', 't'], [1, 'One card shows all three in full. One click', 'c'], [1, 'Two delivered. The third waits: its agent is busy', 'w'], [21, 'Two answered. The row group says "2 of 3"', 'g'], [61, 'The third agent is free: delivered, no click', 'g'], [81, 'Third answered. Your agent gets all three replies', 'g']], tot: { min: 81, clicks: 1, turns: 0, rew: 0 } },
      verdict: ['g', 'About the same clock time, because the busy agent sets it. The difference is fifteen model turns and three rewritten prompts against none, and that you can see "2 of 3" on the way.'] },
    { name: 'Your job of 24 December: four machines, then test the fleet', sub: '"Update the VM-lab agent on four computers, add them as workers to the coordinator, prove it can spawn and destroy VMs."',
      a: { title: 'Today · drive as goal', ev: [[0, 'Your agent writes the request with the whole plan', 't'], [3, 'You approve', 'c'], [5, 'The goal conversation plans the order', 't'], [10, 'It tells four agents to update', 't'], [60, 'It checks each, finds one failed, sends it again', 't'], [120, 'It joins them to the coordinator one by one', 't'], [200, 'It starts the fleet test and waits', 't'], [290, 'It reads the result and declares the goal reached', 't'], [300, 'You come back. It is done', 'g']], tot: { min: 300, clicks: 1, turns: 40, rew: 2 } },
      b: { title: 'Fast lane · send as written', ev: [[0, 'Your agent writes four briefs: "update yourself"', 't'], [1, 'You click once', 'c'], [50, 'Four replies come back. One says it failed', 'x'], [50, 'Nobody decides what to do about the failure', 'x'], [50, 'Your agent is woken, writes new briefs. Those need another click', 'x'], [300, 'You come back. It is waiting for you at step two', 'x']], tot: { min: 300, clicks: 4, turns: 0, rew: 0 } },
      verdict: ['y', 'Here today\'s way wins, clearly. This job needs something that decides the next step, and that is what a goal conversation is. The plan keeps it and would not send this job down the fast lane.'] },
  ];
  const KW = { w: ['w', ''], t: ['t', 'model turn'], c: ['c', 'you'], g: ['g', ''], x: ['x', 'stuck'] };
  $('#fpRace').innerHTML = `<div class="controls">${STORY.map((s, i) => `<button class="btn" data-s="${i}">${i + 1} · ${s.name}</button>`).join('')}<button class="btn pri" id="fpPlay">▶ Play</button><span class="counter">clock <b id="fpClock">0</b> min</span></div><div class="sub2" id="fpSub"></div><div class="cols"><div id="fpA"></div><div id="fpB"></div></div><div class="verdict" id="fpV"></div>`;
  let cur = 0, timer = null;
  const fmt = (m) => (m >= 60 ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}` : `${m} min`);
  const col = (id, side, upto, done) => {
    $(id).innerHTML = `<h3>${side.title}</h3>` + side.ev.map((e) => `<div class="rev ${KW[e[2]][0]}${e[0] <= upto ? ' on' : ''}"><span class="rt">${fmt(e[0])}</span><span class="rx">${e[1]}</span>${KW[e[2]][1] ? `<span class="tag2 ${KW[e[2]][0]}">${KW[e[2]][1]}</span>` : ''}</div>`).join('') +
      `<div class="rtot${done ? ' on' : ''}"><span><b>${fmt(side.tot.min)}</b> to done</span><span><b>${side.tot.clicks}</b> click${side.tot.clicks === 1 ? '' : 's'}</span><span><b>${side.tot.turns}</b> model turns carrying it</span><span><b>${side.tot.rew}</b> rewrites of your words</span></div>`;
  };
  const draw = (upto, done) => { const s = STORY[cur]; $('#fpSub').textContent = s.sub; $('#fpClock').textContent = Math.min(upto, Math.max(s.a.tot.min, s.b.tot.min)); col('#fpA', s.a, upto, done); col('#fpB', s.b, upto, done); $('#fpV').className = 'verdict' + (done ? ' ' + (s.verdict[0] === 'g' ? 'ok' : 'warn') : ''); $('#fpV').textContent = done ? s.verdict[1] : 'Press Play.'; document.querySelectorAll('#fpRace [data-s]').forEach((b) => b.classList.toggle('pri', +b.dataset.s === cur)); };
  const play = () => { clearInterval(timer); const s = STORY[cur]; const end = Math.max(s.a.tot.min, s.b.tot.min); const times = [...new Set([...s.a.ev, ...s.b.ev].map((e) => e[0]))].sort((x, y) => x - y); let i = 0; draw(-1, false); timer = setInterval(() => { if (i >= times.length) { clearInterval(timer); draw(end, true); return; } draw(times[i++], false); }, 650); };
  document.querySelectorAll('#fpRace [data-s]').forEach((b) => { b.onclick = () => { clearInterval(timer); cur = +b.dataset.s; draw(-1, false); }; });
  $('#fpPlay').onclick = play; draw(-1, false);
})();
