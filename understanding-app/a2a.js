// Agent-to-agent communication as it is today. The journey is read from docs/agents.md and the
// openspec changes repo-agent-requests, repo-agent-requests-goal-drive, arch-goal-conversations;
// the numbers are this hub's own agent-requests.json on 2026-12-24.
(function () {
  const $ = (s) => document.querySelector(s);
  const el = (t, c, h) => { const e = document.createElement(t); if (c) e.className = c; if (h != null) e.innerHTML = h; return e; };

  // ---- the journey ------------------------------------------------------------------------
  // [lane, kind, short, long]   kind: hop | turn | wait | human
  const STEPS = [
    ['a', 'hop', 'Calls request_arch', 'A cannot reach B. It writes a request to the arch: the question for B, what to do if B fits, what to do if nobody fits. The tool only <b>records</b> it on A\'s own harness.'],
    ['a', 'wait', 'Ends its turn, parks the work', 'No answer can come back inside this turn. A must leave its work in a state somebody else could pick up, and stop. Its working context is gone when the answer arrives.'],
    ['op', 'hop', 'The hub pulls the request', 'A\'s machine cannot call the hub (the fleet line runs hub → machine only). The hub fetches the request on its next pull and lists it under Repo Agent Requests.'],
    ['op', 'wait', 'Waits for you', 'Nothing moves until you look at the tab. The arch is never woken by a request.'],
    ['op', 'human', 'You approve: as a message, or as a goal', 'You choose between "one message into the arch chat" and "a goal conversation that drives it to the end". A wrong pick means the arch does one step and goes idle.'],
    ['arch', 'turn', 'Arch reads the request', 'A full model turn of the arch, just to read what A wrote and decide whom to ask.'],
    ['arch', 'hop', 'send_task to B', 'Refused if B is mid-turn (one run slot per repo), if B sits on your branch ("claimed"), or if B\'s machine does not allow sends.'],
    ['b', 'turn', 'B runs a whole turn to answer', 'The question lands in B\'s conversation as a prompt, in the middle of whatever B was doing. B checks its disk and writes the answer as prose.'],
    ['arch', 'wait', 'Arch waits for its timer', 'A goal conversation is not woken when B finishes. It looks again when its quiet floor passes: 5 minutes by default.'],
    ['arch', 'turn', 'Arch reads B\'s transcript', 'Another arch turn. There is no reply object: the arch reads B\'s last messages and interprets the prose.'],
    ['arch', 'hop', 'send_task back to A', 'The arch rewrites B\'s answer in its own words and sends it to A. Refused again if A is busy by now.'],
    ['a', 'turn', 'A receives a new prompt', 'The answer arrives as a prompt tagged arch@machine, in a new turn. A has to rebuild what it was doing from its notes.'],
  ];
  const LANES = [['a', 'Repo agent A', 'machine 1'], ['op', 'You + the hub', 'Requests tab'], ['arch', 'Arch', 'no hands, relays only'], ['b', 'Repo agent B', 'machine 2']];
  const lanes = $('#lanes'); const cols = {};
  LANES.forEach(([k, name, sub]) => { const d = el('div', 'lane ' + k, `<h4>${name}</h4><small>${sub}</small>`); cols[k] = d; lanes.append(d); });
  const TAG = { turn: 'model turn', wait: 'wait', human: 'you' };
  const evs = STEPS.map((s, i) => { const d = el('div', `ev ${s[1]}`, `<span class="n">${i + 1}</span>${s[2]}${TAG[s[1]] ? `<span class="tag ${s[1]}">${TAG[s[1]]}</span>` : ''}`); cols[s[0]].append(d); return d; });
  let at = 0;
  function show() {
    evs.forEach((d, i) => { d.classList.toggle('on', i < at); d.classList.toggle('cur', i === at - 1); });
    const done = STEPS.slice(0, at);
    $('#cHops').textContent = done.filter((s) => s[1] === 'hop').length;
    $('#cTurns').textContent = done.filter((s) => s[1] === 'turn').length;
    $('#cWaits').textContent = done.filter((s) => s[1] === 'wait').length;
    $('#cPeople').textContent = done.filter((s) => s[1] === 'human').length;
    $('#steptext').innerHTML = at === 0 ? 'A is working and needs one fact from B.' : at === STEPS.length
      ? `<b>Done.</b> One question and one answer took ${STEPS.length} steps: 4 hand-overs, 4 full model turns, 3 waits and one decision of yours. Two agents on one phone call would need two.`
      : `<b>${at}. ${STEPS[at - 1][2]}.</b> ${STEPS[at - 1][3]}`;
    $('#next').disabled = at >= STEPS.length;
  }
  $('#next').onclick = () => { at = Math.min(STEPS.length, at + 1); show(); };
  $('#all').onclick = () => { at = STEPS.length; show(); };
  $('#reset').onclick = () => { at = 0; show(); };
  show();

  // ---- this hub's history -------------------------------------------------------------------
  $('#tiles').innerHTML = [['12', 'steps for one question and one answer'], ['4', 'full model turns to relay it'], ['47%', 'of requests you dismissed'], ['42 h', 'average wait for your decision (median: 5 min)']]
    .map((t) => `<div class="tile"><b>${t[0]}</b><span>${t[1]}</span></div>`).join('');
  const bar = (label, v, max, words, color) => `<div class="hbar"><div>${label}</div><div class="tr"><div style="width:${(v / max) * 100}%;background:${color}"></div></div><div>${words}</div></div>`;
  $('#outcome').innerHTML = bar('Approved as one message', 14, 43, '14', 'var(--a)') + bar('Approved as a goal', 7, 43, '7', 'var(--arch)') + bar('Approved, older kind', 2, 43, '2', '#5b6b7d') + bar('Dismissed', 20, 43, '20', 'var(--bad)')
    + '<p class="note" style="margin-top:8px">Nearly half were turned down. Either agents ask for the wrong things, or the request is the only tool they have for things that should not need a request.</p>';
  $('#waits').innerHTML = bar('Decided within an hour', 30, 43, '30', 'var(--op)') + bar('Took longer than an hour', 13, 43, '13', 'var(--bad)')
    + '<p class="note" style="margin-top:8px">Half were decided within 5 minutes; the average is 42 hours because 13 sat for long, the longest for 17 days. While a request waits, the agent that made it is stopped or working around it.</p>';

  // ---- tables ---------------------------------------------------------------------------------
  const table = (id, head, rows) => { $(id).innerHTML = '<tr>' + head.map((h) => `<th>${h}</th>`).join('') + '</tr>' + rows.map((r) => '<tr>' + r.map((c) => `<td>${c}</td>`).join('') + '</tr>').join(''); };
  const P = (c, t) => `<span class="pill ${c}">${t}</span>`;
  table('#friction', ['Rough edge', 'What you feel', 'Why it was built that way'], [
    ['No direct line', 'Everything goes through the arch, even a yes-or-no question', 'The fleet line runs hub → machine only; a machine holds no credential for the hub or for other machines'],
    ['You approve every request', 'Agents wait for you; 13 of 43 waited over an hour', 'An agent that can start arch turns can spend your budget and attention at will'],
    ['Answers are never answers', 'The reply comes later as a new prompt; the agent has lost its working context', 'A tool call cannot wait for a human decision and two other agents\' turns'],
    ['The arch works on a timer', 'Minutes of dead time between "B answered" and "the arch noticed"', 'You rejected wake-ups: they interrupted the arch while it was doing something else'],
    ['Prose in, prose out', 'The arch reads B\'s transcript and retells it; details get lost or reworded', 'Agents only have conversations; there is no reply object to hand back'],
    ['One run slot per repo', 'A probe barges into B\'s work, or is refused because B is busy or on your branch', 'One writer per checkout keeps two turns from editing the same files'],
    ['Every relay is a model turn', 'Slow, and paid for: four turns to carry one fact', 'The arch is a conversation, not a program; it can only act by taking a turn'],
    ['No thread', 'A request, a goal, a conversation and two transcripts, tied together by ids you have to follow', 'Each piece was added as its own feature, on its own store'],
    ['Moving a file takes three agents', 'A uploads, the arch transfers, B downloads', 'Same reason as the first row: no machine can reach another directly'],
  ]);
  table('#needs', ['The agent wants to…', 'It must use', 'Goes through', 'Answer comes back as'], [
    ['Ask another agent a question', '<code>request_arch</code> with a probe', 'you, then the arch, then the other agent', 'a later prompt'],
    ['Hand a branch to a same-repo agent', '<code>request_arch</code> with "if it fits"', 'you, then the arch', 'a later prompt, maybe'],
    ['Give another machine a file', '<code>hub_upload</code>, then a request', 'the arch\'s <code>hub_transfer</code>, then the other agent\'s <code>hub_download</code>', 'a later prompt'],
    ['See who exists', '<code>my_peers</code>', 'nobody: answered at once', 'a tool result ' + P('g', 'the only direct one')],
    ['Know what became of its request', '<code>my_requests</code>', 'nobody', 'a status word'],
    ['Split its own work', '<code>start_goal_conversation</code>', 'nobody: its own checkout', 'a summary in its own chat'],
    ['Be told what to do', 'nothing: it waits', 'the arch\'s <code>send_task</code>', '—'],
  ]);
  table('#good', ['Property', 'Why it matters'], [
    ['Nothing happens behind your back', 'Every cross-agent action is one you approved, and it is written down'],
    ['Works with machines that accept nothing from outside', 'Only the hub ever calls a machine'],
    ['An agent cannot spend your budget by itself', 'No agent can start another agent\'s turn'],
    ['One place to see it all', 'The Requests tab and the goal conversations are the whole picture'],
    ['It is in real use', '43 requests so far, 23 carried out, across six agents'],
  ]);
  table('#questions', ['Question', 'What hangs on it'], [
    ['Which exchanges still need your approval?', 'Reading a fact from another agent is not the same as handing it work. Today both wait for you.'],
    ['May an answer come back inside the asking turn?', 'That removes the lost context, but it means a turn that waits on another agent.'],
    ['Does a question have to cost the other agent a turn?', 'Many probes ask for facts a machine could answer without a model: a file exists, a service runs, a branch is pushed.'],
    ['Should the arch stay the only road between agents?', 'It keeps one place of control, and it puts a slow, paid relay on every exchange.'],
    ['What is the unit: a message, a thread, a task?', 'Today the pieces are tied together by ids. A thread with a beginning and an end would be one thing to look at.'],
    ['What may one machine know about another?', 'Any direct line needs a credential the machines do not have today, on purpose.'],
  ]);
})();
