// What is BUILT of the final plan (branch feat/send-as-written), put at the top of the Final plan tab:
// the parts and their state, the path of one brief as a clickable state diagram, where it shows on
// screen, how it was checked, the measurement of the self-verified loops, and what still needs the
// Operator's word. Counts in the measurement are from this hub's loop records on 2026-12-25.
(function () {
  const host = document.querySelector('#t-final'); if (!host) return;
  const P = (c, t) => `<span class="pill ${c}">${t}</span>`;
  const panel = (title, body, note, cls = '') => `<section class="panel ${cls}"><h2>${title}</h2>${note ? `<p class="note">${note}</p>` : ''}${body}</section>`;
  const table = (head, rows, cls = '') => `<div class="scroll"><table class="t ${cls}"><tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</table></div>`;

  const PARTS = [
    ['Send as written', 'Management → Repo Agent Requests: a request that names its recipient gets a green <b>Send as written → agent</b> button. The text reaches that agent word for word.', 'g', 'built'],
    ['Delivery you can see', 'Same tab, new section <b>Approved, on the way</b>: waiting · delivered · needs your OK again · failed · cancelled, with Try now / Deliver anyway / Cancel.', 'g', 'built'],
    ['Never delivered twice', 'Nothing on screen. Each attempt has an id; the machine that starts the turn remembers it, so a retry after a lost answer starts no second turn.', 'g', 'built'],
    ['The answer comes back', 'The request card shows the other agent\'s reply; the asking agent gets it as one message tagged with the request.', 'g', 'built'],
    ['Approve where you are', 'A yellow card above the composer of the asking agent\'s chat (full chat and Dashboard dock): Send as written / Dismiss without opening Management.', 'g', 'built'],
    ['Peers at a glance', '<code>my_peers</code> tells an agent what each other agent is doing (working, stuck, question…), from the Babysitter\'s stored report.', 'g', 'built'],
    ['Self-verified loops', 'A measurement, not a feature: see the table below.', 'b', 'measured'],
    ['Live on the hub and the fleet', 'Needs your word: push, merge, deploy, then each machine updates.', 'y', 'waits for you'],
  ];

  // The life of one brief. Each state: [id, label, x, y, colour, what you see, what happens next]
  const S = [
    ['pending', 'pending', 40, 90, '#d29922', 'Card in Requests and above the asker\'s composer, with <b>Send as written</b>.', 'You click Send as written, or Dismiss.'],
    ['waiting', 'waiting', 250, 90, '#d29922', 'Badge <b>waiting for the agent</b>; the reason is written next to it.', 'The harness tries again by itself every few seconds, one brief per tick.'],
    ['delivered', 'delivered', 470, 90, '#3fb97a', 'Badge <b>delivered</b>. The receiving agent\'s chat shows the brief inside a fixed envelope.', 'When that agent\'s turn ends, its reply is read.'],
    ['answered', 'answer back', 690, 90, '#3fb97a', 'The card shows the reply; the asker receives it as one message.', 'Done. A busy asker makes the answer wait.'],
    ['reconfirm', 'needs your OK again', 250, 200, '#e3812b', 'Badge <b>needs your OK again</b> with what changed.', 'Target moved branch · you are working in it · 12 hours passed · the send could not be confirmed. You click Deliver anyway, or Cancel.'],
    ['failed', 'failed', 470, 200, '#d9605a', 'Badge <b>delivery failed</b> with the reason in words.', 'You click Try again, or Cancel. Nothing is retried behind your back.'],
    ['cancelled', 'cancelled', 40, 200, '#93a0b0', 'Badge <b>cancelled, not sent</b>.', 'Final. The brief is never delivered.'],
  ];
  // Edges drawn from fixed points: [x1, y1, x2, y2, label, label x, label y]
  const E = [
    [190, 112, 244, 112, 'approve', 217, 104], [400, 112, 464, 112, 'agent free', 432, 104], [620, 112, 684, 112, 'turn ends', 652, 104],
    [295, 134, 295, 194, '', 0, 0], [355, 200, 355, 140, 'your OK', 386, 172],
    [392, 134, 492, 196, '', 0, 0], [540, 200, 402, 126, 'try again', 512, 160],
    [262, 134, 160, 196, 'cancel', 190, 160],
  ];
  const W = 150, H = 44;
  const at = (id) => S.find((s) => s[0] === id);
  const edge = ([x1, y1, x2, y2, label, lx, ly]) => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#55606e" stroke-width="1.5" marker-end="url(#bArrow)"/>${label ? `<text x="${lx}" y="${ly}" fill="#93a0b0" font-size="11" text-anchor="middle">${label}</text>` : ''}`;
  const svg = `<svg viewBox="0 0 880 270" class="bsm" role="img" aria-label="The states of one brief"><defs><marker id="bArrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="#55606e"/></marker></defs>
    ${E.map(edge).join('')}
    ${S.map((s) => `<g class="bst" data-st="${s[0]}" tabindex="0"><rect x="${s[2]}" y="${s[3]}" width="${W}" height="${H}" rx="9" fill="#181e26" stroke="${s[4]}" stroke-width="2"/><text x="${s[2] + W / 2}" y="${s[3] + H / 2 + 4}" fill="${s[4]}" font-size="13" font-weight="700" text-anchor="middle">${s[1]}</text></g>`).join('')}
  </svg>`;

  // The self-verified loops: 48 records ended "done · verified" (47 when the plan was written).
  const M = [['Verdict names something it did NOT check', 21, '#e0a23a'], ['Verdict names no gap', 9, '#3fb97a'], ['Transcript no longer on this machine', 18, '#55606e']];
  const F = [['You had to ask whether it was really done', 4, '#d9605a'], ['You accepted it', 3, '#3fb97a'], ['You moved on to something else', 2, '#55606e']];
  const stack = (rows, total) => `<div class="stack tall">${rows.map((r) => `<div style="width:${(r[1] / total) * 100}%;background:${r[2]}" title="${r[0]}: ${r[1]}">${r[1]}</div>`).join('')}</div><div class="bleg">${rows.map((r) => `<span><i style="background:${r[2]}"></i>${r[0]} · <b>${r[1]}</b></span>`).join('')}</div>`;

  const html =
    `<section class="panel phead"><div><div class="pn">Built · 25 December · branch feat/send-as-written</div><h2>The whole fast lane is built and tested. It is not live yet.</h2><p class="lead">Seven commits on one branch. Nothing is pushed, merged or deployed: those four steps are yours, listed at the end of this section. The plan below this section is unchanged.</p></div></section>` +
    panel('What is built, part by part', table(['Part', 'What you see or get', 'State'], PARTS.map((p) => [`<b>${p[0]}</b>`, p[1], P(p[2], p[3])]))) +
    panel('The life of one brief', `${svg}<div id="bStInfo" class="bsinfo"></div>`, 'Click a state. The decision (approve) is final; the delivery has its own state beside it.') +
    panel('How it was checked', table(['Check', 'Result'], [
      ['Server tests', '1199 pass (14 new for this feature)'],
      ['Client tests', '441 pass (3 new)'],
      ['A free agent', 'Brief delivered; the text in its transcript equals the brief character for character'],
      ['A busy agent', 'Waited, then delivered without a click when its turn ended'],
      ['Cancel while waiting', 'Never sent'],
      ['The same attempt sent twice to the other-machine route', 'Second one answered "already delivered"; no second turn'],
      ['The answer', 'Read 30 seconds after the receiver\'s turn ended and delivered to the asker as one message'],
      ['The approve card', 'Shown in the full chat and in a Dashboard dock chat; hidden in Basic mode; two chats on a page made one request per 8 seconds'],
    ]), 'All on an isolated copy of the harness with a stand-in for the Claude CLI: no real agent was prompted and live data was not touched. What that cannot show is in the next table.') +
    panel('What is not proven yet', table(['Gap', 'Why', 'How it gets closed'], [
      ['Delivery between two real machines', 'The isolated copy has no second machine; I called the other-machine route on the same copy instead', 'First real hand-over after the fleet is updated'],
      ['A machine on an older build', 'It ignores the attempt id: after a lost answer, look at that agent before pressing Try again (the card says so)', 'Update that machine'],
      ['<code>my_peers</code> state, end to end', 'Covered by unit tests; the tool itself needs an agent\'s own token, which a check script does not have', 'Any agent calling my_peers after the deploy'],
      ['How agents use <code>tasks</code>', 'No real agent has written a brief with it yet', 'The first week of use; the 43-request history says about 17 would have qualified'],
    ])) +
    panel('The 48 loops that verified themselves — did "done" hold?', `<div class="cols"><div><h3>What the agent's own verdict says (48 records)</h3>${stack(M, 48)}</div><div><h3>What you said next, where you said anything (9 records)</h3>${stack(F, 9)}</div></div>` +
      table(['Finding', 'Number', 'What it means'], [
        ['Loops that ended "done · verified" by the same agent', '<b>48</b> of 101', '42 are arch goal conversations, 6 are repo agents\' own loops'],
        ['Verdict readable on this machine', '30', 'The other 18 transcripts are gone, so nothing can be said about them'],
        ['Verdict admits an unchecked part', '<b>21 of 30</b>', 'Typical: "rests on the agents\' own reports", "the page was not opened in a browser". The agent says so itself, then still writes GOAL_VERIFIED'],
        ['You wrote again in the same conversation', '9', 'Usually a goal conversation simply ends'],
        ['…and had to ask whether it was really done', '<b>4 of 9</b>', '"were the installers transferred or not?", "it is genuinely finished?" — one of these was reopened on the spot'],
      ]),
      'Read by me from the loop records and transcripts. I did not redo the work of any loop, so this measures how sure "verified" is, not how many jobs were wrong. A keyword count found the 21; it can miss some.') +
    panel('What this says about proposal 2', table(['Question', 'Answer from the numbers'], [
      ['Is self-verification worthless?', 'No. In 21 of 30 the verifying turn itself wrote down what it could not check — that is useful, and it is already there'],
      ['Where is the loss?', 'The word "verified" hides those caveats: the loop shows done · verified whether the verdict has zero gaps or three'],
      ['Smallest fix', 'Show the verdict\'s own FLAG lines next to "done" (a third state: <i>done · with open points</i>). No second agent, no new prompt'],
      ['Is a separate checker agent justified yet?', 'Not by this data. 4 doubts in 9 is a small sample, and all 4 were about unclear reports, not proven wrong work'],
    ]), 'Not built. It is a suggestion for a later change, outside this branch.') +
    panel('What still needs your word', `<div class="bsteps">${[
      ['1', 'Push the branch and open a pull request', 'feat/send-as-written, 7 commits'],
      ['2', 'Deploy on the hub and try it', 'your usual order: branch → live → you test → merge'],
      ['3', 'Merge', 'after your OK'],
      ['4', 'Update each fleet machine', 'one goal conversation on the arch: every machine pulls main and redeploys; until then hand-overs to that machine work but are not protected against a double delivery'],
    ].map((s) => `<div class="bstep"><div class="bn">${s[0]}</div><div><b>${s[1]}</b><span>${s[2]}</span></div></div>`).join('')}</div>`) +
    `<section class="panel"><h2>The plan this was built from</h2><p class="note">Unchanged from before; kept below for reference.</p></section>`;

  const wrap = document.createElement('div');
  wrap.innerHTML = html;
  host.prepend(wrap);

  const info = wrap.querySelector('#bStInfo');
  const show = (id) => {
    const s = at(id);
    wrap.querySelectorAll('.bst').forEach((g) => g.classList.toggle('on', g.dataset.st === id));
    info.innerHTML = `<div class="bsi-h" style="color:${s[4]}">${s[1]}</div><div class="bsi-g"><div><span>On screen</span>${s[5]}</div><div><span>What happens next</span>${s[6]}</div></div>`;
  };
  wrap.querySelectorAll('.bst').forEach((g) => { g.addEventListener('click', () => show(g.dataset.st)); g.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') show(g.dataset.st); }); });
  show('waiting');
})();
