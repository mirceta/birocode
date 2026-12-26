// EDGE CASES — every non-happy path of a job that travels between agents, and how the system on
// branch feat/send-as-written treats it today. Read from the code and from the runs of 25–26 Dec.
// Levels: self = resolves by itself · you = by design it asks the Operator once · part = works but a
// named gap remains · none = not handled · unk = not examined. Evidence: live (real fleet), iso
// (isolated harness), unit (unit test), code (read from the code, never exercised).
(function () {
  const host = document.querySelector('#t-edges'); if (!host) return;
  const LV = { self: ['Resolves by itself', '#3fb97a'], you: ['Asks you once, by design', '#4da3ff'], part: ['Works, with a gap', '#e0a23a'], none: ['Not handled', '#d9605a'], unk: ['Not examined', '#6b7684'] };
  const EV = { live: 'seen on the real fleet', iso: 'run on the isolated harness', unit: 'unit test only', code: 'read from the code, never exercised' };
  const STAGES = [
    ['stop', '0 · The agent itself stops', 'The problem this started from. Nothing here involves another agent.'],
    ['ask', '1 · Asking', 'An agent calls request_arch with tasks.'],
    ['approve', '2 · Approval', 'Your click, or the switch.'],
    ['deliver', '3 · Delivery', 'The hub carries the brief to the other agent.'],
    ['recv', '4 · The receiving agent', 'It has the brief and takes a turn.'],
    ['back', '5 · The answer back', 'The reply travels to the agent that asked.'],
    ['ops', '6 · The hub and the machines', 'What carries all of it.'],
  ];
  // [stage, short name, level, evidence, what happens today, the gap / what would close it]
  const C = [
    ['stop', 'Finished, nothing lined up', 'none', 'live', 'The Babysitter shows "finished". Nothing prompts the agent.', 'Something must decide what is next: a queue, the arch, or a rule. Not designed yet.'],
    ['stop', 'Asked a question nobody reads', 'none', 'live', 'The Babysitter shows "question". The agent waits for ever.', 'Route the question to you once (a notification), or to the arch.'],
    ['stop', 'Stuck mid-turn', 'none', 'live', 'The Babysitter shows "stuck" after 10 minutes without output.', 'Nothing stops or restarts the turn.'],
    ['stop', 'Hit its loop cap', 'none', 'live', 'The Babysitter shows "capped". The loop is over.', 'Needs you to re-arm or decide it is done.'],
    ['stop', 'Turn ended in an error', 'none', 'live', 'The Babysitter shows "error".', 'No retry, nobody told beyond the tab.'],
    ['stop', 'Said "done" but it is not', 'none', 'live', 'Measured: 21 of 30 verdicts name an unchecked part and still say verified.', 'Show the verdict\'s open points next to "done".'],

    ['ask', 'Recipient cannot be resolved (typo, two agents with that name)', 'part', 'iso', 'Recorded anyway. On approval it is refused and stays pending with the reason; with approval off it stays pending with a note.', 'The asking agent is never told. It should be refused when asked, or reported back.'],
    ['ask', 'Recipient outside the hub\'s scope', 'part', 'live', 'Refused before your approval is spent; stays pending with the reason (fixed 26 Dec, after two real failures).', 'The asking agent is not told while it is still pending. my_peers does not show which agents THIS hub may send to.'],
    ['ask', 'One brief for several recipients', 'self', 'unit', 'One task each (fixed 26 Dec: three collapsed into one on the real run).', ''],
    ['ask', 'Too many tasks or too long a brief', 'self', 'unit', 'Refused with what to do instead; nothing is recorded.', ''],
    ['ask', 'Agent floods the list', 'self', 'unit', 'At most 20 pending per agent; the same text to the same recipient is not recorded twice.', ''],
    ['ask', 'Nobody ever decides', 'none', 'code', 'A pending request stays pending for ever. The asker reads "pending" if it looks.', 'No expiry and no message for pending requests. With approval off this mostly disappears for agents in scope.'],
    ['ask', 'Asker\'s machine runs an older build', 'unk', 'code', 'Its tool has no tasks field; it can only write a plain request to the arch.', 'Not tried. Closed by the fleet update.'],
    ['ask', 'Asker\'s hub never pulls its request', 'none', 'code', 'The request sits on the asker\'s machine as pending.', 'The asker cannot tell "not seen by any hub" from "not decided yet".'],

    ['approve', 'Approved twice, or in two tabs', 'self', 'unit', 'The decision is final; the second click gets "already approved".', ''],
    ['approve', 'Asker withdraws while you click', 'self', 'unit', 'One wins under the store\'s lock; the other is told why.', ''],
    ['approve', 'Approval off: two agents answering each other', 'self', 'iso', 'A brief back to the agent that just sent an automatic brief stays pending for you.', ''],
    ['approve', 'Approval off: a ring of three or more agents', 'part', 'code', 'Not caught by the return-leg rule. Only the cap stops it: 6 per agent per hour by default.', 'It runs until the cap, then waits for you. No detection of the ring itself.'],
    ['approve', 'Approval off: a brief that asks for something harmful', 'none', 'code', 'Delivered. The envelope says deploy, merge, push, delete and spending are not authorised.', 'That is advice to the receiving model, not a lock. Your safeguard is the log and the switch.'],
    ['approve', 'Hub restarts between approval and sending', 'you', 'code', 'The brief is marked "may or may not have arrived" before the send, so it is never sent twice by itself.', 'With approval off this still needs you; the asker is told.'],

    ['deliver', 'Receiver is busy', 'self', 'iso', 'Waits; tried again every few seconds, one brief per tick. The asker is told after 30 minutes.', ''],
    ['deliver', 'Receiver stays busy for half a day', 'you', 'unit', 'After 12 hours it asks for your OK again; after another 12 it expires, not sent.', ''],
    ['deliver', 'Receiver\'s machine is unreachable', 'part', 'code', 'Marked failed with the reason; the asker is told at once.', 'It is NOT retried by itself, even though a network blip passes. Needs your "Try again".'],
    ['deliver', 'The send went out, the confirmation was lost', 'part', 'iso', 'An attempt id makes a retry safe: the receiver starts no second turn.', 'Only on machines with this build. On an older build a retry can deliver twice; the card says so.'],
    ['deliver', 'Receiver\'s machine refuses sends or its gate is closed', 'you', 'code', 'Failed with the reason; the asker is told.', 'Only that machine\'s operator can open it.'],
    ['deliver', 'You are working in the receiver', 'you', 'unit', 'Not sent; asks for your OK ("Deliver anyway"). The asker is told.', ''],
    ['deliver', 'Receiver changed branch since approval', 'you', 'unit', 'Not sent; asks for your OK with what changed.', 'Checked while the brief waits, not at the instant of sending.'],
    ['deliver', 'Receiver has no conversation that can be resumed', 'part', 'iso', 'Failed with the reason; the asker is told.', 'Someone must open that agent\'s dock. Nothing does it automatically.'],
    ['deliver', 'Receiver was removed from the machine', 'self', 'code', 'Failed with the reason; expires after 12 hours; the asker is told and can withdraw.', ''],
    ['deliver', 'Turn started, but the proof came late', 'none', 'iso', 'Shown as "needs your OK again: may have arrived".', 'The brief DID arrive, yet the harness never reads the reply for it, so the answer never comes back.'],
    ['deliver', 'Several briefs for one receiver', 'self', 'iso', 'One at a time; the rest wait behind the busy agent.', ''],
    ['deliver', 'A failed brief left on your list', 'self', 'unit', 'Expires 12 hours after the last attempt; the asker can withdraw it sooner (added 26 Dec after you hit it).', 'Not yet live.'],

    ['recv', 'Receiver does more than the brief allows', 'none', 'code', 'Nothing stops it. It has a shell on its machine.', 'Only the envelope\'s words. Same limit as an arch task today.'],
    ['recv', 'Receiver\'s turn dies (error, crash, a deploy on its machine)', 'none', 'code', 'No reply is ever stored. The harness looks for 24 hours and then stops looking.', 'The asker is never told "no reply". It waits for nothing.'],
    ['recv', 'Receiver replies with a question', 'part', 'code', 'The question travels back as the answer.', 'Answering it is a new request, with a new click unless approval is off.'],
    ['recv', 'Receiver works for many hours', 'part', 'code', 'The reply is read when its turn ends, up to 24 hours after delivery.', 'Longer than that and the reply is not collected.'],
    ['recv', 'Someone prompts the receiver before its reply is read', 'none', 'code', 'The harness takes the receiver\'s LATEST reply after delivery.', 'That can be the reply to the other prompt: the asker gets the wrong answer, with no warning.'],
    ['recv', 'A very long reply', 'self', 'unit', 'Cut at 4000 characters with a note that the rest is in that agent\'s chat.', ''],
    ['recv', 'Receiver passes the work on to a third agent', 'self', 'code', 'That is a new request from the receiver, with its own approval or cap.', 'Nothing links the two in the log.'],

    ['back', 'Asker is busy when the answer is ready', 'self', 'live', 'The answer waits and goes in when the turn ends (seen 26 Dec, three answers).', ''],
    ['back', 'Asker stays busy for 12 hours', 'part', 'unit', 'The relay gives up; the answer stays on the request card.', 'The asker only finds it if it reads my_requests.'],
    ['back', 'Asker is outside the hub\'s scope', 'part', 'code', 'The answer cannot be sent to it; it stays on the card and in my_requests.', ''],
    ['back', 'You are chatting with the asker when the answer arrives', 'part', 'live', 'It arrives as a turn you did not start; your next prompt waits for it.', 'Could hold back while you are active there.'],
    ['back', 'Asker is on another machine', 'unk', 'unit', 'The state and the answer are pushed to its machine and sent to it through the fleet.', 'Never run between two real machines in this direction.'],
    ['back', 'Asker withdrew or moved on', 'part', 'code', 'A delivered brief cannot be withdrawn; its answer still arrives.', 'Harmless but noisy.'],
    ['back', 'Interim text glued to the reply', 'part', 'live', 'Seen 25 Dec: "…build hash.The running…".', 'Cosmetic; content intact.'],

    ['ops', 'The hub is down', 'part', 'code', 'Nothing moves. Everything is on disk and continues when it is back.', 'One machine carries all messages; there is no second one.'],
    ['ops', 'A deploy restarts the hub mid-job', 'part', 'live', 'Waiting briefs continue. Turns running on the hub are killed.', 'Killed turns leave loops marked running; a receiver killed mid-brief never replies.'],
    ['ops', 'The request file cannot be read', 'none', 'code', 'The store starts empty and writes over the file.', 'Every request and the switch setting are lost, with one log line.'],
    ['ops', 'Old history', 'part', 'code', 'About 500 decided requests and 1500 audit lines are kept.', 'Older messages leave the log; there is no archive.'],
    ['ops', 'Clocks differ between machines', 'unk', 'code', 'The reply is found by time: "after delivery, minus 5 seconds".', 'A clock more than a few seconds off could miss a reply or pick the wrong one. Not measured.'],
    ['ops', 'Two hubs manage the same agent', 'unk', 'code', 'Each would deliver on its own.', 'Not examined.'],
    ['ops', 'Agents talk outside the hub (git, a shared folder)', 'none', 'code', 'Not in the log.', 'By nature: the log shows what the harness carried.'],
  ].map((c, i) => ({ id: i, stage: c[0], name: c[1], lv: c[2], ev: c[3], now: c[4], gap: c[5] }));

  const count = (lv, stage) => C.filter((c) => c.lv === lv && (!stage || c.stage === stage)).length;
  const P = (c, t) => `<span class="pill ${c}">${t}</span>`;
  const panel = (title, body, note, cls = '') => `<section class="panel ${cls}"><h2>${title}</h2>${note ? `<p class="note">${note}</p>` : ''}${body}</section>`;
  const table = (head, rows) => `<div class="scroll"><table class="t"><tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</table></div>`;

  // What I would close first: ranked by how directly it breaks "give the job once".
  const FIX = [
    ['1', 'A stopped agent is nobody\'s job', 'Stage 0, all six', 'The whole goal. Everything else only helps once agents keep moving.', 'new design'],
    ['2', 'A brief that arrived "late-confirmed" never gets its answer read', 'Delivery', 'The work is done and the asker never hears. Silent.', 'small'],
    ['3', 'No "no reply" message when the receiver\'s turn dies', 'Receiving', 'The asker waits for nothing, exactly the failure you found with delivery.', 'small'],
    ['4', 'The wrong reply can be passed back', 'Receiving', 'Wrong data with no warning is worse than no data.', 'medium: tie the reply to the brief\'s own turn'],
    ['5', 'An unreachable machine is not retried', 'Delivery', 'A network blip turns into a click for you.', 'small: retry a few times with a pause'],
    ['6', 'The asker is not told while its request is still pending', 'Asking', 'Unresolvable recipient, out of scope, nobody decides: it only finds out if it looks.', 'small'],
    ['7', 'An unreadable request file is overwritten', 'Hub', 'Rare, but it loses everything at once.', 'small: keep the bad file, refuse to overwrite'],
    ['8', 'A ring of agents runs to the cap', 'Approval off', 'Bounded, so it costs turns, not safety.', 'medium'],
  ];

  const stack = `<div class="stack tall">${Object.keys(LV).map((k) => count(k) ? `<div style="width:${(count(k) / C.length) * 100}%;background:${LV[k][1]}" title="${LV[k][0]}">${count(k)}</div>` : '').join('')}</div>`;
  const legend = `<div class="eleg">${Object.keys(LV).map((k) => `<button type="button" class="elg" data-lv="${k}"><i style="background:${LV[k][1]}"></i>${LV[k][0]} · <b>${count(k)}</b></button>`).join('')}<button type="button" class="elg elg--all on" data-lv="">all · <b>${C.length}</b></button></div>`;
  const grid = `<div class="egrid">${STAGES.map((s) => `<div class="erow"><div class="est"><b>${s[1]}</b><span>${s[2]}</span><em>${count('self', s[0]) + count('you', s[0])} of ${C.filter((c) => c.stage === s[0]).length} covered</em></div><div class="ecells">${C.filter((c) => c.stage === s[0]).map((c) => `<button type="button" class="ec" data-id="${c.id}" data-lv="${c.lv}" style="--c:${LV[c.lv][1]}">${c.name}</button>`).join('')}</div></div>`).join('')}</div>`;

  host.innerHTML =
    `<section class="panel phead"><div><div class="pn">Edge cases · ${C.length} charted · 26 December</div><h2>${count('self') + count('you')} of ${C.length} non-happy paths are covered. ${count('none')} are not handled at all.</h2><p class="lead">Every way a job between agents can go wrong that I could find, stage by stage, with what the system on the branch does today. Colours say how it ends; click a case for what happens and what is missing. Most of this is read from the code: only the cases marked "seen on the real fleet" have happened.</p></div></section>` +
    panel('The map', `${stack}${legend}${grid}<div id="eInfo" class="einfo"></div>`, 'Rows are the stages of one job. Click a colour in the legend to show only that kind.') +
    panel('What I would close first', table(['#', 'Gap', 'Where', 'Why it matters', 'Size'], FIX.map((f) => [`<b>${f[0]}</b>`, `<b>${f[1]}</b>`, f[2], f[3], f[4]])), 'My ranking, by how directly each one breaks "you give a job once". Nothing here is built.') +
    panel('How sure this chart is', table(['Evidence', 'Cases', 'What it means'], Object.keys(EV).map((k) => [`<b>${EV[k]}</b>`, String(C.filter((c) => c.ev === k).length), { live: 'It happened, on 25 or 26 December or in the Babysitter\'s reports.', iso: 'Reproduced on a copy of the harness with a stand-in for the Claude CLI.', unit: 'The rule is tested in isolation; the whole path has not run.', code: 'I read what the code would do. These are the ones most likely to surprise us.' }[k]])) +
      `<p class="note" style="margin-top:10px">The chart cannot list what I did not think of. The real run of 26 December found three problems that were on no list; the next real run will likely find more. Treat the grey and the "read from the code" cases as the places to test first.</p>`);

  const info = host.querySelector('#eInfo');
  const show = (id) => {
    const c = C[id];
    host.querySelectorAll('.ec').forEach((b) => b.classList.toggle('on', Number(b.dataset.id) === id));
    info.innerHTML = `<div class="ei-h"><span class="ei-dot" style="background:${LV[c.lv][1]}"></span><b>${c.name}</b><span class="ei-lv" style="color:${LV[c.lv][1]}">${LV[c.lv][0]}</span><span class="ei-ev">${EV[c.ev]}</span></div>
      <div class="bsi-g"><div><span>What happens today</span>${c.now}</div><div><span>${c.gap ? 'What is missing' : 'Gap'}</span>${c.gap || 'None known.'}</div></div>`;
  };
  host.querySelectorAll('.ec').forEach((b) => b.addEventListener('click', () => show(Number(b.dataset.id))));
  host.querySelectorAll('.elg').forEach((b) => b.addEventListener('click', () => {
    const lv = b.dataset.lv;
    host.querySelectorAll('.elg').forEach((x) => x.classList.toggle('on', x === b));
    host.querySelectorAll('.ec').forEach((x) => { x.style.display = !lv || x.dataset.lv === lv ? '' : 'none'; });
  }));
  show(C.findIndex((c) => c.name.startsWith('Turn started')));
})();
