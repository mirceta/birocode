// Five rounds of independent critique of the hand-out plan, and the plan that came out of them.
// Each round: three fresh subagents (they never saw earlier versions or each other), one lens each:
// the code, safety, simplicity. Their findings are summarised here by the author of the plan, who
// did not re-verify their code claims himself.
(function () {
  const $ = (s) => document.querySelector(s);
  const P = (c, t) => `<span class="pill ${c}">${t}</span>`;
  const panel = (title, body, note) => `<section class="panel"><h2>${title}</h2>${note ? `<p class="note">${note}</p>` : ''}${body}</section>`;
  const table = (head, rows, cls = '') => `<div class="scroll"><table class="t ${cls}"><tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</table></div>`;

  // design-level issues per round: [blocker, major, minor]; verdict per lens
  const ROUNDS = [
    { v: 'v1', sum: 'Three new tools, kinds and a rule table, an optional wait, a dispatcher in code, machine facts, a reviewer', n: [4, 15, 5], verdict: ['after', 'after', 'rethink'] },
    { v: 'v2', sum: 'Cut to "send as written": one approve action, a list, a delivery queue, the answer relayed back', n: [3, 15, 6], verdict: ['after', 'after', 'after'] },
    { v: 'v3', sum: 'Honest about needing a peer upgrade; retry when free; status from step 1; groups', n: [0, 10, 5], verdict: ['more', 'more', 'more'] },
    { v: 'v4', sum: 'One fleet upgrade first ("release zero"); delivery states beside a final decision', n: [2, 6, 5], verdict: ['more', 'more', 'more'] },
    { v: 'v5', sum: 'Full peer contract; delivery rule calibrated for a busy fleet; fewer clicks', n: [0, 5, 2], verdict: ['more', 'more', 'more'] },
  ];
  const VW = { rethink: ['r', 'needs rethinking'], after: ['y', 'sound after the fixes'], more: ['b', 'one more revision'] };

  const CONS = [
    ['1', 'An auto-delivered "question" is an open door: the tool\'s name cannot limit what free text asks an agent with a shell', 'code + safety (simplicity: "cut it")', P('g', 'accepted'), 'Cut kinds, the rule table and all automatic delivery. Everything delivered is approved by you'],
    ['1', 'The optional wait cannot work across machines and holds the sender\'s run slot', 'code + simplicity', P('g', 'accepted'), 'Cut. Your "send and wait" idea survives only as "the answer comes back to the asker"'],
    ['1', 'No path from a peer to the hub for new tools, and no shared board', 'code (safety touched it)', P('g', 'accepted'), 'No board use at all: the existing request store and its pull channel are the record'],
    ['1', 'More surface, nothing retired; you feel nothing until late', 'simplicity', P('g', 'accepted'), 'Zero new tools; the first step is one button'],
    ['1', 'It still does not let you "just tell one agent"', 'simplicity', P('y', 'partly'), 'You still click once, but where you are (the card in the agent\'s dock), on the exact text'],
    ['1 · 2 · 3', 'The separate checker is built before anyone has measured the problem', 'all three', P('g', 'accepted'), 'Proposal 2 is now only the measurement'],
    ['2', 'The answer relayed into the asker with no click is automatic delivery by another name', 'safety', P('y', 'partly'), 'Kept, because a click per reply leaves the asker asleep; now once per request, enveloped, capped, with a box to switch it off, and listed under "less safe than today"'],
    ['2', 'Step 1 alone refuses whenever the target is busy; no status until late', 'simplicity (code confirmed "nothing is queued")', P('g', 'accepted'), 'Retry when free and visible delivery state moved into step 1'],
    ['2 · 3 · 4', 'Several steps need peer-side changes, so "hub only" was false', 'code, three rounds running', P('g', 'accepted'), 'One fleet upgrade first, with the whole peer contract in it'],
    ['3', 'A brief approved at 10:00 delivered at 03:00 into a changed situation', 'safety (code: "re-approval" contradicts a final decision)', P('g', 'accepted'), 'A delivery state beside the decision; "re-confirm delivery" when the target has moved on'],
    ['4', 'The staleness rule cancelled its own retry: a busy agent has always changed by the time it is free', 'safety + simplicity, independently', P('g', 'accepted'), 'Deliver if same conversation, same branch, and you have not written to the target since; no commit check'],
    ['4', 'Clicks stacked up to three per message', 'simplicity', P('g', 'accepted'), 'One approval; the reply queues for the asker\'s next idle moment instead of becoming a card'],
    ['5', 'A brief delivered while the target runs a goal loop is read by the loop as its own turn, and can stop or falsely "verify" it', 'safety', P('g', 'accepted'), 'A brief\'s turn is invisible to the loop engine'],
    ['5', 'Retries ride a tick that stops silently when your autopilot gate is closed', 'simplicity (safety and code noted it too)', P('g', 'accepted'), 'An explicit state on the row: "paused: hub gate closed"'],
    ['5', 'The friction you named, leaving for another tab to approve, was fixed last', 'simplicity', P('g', 'accepted'), 'Order is now: upgrade, send as written, approve where you are, then the answer relay'],
  ];
  const CONFLICT = [
    ['Limits', 'Safety: an origin chain, a daily cap, no forwarding', 'Simplicity: every hop needs your click already; cut them', 'Cut the chain and the caps. Kept: 20 pending per agent, 5 per group, and a "raised while handling request X" label so you see where a request came from'],
    ['Reading before approving', 'Safety: every brief expanded and read before the button works', 'Simplicity: forced expanding is ceremony you will tap through', 'Briefs are capped at 3000 characters and collapsed after a few lines; the button enables once each has been opened'],
    ['The reply back to the asker', 'Safety: a click before it becomes a prompt', 'Simplicity: it must flow, or the round trip stays open', 'It flows once, in an envelope, with a ticked box you can untick, and is named as a risk'],
    ['Waiting briefs', 'Safety: deliver only if nothing changed; expire after a few hours', 'Simplicity: my agents are always busy and committing; that means a click every time', 'Only a changed conversation or branch, or you writing to the target, asks for a re-confirm; 12 hours otherwise'],
    ['Looking up another agent\'s status', 'Safety: its last message is an unclicked path for text between agents', 'Simplicity: he asked for exactly this', 'A state word from the Babysitter (working, finished, stuck, for how long). No conversation text'],
  ];

  $('#t-crit').innerHTML =
    panel('What happened', `<p class="lead">Fifteen independent critics over five rounds. The plan was cut to about a third of its first size, its order was reversed, and its biggest piece of machinery was removed. Nobody questions the mechanism any more; the last round found one-line fixes.</p>
      <div class="tiles"><div class="tile"><b>15</b><span>critics: 3 per round, each fresh</span></div><div class="tile"><b>24 → 7</b><span>design-level issues per round</span></div><div class="tile"><b>4 → 0</b><span>blockers per round</span></div><div class="tile"><b>0</b><span>critics who said "ready" outright</span></div></div>`) +
    panel('Round by round', `<div id="crChart"></div>`, 'Bars: design-level issues found in that version. The three marks under each bar are the verdicts of the code, safety and simplicity critics.') +
    panel('What they agreed on, and what I did', table(['Round', 'The point', 'Who raised it', 'Taken?', 'What changed'], CONS), 'A point raised by two or more lenses independently is the strongest signal; those are named.') +
    panel('Where the critics disagreed with each other', table(['About', 'One side', 'The other side', 'How I settled it'], CONFLICT), 'Almost every conflict was the safety critic against the simplicity critic. These are judgment calls, and they are mine: you may settle them differently.') +
    panel('How the plan shrank', `<div class="cols"><div><h3>Version 1</h3>${['A new tool to hand out work', 'A new tool to report', 'A new tool for status', 'Five kinds of request', 'A rule table per kind', 'Automatic delivery for harmless kinds', 'An optional wait for the answer', 'A dispatcher that sends by itself', 'Machine facts published per machine', 'Cards on the Kanban as the record', 'A separate checker with a reviewer model'].map((x) => `<div class="fact lost">✗ ${x}</div>`).join('')}</div>
      <div><h3>Final</h3>${['Two optional fields on the request you already have', 'One new approve action: send as written', 'A delivery state you can see, with retry when the agent is free', 'The approve card where you are', 'The answer returned to the asker', 'One fleet upgrade up front', 'For the checker: a measurement, no code'].map((x) => `<div class="fact ok">✓ ${x}</div>`).join('')}</div></div>`) +
    panel('Why I stopped after round five', table(['', ''], [
      ['What round five found', 'Two lines missing from the upgrade contract, one sentence about loops, a clearer state when your gate is closed, a reordering, and one claim worded too strongly. Each critic called its own finding fixable in a line'],
      ['What it did not find', 'Anything against the mechanism. All three wrote that the design holds'],
      ['Honest limit', 'No critic ever wrote "ready". A reviewer asked to find problems finds some. I stopped on my own judgment that the findings had become spec work, and I applied round five\'s fixes without sending them out again'],
      ['The critics', 'All are the same model as me, so they share blind spots. They read the plan and the code; I did not re-check their code claims myself'],
      ['What would catch more', 'Writing the spec. The next real test is `openspec validate` and then the code'],
    ], 'kv'));

  const max = 24;
  $('#crChart').innerHTML = `<div class="crrow">${ROUNDS.map((r, i) => { const tot = r.n[0] + r.n[1] + r.n[2]; return `<div class="crcol"><div class="crbar" title="${r.n[0]} blockers, ${r.n[1]} major, ${r.n[2]} minor"><div class="cb m" style="height:${(r.n[2] / max) * 150}px"></div><div class="cb M" style="height:${(r.n[1] / max) * 150}px"></div><div class="cb b" style="height:${(r.n[0] / max) * 150}px"></div></div><div class="crn"><b>${tot}</b> issues</div><div class="crv">${r.verdict.map((v) => `<span class="vd ${VW[v][0]}" title="${VW[v][1]}"></span>`).join('')}</div><div class="crt"><b>Round ${i + 1} · ${r.v}</b><small>${r.sum}</small></div></div>`; }).join('')}</div>
    <div class="legend" style="margin-top:8px"><span class="sw" style="background:#d9605a"></span>blocker <span class="sw" style="background:#e0a23a"></span>major <span class="sw" style="background:#5b6b7d"></span>minor &nbsp;·&nbsp; verdicts: <span class="vd r"></span>needs rethinking <span class="vd y"></span>sound after the fixes <span class="vd b"></span>one more revision</div>`;

  // ------------------------------- the final plan ------------------------------------------------
  const step = (n, title, items) => `<div class="fstepbox"><div class="fsn">${n}</div><div><b>${title}</b><ul>${items.map((x) => `<li>${x}</li>`).join('')}</ul></div></div>`;
  $('#t-final').innerHTML =
    `<section class="panel phead"><div><div class="pn">The plan after five rounds of critique</div><h2>Send it as written</h2><p class="lead">An agent names who should do what and writes the exact text for each. You approve that text once, where you are. The harness delivers it word for word when that agent is free, with no arch rewrite and no goal conversation, and the answer comes back to the agent that asked.</p></div><div class="prank">answers<br><b>The mailman<br>Approve everything</b></div></section>` +
    panel('The common case, in clicks', table(['', 'Today', 'With this'], [
      ['You tell agent A to get X done by B and C', 'A writes a request in its own words', 'A writes one brief for B and one for C'],
      ['Approving', 'You go to the Requests tab and approve prose; you never see what B is told', 'One card in A\'s dock shows both briefs in full; one click'],
      ['Delivery', 'The arch rewrites it; a goal conversation rewrites it again and checks back on a timer', 'C is free: delivered at once, word for word. B is busy for an hour: delivered when it is free, no further click'],
      ['Following it', 'You read the arch chat and the goal conversation', 'One row per brief with its state, and "1 of 2 answered" for the group'],
      ['The answer', 'A gets the arch\'s retelling, later, as a new prompt', 'A gets B\'s own words, once, marked as coming from B'],
      ['Model turns spent carrying it', 'about 6 per task', '0'],
    ])) +
    panel('What gets built, in order', step('0', 'One fleet upgrade, nothing visible', ['Every machine learns the new request fields, a request id on sends, a lookup of the answer by that id, and the extra state the hub needs. Done once, so every later step is a deploy on the hub only', 'A machine not yet upgraded shows "needs upgrade" on the new action and keeps today\'s two modes']) +
      step('1', 'Send as written, and see where it is', ['A request can carry up to 5 tasks, each with a named agent and a brief of at most 3000 characters', '"Send as written" becomes the default approve action for those; the approval pins the exact text, the agent and the machine', 'Delivered in a one-line envelope saying who it is from, that you approved it, and what it does not authorise', 'If the agent is busy the brief waits and is delivered when it is free. If you have written to that agent meanwhile, or it changed conversation or branch, or 12 hours passed, the row asks you to re-confirm', 'Every row shows its state: waiting, delivered, answered, declined, failed and why, paused because your gate is closed', 'An agent can see another agent\'s state word (working, finished, stuck, for how long) without asking anyone']) +
      step('2', 'Approve where you are', ['The same approve card appears in the dock of the agent that asked, drawn by the harness outside the chat, with every brief', 'This is the step that removes the trip to another tab']) +
      step('3', 'The answer comes back', ['The other agent\'s reply is stored on the row: answered, declined, ended with a question, interrupted, or no reply after 12 hours', 'It is passed once to the agent that asked, marked as coming from the other agent, when that agent is next idle. If you are working in it, you get a card there instead', 'A ticked box on the approval, "the reply wakes the asker", lets you switch this off'])) +
    panel('What stays, and what goes', table(['', ''], [
      ['Goes, for work with a named recipient', 'The arch rewriting the request, and the goal conversation that carries it'],
      ['Stays', 'Both of today\'s approve modes, for requests that name nobody or need days of driving'],
      ['Stays', 'Your click on every brief. Nothing is delivered that you did not approve'],
      ['Stays', 'Every existing check on a send: the agent is managed, not pinned, its machine accepts sends'],
      ['Not built', 'Kinds of request, rules, automatic delivery, a wait, a dispatcher, machine facts, Kanban cards for hand-outs, any new agent tool'],
    ], 'kv')) +
    panel('Less safe than today, said plainly', table(['What', 'Why it is accepted'], [
      ['Nothing re-reads A\'s text before it reaches B', 'Today the arch rewrote it, unseen. Now you approve the exact words that are delivered'],
      ['B\'s own words reach A, and start a turn in A, with no second click', 'Today the arch\'s retelling did the same. It happens once per request, is marked as data from B, is size-capped, and can be switched off per approval'],
      ['The envelope is advice to the model, not a lock', 'It cannot stop an agent from doing something. Your approval and the agent\'s own rules do that'],
    ])) +
    panel('The second proposal, now only a measurement', `<p>An agent checks all 47 self-verified loops against what git and the pull requests show for that time, and shows you only the mismatches plus ten of the rest at random. "Wrong" means at least one point of the goal was not true when the loop said it was verified. If three or more of what you look at are wrong, a checking step is proposed. Until then nothing is built.</p>`) +
    panel('Yours to decide before it becomes a spec', table(['Question', 'What I chose', 'The other choice'], [
      ['May the reply wake the asking agent without a click?', 'Yes, by default, once', 'No: you get a card each time, and the asker sleeps until you click'],
      ['When does a waiting brief need you again?', 'Only if you wrote to the target, or it changed conversation or branch, or after 12 hours', 'Stricter: also whenever it has committed since. That would be most of the time'],
      ['May a brief land while the target runs a goal loop?', 'Yes; the loop does not see that turn', 'No: wait until the loop has ended'],
      ['Order of steps 2 and 3', 'Approve-where-you-are before the answer relay', 'The reverse, if the round trip matters more to you than the extra tab'],
    ]), 'These are the judgment calls the critics pulled in opposite directions.');
})();
