// Understanding app for openspec visualizations-tab (fleet task 91029ef0). Build-less, relative URLs only.
(function () {
  // ---- nav ----
  const nav = document.getElementById('nav');
  nav.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-view]'); if (!b) return;
    nav.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', x === b ? 'true' : 'false'));
    document.querySelectorAll('main > section').forEach((s) => s.classList.toggle('on', s.id === b.dataset.view));
  });

  // ---- protocol flow ----
  const steps = [
    { say: { page: 'runtime scans: 3 <repo-agent>, 1 <board-card>' }, lit: ['n-page'], text: '1 · The page loads. The injected runtime finds every <repo-agent handle> and <board-card> and renders each as a "resolving…" button.' },
    { say: { page: 'postMessage viz:resolve { handles: [3], cards: [1] }', tab: 'message from MY iframe? type known? → yes' }, lit: ['n-page', 'a1', 'n-tab'], text: '2 · page → tab: viz:resolve with the handles and card refs. The tab checks the source is its own iframe\'s window and the type is one of the three it knows.' },
    { say: { tab: 'resolveHandles(fleet) · resolveCards(board)', fleet: 'the fleet status the tab polls anyway (5 s) + the board (15 s, only while cards are asked)' }, lit: ['n-tab', 'a2', 'n-fleet'], text: '3 · The tab answers from what it already has: the fleet status (handle → machine + agent: name, branch, availability, running, hue, mark) and the board (ref → title, column). An unknown handle → null.' },
    { say: { tab: 'postMessage viz:state { agents, cards }', page: 'paints: dot · name · machine · ⎇ branch · availability; null → ✖ unknown agent' }, lit: ['n-tab', 'a1', 'n-page'], text: '4 · tab → page: viz:state. The runtime paints every button — the Kanban legs\' facts, the shared machine/repo hues — and the dead state for every null. This message is re-sent on every fleet poll, so the dot and branch stay live.' },
    { say: { page: 'dblclick → postMessage viz:open-agent { handle }', tab: 'targetOfHandle → { sourceId, repoId, label }' }, lit: ['n-page', 'a1', 'n-tab'], text: '5 · The Operator double-clicks a live button. page → tab: viz:open-agent with the handle. The tab resolves it to the opener\'s { sourceId, repoId, label }.' },
    { say: { open: 'openAgentHarness(target, fleet) → the agent\'s own tab (this machine or a peer), or an announced reason' }, lit: ['n-tab', 'a3', 'n-open'], good: ['n-open'], text: '6 · The SAME function the Kanban legs and Fleet Status chips call opens the agent\'s harness tab at its dock deep link — cross-machine too — or announces why it could not. Nothing in the page ever touched the harness.' },
  ];
  const stepsEl = document.getElementById('steps');
  steps.forEach((s, i) => { const d = document.createElement('div'); d.textContent = s.text; d.dataset.i = i; stepsEl.appendChild(d); });
  const defaults = { page: 'loads; the injected runtime scans for <repo-agent> and <board-card>', tab: 'waiting', fleet: 'polled every 5 s / 15 s', open: 'idle' };
  let cur = -1, timer = null;
  function paint() {
    ['n-page', 'n-tab', 'n-fleet', 'n-open'].forEach((id) => document.getElementById(id).classList.remove('lit', 'good'));
    ['a1', 'a2', 'a3'].forEach((id) => document.getElementById(id).classList.remove('lit'));
    Object.keys(defaults).forEach((k) => { document.getElementById('s-' + k).textContent = defaults[k]; });
    stepsEl.querySelectorAll('div').forEach((d) => d.classList.toggle('on', Number(d.dataset.i) === cur));
    if (cur < 0) return;
    const s = steps[cur];
    (s.lit || []).forEach((id) => document.getElementById(id).classList.add('lit'));
    (s.good || []).forEach((id) => document.getElementById(id).classList.add('good'));
    Object.entries(s.say).forEach(([k, v]) => { document.getElementById('s-' + k).textContent = v; });
  }
  function step() { cur = (cur + 1) % steps.length; paint(); }
  document.getElementById('step').onclick = () => { clearInterval(timer); timer = null; step(); };
  document.getElementById('reset').onclick = () => { clearInterval(timer); timer = null; cur = -1; paint(); };
  document.getElementById('play').onclick = () => { if (timer) { clearInterval(timer); timer = null; return; } cur = -1; step(); timer = setInterval(() => { step(); if (cur === steps.length - 1) { clearInterval(timer); timer = null; } }, 2600); };
  paint();

  // ---- safety fences ----
  const fs = document.getElementById('f-sandbox'), fc = document.getElementById('f-csp');
  function fences() {
    const on = { sandbox: fs.checked, csp: fc.checked };
    document.querySelectorAll('#attempts li').forEach((li) => {
      const needs = li.dataset.needs.split(' ');
      li.classList.remove('blocked', 'open', 'allowed');
      if (needs[0] === 'none') { li.classList.add('allowed'); return; }
      const stopped = needs.some((n) => on[n]);
      li.classList.add(stopped ? 'blocked' : 'open');
    });
  }
  fs.onchange = fences; fc.onchange = fences; fences();

  // ---- try the states ----
  const sent = document.getElementById('sent');
  document.querySelectorAll('#try .vb').forEach((b) => {
    b.addEventListener('dblclick', () => {
      if (b.classList.contains('dead')) { sent.textContent = 'dead button: nothing is sent — there is no agent to open.'; return; }
      if (b.classList.contains('pending')) { sent.textContent = 'still resolving: nothing is sent until the tab has answered.'; return; }
      const h = b.getAttribute('title').split(' · ')[0];
      sent.textContent = `page → tab: postMessage({ type: 'viz:open-agent', handle: '${h}' }) → the tab calls openAgentHarness({ sourceId, repoId, label }) — the Kanban legs' call.`;
    });
  });
})();
