// AFTER THE CHANGES — what the system would look like if the seven recommended changes were built:
// the coverage before and after, one job told twice (today / after) with every moment you have to
// act, a mock of the one new screen ("Needs you"), and the seven changes with the cases each closes.
// Everything here is a proposal drawn from the Edge cases tab (window.EDGE); none of it is built.
(function () {
  const host = document.querySelector('#t-after'); const E = window.EDGE; if (!host || !E) return;
  const { C, CHG } = E;
  const panel = (title, body, note, cls = '') => `<section class="panel ${cls}"><h2>${title}</h2>${note ? `<p class="note">${note}</p>` : ''}${body}</section>`;
  const handled = (c) => c.imp === 0;   // the same count as the Edge cases tab's "already handled"
  const now = { ok: C.filter(handled).length, gap: C.filter((c) => !handled(c) && c.chg).length, out: C.filter((c) => !handled(c) && !c.chg).length };
  const bar = (label, parts, sub) => `<div class="af-bar"><div class="af-bl"><b>${label}</b><span>${sub}</span></div><div class="stack tall">${parts.filter((p) => p[0]).map((p) => `<div style="width:${(p[0] / C.length) * 100}%;background:${p[1]}" title="${p[2]}">${p[0]}</div>`).join('')}</div></div>`;

  // One job, told twice. [minute, lane, text, kind]; kind you = you have to act.
  const JOB = 'You ask the hub\'s agent: "update the lab software on three machines and tell me when all three run it."';
  const TODAY = [
    [0, 'Y', 'you give the job', 'start'], [2, 'A', 'asks three agents on three machines', 'ok'], [3, 'Y', 'you approve three cards', 'you'],
    [4, 'H', 'two go out; one machine does not answer → failed', 'bad'], [40, 'Y', 'you notice the failed card and press Try again', 'you'],
    [55, 'R', 'machine 2 asks "which branch?" and stops', 'wait'], [140, 'Y', 'you find the question and answer it', 'you'],
    [150, 'R', 'machine 3 finishes; nothing is lined up; it idles', 'wait'], [200, 'A', 'has two answers; waits for the third', 'wait'],
    [260, 'Y', 'you look in, see machine 2 is done, ask the asker to wrap up', 'you'], [270, 'A', 'reports: all three run it', 'ok'],
  ];
  const AFTER = [
    [0, 'Y', 'you give the job', 'start'], [2, 'A', 'asks three agents on three machines', 'ok'], [2, 'H', 'approval is off: all three go out', 'fix'],
    [3, 'H', 'one machine does not answer → tries again after 1 and 5 minutes → delivered', 'fix'],
    [20, 'R', 'machine 2 asks "which branch?"', 'wait'], [20, 'H', 'the question is in "Needs you" and on your phone', 'fix'], [24, 'Y', 'you answer it in one place', 'you'],
    [45, 'H', 'each answer goes back as it is ready', 'ok'], [60, 'A', 'has all three; reports: all three run it', 'ok'], [60, 'H', 'the report is in "Needs you": done, 0 open points', 'fix'],
  ];
  const KC = { start: '#4da3ff', you: '#4da3ff', ok: '#3fb97a', bad: '#d9605a', wait: '#e0a23a', fix: '#7fe0ad' };
  const WHO = { Y: ['🧑', 'You'], A: ['🤖', 'Asking agent'], H: ['📮', 'Hub'], R: ['🤖', 'Other machines'] };
  const fmt = (m) => (m >= 60 ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}` : `${m} min`);
  const track = (id, title, ev, cls) => {
    const end = ev[ev.length - 1][0], touches = ev.filter((e) => e[3] === 'you').length;
    return `<div class="af-track ${cls}" id="${id}"><div class="af-th"><b>${title}</b><span class="af-tt"><em>${touches}</em> time${touches === 1 ? '' : 's'} you have to act · done after <em>${fmt(end)}</em></span></div>
      <div class="af-line">${ev.map((e, i) => `<i class="af-dot${e[3] === 'you' ? ' you' : ''}" data-i="${i}" style="left:${(e[0] / 270) * 100}%;--k:${KC[e[3]]}" title="${fmt(e[0])}: ${e[2]}">${e[3] === 'you' ? '👆' : ''}</i>`).join('')}<span class="af-endmark" style="left:${(end / 270) * 100}%">✔</span></div>
      <ol class="af-ev">${ev.map((e, i) => `<li data-i="${i}" style="--k:${KC[e[3]]}"><span class="af-t">${fmt(e[0])}</span><span class="af-w">${WHO[e[1]][0]} ${WHO[e[1]][1]}</span><span class="af-x">${e[2]}</span></li>`).join('')}</ol></div>`;
  };

  // The one new screen.
  const NEEDS = [
    ['❓', 'razvoj2016 / lab', 'asks: "which branch should I deploy from?"', 'question', ['main', 'feature/lab-fleet'], 'Your answer is sent to it as written; it carries on.'],
    ['🧢', 'spacex / prg', 'reached turn 40 of 40. Last step: "tests pass, PR not opened yet"', 'capped', ['+20 turns', 'It is done'], 'It continues, or the loop is closed.'],
    ['⚠️', 'hub / web-flow', 'says done — with 2 open points: "page not opened in a browser", "rests on the agent\'s own report"', 'done · open points', ['Accept', 'Send back'], 'Accepted, or the two points go back to it as its next task.'],
    ['✋', 'laptop / scraper → hub / deploy', 'a brief was held: it asks to "delete the old checkout and redeploy"', 'held brief', ['Send it', 'Dismiss'], 'Delivered as written, or closed and the asker is told.'],
    ['📤', 'SPACEX4 / prg-copy', 'the next prompt is ready and waits to be sent', 'waiting to send', ['Send'], 'Sent; or switch that loop to drive so it never waits.'],
  ];

  const order = ['keeper', 'tell', 'place', 'retry', 'answer', 'guards', 'store'];
  const closes = (k) => C.filter((c) => c.chg === k);

  host.innerHTML =
    `<section class="panel phead"><div><div class="pn">After the changes · a proposal · nothing here is built</div><h2>Seven changes would take the chart from ${now.ok} of ${C.length} handled to ${now.ok + now.gap} of ${C.length}.</h2><p class="lead">This is the picture I am recommending, drawn from the Edge cases tab: what improves, what one job would feel like, the one new screen you would get, and what still stays with you.</p></div></section>` +
    panel('The chart, before and after',
      bar('Today', [[now.ok, '#3fb97a', 'handled'], [now.gap, '#d9605a', 'a change would close it'], [now.out, '#6b7684', 'outside what we build']], `${now.ok} handled`) +
      bar('After the seven changes', [[now.ok + now.gap, '#3fb97a', 'handled'], [now.out, '#6b7684', 'outside what we build']], `${now.ok + now.gap} handled`) +
      `<div class="bleg"><span><i style="background:#3fb97a"></i>handled: resolves by itself, or asks you once on purpose</span><span><i style="background:#d9605a"></i>not handled, or handled with a gap</span><span><i style="background:#6b7684"></i>nothing to build: the fleet update, a test still to run, or not solvable in the harness (${now.out})</span></div>`,
      '"Handled" after the changes is my design, not a measurement. The real run of 26 December found three problems no list had.') +
    panel('One job, told twice', `<div class="af-job">${JOB}</div><div class="controls"><button class="btn pri" id="afPlay">▶ Play both</button><span class="note" id="afClock"></span></div>${track('afT', 'Today', TODAY, 'today')}${track('afA', 'After the changes', AFTER, 'after')}`,
      'An illustration with made-up timings, built from failures that are on the chart: an unreachable machine, an unread question, an agent that finishes and idles. 👆 marks every moment you have to act.') +
    panel('The one new screen: "Needs you"', `<div class="af-mock"><div class="af-mh"><b>Needs you</b><span id="afCount"></span><em>Management dashboard · one list for every agent on every machine</em></div><div id="afNeeds"></div><div class="af-empty" id="afEmpty">Nothing needs you. Every agent is working or has finished.</div></div>`,
      'A mock you can click. Today these five things are in five different places, and you find them only by looking. Each row is one click.') +
    panel('The seven changes', `<div class="af-chg">${order.map((k, i) => `<div class="af-c"><div class="af-cn">${i + 1}</div><div class="af-cb"><b>${CHG[k][0]}</b><p>${CHG[k][1]}</p><div class="af-cc"><span class="pill ${CHG[k][2] === 'small' ? 'g' : 'y'}">${CHG[k][2]}</span><span class="pill b">closes ${closes(k).length} cases</span>${closes(k).filter((c) => c.imp === 1).length ? `<span class="pill r">${closes(k).filter((c) => c.imp === 1).length} of the "fix first"</span>` : ''}</div><div class="af-cl">${closes(k).map((c) => `<button type="button" class="af-case" data-id="${c.id}">${c.name}</button>`).join('')}</div></div></div>`).join('')}</div>`,
      'In the order I would build them. Click a case to open its story on the Edge cases tab, already switched to "after the change".') +
    panel('What stays with you, even then', `<div class="scroll"><table class="t"><tr><th>Still yours</th><th>Why</th></tr>${[
      ['Answering an agent\'s real question', 'Only you know the answer. The change is that it reaches you once, in one place.'],
      ['Deciding that "done with open points" is good enough', 'The agent cannot judge its own unchecked parts.'],
      ['A brief that asks to deploy, delete, push or pay', 'Held for you on purpose when approval is off.'],
      ['What a brief asks for, beyond those words', 'No rule reads intent. The log and the switch remain your safeguard.'],
      ['Merges, deploys, the scope of the arch', 'Unchanged: your decisions.'],
    ].map((r) => `<tr><td><b>${r[0]}</b></td><td>${r[1]}</td></tr>`).join('')}</table></div>`);

  // "Needs you" mock
  const needs = host.querySelector('#afNeeds'), cnt = host.querySelector('#afCount'), empty = host.querySelector('#afEmpty');
  let left = NEEDS.map((_, i) => i);
  const drawNeeds = () => {
    needs.innerHTML = left.map((i) => { const r = NEEDS[i]; return `<div class="af-row" data-i="${i}"><span class="af-ri">${r[0]}</span><div class="af-rb"><b>${r[1]}</b><span class="af-rk">${r[3]}</span><p>${r[2]}</p></div><div class="af-ra">${r[4].map((a) => `<button type="button" class="btn" data-i="${i}">${a}</button>`).join('')}</div></div>`; }).join('');
    cnt.textContent = left.length ? `${left.length} waiting` : '0 waiting';
    empty.style.display = left.length ? 'none' : '';
    if (!left.length) empty.innerHTML = 'Nothing needs you. Every agent is working or has finished. <button type="button" class="btn" id="afReset">Show the five again</button>';
  };
  needs.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; const i = Number(b.dataset.i), row = b.closest('.af-row'); row.classList.add('done'); row.querySelector('.af-ra').innerHTML = `<span class="af-done">✅ ${b.textContent} — ${NEEDS[i][5]}</span>`; setTimeout(() => { left = left.filter((x) => x !== i); drawNeeds(); }, 1700); });
  host.addEventListener('click', (e) => { if (e.target.id === 'afReset') { left = NEEDS.map((_, i) => i); drawNeeds(); } const c = e.target.closest('.af-case'); if (c) { E.open(Number(c.dataset.id), C[Number(c.dataset.id)].after ? 'after' : 'today'); document.querySelector('#tabs button[data-tab="t-edges"]').click(); } });
  drawNeeds();

  // the twin timeline
  const clock = host.querySelector('#afClock'); let t = null;
  const paint = (m) => { [['#afT', TODAY], ['#afA', AFTER]].forEach(([sel, ev]) => { host.querySelectorAll(`${sel} [data-i]`).forEach((el) => el.classList.toggle('on', ev[Number(el.dataset.i)][0] <= m)); host.querySelector(`${sel} .af-endmark`).classList.toggle('on', ev[ev.length - 1][0] <= m); }); clock.textContent = m >= 270 ? 'both finished' : `${fmt(m)} after you gave the job`; };
  const play = () => { clearInterval(t); const times = [...new Set([...TODAY, ...AFTER].map((e) => e[0]))].sort((a, b) => a - b); let i = 0; paint(-1); t = setInterval(() => { paint(times[i]); i += 1; if (i >= times.length) clearInterval(t); }, 900); };
  host.querySelector('#afPlay').onclick = play;
  paint(270);
})();
