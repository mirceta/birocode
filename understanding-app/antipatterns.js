// Anti-patterns: where our harness does something Anthropic has written about as a mistake.
// "Ours" columns are measured from this repo and this hub's stores on 2026-12-24. "Theirs" are
// quotes found by research subagents: marked V when read from raw page text, E when they came
// through a summarising fetch and were not cross-checked. The demos are illustrations unless a
// panel says "real".
(function () {
  const host = document.querySelector('#t-anti'); if (!host) return;
  const el = (t, c, h) => { const e = document.createElement(t); if (c) e.className = c; if (h != null) e.innerHTML = h; return e; };
  const P = (c, t) => `<span class="pill ${c}">${t}</span>`;
  const q = (text, where, kind = 'V') => `<div class="quote">"${text}"<span class="qsrc">${where} · ${kind === 'V' ? 'read from the page' : 'via a summarising fetch, not cross-checked'}</span></div>`;
  const panel = (title, body, note) => `<section class="panel"><h2>${title}</h2>${note ? `<p class="note">${note}</p>` : ''}${body}</section>`;
  const table = (head, rows) => `<div class="scroll"><table class="t"><tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</table></div>`;
  const tiles = (list) => `<div class="tiles">${list.map((t) => `<div class="tile"><b>${t[0]}</b><span>${t[1]}</span></div>`).join('')}</div>`;
  const three = (ours, theirs, instead) => `<div class="three"><div class="col3 ours"><h3>What we do</h3>${ours}</div><div class="col3 theirs"><h3>What Anthropic says</h3>${theirs}</div><div class="col3 inst"><h3>What they do instead</h3>${instead}</div></div>`;
  const demo = (id, title, hint) => `<section class="panel demo"><h2>Try it · ${title}</h2><p class="note">${hint}</p><div id="${id}"></div></section>`;

  const ARCH_TOOLS = 'list_agents list_machines git_state read_transcript send_task adopt_branch upgrade_peer provision_repo_agent list_loops start_loop update_loop stop_loop start_arch_goal list_arch_goals mark_step edit_goal_plan list_conversations archive_goals read_goal_transcript stop_arch_goal resume_arch_goal list_tasks create_task update_task assign_task add_leg remove_leg set_leg_role set_boss associate_task dispatch_task delete_task list_ideas idea_to_task list_elaborate_ideas read_elaborate_idea list_visualizations read_visualization patch_visualization restore_visualization write_visualization delete_visualization remember recall confirm_memory retire_memory cache_prompt list_cached_prompts remove_cached_prompt read_babysitter list_recurring recurring_runs create_recurring update_recurring delete_recurring hub_files hub_transfer'.split(' ');

  const TABS = [
    { id: 'over', name: 'Overview' },
    { id: 'mail', name: '1 · The mailman' },
    { id: 'grade', name: '2 · Grading your own work' },
    { id: 'approve', name: '3 · Approve everything' },
    { id: 'tools', name: '4 · Too many tools' },
    { id: 'rules', name: '5 · The growing rulebook' },
    { id: 'cold', name: '6 · Starting cold' },
    { id: 'magic', name: '7 · Magic words' },
    { id: 'crutch', name: '8 · Crutches that stay' },
  ];
  const H = {};

  H.over = panel('How to read this', `<p class="lead">Eight places where our harness does something Anthropic has written about. On six of them they say plainly it is a mistake and what to do instead. On two they say nothing direct, and I mark that.</p>
    <p class="note">You asked whether they made "lots of comments" on the arch as a mailman. Not lots: two posts, a handful of sentences. But the sentences are direct.</p>`) +
    panel('The eight, ranked by how much they hurt', `<div class="scroll"><table class="t rank"><tr><th>Rank</th><th>Anti-pattern</th><th>How hurtful</th><th>Why that rank</th><th>Measured here</th><th>Did Anthropic call it a mistake?</th><th>Their fix in a few words</th></tr>${[
      [1, 'mail', '1 · The mailman', 5, 'Every piece of cross-agent work passes through it, it costs model turns each time, and detail is lost on the way. You cannot hand work out without it.', '4 model turns per question', P('g', 'yes, directly'), 'Pass a reference, not a retelling', 1],
      [2, 'approve', '3 · Approve everything', 4, 'It stops work for hours or days, and it needs you personally. The cost is agents standing still.', '13 of 43 requests waited over an hour; one 17 days', P('g', 'yes, with numbers'), 'Rules per kind; ask only for the risky', 1],
      [3, 'grade', '2 · Grading your own work', 4, 'The damage is silent. A job reported as done that is not done costs more than a job that stops, because nobody looks again.', '47 of 100 loops "verified" by the agent itself; how many truly done is unknown', P('g', 'yes, directly'), 'A separate, sceptical checker', 0],
      [4, 'cold', '6 · Starting cold', 3, 'It makes every hand-over and every later answer more expensive, but the agent usually recovers. Time is lost, not work.', 'every cross-agent answer arrives as a fresh prompt', P('g', 'yes'), 'A progress note, read first', 1],
      [5, 'magic', '7 · Magic words', 3, 'Rare, but when it misfires a loop stops for no reason or runs past its end, and that looks like an agent asleep.', '2 of 5 sample replies judged wrongly by our real rules', P('y', 'not named'), 'A structured result, not a phrase', 0],
      [6, 'rules', '5 · The growing rulebook', 3, 'It affects every arch turn a little: more to read, each rule followed less. It gets worse on its own as rules are added.', '512 lines, version 29; their advice is under 200', P('g', 'yes, directly'), 'The smallest set of rules that works', 0],
      [7, 'crutch', '8 · Crutches that stay', 2, 'A steady small tax on every prompt and one extra turn per finished job. Nothing breaks.', 'extra text on every message; one forced turn', P('g', 'yes, directly'), 'Re-test each; remove what is not needed', 0],
      [8, 'tools', '4 · Too many tools', 2, 'Ours is far below the sizes they warn about. The risk is the arch picking a look-alike tool, which I have not seen go wrong.', '57 tools, about 8,700 tokens a turn', P('g', 'yes, with numbers'), 'Few distinct tools; the rest on demand', 0],
    ].map((r) => `<tr class="rk${r[8] ? ' now' : ''}" data-go="${r[1]}"><td class="rkn">${r[0]}</td><td><b>${r[2]}</b>${r[8] ? '<br>' + P('b', 'part of what you described') : ''}</td><td class="hurt"><span class="dots h${r[3]}">${'●'.repeat(r[3])}<i>${'●'.repeat(5 - r[3])}</i></span><small>${r[3]} of 5</small></td><td>${r[4]}</td><td>${r[5]}</td><td>${r[6]}</td><td>${r[7]}</td></tr>`).join('')}</table></div>`,
      'The ranking and the scores are my judgment, not Anthropic\'s and not a measurement. I ranked by three things: how often it bites, what it costs when it does, and whether you would notice. Click a row to open it.') +
    panel('The problem you described on 2026-12-24', `<p class="lead">"I cannot just tell you to get this implemented on different repo agents on different computers. You make a request, I approve it, the arch may not have enough context, it opens a goal conversation, and that may or may not do it well."</p>` + table(['Step you described', 'Which anti-pattern', 'Why'], [
      ['The result depends on how well the request was written, then on how the arch re-reads it', '1 · The mailman', 'Two retellings between the agent that understands the task and the agent that does it'],
      ['The arch opens a goal conversation, which re-interprets again', '1 · The mailman', 'A third layer carrying the same content'],
      ['You approve before anything moves', '3 · Approve everything', 'One decision per request, by reading prose'],
      ['The receiving agent starts without the context this conversation built', '6 · Starting cold', 'What it gets is a brief, and the brief is all it has'],
    ]) + `<p class="note">So it is three of the eight, and they are ranked 1, 2 and 4. Number 2 in the ranking (grading your own work) is the one that would bite next: once delegation is easy, more work is reported done with nobody checking.</p>`) +
    panel('Checked, and Anthropic does not call it a mistake', table(['Thing', 'What I found'], [
      ['Checking on a timer instead of being woken', 'Nothing against it. They say waiting in lockstep "creates bottlenecks", and that going asynchronous "adds challenges in result coordination, state consistency, and error propagation". Your choice of polling stands.'],
      ['One orchestrator between agents', 'It is the pattern they recommend starting with. Their objection is to the orchestrator carrying the content, which is anti-pattern 1.'],
      ['One agent per repository', 'Fits their advice to split work only "when context can be truly isolated".'],
    ])) +
    panel('How far to trust this', table(['', ''], [
      ['Our numbers', 'Measured today from the code and this hub\'s stores. The token figures are characters divided by four.'],
      ['Their quotes', 'Each quote says how it was read. "Read from the page" came from raw page text. "Via a summarising fetch" was not cross-checked.'],
      ['The demos', 'Illustrations of the mechanism, with invented examples, except where a panel says it uses real data or our real rules.'],
      ['Who read the pages', 'Research subagents, not me.'],
    ]));

  // ---- 1 mailman ---------------------------------------------------------------------------
  H.mail = panel('1 · The mailman', `<p class="lead">One agent's result is read by a coordinator, retold in the coordinator's words, and passed on. Detail is lost at every hop.</p>` +
    three(`<p>The arch reads agent B's transcript, rewrites the answer, and sends it to agent A. A file goes A → hub → arch transfers → B.</p>${tiles([['4', 'model turns to carry one fact'], ['2', 'retellings on the way back']])}`,
      q('Subagent output to a filesystem to minimize the ‘game of telephone.’', 'Multi-agent research system, Jun 2025') + q('The orchestrator becomes an information bottleneck.', 'Coordination patterns, Apr 2026') + q('After several such handoffs, critical details are often lost or summarized away.', 'Coordination patterns, Apr 2026'),
      q('Subagents call tools to store their work in external systems, then pass lightweight references back to the coordinator.', 'Multi-agent research system') + `<p>Or remove the middle: "Shared state removes the intermediary by letting agents coordinate through a persistent store that all can read and write directly."</p>`)) +
    demo('d-mail', 'retell it', 'Agent B answers with six facts. Slide to pass the answer through more retellings, then compare with passing a reference. The retellings are written by hand to show the effect; they are not model output.');

  // ---- 2 grading ------------------------------------------------------------------------------
  H.grade = panel('2 · Grading your own work', `<p class="lead">The agent that did the job is asked whether the job is done. It usually says yes.</p>` +
    three(`<p>A goal loop ends when the agent writes LOOP_DONE, and then the <b>same agent</b> gets one more turn: "You declared the goal done… critically verify it". If it writes GOAL_VERIFIED, the loop is done.</p>${tiles([['47', 'of 100 loop records here ended "done · verified"'], ['0', 'were checked by anything else']])}<p class="note">How many of the 47 were truly done is not known. That is the point.</p>`,
      q('agents reliably skew positive when grading their own work.', 'Harness design, Mar 2026') + q('a later agent instance would look around, see that progress had been made, and declare the job done.', 'Effective harnesses, Nov 2025') + q('A verifier told only to check whether output is good, with no further criteria, will rubber-stamp the generator\'s output.', 'Coordination patterns'),
      q('Separating the agent doing the work from the agent judging it proves to be a strong lever to address this issue.', 'Harness design') + `<p>Plus: a list of features that each start as "not passing", testing "as a human user would", and a fresh reviewer who "hasn't seen your reasoning".</p>`)) +
    demo('d-grade', 'twenty jobs', 'Twenty finished jobs, some of them not really finished. Compare who catches them. The numbers are invented to show the mechanism; nobody has measured this on our agents.');

  // ---- 3 approve ------------------------------------------------------------------------------
  H.approve = panel('3 · Approve everything', `<p class="lead">When a person must approve each step, the person becomes the queue, or stops reading.</p>` +
    three(`<p>Every request from a repo agent waits on the Requests tab for your decision, whatever it asks.</p>${tiles([['43', 'requests so far'], ['13', 'waited more than an hour'], ['17 days', 'the longest'], ['47%', 'dismissed']])}`,
      q('Constantly clicking "approve" slows down development cycles and can lead to ‘approval fatigue’, where users might not pay close attention to what they\'re approving', 'Beyond permission prompts, Oct 2025') + q('Manual prompts sit in the middle, and in practice users accept 93% of them anyway.', 'Auto mode, Mar 2026'),
      q('Sandboxing creates pre-defined boundaries within which Claude can work more freely, instead of asking for permission for each action.', 'Beyond permission prompts') + `<p>Their result: "sandboxing safely reduces permission prompts by 84%." Later they added a checker that blocks only "the dangerous actions… while letting the rest run".</p>`)) +
    demo('d-approve', 'set the rules once', 'Ten requests of the kinds our agents really send. Decide per kind instead of per request, and see how many still reach you. One difference from Anthropic: you dismiss 47%, they see 93% accepted, so our agents ask for more things that should be refused.');

  // ---- 4 tools --------------------------------------------------------------------------------
  H.tools = panel('4 · Too many tools', `<p class="lead">Every tool's description is loaded into every turn, and similar tools get confused with each other.</p>` +
    three(`<p>The arch has 57 tools; a repo agent has 23 from the harness on top of its own.</p>${tiles([['57', 'arch tools'], ['~8,700', 'tokens of descriptions, every arch turn'], ['2,284', 'characters: the longest single description']])}<p class="note">Ours is far below their worst case. The risk here is choosing wrongly among look-alikes more than size.</p>`,
      q('More tools don\'t always lead to better outcomes.', 'Writing effective tools, Sep 2025', 'E') + q('That\'s 58 tools consuming approximately 55K tokens before the conversation even starts.', 'Advanced tool use, Nov 2025', 'E') + q('The most common failures are wrong tool selection and incorrect parameters, especially when tools have similar names', 'Advanced tool use', 'E'),
      q('Be selective with tools. Every tool definition takes context space.', 'Agent SDK docs') + `<p>Group tools under common prefixes, merge several small operations into one tool, and load the rest only when searched for: "an 85% reduction in token usage while maintaining access to your full tool library".</p>`)) +
    demo('d-tools', 'the arch\'s real tool list', 'These are the arch\'s 57 real tool names. Switch to "load on demand" and type what you need.');

  // ---- 5 rules --------------------------------------------------------------------------------
  H.rules = panel('5 · The growing rulebook', `<p class="lead">Each time an agent gets something wrong, a rule is added. The file grows, and each rule is followed a little less.</p>` +
    three(`<p>The arch's role prompt is at <b>version 29</b>. It is rewritten into the arch's home folder and loaded every turn.</p>${tiles([['512', 'lines in the arch\'s rulebook'], ['~10,000', 'tokens before the arch reads your message'], ['209', 'lines in this repo\'s own instruction file']])}`,
      q('target under 200 lines per CLAUDE.md file. Longer files consume more context and reduce adherence.', 'Claude Code memory docs') + q('teams will often stuff a laundry list of edge cases into a prompt', 'Context engineering, Sep 2025', 'E') + q('If the line is getting lost in a long file, the file needs to be shorter.', 'Claude Code best practices'),
      q('you should be striving for the minimal set of information that fully outlines your expected behavior.', 'Context engineering', 'E') + `<p>Rules that apply only to some files go in files loaded only there. A rule that must never bend becomes a hook in code, not a sentence.</p>`)) +
    demo('d-rules', 'what the arch reads before your first word', 'Real sizes from this repo. Toggle Anthropic\'s two remedies and watch the load.');

  // ---- 6 cold ---------------------------------------------------------------------------------
  H.cold = panel('6 · Starting cold', `<p class="lead">A turn ends, the working picture is gone, and the next turn has to rebuild it from whatever was left behind.</p>` +
    three(`<p>An agent that asks another agent something must end its turn. The answer arrives hours later as a new prompt. The harness tells the agent to "leave your work in a state a peer can pick up" but gives it no fixed place or form for that.</p>`,
      q('each new session begins with no memory of what came before.', 'Effective harnesses, Nov 2025') + q('The agent would then have to guess at what had happened, and spend substantial time trying to get the basic app working again.', 'Effective harnesses') + q('ASSUME INTERRUPTION: Your context window might be reset at any moment', 'Memory tool docs'),
      q('Read the git logs and progress files to get up to speed on what was recently worked on.', 'Effective harnesses') + `<p>A progress file the agent appends to, a feature list with pass flags, small commits, and a fixed "get your bearings" routine at the start of every session.</p>`)) +
    demo('d-cold', 'the answer comes back three hours later', 'The same interruption, with and without a progress note. The minutes are invented to show the shape.');

  // ---- 7 magic --------------------------------------------------------------------------------
  H.magic = panel('7 · Magic words', `<p class="lead">The harness decides what happened by looking for certain words in the agent's reply.</p>` +
    three(`<p>A loop is "done" if the last line contains LOOP_DONE, "verified" on GOAL_VERIFIED, and "needs a human" if <b>NEEDS_HUMAN:</b> appears <b>anywhere</b> in the reply.</p><p class="note">That last rule is deliberate: a false alarm stops and asks you, which is the safe side. It still stops loops that only mention the word.</p>`,
      `<p>${P('y', 'They never name this')} I found no Anthropic text about sentinel words. What they say about the general case:</p>` + q('Agents return free-form text by default, which works for chat but not when you need to use the output programmatically.', 'Agent SDK docs, structured outputs') + q('If your code parses Claude\'s answer, one missing field can break the step that comes next.', 'Platform docs, structured outputs'),
      q('Claude Code adds this tool to the session, and the agent calls it to return its answer.', 'Agent SDK docs') + `<p>The decision is a small form the agent fills in by calling a tool: status, and the question if there is one. Their own loop ends "when it produces a response with no tool calls", not on a phrase.</p>`)) +
    demo('d-magic', 'our real matching rules, live', 'Type or pick a reply. The left side applies the harness\'s actual rules (from <code>Services/Autopilot/ILoop.cs</code>); the right side is what a structured result would carry.');

  // ---- 8 crutch -------------------------------------------------------------------------------
  H.crutch = panel('8 · Crutches that stay', `<p class="lead">A harness adds reminders and forced steps to make up for something a model could not do. Models improve; the crutches stay.</p>` +
    three(`<p>Extra text rides on prompts, extra turns are forced, and the list only grows.</p>${tiles([['~1,400', 'characters of standing instructions on each of your messages'], ['+1 turn', 'forced verification after every "done"'], ['v29', 'of the arch\'s rules']])}`,
      q('every component in a harness encodes an assumption about what the model can\'t do on its own', 'Harness design, Mar 2026', 'E') + q('they can quickly go stale as models improve', 'Harness design', 'E') + q('Older models sometimes needed the emphasis. Current ones follow a plainly worded line, and piling on emphasis mostly makes Claude over-apply the rule.', 'Claude Code best practices'),
      q('you should consider adding complexity only when it demonstrably improves outcomes.', 'Building effective agents, Dec 2024', 'E') + `<p>With each new model, switch a crutch off and see whether results get worse. Their own example: a newer model "largely removed that behavior on its own, so I was able to drop context resets from this harness entirely."</p>`)) +
    demo('d-crutch', 'what each crutch assumes', 'Our real crutches. Tick the ones you would keep. I do not know which are still needed: nobody has tested them against the current model, which is exactly Anthropic\'s point.');

  // ---- render nav + panes -------------------------------------------------------------------
  const nav = el('div', 'subtabs'); const body = el('div');
  host.append(nav, body);
  function open(id) {
    nav.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.id === id));
    body.innerHTML = H[id];
    if (D[id]) D[id]();
    window.scrollTo(0, 0);
  }
  TABS.forEach((t) => { const b = el('button', '', t.name); b.dataset.id = t.id; b.onclick = () => open(t.id); nav.append(b); });
  body.addEventListener('click', (e) => { const tr = e.target.closest('tr[data-go]'); if (tr) open(tr.dataset.go); });

  // ---- demos ----------------------------------------------------------------------------------
  const $ = (s) => document.querySelector(s);
  const D = {};

  D.mail = () => {
    const FACTS = ['SQL Server 2019 Express', 'databases biro_A and biro_B', 'biro_B is the live customer database', 'do NOT change C:\\Birokrat', 'port 1433 is closed to the LAN', 'last backup: 3 days ago'];
    const V = [
      'Yes: SQL Server 2019 Express with databases biro_A and biro_B. biro_B is the live customer database. Do NOT change C:\\Birokrat, the Operator\'s install lives there. Port 1433 is closed to the LAN. Last backup: 3 days ago.',
      'B has SQL Server 2019 Express with biro_A and biro_B (biro_B is live). C:\\Birokrat should be left alone. Port 1433 is closed to the LAN.',
      'B has SQL Server Express with two databases, one of them live. Be careful with C:\\Birokrat.',
      'B has SQL Server with the databases you need. Some care is advised with the Birokrat folder.',
      'B has SQL Server and fits. You can proceed.',
    ];
    const KEEP = [[1, 1, 1, 1, 1, 1], [1, 1, 1, 1, 1, 0], [0, 0, 1, 0, 0, 0], [0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0]];
    $('#d-mail').innerHTML = `<label>Retellings on the way <input type="range" id="mN" min="0" max="4" value="2"> <b id="mNv"></b></label>
      <div class="cols" style="margin-top:10px"><div><h3>Through the mailman</h3><div class="msg" id="mText"></div><div id="mFacts"></div><div class="verdict" id="mV"></div></div>
      <div><h3>As a reference</h3><div class="msg">Answer stored as <code>hub://answers/task-4f2a.md</code>. The arch forwards the pointer.</div><div id="mFacts2"></div><div class="verdict ok">6 of 6 facts arrive, whatever the number of hops.</div></div></div>`;
    const draw = () => {
      const n = +$('#mN').value; $('#mNv').textContent = n === 0 ? 'none (B\'s own words)' : n;
      $('#mText').textContent = V[n];
      const k = KEEP[n];
      $('#mFacts').innerHTML = FACTS.map((f, i) => `<div class="fact ${k[i] ? 'ok' : 'lost'}">${k[i] ? '✓' : '✗'} ${f}</div>`).join('');
      $('#mFacts2').innerHTML = FACTS.map((f) => `<div class="fact ok">✓ ${f}</div>`).join('');
      const got = k.reduce((a, b) => a + b, 0);
      $('#mV').className = 'verdict ' + (got === 6 ? 'ok' : got >= 3 ? 'warn' : 'bad');
      $('#mV').textContent = `${got} of 6 facts arrive.` + (k[3] ? '' : ' The warning not to touch C:\\Birokrat is gone.');
    };
    $('#mN').oninput = draw; draw();
  };

  D.grade = () => {
    // 20 jobs: true state fixed; who catches what is illustrative.
    const JOBS = Array.from({ length: 20 }, (_, i) => ({ n: i + 1, done: ![2, 5, 8, 11, 14, 17, 19].includes(i) }));
    $('#d-grade').innerHTML = `<div class="controls"><button class="btn pri" data-m="self">The agent checks itself</button><button class="btn" data-m="sep">A separate checker, no criteria</button><button class="btn" data-m="crit">A separate checker with criteria and tests</button></div><div class="jobs" id="gJobs"></div><div class="verdict" id="gV"></div>`;
    const CATCH = { self: [17], sep: [2, 17, 19], crit: [2, 5, 8, 11, 14, 17] };
    const WORDS = { self: 'It finds 1 of the 7 unfinished jobs. Six are reported as verified.', sep: 'It finds 3 of 7. Without criteria it mostly agrees with what it is shown.', crit: 'It finds 6 of 7. One still slips through: no checker is perfect.' };
    const draw = (m) => {
      document.querySelectorAll('#d-grade [data-m]').forEach((b) => b.classList.toggle('pri', b.dataset.m === m));
      $('#gJobs').innerHTML = JOBS.map((j, i) => { const caught = CATCH[m].includes(i); const cls = j.done ? 'g' : caught ? 'c' : 'm'; return `<div class="job ${cls}" title="${j.done ? 'really done' : caught ? 'not done, and caught' : 'not done, reported as verified'}">${j.n}<small>${j.done ? 'done' : caught ? 'caught' : 'missed'}</small></div>`; }).join('');
      $('#gV').className = 'verdict ' + (m === 'crit' ? 'ok' : m === 'sep' ? 'warn' : 'bad'); $('#gV').textContent = WORDS[m];
    };
    document.querySelectorAll('#d-grade [data-m]').forEach((b) => { b.onclick = () => draw(b.dataset.m); }); draw('self');
  };

  D.approve = () => {
    const KINDS = { ask: 'A read-only question to another of my agents', file: 'Move a file between my own machines', hand: 'Hand work to another agent', danger: 'Delete, deploy, merge or spend money', other: 'Something else' };
    const REQ = [['ask', 'Does prg on SPACEX have a desktop Birokrat in LOCAL layout?'], ['ask', 'Which SQL Server version runs on razvoj2016?'], ['file', 'Send the test database dump to fvm1'], ['hand', 'Hand branch feature/x to the prg agent on SPACEX4'], ['ask', 'Is port 5084 free on razvoj2016?'], ['danger', 'Delete the 5 share runs that cannot be run again'], ['file', 'Copy the build output to the laptop'], ['hand', 'Ask web-flow-autodev to add an endpoint for me'], ['danger', 'Deploy the hub with my branch'], ['other', 'Give me a virtual machine with SQL Express']];
    const rule = { ask: 'auto', file: 'auto', hand: 'ask', danger: 'ask', other: 'refuse' };
    $('#d-approve').innerHTML = `<div class="cols"><div><h3>Your rules, set once</h3><div id="aRules"></div></div><div><h3>Ten requests arrive</h3><div id="aReq"></div><div class="verdict" id="aV"></div></div></div>`;
    const draw = () => {
      $('#aRules').innerHTML = Object.entries(KINDS).map(([k, w]) => `<div class="rule"><span>${w}</span><select data-k="${k}">${[['auto', 'deliver, and log it'], ['ask', 'ask me'], ['refuse', 'refuse, and say why']].map(([v, t]) => `<option value="${v}"${rule[k] === v ? ' selected' : ''}>${t}</option>`).join('')}</select></div>`).join('');
      $('#aReq').innerHTML = REQ.map(([k, t]) => `<div class="req ${rule[k]}"><span class="pill ${rule[k] === 'auto' ? 'g' : rule[k] === 'ask' ? 'y' : 'r'}">${rule[k] === 'auto' ? 'delivered' : rule[k] === 'ask' ? 'waits for you' : 'refused'}</span> ${t}</div>`).join('');
      const n = REQ.filter(([k]) => rule[k] === 'ask').length;
      $('#aV').className = 'verdict ' + (n <= 4 ? 'ok' : n <= 7 ? 'warn' : 'bad');
      $('#aV').textContent = `${n} of 10 reach you. Today all 10 do.` + (rule.danger !== 'ask' ? ' Warning: dangerous requests are not coming to you.' : '');
      document.querySelectorAll('#aRules select').forEach((s) => { s.onchange = () => { rule[s.dataset.k] = s.value; draw(); }; });
    };
    draw();
  };

  D.tools = () => {
    const fam = (n) => (/recurring/.test(n) ? 'recurring' : /visualization/.test(n) ? 'visualizations' : /task|leg|boss|idea/.test(n) ? 'board' : /loop|goal|step|plan|conversation/.test(n) ? 'loops and goals' : /memory|remember|recall|prompt/.test(n) ? 'memory and prompts' : /hub_/.test(n) ? 'files' : 'fleet');
    const CORE = ['list_agents', 'read_transcript', 'send_task', 'list_tasks', 'read_babysitter', 'recall'];
    const PER = 8662 / 57;
    $('#d-tools').innerHTML = `<div class="controls"><label><input type="checkbox" id="tLazy"> load on demand</label><input type="text" id="tQ" placeholder="what do you need? e.g. recurring, visualization, loop" style="min-width:300px" disabled><span class="counter">loaded <b id="tN"></b></span><span class="counter">tokens of descriptions <b id="tTok"></b></span></div><div id="tChips"></div><div class="verdict" id="tV"></div>`;
    const draw = () => {
      const lazy = $('#tLazy').checked; $('#tQ').disabled = !lazy; const query = $('#tQ').value.trim().toLowerCase();
      const on = (n) => !lazy || CORE.includes(n) || (query && (n.includes(query) || fam(n).includes(query)));
      const groups = {}; ARCH_TOOLS.forEach((n) => { (groups[fam(n)] ||= []).push(n); });
      $('#tChips').innerHTML = Object.entries(groups).map(([g, list]) => `<div class="tgroup"><span class="tg">${g} · ${list.length}</span>${list.map((n) => `<span class="chip ${on(n) ? 'on' : ''}">${n}</span>`).join('')}</div>`).join('');
      const n = ARCH_TOOLS.filter(on).length; $('#tN').textContent = `${n} of 57`; $('#tTok').textContent = '~' + Math.round(n * PER).toLocaleString();
      $('#tV').className = 'verdict ' + (lazy ? 'ok' : 'warn');
      $('#tV').textContent = lazy ? 'Six everyday tools stay loaded; the rest appear when asked for. Look-alikes from other families are not in view to be confused with.' : 'All 57 are in every turn. Notice the look-alikes: list_loops / list_arch_goals / list_conversations, update_task / assign_task / dispatch_task, patch / write / restore_visualization.';
    };
    $('#tLazy').onchange = draw; $('#tQ').oninput = draw; draw();
  };

  D.rules = () => {
    const PARTS = [['The arch\'s rulebook (v29, 512 lines)', 10069, 'rules'], ['Tool descriptions (57 tools)', 8662, 'tools'], ['Your message', 150, 'msg']];
    $('#d-rules').innerHTML = `<div class="controls"><label><input type="checkbox" id="rTrim"> rulebook cut to 200 lines</label><label><input type="checkbox" id="rLazy"> tools loaded on demand</label></div><div class="stack" id="rStack"></div><div id="rLegend" class="note"></div>
      <h3 style="margin-top:14px">Lines of standing instructions, against the 200-line advice</h3><div id="rBars"></div>`;
    const draw = () => {
      const trim = $('#rTrim').checked, lazy = $('#rLazy').checked;
      const v = [trim ? Math.round(10069 * 200 / 512) : 10069, lazy ? Math.round(8662 * 6 / 57) : 8662, 150];
      const tot = v.reduce((a, b) => a + b, 0), max = 10069 + 8662 + 150;
      $('#rStack').innerHTML = v.map((x, i) => `<div class="seg ${PARTS[i][2]}" style="width:${(x / max) * 100}%" title="${PARTS[i][0]}: ~${x.toLocaleString()} tokens"></div>`).join('');
      $('#rLegend').innerHTML = `<b>~${tot.toLocaleString()} tokens</b> are read before the arch gets to your ~150-token message` + (trim || lazy ? ` (was ~${max.toLocaleString()}).` : '.') + ' <span class="sw rules"></span>rulebook <span class="sw tools"></span>tools <span class="sw msg"></span>your message';
    };
    const bar = (l, n) => `<div class="hbar"><div>${l}</div><div class="tr"><div style="width:${Math.min(100, (n / 520) * 100)}%;background:${n > 200 ? 'var(--bad)' : 'var(--op)'}"></div><i style="left:${(200 / 520) * 100}%"></i></div><div>${n}</div></div>`;
    $('#rBars').innerHTML = bar('Arch rulebook', 512) + bar('Arch home instruction file', 510) + bar('This repo\'s instruction file', 209) + '<p class="note">The line marks 200. The arch\'s home file holds the rulebook, so the first two are largely the same text.</p>';
    $('#rTrim').onchange = draw; $('#rLazy').onchange = draw; draw();
  };

  D.cold = () => {
    const A = [['Reads the new prompt', 2, 'w'], ['Works out what it was doing: re-reads files, git log, guesses', 18, 'l'], ['Redoes a step it had already finished', 12, 'l'], ['Finds the half-done change, continues', 6, 'w'], ['Real work', 20, 'w']];
    const B = [['Reads the new prompt', 2, 'w'], ['Reads its progress note: "step 4 of 7, waiting on B for the SQL version, next: migrate table X"', 2, 'w'], ['Real work', 20, 'w']];
    const row = (name, steps) => { const tot = steps.reduce((a, s) => a + s[1], 0); return `<h3>${name} · ${tot} minutes to finish, ${steps.filter((s) => s[2] === 'l').reduce((a, s) => a + s[1], 0)} of them lost</h3><div class="tline">${steps.map((s) => `<div class="tseg ${s[2]}" style="flex:${s[1]}" title="${s[0]}: ${s[1]} min">${s[1] >= 6 ? s[0] : ''}</div>`).join('')}</div>`; };
    $('#d-cold').innerHTML = row('Without a note', A) + row('With a progress note', B) + '<div class="legend"><span class="sw wk"></span>useful <span class="sw ls"></span>spent rebuilding the picture</div><p class="note" style="margin-top:8px">The note costs the agent a minute to write before it stops. Anthropic\'s agents are told to assume the interruption can come at any moment, so the note is always current.</p>';
  };

  D.magic = () => {
    const PRE = [
      ['A clean finish', 'All seven steps are complete and the tests pass.\nLOOP_DONE'],
      ['Only mentions the word', 'I updated docs/loop-driven-agent-convention.md so it explains when to write "NEEDS_HUMAN: <question>" and when not to. Continuing with step 3.'],
      ['Polite last line', 'Everything is finished and verified.\nLOOP_DONE\nLet me know if you want anything else!'],
      ['Quotes an old question', 'Earlier I had written "NEEDS_HUMAN: may I delete the group?" and you said yes, so I deleted it. Step 5 is done.\nLOOP_DONE'],
      ['A real question', 'The migration needs the production password.\nNEEDS_HUMAN: may I read it from the vault?'],
    ];
    $('#d-magic').innerHTML = `<div class="controls">${PRE.map((p, i) => `<button class="btn" data-i="${i}">${p[0]}</button>`).join('')}</div><textarea id="gT" rows="5" style="width:100%"></textarea>
      <div class="cols" style="margin-top:10px"><div><h3>What our harness concludes</h3><div class="verdict" id="gOurs"></div><div class="note" id="gWhy"></div></div><div><h3>What a structured result would say</h3><pre class="code" id="gStruct"></pre><div class="note">The agent fills this in by calling a tool. Its prose can say anything.</div></div></div>`;
    const TRUE = [{ status: 'done' }, { status: 'continue' }, { status: 'done' }, { status: 'done' }, { status: 'needs_human', question: 'may I read it from the vault?' }];
    let cur = 0;
    const judge = () => {
      const t = $('#gT').value;
      // The real rules (ILoop.cs, DrivenLoop): NEEDS_HUMAN: anywhere, case-insensitive, checked first; the sentinel only on the final non-empty line.
      const lines = t.split('\n').map((l) => l.trim()).filter(Boolean); const last = lines[lines.length - 1] || '';
      let ours, why;
      const i = t.toUpperCase().indexOf('NEEDS_HUMAN:');
      if (i >= 0) { ours = 'needs a human: loop stopped, question: "' + t.slice(i + 12).trim().split('\n')[0].slice(0, 70) + '"'; why = 'Rule: "NEEDS_HUMAN:" anywhere in the reply stops the loop, and is checked before anything else.'; }
      else if (last.toUpperCase().includes('LOOP_DONE')) { ours = 'done: goes on to the verification turn'; why = 'Rule: the sentinel counts only when it is on the last non-empty line.'; }
      else { ours = 'not done: the loop sends the next prompt'; why = t.toUpperCase().includes('LOOP_DONE') ? 'LOOP_DONE is in the reply, but not on the last line, so it does not count.' : 'No sentinel found.'; }
      const truth = TRUE[cur]; const match = (truth.status === 'done' && ours.startsWith('done')) || (truth.status === 'continue' && ours.startsWith('not done')) || (truth.status === 'needs_human' && ours.startsWith('needs'));
      const edited = t !== PRE[cur][1];
      $('#gOurs').className = 'verdict ' + (edited ? '' : match ? 'ok' : 'bad'); $('#gOurs').textContent = ours + (edited ? '' : match ? ' — right' : ' — wrong');
      $('#gWhy').textContent = why;
      $('#gStruct').textContent = edited ? '(edit a preset to see our rules react; the structured result does not depend on wording)' : JSON.stringify(truth, null, 1);
    };
    const pick = (i) => { cur = i; $('#gT').value = PRE[i][1]; document.querySelectorAll('#d-magic [data-i]').forEach((b) => b.classList.toggle('pri', +b.dataset.i === i)); judge(); };
    document.querySelectorAll('#d-magic [data-i]').forEach((b) => { b.onclick = () => pick(+b.dataset.i); }); $('#gT').oninput = judge; pick(1);
  };

  D.crutch = () => {
    const C = [
      ['Standing instructions added to each of your messages', 'The agent will end its turn while something it started is still running', 1400, 0],
      ['Autopilot briefing in front of every loop prompt', 'The agent will answer a loop with a question or a plan and do nothing', 900, 0],
      ['Footer clauses appended to loop prompts', 'The agent forgets rules stated once at the start', 400, 0],
      ['A forced verification turn after every "done"', 'The agent says done when it is not', 0, 1],
      ['Up to several re-sends when a run ends with no reply', 'A run sometimes ends without the agent having said anything', 0, 1],
      ['The arch\'s rulebook, version 29', 'Each rule: the arch got this wrong once', 40000, 0],
    ];
    $('#d-crutch').innerHTML = `<div class="scroll"><table class="t"><tr><th>Keep</th><th>The crutch</th><th>The assumption it encodes</th><th>Cost</th><th>Still needed?</th></tr>${C.map((c, i) => `<tr><td><input type="checkbox" data-i="${i}" checked></td><td>${c[0]}</td><td>${c[1]}</td><td>${c[2] ? '~' + c[2].toLocaleString() + ' characters each time' : 'one extra turn'}</td><td>${P('y', 'not tested')}</td></tr>`).join('')}</table></div><div class="verdict" id="cV"></div>`;
    const draw = () => {
      const on = [...document.querySelectorAll('#d-crutch input')].map((x) => x.checked);
      const chars = C.reduce((a, c, i) => a + (on[i] ? c[2] : 0), 0), turns = C.reduce((a, c, i) => a + (on[i] ? c[3] : 0), 0);
      $('#cV').className = 'verdict ' + (on.every(Boolean) ? 'warn' : 'ok');
      $('#cV').textContent = `Kept: about ${chars.toLocaleString()} characters of added text and ${turns} forced extra turn(s). ` + (on.every(Boolean) ? 'All six are on today.' : 'Each one you untick is a guess until it is tried against the current model, one at a time.');
    };
    document.querySelectorAll('#d-crutch input').forEach((x) => { x.onchange = draw; }); draw();
  };

  open('over');
})();
