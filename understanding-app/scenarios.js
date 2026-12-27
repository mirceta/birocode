// SCENARIOS — a visual tutorial of agent-to-agent communication, from a REAL run. Ten everyday situations,
// each driven end to end with real Claude Code turns on an isolated twin of this build; at every step the
// runner (client/tests/ui/e2e-a2a-cases.mjs) recorded what each place showed — the asking agent's chat, the
// receiving agent's chat, Agent to agent (To decide / Message log, a row opened to its trail), the tool result the agent read —
// and took a screenshot of the real UI with the new thing outlined in orange. Nothing here is mocked: the
// tab renders ./cases/cases.json and ./cases/img/*.jpg exactly as the run wrote them.
(function () {
  const host = document.querySelector('#t-cases'); if (!host) return;
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const WHO = {
    'asking agent': ['A', 'var(--a)'], 'you': ['Y', 'var(--op)'], 'hub': ['H', 'var(--arch)'],
    'receiving agent': ['R', 'var(--b)'], 'receiving agents': ['R', 'var(--b)'], 'receiving agent (now asking)': ['R', 'var(--b)'],
    'arch agent': ['M', 'var(--arch)'], 'you (on the hub)': ['Y', 'var(--op)'], 'you (on the peer)': ['Y', 'var(--op)'], 'receiving agent (on the peer)': ['R', 'var(--b)'],
  };
  const PLACE = { asker: "the asking agent's chat", receiver: "the receiving agent's chat", receiver2: "the second receiver's chat", requests: 'Agent to agent → To decide', log: 'Agent to agent → Message log', audit: 'Agent to agent → Message log, the row opened: its audit trail', preflight: 'Agent to agent → Preflight (on the hub)', peerchat: "the agent's chat on the peer hub", peerlog: 'Agent to agent → Message log on the peer hub', subagents: 'Agents → Subagents: the goal conversation' };
  const sec = (ms) => ms == null ? null : ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(ms < 10000 ? 1 : 0)} s`;
  const FACT = { deliveredAfterMs: 'click → delivered', answerAfterMs: 'click → answer stored', relayAfterMs: 'click → answer back with the asker', noticeAfterMs: 'click → asker told', autoAfterMs: 'ask → sent by itself (no click)', bothRelayedAfterMs: 'click → both answers back' };
  const PLAIN = { auditSteps: 'steps in the audit trail', auditWays: 'ways the steps travelled', peerMachine: 'the peer hub', verdicts: 'verdict per machine', peerChecks: 'checks the peer passed', pingNonce: "the ping's nonce", pingVia: "the ping's way", goalId: 'goal id', conversation: 'the goal conversation', goalState: 'how the goal ended', archIterations: 'arch iterations', stopReason: 'why the loop stopped', archTurns: 'arch turns', sendTaskCalls: 'send_task calls', markStepCalls: 'mark_step calls' };
  Object.assign(FACT, { bothTaskedAfterMs: 'start → both agents tasked', goalEndedAfterMs: 'start → goal ended', peerProbeMs: 'all probes of the peer, added up', pingMs: 'ping → reply seen by the hub', roundTripMs: 'click → reply on screen' });

  host.innerHTML = `<section class="panel"><h2>Scenarios · loading the run…</h2><p class="note">Reading ./cases/cases.json</p></section>`;
  fetch('./cases/cases.json', { cache: 'no-store' }).then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); }).then(render).catch((e) => {
    host.innerHTML = `<section class="panel"><h2>Scenarios</h2><p class="note">No run recorded yet (${esc(e.message || e)}). Run <code>.claudeweb-preview\\a2a-cases.ps1</code>: it drives the ten request scenarios on an isolated twin (and <code>preflight.ps1</code> the two-hub preflight) and writes <code>understanding-app/cases/</code>.</p></section>`;
  });

  function render(data) {
    const order = (data.order || Object.keys(data.cases)).filter((id) => data.cases[id]);
    const cases = order.map((id) => data.cases[id]);
    const okN = cases.filter((c) => c.ok).length;
    const runAt = data.runAt ? new Date(data.runAt) : null;
    let current = sessionStorage.getItem('a2a.case') || order[0]; if (!data.cases[current]) current = order[0];
    let cur = 1;   // the step on screen: one at a time, never a long scroll

    host.innerHTML =
      `<section class="panel ghead">
         <div class="pn">Scenarios · a visual tutorial from a real run</div>
         <h2>Twelve situations between agents, run for real, step by step: ten requests and one arch goal conversation on one hub, and a preflight between two hubs — what each agent did, what you saw, and what every place showed.</h2>
         <div class="gthree">
           <div><b>Real turns, real UI</b><span>Every step is a real Claude Code turn of this machine's repo agents on an isolated twin of this build${data.build ? ` (${esc(data.build)})` : ''}. The screenshots are the actual pages; the orange outline marks what is new.</span></div>
           <div><b>Five places to look</b><span>The asking agent's chat · the receiving agent's chat · Agent to agent → To decide · Agent to agent → Message log (every request scenario ends there with the row opened: its whole audit trail, who did each step and via what way) · Agent to agent → Preflight (the tunnels between hubs, and a ping) · Subagents (a goal conversation: the arch's own turns and tool calls). Plus the tool result each agent itself read.</span></div>
           <div><b>Run${runAt ? ` on ${runAt.toISOString().slice(0, 10)}` : ''}${data.machine ? ` on ${esc(data.machine)}` : ''}</b><span>${okN} of ${cases.length} scenarios ended as expected. A scenario that did not is shown anyway: the point is to see what really happens.</span></div>
         </div>
         <div class="sc-fleet">
           <div class="sc-fleet-h">Which computers took part</div>
           <p><b>One: ${esc(data.machine || '?')}.</b> The hub was ${esc(data.hub || 'this machine')}; other fleet machines: <b>${esc(data.otherMachines || 'none')}</b>. Every agent below is a repo agent of that one computer, so these scenarios prove the hand-over, the approval paths, the failure handling and the log — not the hop between two machines. The cross-machine case (an agent on one computer asking an agent on another, or asking the hub) needs this build on both ends and is still open.</p>
           ${Array.isArray(data.participants) && data.participants.length ? `<table class="t sc-fleet-t"><tr><th>Role in the scenarios</th><th>Machine</th><th>Agent</th><th>Repo</th></tr>${data.participants.map((x) => `<tr><td>${esc(x.role)}</td><td>${esc(x.machine)}</td><td><code>${esc(x.agent)}</code></td><td>${esc(x.repo)}</td></tr>`).join('')}</table>` : ''}
         </div>
       </section>
       <div class="sc-grid">
         <nav class="sc-nav" id="scnav"></nav>
         <div id="sccase"></div>
       </div>
       <div class="sc-light" id="sclight" hidden><img alt=""><div class="sc-light-cap"></div></div>`;

    const nav = host.querySelector('#scnav'), pane = host.querySelector('#sccase'), light = host.querySelector('#sclight');
    light.onclick = () => { light.hidden = true; };
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') light.hidden = true; });

    function drawNav() {
      nav.innerHTML = cases.map((c, i) => `<button type="button" data-id="${esc(c.id)}" class="${c.id === current ? 'on' : ''}"><i style="background:${c.ok ? 'var(--op)' : 'var(--bad)'}"></i><b>${i + 1}</b><span>${esc(c.title)}</span></button>`).join('');
      nav.querySelectorAll('button').forEach((b) => { b.onclick = () => { current = b.dataset.id; sessionStorage.setItem('a2a.case', current); cur = 1; draw(); }; });
    }

    function stepHtml(st, idx) {
      const [letter, color] = WHO[st.who] || ['?', 'var(--mut)'];
      const saw = (st.saw || []).map((s) => `<div class="sc-saw"><div class="sc-saw-h">${esc(s.place)}</div><pre>${esc(s.text)}</pre></div>`).join('');
      const shots = (st.shots || []).map((s) => `<figure class="sc-shot"><img src="./cases/${esc(s.file)}" alt="${esc(s.caption)}" loading="lazy" data-cap="${esc(s.caption)}"><figcaption><b>${esc(PLACE[s.place] || s.place)}</b> · ${esc(s.caption)}</figcaption></figure>`).join('');
      return `<div class="sc-step" data-n="${st.n}">
        <div class="sc-step-h"><span class="sc-who" style="background:${color}">${letter}</span><b>${st.n}.</b> <span class="sc-whon">${esc(st.who)}</span> <span class="sc-did">${esc(st.did)}</span><span class="sc-at">${st.at != null ? `t+${st.at}s` : ''}</span></div>
        ${saw ? `<div class="sc-saws">${saw}</div>` : ''}
        ${shots ? `<div class="sc-shots">${shots}</div>` : ''}
      </div>`;
    }

    function draw() {
      drawNav();
      const c = data.cases[current]; const steps = c.steps || [];
      cur = Math.min(Math.max(1, cur), Math.max(1, steps.length));
      const st = steps[cur - 1];
      const strip = steps.map((x, i) => { const [letter, color] = WHO[x.who] || ['?', 'var(--mut)']; return `<button type="button" class="sc-chip${i + 1 === cur ? ' on' : ''}${i + 1 < cur ? ' past' : ''}" data-go="${i + 1}" title="${esc(x.did)}"><span class="sc-who" style="background:${color}">${letter}</span><b>${i + 1}</b><span class="sc-chip-t">${esc(x.did)}</span></button>`; }).join('');
      const facts = Object.entries(c.facts || {}).filter(([k, v]) => FACT[k] && v != null).map(([k, v]) => `<div class="tile"><b>${esc(sec(v))}</b><span>${esc(FACT[k])}</span></div>`).join('');
      const plain = (v) => Array.isArray(v) ? v.join(' · ') : (v && typeof v === 'object') ? Object.entries(v).map(([a, b]) => `${a}: ${b}`).join(' · ') : String(v);   // a map fact (verdict per machine) reads as pairs
      const extra = Object.entries(c.facts || {}).filter(([k]) => !FACT[k] && !['requestId', 'requestIds', 'sources', 'pingNonce', 'goalId'].includes(k)).map(([k, v]) => `<div class="tile"><b style="font-size:15px">${esc(plain(v))}</b><span>${esc(PLAIN[k] || k)}</span></div>`).join('');
      const checks = Object.entries(c.checks || {}).map(([k, v]) => `<li class="${v.ok ? 'ok' : 'bad'}"><span>${v.ok ? '✓' : '✗'}</span> ${esc(k)}${v.detail && !v.ok ? ` <em>— ${esc(v.detail)}</em>` : ''}</li>`).join('');
      pane.innerHTML =
        `<section class="panel sc-case">
           <div class="sc-case-h"><span class="pill ${c.ok ? 'g' : 'r'}">${c.ok ? 'as expected' : 'not as expected'}</span><span class="pill dim">${c.seconds != null ? c.seconds + ' s' : ''}</span>${c.facts?.requestId ? `<span class="pill dim">request ${esc(c.facts.requestId)}</span>` : ''}</div>
           <h2>${esc(c.title)}</h2>
           <p class="lead">${esc(c.question)}</p>
           ${facts || extra ? `<div class="tiles sc-facts">${facts}${extra}</div>` : ''}
           ${c.error ? `<div class="sc-err"><b>The run broke here:</b> <pre>${esc(c.error)}</pre></div>` : ''}
           <div class="controls sc-ctl"><button class="btn" id="scprev" ${cur <= 1 ? 'disabled' : ''}>◀ Previous</button><button class="btn pri" id="scnext" ${cur >= steps.length ? 'disabled' : ''}>Next step ▶</button><span class="counter">step <b id="sccnt">${cur}</b> / ${steps.length}</span><span class="sc-keys">← → on the keyboard too</span></div>
           <div class="sc-strip">${strip}</div>
           <div class="sc-steps">${st ? stepHtml(st, cur - 1) : ''}</div>
           <h3 style="margin-top:14px">What the run checked</h3>
           <ul class="sc-checks">${checks}</ul>
         </section>`;
      const go = (n) => { cur = Math.min(Math.max(1, n), steps.length); draw(); pane.querySelector('.sc-ctl')?.scrollIntoView({ block: 'nearest' }); };
      pane.querySelector('#scnext').onclick = () => go(cur + 1);
      pane.querySelector('#scprev').onclick = () => go(cur - 1);
      pane.querySelectorAll('.sc-chip').forEach((b) => { b.onclick = () => go(Number(b.dataset.go)); });
      pane.querySelectorAll('.sc-shot img').forEach((img) => { img.onclick = () => { light.querySelector('img').src = img.src; light.querySelector('.sc-light-cap').textContent = img.dataset.cap; light.hidden = false; }; });
    }
    draw();
    document.addEventListener('keydown', (e) => {
      if (!host.classList.contains('on') || !light.hidden || e.target.closest('input, textarea, select')) return;
      const steps = (data.cases[current] || {}).steps || [];
      if (e.key === 'ArrowRight' && cur < steps.length) { cur++; draw(); }
      else if (e.key === 'ArrowLeft' && cur > 1) { cur--; draw(); }
    });
  }
})();
