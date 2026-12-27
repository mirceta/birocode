// THE GOAL — the first tab, so it is what this app opens on. One sentence, how we would know it is
// reached, where each part stands today, and what is left. Kept here so every later discussion can
// point at it. State as of 2026-12-27; update the STAND and NEXT tables when something changes.
(function () {
  const host = document.querySelector('#t-goal'); if (!host) return;
  const P = (c, t) => `<span class="pill ${c}">${t}</span>`;
  const panel = (title, body, note, cls = '') => `<section class="panel ${cls}"><h2>${title}</h2>${note ? `<p class="note">${note}</p>` : ''}${body}</section>`;
  const table = (head, rows, cls = '') => `<div class="scroll"><table class="t ${cls}"><tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</table></div>`;

  // Each part of the goal: [what must be true, how it shows, state pill, state word, 0..3 progress, where it stands]
  const STAND = [
    ['You can see which agents stopped, and why', 'Management → Babysitter', 'g', 'live', 3, 'Live on the hub since 21 Dec. It looks and reports; it prompts nobody.'],
    ['An agent hands work to another agent without the arch retelling it', 'Agents → Agent to agent → Send as written', 'g', 'live on the hub', 3, 'Proven on 26 Dec: three machines got their brief 1.4–2.6 s after the click and answered within a minute.'],
    ['The answer comes back to the agent that asked', 'A message in the asker\'s chat, and on the request card', 'g', 'live on the hub', 3, 'All three answers of 26 Dec arrived, one message each.'],
    ['You can read every message that travelled between agents', 'Agents → Agent to agent → Message log', 'y', 'built, not live', 2, 'On the branch and in PR #212; the Scenarios tab shows it filled by a real run (27 Dec). Needs a hub deploy.'],
    ['You can read the audit trail of every request: each step, who did it, via what way', 'Agents → Agent to agent → Message log, open a row', 'y', 'built, live here', 2, 'Built 27 Dec (openspec a2a-audit-trail): the store appends an event on every change; the opened row names the way of each step — the tool, your click, the switch, a local dock turn, the fleet route to a machine — with proof rows from the send audit. Every scenario in the Scenarios tab ends on it.'],
    ['You can see, before sending, whether a brief can reach a machine at all — and prove it with a ping', 'Agents → Agent to agent → Preflight', 'y', 'built, live here', 2, 'Built 27 Dec (openspec a2a-preflight): one row per machine, the ten checks a brief meets (answers, credential, protocol, build, opt-in, allowed, gate, scope, pull, a dry-run push) and a verdict; Ping is one real round trip. Proven between two separate harness processes on this box (Scenarios tab, case 12): peer open on all ten, a dead address and a wrong credential blocked, a ping back in 6.8 s over the fleet route. Not yet between two computers.'],
    ['The arch can run one goal across several agents by itself', 'Agents → Subagents: a goal conversation', 'y', 'run on the twin', 2, 'Goal conversations exist since December; on 27 Dec one was run for real on the twin with two agents (Scenarios tab, case 11): the arch briefed both, read both replies and ended on its own.'],
    ['It works without your click on every message', 'The approval switch on the same tab', 'y', 'built, not live', 2, 'Off by default; bounded by scope, a cap per hour and no reply loops. Run with real turns on an isolated twin (27 Dec, Scenarios 9–10); never on the real fleet yet.'],
    ['An agent whose message cannot be delivered finds out and goes another way', 'A "delivery report" message; my_requests → withdraw', 'y', 'built, not live', 2, 'Added after the first real failure (26 Dec). Shown with real turns on the twin (27 Dec, Scenario 5), which also caught a false report and fixed it.'],
    ['A stopped agent gets going again without you', '—', 'r', 'not built', 0, 'The original problem. The Babysitter only shows it; nothing acts on "stuck", "question" or "finished, nothing next".'],
    ['"Done" means done', '—', 'r', 'measured only', 1, '21 of 30 self-verified loops admit an unchecked part and still say verified; 4 of 9 times you had to ask whether it was really done.'],
    ['Every machine has it', '—', 'y', 'hub + 1 of 12', 1, 'razvoj2016 runs the test build. Fleet update waits for the merge.'],
  ];

  const NEXT = [
    ['1', 'Cancel the two failed cards (BAZURE2, SPACEX-HOST)', 'you', 'They sit on Agent to agent under "Approved, on the way".'],
    ['2', 'Say "deploy" for the hub', 'you → me', 'Brings the message log, the approval switch and the failure handling live. Restarts the hub.'],
    ['3', 'Try approval off on a small job and watch the Message log', 'you', 'This is the first real test of the goal: a job across machines with zero clicks.'],
    ['4', 'Merge PR #212', 'you', 'After you are satisfied with step 3.'],
    ['5', 'Fleet update', 'the arch, one goal conversation', 'Every reachable machine pulls main and redeploys. Pre-flight for three machines is done.'],
    ['6', 'Decide the next build: restart stopped agents', 'you', 'The part of the goal nothing addresses yet. See the red row above.'],
  ];

  // How many times the Operator had to act for one job, measured or designed.
  const TOUCH = [
    ['Before: through the arch, as a request', 'approve, then the arch rewrites, then you check each agent', 6, 'var(--bad)', 'my estimate, not measured'],
    ['26 Dec, the real run: approval on', '5 clicks for 5 briefs, plus cancelling 2 that failed', 7, 'var(--arch)', 'measured'],
    ['With approval off', 'give the job once; watch the log if you want', 1, 'var(--op)', 'designed, not yet run live'],
    ['The goal', 'give the job once', 1, '#7fe0ad', ''],
  ];
  const maxT = Math.max(...TOUCH.map((t) => t[2]));
  const dots = (n) => `<span class="gdots">${[0, 1, 2].map((i) => `<i class="${i < n ? 'on' : ''}"></i>`).join('')}</span>`;
  const done = STAND.filter((s) => s[4] === 3).length, part = STAND.filter((s) => s[4] > 0 && s[4] < 3).length, none = STAND.filter((s) => s[4] === 0).length;

  host.innerHTML =
    `<section class="panel ghead">
       <div class="pn">The goal · stated 26 December 2026</div>
       <h2>You give a job once. The agents carry it to done, across machines, without you babysitting — and you can see everything they say to each other and stop it.</h2>
       <div class="gthree">
         <div><b>No babysitting</b><span>You do not have to prompt, approve and check each step. An agent that stops or cannot reach another agent deals with it or tells you once.</span></div>
         <div><b>Across machines</b><span>The same for an agent on this computer and one on another. The hub carries the messages; agents have no other way to reach each other.</span></div>
         <div><b>In your sight, under your hand</b><span>Every message is in a log you can read. One switch decides whether they need your click. You can turn it back at any moment.</span></div>
       </div>
     </section>` +
    panel('How we would know it is reached', `<div class="gtouch">${TOUCH.map((t) => `<div class="gtrow"><div class="gtl"><b>${t[0]}</b><span>${t[1]}</span></div><div class="gtb"><div style="width:${(t[2] / maxT) * 100}%;background:${t[3]}">${t[2]}</div></div><div class="gtn">${t[4]}</div></div>`).join('')}</div>`,
      'One number: how many times you have to act between giving a job and it being done. The real run of 26 December was a three-machine pre-flight.') +
    panel(`Where each part stands — ${done} there, ${part} partly, ${none} not started`,
      `<div class="stack tall">${[[done, 'var(--op)'], [part, 'var(--arch)'], [none, 'var(--bad)']].filter((x) => x[0]).map((x) => `<div style="width:${(x[0] / STAND.length) * 100}%;background:${x[1]}">${x[0]}</div>`).join('')}</div>` +
      table(['What must be true', 'Where you see it', 'State', '', 'Today'], STAND.map((s) => [`<b>${s[0]}</b>`, s[1], P(s[2], s[3]), dots(s[4]), s[5]]))) +
    panel('The honest gap', `<div class="cols"><div><h3>What the work so far solves</h3><p>Messages between agents: sending, answering, seeing, and not needing a click. That removes you from the middle of a hand-over.</p></div><div><h3>What it does not solve</h3><p>An agent that simply <b>stops</b> — it finished and nothing is lined up, it asked a question nobody reads, or it is stuck. That was the problem this started from. The Babysitter shows those agents; nothing yet acts on them. Until something does, a long job still needs you to look in.</p></div></div>`) +
    panel('What is left, in order', table(['#', 'Step', 'Who', 'Why'], NEXT.map((n) => [`<b>${n[0]}</b>`, `<b>${n[1]}</b>`, n[2], n[3]]))) +
    panel('What we decided along the way', table(['Decision', 'Why'], [
      ['Poll, never push', 'You do not trust webhooks: information can get lost. Everything here runs on the hub\'s own tick.'],
      ['Add-ons you can remove', 'The Babysitter and the fast lane sit beside what exists. Goal conversations and the arch are unchanged.'],
      ['Keep the arch for jobs that need a coordinator', 'Your five-hour, four-machine job of 24 December is the proof that path works.'],
      ['Approval can be switched off', 'Your decision of 25 December, against the earlier design: approving every message brings the babysitting back, and the log lets you watch.'],
      ['The agent must find out when it fails', 'Your point of 26 December, after two briefs failed and sat on your screen.'],
    ]));
})();
