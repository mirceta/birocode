// Three proposals for the three anti-patterns that hurt most. Suggestions only: nothing here is
// decided or built. File names are where the change would land, read from this repo. The 43
// requests in proposal 2 are this hub's real request history (titles shortened), sorted into
// kinds by hand; the other demos are illustrations.
(function () {
  const host = document.querySelector('#t-prop'); if (!host) return;
  const el = (t, c, h) => { const e = document.createElement(t); if (c) e.className = c; if (h != null) e.innerHTML = h; return e; };
  const $ = (s) => document.querySelector(s);
  const P = (c, t) => `<span class="pill ${c}">${t}</span>`;
  const panel = (title, body, note, cls = '') => `<section class="panel ${cls}"><h2>${title}</h2>${note ? `<p class="note">${note}</p>` : ''}${body}</section>`;
  const table = (head, rows) => `<div class="scroll"><table class="t"><tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</table></div>`;
  const tiles = (list) => `<div class="tiles">${list.map((t) => `<div class="tile"><b>${t[0]}</b><span>${t[1]}</span></div>`).join('')}</div>`;
  const flow = (title, cls, steps) => `<div class="flowcol ${cls}"><h3>${title}</h3>${steps.map((s, i) => `<div class="fstep ${s[1] === 'code' ? 'bycode' : s[1] || ''}"><span class="n">${i + 1}</span>${s[0]}${s[1] === 'turn' ? '<span class="tag turn">model turn</span>' : s[1] === 'wait' ? '<span class="tag wait">wait</span>' : s[1] === 'human' ? '<span class="tag human">you</span>' : s[1] === 'code' ? '<span class="tag bycode">harness code</span>' : ''}</div>`).join('')}</div>`;
  const head = (n, title, line, rank) => `<section class="panel phead"><div><div class="pn">Proposal ${n}</div><h2>${title}</h2><p class="lead">${line}</p></div><div class="prank">${rank}</div></section>`;
  const H = {}, D = {};

  // =========================== 1 · hand out directly ==========================================
  H.p1 = head(1, 'How agents hand work to each other, and where you approve', 'One system with two halves. The agent that understands the task writes the brief and the harness delivers it word for word. On the way, every hand-out passes one gate, where your rule for that kind of request decides: deliver, ask you, or refuse.', 'fixes rank 1 and rank 2<br><b>The mailman · Approve everything</b>') +
    panel('The whole path on one line', `<div class="pipe">
        <div class="pstep"><b>1 · An agent hands out</b><small>one brief per agent: what, where, done when</small></div><div class="parrow">→</div>
        <div class="pstep gate"><b>2 · The gate</b><small>the kind comes from the tool used; your rule for that kind decides</small><div class="gates"><span class="pill g">deliver and log</span><span class="pill y">to you, as a row</span><span class="pill r">refuse, with a reason</span></div></div><div class="parrow">→</div>
        <div class="pstep"><b>3 · A card</b><small>the brief, word for word, on the Kanban</small></div><div class="parrow">→</div>
        <div class="pstep"><b>4 · Delivery</b><small>by the harness, when that agent is free</small></div><div class="parrow">→</div>
        <div class="pstep"><b>5 · The report</b><small>status, summary, a pointer; read without prompting anyone</small></div></div>
      <p class="note" style="margin-top:10px">Part A below is steps 1, 3, 4 and 5: how the work travels. Part B is step 2: the gate. They are one proposal because either half alone is wrong: A without B lets agents send each other work without you; B without A only makes today's slow path a little faster.</p>`) +
    `<h2 class="part">Part A · How the work travels</h2>` +
    panel('Now, and after', `<div class="flows">${flow('Today', 'now', [
      ['I write a request to the arch, describing the task', ''], ['It waits on the Requests tab', 'wait'], ['You read it and approve', 'human'], ['The arch reads my request and forms its own idea of the task', 'turn'],
      ['The arch opens a goal conversation, with its own wording', 'turn'], ['The goal conversation writes a prompt for the other agent', 'turn'], ['The other agent works', 'turn'],
      ['The goal conversation waits for its timer, then reads the transcript', 'wait'], ['It retells the result to the arch chat, which may tell me', 'turn'], ['I get a new prompt, hours later', 'turn'],
    ])}${flow('Proposed', 'after', [
      ['I call <code>hand_out</code> with one brief per agent: what, where, done when', ''], ['Each brief becomes a card on the Kanban, word for word', 'code'], ['The gate: your rule for this kind delivers it, or it comes to you as a row in a list (Part B)', 'human'],
      ['The harness delivers each brief when that agent is free', 'code'], ['The other agent works, then calls <code>report_task</code>: status, summary, a pointer to the result', 'turn'], ['I call <code>task_status</code> whenever I want: read from the board, nobody is prompted', 'code'],
    ])}</div>${tiles([['10 → 6', 'steps'], ['6 → 1', 'model turns per task'], ['3 → 0', 'retellings of the brief'], ['0', 'prompts sent to check status']])}`) +
    panel('Five ways to hand out work, compared', `<p class="lead">Your idea, "send it directly and wait for the answer", is not the weaker one. It is what Anthropic does most of the time. The board is their answer to the cases where waiting breaks.</p><div id="cmp"></div>`,
      'Stars are my judgment for <b>our</b> harness (long-lived agents on separate machines, turns that run for hours), not a measurement. Click a column heading to read what that way is.') +
    `<section class="panel demo"><h2>Try it · where each way breaks</h2><p class="note">Pick a situation and see what happens to the agent that handed the work out.</p><div id="cmpdemo"></div></section>` +
    panel('What Anthropic says about waiting', `<div class="cols"><div class="quote">"waiting for each set of subagents to complete before proceeding"<span class="qsrc">How they run their own research system · read from the page</span></div><div class="quote">"Synchronous execution creates bottlenecks." … "the entire system can be blocked while waiting for a single subagent to finish searching."<span class="qsrc">The same post, on its weakness · read from the page</span></div></div>
      <p class="note" style="margin-top:10px">They wait, they name the cost of waiting, and they say going fully asynchronous "adds challenges in result coordination, state consistency, and error propagation". The shared task list is what their agent teams and their C-compiler experiment use so that a result has somewhere to land when nobody is waiting for it.</p>`) +
    panel('So the proposal changes: the board, with your waiting on top', table(['', 'What it means'], [
      ['One mechanism', '<code>hand_out</code> always writes the card. The card is the record, whoever waits or does not'],
      ['Waiting is an option on it', '<code>hand_out(…, wait: 10 min)</code>: if the other agent is free and reports within that time, the result comes back <b>as the tool\'s answer</b> and I carry on with my context intact. That is your idea'],
      ['If it takes longer', 'The call returns "still working, task id X". I leave a note and end my turn; the result is on the card when I am next prompted. Nothing is lost'],
      ['If the harness restarts while I wait', 'My turn is gone, but the card and the other agent\'s report are not'],
    ]), 'This is the "Board, and wait when it is short" column in the table above. I think it is better than either idea alone.') +
    `<section class="panel demo"><h2>Try it · hand out three tasks</h2><p class="note">Three briefs to three agents on three machines. Press "Hand out", approve, and watch the cards. Then press "Check status" as often as you like. The timing is simulated.</p><div id="d-p1"></div></section>` +
    panel('What has to be built for Part A', table(['Piece', 'What it does', 'Where it lands', 'Size'], [
      ['<code>task_status</code> tool', 'For the sender: state, last report and how long idle, for the tasks it handed out. Reads the board and the Babysitter report', '<code>Services/Agents/RepoAgentMcpServer.cs</code>, <code>RepoAgentToolbox</code>', 'small'],
      ['<code>report_task</code> tool', 'For the receiver: status (done / blocked / needs input), a short summary, a pointer to the result in the hub file system. Extends today\'s <code>report_leg</code>', 'same files; stored on the card in <code>Services/TaskGraph/TaskGraphService.cs</code>', 'small'],
      ['<code>hand_out</code> tool', 'One call, several briefs. Each becomes a Kanban card assigned to the named agent, with the brief kept verbatim and a "handed out by" stamp', 'same files', 'medium'],
      ['A dispatcher in code', 'Delivers an approved brief when the target is free. Today the arch does this in a model turn ("dispatch every task that is awaitingDispatch")', 'new small service beside <code>Services/TaskGraph/TaskVerification.cs</code>; uses the existing send path', 'medium'],
      ['The card shows brief and report', 'So you read the exact words that were sent and the exact words that came back', '<code>client/src/components/taskgraph/KanbanBoard.jsx</code>', 'small'],
      ['The arch\'s rulebook loses its dispatch duty', 'One duty less to describe', 'role prompt in <code>ArchAgentService.cs</code>', 'small'],
    ]), 'Everything in the "where" column exists today; the proposal adds to it.') +
    panel('What stays exactly as it is', table(['Rule', 'Why it is kept'], [
      ['A brief is delivered only to an agent that is free, not on your branch, on a machine that allows sends', 'The existing send path already checks all of this; the dispatcher goes through it'],
      ['One writer per checkout', 'A handed-out task is a prompt like any other and waits for the run slot'],
      ['You see everything', 'Every hand-out is a Kanban card before it is a prompt'],
      ['The arch still exists', 'For "I don\'t know who should do this", and for you'],
      ['<code>request_arch</code> still exists', 'For things that are not a task for a named agent'],
    ])) +
    panel('The order to build it in, both parts together', table(['Step', 'You get', 'Risk'], [
      ['1 · <code>task_status</code>', 'An agent can follow its own requests and hand-outs without asking anyone', 'none: read only'],
      ['2 · <code>report_task</code>', 'Results come back as a status and a pointer, not as prose somebody has to read', 'low'],
      ['3 · Kinds and the list view (Part B)', 'Approving takes seconds, before hand-out makes it frequent', 'low'],
      ['4 · <code>hand_out</code>, still dispatched by the arch', 'Briefs go onto the board in the sender\'s words; the arch no longer rewrites them', 'low'],
      ['5 · The rule table (Part B)', 'Harmless kinds stop waiting for you', 'low, if it starts strict'],
      ['6 · The dispatcher in code', 'No arch turn at all for delivery', 'medium: it sends prompts by itself, so it needs the cap below'],
    ])) +
    panel('Yours to decide, on hand-out', table(['Question', 'My suggestion'], [
      ['How many open hand-outs may one agent have?', '5. Anthropic warns that agents can exchange "thousands of messages" unattended'],
      ['May an agent hand out to an agent of another repo?', 'Yes for a question or a small task; for a branch only within the same repo, as today'],
      ['May the receiver hand the task on?', 'No, to begin with: one level deep, as in Anthropic\'s hosted agents'],
      ['Does a hand-out count as your permission for anything?', 'Never. Their rule, word for word: a message "never counts as your consent"'],
    ]));

  function renderCmp() {
    const W = [
      ['Today', 'Request → you → arch → goal conversation. The arch rewrites the brief and relays the result.'],
      ['Direct, and wait', 'Your idea. I look up who is free, put my brief straight into that agent\'s conversation, and keep my turn open until it has finished. Anthropic\'s subagents work this way.'],
      ['Direct, no wait', 'I put my brief into the other agent\'s conversation and carry on or stop. Its answer arrives later as a message to me. Anthropic\'s agent teams and session messaging work this way.'],
      ['Board', 'I write cards; the harness delivers each when that agent is free; the agent reports onto the card; I look at the card when I want.'],
      ['Board, and wait when it is short', 'The board, plus an option to wait a few minutes for the report and get it back as the tool\'s answer.'],
    ];
    const DIM = [
      ['The brief arrives word for word', [1, 5, 5, 5, 5], 'Only today\'s way has a model rewriting it'],
      ['I keep my working context', [1, 5, 2, 3, 4], 'Waiting keeps it; a later prompt loses it; a card plus a note is in between'],
      ['Fast for a 5-minute job, other agent free', [1, 5, 3, 3, 5], 'Nothing beats asking and getting the answer in the same turn'],
      ['Still works when the job takes hours', [3, 1, 4, 5, 5], 'A turn held open for hours is fragile; a card does not care'],
      ['Still works when the other agent is busy', [3, 1, 3, 5, 5], 'Waiting on a busy agent blocks me behind its whole current job'],
      ['Survives a harness restart or deploy', [4, 1, 3, 5, 5], 'A deploy kills running turns; a waiting turn and its answer are lost, a card is not'],
      ['My own repo is not blocked meanwhile', [5, 1, 5, 5, 4], 'While I wait, my run slot is taken and nobody else can use my agent'],
      ['You can see it and stop it', [5, 2, 2, 5, 5], 'A direct message is a line in two transcripts; a card is on the Kanban'],
      ['Few model turns', [1, 5, 4, 5, 5], 'Today about six per task; the others one, plus mine'],
      ['Safe against agents chatting without end', [5, 3, 1, 4, 4], 'Free messaging is where Anthropic saw "thousands of messages" and all-night chats'],
      ['Little to build here', [5, 3, 3, 3, 2], 'A tool call that waits for hours across machines has never been tried in this harness'],
    ];
    const tot = W.map((_, i) => DIM.reduce((a, d) => a + d[1][i], 0)), max = DIM.length * 5, best = Math.max(...tot);
    const stars = (n) => `<span class="stars s${n}" title="${n} of 5">${'★'.repeat(n)}<i>${'★'.repeat(5 - n)}</i></span>`;
    $('#cmp').innerHTML = `<div class="scroll"><table class="t cmp"><tr><th>What matters</th>${W.map((w, i) => `<th class="wh${i === 1 ? ' mine' : ''}${tot[i] === best ? ' best' : ''}" data-w="${i}">${w[0]}${i === 1 ? '<small>your idea</small>' : i === 3 ? '<small>what I proposed</small>' : i === 4 ? '<small>both together</small>' : ''}</th>`).join('')}<th>Why</th></tr>
      ${DIM.map((d) => `<tr><td>${d[0]}</td>${d[1].map((v, i) => `<td class="${tot[i] === best ? 'bestc' : ''}">${stars(v)}</td>`).join('')}<td class="why">${d[2]}</td></tr>`).join('')}
      <tr class="total"><td>Total, out of ${max}</td>${tot.map((t) => `<td class="${t === best ? 'bestc' : ''}"><b>${t}</b></td>`).join('')}<td class="why">Unweighted. If speed for short jobs matters most to you, "direct, and wait" moves up</td></tr></table></div><div class="wdesc" id="wdesc">${W[1][0]}: ${W[1][1]}</div>`;
    document.querySelectorAll('#cmp th.wh').forEach((th) => { th.onclick = () => { const w = W[+th.dataset.w]; $('#wdesc').textContent = `${w[0]}: ${w[1]}`; }; });

    const SC = [
      ['A 5-minute job, the other agent is free', ['Hours: it waits for you, then for the arch\'s timer', 'Answer in my turn after 5 minutes. Best case', 'Answer arrives as a new prompt; I rebuild my context', 'Card done after 5 minutes; I see it when I next look', 'Answer in my turn after 5 minutes, and a card as the record'], [0, 2, 1, 1, 2]],
      ['The job takes three hours', ['Works, slowly', 'My turn hangs for three hours holding my repo\'s run slot; you cannot use my agent', 'Works; answer comes as a prompt', 'Works; I am free meanwhile', 'Wait runs out after 10 minutes; I stop with a note; the card finishes later'], [1, 0, 1, 2, 2]],
      ['The other agent is in the middle of your work', ['The arch\'s send is refused; it retries on its timer', 'My message is refused or queued; I wait behind its whole job', 'Refused, or it barges into your work', 'The card waits; the brief is delivered when the agent is free', 'The same; my wait runs out and I move on'], [1, 0, 0, 2, 2]],
      ['You deploy the harness while it is running', ['The request and the goal survive', 'My waiting turn is killed. The other agent finishes and its answer has nowhere to go', 'The message was delivered; the reply may arrive in a restarted harness', 'Nothing is lost: card and report are on disk', 'My wait is lost; the card and the report are not'], [2, 0, 1, 2, 2]],
      ['Three agents at once, one of them slow', ['Three requests, three approvals, about 18 model turns', 'I wait for the slowest; the two fast answers sit unused until then', 'Three prompts come back at three different times', 'Three cards; I read each when it is done', 'I get the two fast ones in my turn; the slow one stays a card'], [0, 1, 1, 2, 2]],
    ];
    const names = ['Today', 'Direct, and wait', 'Direct, no wait', 'Board', 'Board + short wait'];
    $('#cmpdemo').innerHTML = `<div class="controls">${SC.map((x, i) => `<button class="btn" data-s="${i}">${x[0]}</button>`).join('')}</div><div id="cmpout"></div>`;
    const show = (i) => { document.querySelectorAll('#cmpdemo [data-s]').forEach((b) => b.classList.toggle('pri', +b.dataset.s === i)); $('#cmpout').innerHTML = `<div class="scroll"><table class="t">${SC[i][1].map((t, k) => `<tr><td>${names[k]}${k === 1 ? ' <small class="note">your idea</small>' : ''}</td><td>${P(['r', 'y', 'g'][SC[i][2][k]], ['breaks', 'works, with a cost', 'works well'][SC[i][2][k]])}</td><td>${t}</td></tr>`).join('')}</table></div>`; };
    document.querySelectorAll('#cmpdemo [data-s]').forEach((b) => { b.onclick = () => show(+b.dataset.s); }); show(0);
  }
  D.p1 = () => {
    renderCmp();
    const T = [
      { a: 'web-flow-autodev', m: 'hub', brief: 'Add task_status to the repo-agent tools. Done when: unit test passes, PR open.', busy: 0 },
      { a: 'prg', m: 'SPACEX4', brief: 'Check that report_task works from a peer machine. Done when: a report from SPACEX4 shows on the hub card.', busy: 4 },
      { a: 'msg-platform-agent', m: 'fvm1', brief: 'Use hand_out for the reservation check-up split. Done when: two cards created and reported.', busy: 0 },
    ];
    $('#d-p1').innerHTML = `<div class="controls"><button class="btn pri" id="p1go">Hand out</button><button class="btn" id="p1ok" disabled>Approve all three</button><button class="btn" id="p1st" disabled>Check status</button><button class="btn" id="p1re">Start over</button>
      <span class="counter">model turns <b id="p1t">0</b></span><span class="counter">status checks <b id="p1c">0</b></span><span class="counter">prompts sent to check <b style="color:#7fe0ad">0</b></span></div>
      <div class="cards3" id="p1cards"></div><div class="log" id="p1log"></div>
      <p class="note" style="margin-top:8px">The same three tasks today: three requests, three approvals read as prose, and about 18 model turns (6 per task), with each brief rewritten twice on the way.</p>`;
    let st, tick, turns, checks, timer;
    const STATE = { draft: ['dim', 'draft'], wait: ['y', 'waits for your OK'], queued: ['y', 'approved, agent busy'], sent: ['b', 'delivered'], work: ['b', 'working'], done: ['g', 'reported: done'] };
    const log = (t) => { $('#p1log').innerHTML += t + '\n'; $('#p1log').scrollTop = 1e6; };
    const draw = () => {
      $('#p1cards').innerHTML = T.map((t, i) => `<div class="kcard ${st[i]}"><div class="kh">${t.a} <small>${t.m}</small></div><div class="kb">${t.brief}</div><div>${P(STATE[st[i]][0], STATE[st[i]][1])}</div>${st[i] === 'done' ? `<div class="kr">Result: <code>hub://reports/task-${i + 1}.md</code> · PR open</div>` : ''}</div>`).join('');
      $('#p1t').textContent = turns; $('#p1c').textContent = checks;
    };
    const reset = () => { clearInterval(timer); st = ['draft', 'draft', 'draft']; tick = 0; turns = 0; checks = 0; $('#p1log').innerHTML = ''; $('#p1go').disabled = false; $('#p1ok').disabled = true; $('#p1st').disabled = true; draw(); };
    $('#p1go').onclick = () => { st = ['wait', 'wait', 'wait']; log('hand_out: 3 briefs → 3 cards on the Kanban, word for word'); $('#p1go').disabled = true; $('#p1ok').disabled = false; $('#p1st').disabled = false; draw(); };
    $('#p1ok').onclick = () => {
      $('#p1ok').disabled = true; log('you approved the batch (one click, three rows)'); st = T.map((t) => (t.busy ? 'queued' : 'sent')); T.forEach((t, i) => log(t.busy ? `${t.a}: mid-turn → the brief waits, nothing is interrupted` : `${t.a}: free → brief delivered by the harness`)); draw();
      timer = setInterval(() => {
        tick++;
        st = st.map((s, i) => { if (s === 'queued' && tick >= T[i].busy) { log(`${T[i].a}: now free → brief delivered`); return 'sent'; } if (s === 'sent') { turns++; return 'work'; } if (s === 'work' && tick >= (T[i].busy || 0) + 4 + i) { log(`${T[i].a}: report_task → done, with a pointer to the result`); return 'done'; } return s; });
        draw(); if (st.every((s) => s === 'done')) { clearInterval(timer); log('all three reported. Model turns used: 3, one per task.'); }
      }, 900);
    };
    $('#p1st').onclick = () => { checks++; log(`task_status → ${st.map((s, i) => `${T[i].a}: ${STATE[s][1]}`).join(' · ')}   (read from the board; nobody was prompted)`); draw(); };
    $('#p1re').onclick = reset; reset();
  };

  // =========================== 2 · decide by rule ================================================
  // The 43 real requests of this hub: [kind, approved?, hours until decided, short title]
  const K = { F: 'Move a file between my machines', Q: 'A question about a machine', H: 'Hand work to another agent', T: 'A task or bug for the harness', X: 'Needs you or an admin: credentials, upgrades, access' };
  const R = [['F', 1, .2, 'fetch the VB6 replay recording'], ['T', 1, .1, 'harness proxy saturated'], ['X', 0, .3, 'refresh a GitHub credential'], ['X', 0, .5, 'compile fails with a licence error'], ['X', 0, 32.6, 'build service licence error'], ['Q', 1, .4, 'proof the licence error is on the server'], ['T', 1, 0, 'give repo agents a picture of the arch'], ['H', 0, .1, 'find a peer for the LOCAL mode spike'], ['T', 1, 0, 'a fleet view for repo agents'], ['H', 1, .1, 'hand the LOCAL mode spike to SPACEX4/prg'],
    ['F', 1, 0, 'back up the LOCAL databases to the hub'], ['F', 1, .2, 'retry the database backups'], ['H', 0, 65.7, 'dispatch the living-room leg'], ['H', 0, 45.4, 'a second prg agent walks the runbook'], ['Q', 0, 44.2, 'can spacex and the hub host Hyper-V?'], ['X', 1, 0, 'proxy through the hub, then upgrade'], ['H', 1, 0, 'sofa remote: fleet agents on the phone'], ['H', 1, .1, 'add a model to ClaudeMonitor, then tell an agent'], ['T', 1, .1, 'queue-loop prompts not shown in the dock'], ['F', 0, .2, 'transfer the VB6 press resources'],
    ['H', 1, 0, 'customer setup installs on SPACEX1'], ['H', 1, .1, 'push latest work so another agent can use it'], ['H', 1, 0, 'move prg-copy\'s work to the hub'], ['X', 0, 406.3, 'approve the living-room box by IP'], ['T', 0, 65.5, 'start a step hidden in recordings'], ['X', 0, 35.8, 'build service is down'], ['F', 1, 0, 'fetch two installers, verify, report'], ['F', 0, 66.9, 'retry: transfer the installers again'], ['F', 1, 0, 'move the installers to sqlbirokrat2'], ['Q', 1, 0, 'installer will not start on sqlbirokrat2'],
    ['H', 0, 263.6, 'put the loop helper scripts into prg'], ['X', 0, 262.4, 'provision a repo agent on another PC'], ['F', 0, 262.2, 'place the new setup beside the old one'], ['H', 0, 191.5, 'write a build record next to installers'], ['H', 0, 48.9, 'two small prg changes for login speed'], ['X', 1, .1, 'create 3 recurring cards'], ['H', 1, 0, 'VM lab: several runs at once'], ['H', 1, 0, 'test the web app from another machine'], ['H', 0, .1, 'lab fleet: connect a worker (1st try)'], ['H', 0, 0, 'lab fleet: connect a worker (2nd try)'],
    ['H', 0, 0, 'lab fleet: connect a worker (3rd try)'], ['H', 1, 0, 'lab fleet: drive both until done (4th try)'], ['H', 1, .1, 'lab fleet: prove 3 concurrent runs (5th try)']];
  H.p2 = `<h2 class="part">Part B · The gate: where you approve</h2>` +
    panel('Decide by rule, approve by list', `<p class="lead">You decide once per kind of request. What is harmless is delivered and logged; what is work comes to you as a list of rows, not as prose; what is dangerous always comes to you.</p>`) +
    panel('The gate, now and after', `<div class="flows">${flow('Today', 'now', [['An agent writes a request in free text', ''], ['It waits on the Requests tab, whatever it asks', 'wait'], ['You read the prose and decide: approve as message, approve as goal, or dismiss', 'human'], ['If it was written badly, the agent writes it again', 'turn']])}${flow('Proposed', 'after', [['The request has a kind, set by the tool that made it', 'code'], ['The harness looks up your rule for that kind', 'code'], ['Harmless: delivered and logged. Work: one row in a list for you. Dangerous: always to you', ''], ['You tick rows and approve the batch', 'human']])}</div>`) +
    `<section class="panel demo"><h2>Try it · your real 43 requests, replayed</h2><p class="note">These are the requests agents made on this hub, sorted into five kinds by me. Change a rule and see what would have happened. This part uses real data.</p><div id="d-p2"></div></section>` +
    panel('What the replay shows, honestly', table(['Finding', 'What it means'], [
      ['Rules alone free about a quarter', 'Only file moves and questions (11 of 43) are harmless enough to deliver without you. Most requests are hand-overs of work, and those still need your say'],
      ['So the list matters more than the rules', '19 of 43 were "hand work to another agent". They do not need less approval; they need approval that takes seconds: agent, machine, brief, done-when, in a row'],
      ['Five requests were one request', 'The lab-fleet request was written five times before it went through. That is Part A\'s problem showing up here: the outcome depended on the wording'],
      ['The long waits were mostly not harmless ones', 'Of the 13 that waited over an hour, 3 were file moves or questions. The rest needed you, and sat because nothing told you'],
    ]), 'I expected rules to do more than this before I sorted the real requests.') +
    panel('What has to be built for Part B', table(['Piece', 'What it does', 'Where it lands', 'Size'], [
      ['A kind on every request', 'Set by which tool was called, not by what the agent claims: a read-only question tool cannot ask for work', '<code>Services/Agents/AgentRequestStore.cs</code>, the request tools in <code>RepoAgentToolbox.Requests.cs</code>', 'small'],
      ['A rule table', 'Per kind: deliver and log, ask me, or refuse. Kept on the hub, edited in the dashboard', 'new small store; Settings or the Requests tab', 'small'],
      ['The Requests tab becomes a list', 'One row per request: kind, from, to, machine, brief, done-when. Tick boxes, "approve selected", "dismiss selected"', '<code>client/src/manage/AgentRequests.jsx</code>', 'medium'],
      ['Questions answered without anybody', 'A machine publishes what it has (services, databases, apps, free disk); a question about that is answered from the list', 'new read endpoint beside the Babysitter\'s peer route; <code>my_peers</code>', 'medium'],
      ['Waiting requests show in the Babysitter', 'An agent stopped on a pending request is "Needs you", with the request named', '<code>Services/Babysitter/BabysitterRules.cs</code>', 'small'],
    ])) +
    panel('What never becomes automatic', table(['Kind', 'Why'], [
      ['Delete, deploy, merge, push, spend', 'Not undoable. Always you, whatever the rules say'],
      ['Credentials, access, upgrades of a machine', 'Six of the eight you got were dismissed: agents ask for these too easily'],
      ['Anything on a branch you are working on', 'The existing "claimed" rule stays above every other rule'],
    ])) +
    panel('Yours to decide, on approval', table(['Question', 'My suggestion'], [
      ['Start strict or loose?', 'Strict: only "a question about a machine" delivered without you. Loosen after a week of looking at the log'],
      ['Who sets the kind?', 'The tool, never the agent\'s text'],
      ['Should a refused request tell the agent why?', 'Yes, in one line, so it stops rewriting the same request'],
    ]));

  D.p2 = () => {
    const rule = { F: 'auto', Q: 'auto', H: 'ask', T: 'ask', X: 'ask' };
    $('#d-p2').innerHTML = `<div class="cols"><div><h3>Your rules</h3><div id="p2rules"></div><div class="tiles" id="p2tiles" style="margin-top:10px"></div></div><div><h3>The 43 requests <small class="note">grey = delivered without you</small></h3><div class="reqlist" id="p2list"></div></div></div>`;
    const draw = () => {
      $('#p2rules').innerHTML = Object.entries(K).map(([k, w]) => { const n = R.filter((r) => r[0] === k).length; return `<div class="rule"><span><b>${w}</b> <small class="note">${n} of 43 · you approved ${R.filter((r) => r[0] === k && r[1]).length}</small></span><select data-k="${k}">${[['auto', 'deliver and log'], ['ask', 'ask me'], ['refuse', 'refuse']].map(([v, t]) => `<option value="${v}"${rule[k] === v ? ' selected' : ''}>${t}</option>`).join('')}</select></div>`; }).join('');
      const asked = R.filter((r) => rule[r[0]] === 'ask'), auto = R.filter((r) => rule[r[0]] === 'auto'), ref = R.filter((r) => rule[r[0]] === 'refuse');
      const longNow = R.filter((r) => r[2] > 1).length, longThen = asked.filter((r) => r[2] > 1).length;
      const wrongAuto = auto.filter((r) => !r[1]).length, wrongRef = ref.filter((r) => r[1]).length;
      $('#p2tiles').innerHTML = [[asked.length, 'still come to you (today: 43)'], [auto.length, 'delivered at once'], [`${longNow} → ${longThen}`, 'waits of over an hour'], [wrongAuto + wrongRef, 'the rule would have decided differently from you']].map((t) => `<div class="tile"><b>${t[0]}</b><span>${t[1]}</span></div>`).join('');
      $('#p2list').innerHTML = R.map((r) => `<div class="req ${rule[r[0]]}"><span class="pill ${rule[r[0]] === 'auto' ? 'g' : rule[r[0]] === 'ask' ? 'y' : 'r'}">${rule[r[0]] === 'auto' ? 'delivered' : rule[r[0]] === 'ask' ? 'to you' : 'refused'}</span> <span class="kk k${r[0]}">${r[0]}</span> ${r[3]} <small class="note">you: ${r[1] ? 'approved' : 'dismissed'}${r[2] > 1 ? `, after ${Math.round(r[2])} h` : ''}</small></div>`).join('');
      document.querySelectorAll('#p2rules select').forEach((s) => { s.onchange = () => { rule[s.dataset.k] = s.value; draw(); }; });
    };
    draw();
  };

  // =========================== 3 · a separate checker =============================================
  H.p3 = head(2, 'A separate checker says "done"', 'A goal states what "done" means when it is started. When the agent says it is finished, something other than that agent checks each point, and the loop is done only when all pass.', 'fixes rank 3<br><b>Grading your own work</b>') +
    panel('Now, and after', `<div class="flows">${flow('Today', 'now', [['A goal is started with a sentence', ''], ['The agent works and writes LOOP_DONE', 'turn'], ['The same agent, in the same conversation, is asked to verify itself', 'turn'], ['It writes GOAL_VERIFIED. The loop is "done · verified"', '']])}${flow('Proposed', 'after', [['A goal is started with a sentence and a short "done when" list', ''], ['The agent works and says it is finished', 'turn'], ['The harness checks the points it can check by itself: branch pushed, PR open, test command passes', 'code'], ['A fresh reviewer that has not seen the work reads the goal, the list and the changes, and answers per point', 'turn'], ['All pass: done. Any fail: the missing points go back to the agent as its next prompt', 'code']])}</div>${tiles([['47', 'loops here were verified only by the agent that did the work'], ['?', 'how many of them were really done: nobody knows'], ['1', 'small extra model call, in place of a full extra turn']])}`) +
    `<section class="panel demo"><h2>Try it · the agent says it is done</h2><p class="note">Set what is really true, then pick who checks. What each checker notices is an illustration of the mechanism Anthropic describes, not a measurement of our agents.</p><div id="d-p3"></div></section>` +
    panel('What has to be built', table(['Piece', 'What it does', 'Where it lands', 'Size'], [
      ['"Done when" on a goal', 'Two to five points, written when the loop is armed. Shown on the loop panel and in the Babysitter', '<code>Services/Autopilot/LoopConfigStore.cs</code>; the loop panel; <code>arm_my_loop</code> and the arch\'s <code>start_loop</code>', 'small'],
      ['Checks the harness can do itself', 'Branch pushed, PR open or merged, a named test command exits clean. The board already reads these facts for cards', '<code>Services/TaskGraph/TaskVerification.cs</code> (the facts probe), reused by the goal loop', 'small'],
      ['A fresh reviewer', 'One read-only model call with no memory of the work: the goal, the list, the changes. Answers each point with pass or fail and what is missing', 'new, modelled on <code>Services/Policeman/CliCardReader.cs</code>', 'medium'],
      ['The verify phase calls the checker', 'In place of sending the verify prompt to the same conversation. Kept as the fallback when the checker cannot run', '<code>Services/Autopilot/GoalLoop.cs</code>, <code>AutopilotService.cs</code>', 'medium'],
      ['Who verified is recorded and shown', '"done · checked" against "done · said so itself", on the loop record, the Kanban card and the Babysitter row', '<code>LoopConfigStore.cs</code>, <code>BabysitterRules.cs</code>, the tab', 'small'],
    ])) +
    panel('In four steps, each useful alone', table(['Step', 'You get', 'Cost'], [
      ['1 · Look back first', 'Take ten of the 47 self-verified loops and check by hand whether they were done. This tells you how big the problem is before anything is built', 'an hour of reading; no code'],
      ['2 · "Done when" lists, recorded and shown', 'You and the agent agree on what done means. The same agent still verifies, but against a list', 'small'],
      ['3 · The harness checks what it can', 'No more "done" with the branch not pushed or the PR not opened', 'small'],
      ['4 · The fresh reviewer', 'The points only a reader can judge', 'medium, and one model call per finished goal'],
    ])) +
    panel('Limits, said plainly', table(['Limit', 'Why'], [
      ['A checker is not proof', 'Anthropic\'s own separate evaluator still missed things, and one "told only to check whether output is good… will rubber-stamp" it. The list of points is what makes it work'],
      ['Same model on both sides', 'A reviewer from the same model shares some of the worker\'s blind spots. The harness\'s own checks do not'],
      ['It costs a little on every goal', 'One small call. It replaces a full verification turn, so the total should go down, not up'],
      ['It only helps where a goal has points', '"Make it better" cannot be checked by anyone'],
    ])) +
    panel('Yours to decide', table(['Question', 'My suggestion'], [
      ['Do step 1 before anything else?', 'Yes. If nine of ten were fine, this drops down the list'],
      ['Who writes the "done when" list?', 'Whoever starts the goal; the agent may propose one and you confirm'],
      ['What happens after two failed checks?', 'Stop and show you the missing points, instead of looping'],
    ]));

  D.p3 = () => {
    const C = [['The feature works when used', true], ['The tests pass', false], ['The branch is pushed', true], ['A pull request is open', false], ['The docs mention the change', true]];
    $('#d-p3').innerHTML = `<div class="cols"><div><h3>What is really true</h3><div id="p3real"></div><h3 style="margin-top:12px">Who checks</h3><div class="controls" id="p3who"><button class="btn pri" data-w="self">The same agent</button><button class="btn" data-w="code">The harness's own checks</button><button class="btn" data-w="both">Harness checks + fresh reviewer</button></div></div>
      <div><h3>The verdict</h3><div id="p3out"></div><div class="verdict" id="p3v"></div><pre class="code" id="p3json" style="margin-top:8px"></pre></div></div>`;
    let who = 'self';
    const CODE = [1, 2, 3];              // points the harness can check by itself
    const draw = () => {
      $('#p3real').innerHTML = C.map((c, i) => `<label class="chk"><input type="checkbox" data-i="${i}"${c[1] ? ' checked' : ''}> ${c[0]}</label>`).join('');
      const sees = (i) => who === 'both' || (who === 'code' && CODE.includes(i));
      // the same agent: notices only a failing test run, and only sometimes says so — shown here as "sees nothing wrong unless tests fail AND pr missing together"
      const rows = C.map((c, i) => { let verdict; if (who === 'self') verdict = 'pass'; else if (!sees(i)) verdict = 'not checked'; else verdict = c[1] ? 'pass' : 'fail'; return [c[0], verdict, c[1]]; });
      $('#p3out').innerHTML = rows.map((r) => `<div class="fact ${r[1] === 'pass' ? (r[2] ? 'ok' : 'wrongpass') : r[1] === 'fail' ? 'lostx' : 'dimx'}">${r[1] === 'pass' ? '✓' : r[1] === 'fail' ? '✗' : '·'} ${r[0]} <small>${r[1]}${r[1] === 'pass' && !r[2] ? ' — but it is not true' : ''}</small></div>`).join('');
      const missing = rows.filter((r) => r[1] === 'fail').map((r) => r[0]); const wrong = rows.filter((r) => r[1] === 'pass' && !r[2]).length; const unchecked = rows.filter((r) => r[1] === 'not checked' && !r[2]).length;
      const pass = missing.length === 0;
      $('#p3v').className = 'verdict ' + (pass ? (wrong || unchecked ? 'bad' : 'ok') : 'warn');
      $('#p3v').textContent = pass ? (wrong ? `Reported as done. ${wrong} point(s) are not true and nobody noticed.` : unchecked ? `Passed what was checked. ${unchecked} untrue point(s) were outside what the harness can check.` : 'Done, and every point really holds.')
        : `Not done. ${missing.length} point(s) go back to the agent as its next prompt.`;
      $('#p3json').textContent = who === 'self' ? 'GOAL_VERIFIED' : JSON.stringify({ pass, checkedBy: who === 'code' ? 'harness' : 'harness + reviewer', missing }, null, 1);
      document.querySelectorAll('#p3real input').forEach((x) => { x.onchange = () => { C[+x.dataset.i][1] = x.checked; draw(); }; });
      document.querySelectorAll('#p3who [data-w]').forEach((b) => b.classList.toggle('pri', b.dataset.w === who));
    };
    document.querySelectorAll('#p3who [data-w]').forEach((b) => { b.onclick = () => { who = b.dataset.w; draw(); }; }); draw();
  };

  // ---- overview + nav -----------------------------------------------------------------------
  H.pov = `<section class="panel" style="border-color:#e0a23a;background:#2a2412"><h2>This is the first draft</h2><p>These proposals went through five rounds of independent critique on 2026-12-24 and changed a great deal: the hand-out tools, the kinds and rules, the wait and the dispatcher were all cut. Read the <b>Final plan</b> tab for what is proposed now, and <b>Critique · 5 rounds</b> for why. The comparison of five ways to hand out work, and the replay of your 43 requests, are still valid.</p></section>` + panel('Two proposals for the three that hurt most', `<p class="lead">Each one says how it works now, what would change, and how it would be afterwards, with something to try. None is decided or built.</p>` + `<div class="scroll"><table class="t rank"><tr><th>#</th><th>Proposal</th><th>Anti-patterns it answers</th><th>The change in one line</th><th>First step, and its risk</th></tr>${[
    ['p1', 1, 'How agents hand work to each other, and where you approve', 'The mailman (rank 1) and Approve everything (rank 2)', 'The sender\'s brief is delivered word for word by the harness, through one gate where your rule for that kind of request decides', 'A read-only <code>task_status</code> tool. No risk'],
    ['p3', 2, 'A separate checker says "done"', 'Grading your own work (rank 3)', 'A goal carries a "done when" list, checked by the harness and a fresh reviewer', 'Check ten old loops by hand. No code'],
  ].map((r) => `<tr class="rk" data-go="${r[0]}"><td class="rkn">${r[1]}</td><td><b>${r[2]}</b></td><td>${r[3]}</td><td>${r[4]}</td><td>${r[5]}</td></tr>`).join('')}</table></div>`, 'Click a row to open it.') +
    panel('Why two and not three', `<div class="fit"><div class="fbox a"><b>1 · Talking between agents</b><small>how work travels, and the gate it passes on the way. One system: a way to send work is not finished until it says where you approve</small></div><div class="farrow">makes urgent</div><div class="fbox c"><b>2 · A separate checker</b><small>a different question: can you trust "done"? It stands alone</small></div></div>
      <p class="note" style="margin-top:10px">Hand-out and approval were two tabs at first. The Operator pointed out on 2026-12-24 that they are one design, and they are: neither is right without the other.</p>`) +
    panel('What I would do first', table(['Order', 'Step', 'Why first'], [
      ['1', 'Proposal 2, step 1: check ten old "verified" loops by hand', 'An hour, no code, and it tells you whether that problem deserves its rank'],
      ['2', 'Proposal 1, steps 1 and 2: <code>task_status</code> and <code>report_task</code>', 'Read-only or nearly so, and useful with today\'s requests too'],
      ['3', 'Proposal 1, step 3: kinds and the list view', 'Makes approving fast before hand-out makes it frequent'],
      ['4', 'Proposal 1, steps 4 to 6', 'The actual removal of the mailman'],
    ]), 'My suggestion. Each would be written as an OpenSpec change before any code.');

  // Hand-out and approval are ONE proposal (the Operator, 2026-12-24): part A and part B on one page.
  H.p1 += H.p2; delete H.p2;
  { const a = D.p1, b = D.p2; D.p1 = () => { a(); b(); }; delete D.p2; }

  const nav = el('div', 'subtabs'); const body = el('div'); host.append(nav, body);
  const TABS = [['pov', 'Overview'], ['p1', '1 · Talking between agents, and where you approve'], ['p3', '2 · A separate checker']];
  function open(id) { nav.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.id === id)); body.innerHTML = H[id]; if (D[id]) D[id](); window.scrollTo(0, 0); }
  TABS.forEach(([id, name]) => { const b = el('button', '', name); b.dataset.id = id; b.onclick = () => open(id); nav.append(b); });
  body.addEventListener('click', (e) => { const tr = e.target.closest('tr[data-go]'); if (tr) open(tr.dataset.go); });
  open('pov');
})();
