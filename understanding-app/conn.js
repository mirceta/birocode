// An illustration of the proposal in openspec/changes/one-connection-per-browser.
// A model, not a measurement: the per-tab figures are read from the code.
(function () {
  const $ = (s) => document.querySelector(s);
  const LIMIT = 6;
  const POLLS_PER_TAB = 20;      // timers in a studio tab (read from the code)
  const POLL_EVERY_S = 5, POLL_TAKES_S = 0.15;

  function model(tabs, busy, sent) {
    // Today: a tab with a running agent holds one stream; if the turn was started there, also the send.
    const streamsNow = busy, sendsNow = sent ? busy : 0;
    const pollsNow = Math.max(1, Math.round(tabs * POLLS_PER_TAB * POLL_TAKES_S / POLL_EVERY_S));
    const now = { stream: streamsNow, send: sendsNow, poll: pollsNow, reqPerMin: Math.round(tabs * POLLS_PER_TAB * 60 / POLL_EVERY_S) };
    // Proposed: one stream for the browser when anything runs, one poll at a time, sends return at once.
    const next = { stream: busy > 0 ? 1 : 0, send: 0, poll: 1, reqPerMin: Math.round(POLLS_PER_TAB * 60 / POLL_EVERY_S) };
    return { now, next };
  }

  function drawSlots(el, m) {
    const want = [...Array(m.stream).fill('stream'), ...Array(m.send).fill('send'), ...Array(m.poll).fill('poll')];
    const held = want.slice(0, LIMIT), queued = want.slice(LIMIT);
    const label = { stream: 'stream', send: 'sent prompt', poll: 'polls', free: 'free' };
    let h = held.map((k) => `<div class="slot ${k}">${label[k]}</div>`).join('');
    for (let i = held.length; i < LIMIT; i++) h += '<div class="slot free">free</div>';
    if (queued.length) h += `<div class="qlabel">waiting inside the browser, with your next click behind them:</div>` + queued.map((k) => `<div class="slot queued">${label[k]}</div>`).join('');
    el.innerHTML = h;
    return { free: LIMIT - held.length, queued: queued.length };
  }

  function verdict(el, r) {
    el.className = 'verdict ' + (r.queued ? 'bad' : r.free <= 1 ? 'warn' : 'ok');
    el.textContent = r.queued ? `Full. ${r.queued} request(s) already wait; a click or a save waits behind them.`
      : r.free <= 1 ? `${r.free} connection left. One more running agent and the UI wedges.`
      : `${r.free} of 6 connections free for your clicks.`;
  }

  function table(el, m) {
    el.innerHTML = `<tr><th>Held by</th><th>Connections</th></tr>
      <tr><td>Live-update streams</td><td>${m.stream}</td></tr>
      <tr><td>Sent prompts, open for the whole turn</td><td>${m.send}</td></tr>
      <tr><td>Polls in flight (about ${m.reqPerMin} requests a minute)</td><td>${m.poll}</td></tr>`;
  }

  function wire(el, tabs, proposed) {
    const shown = Math.min(tabs, 6);
    const list = Array.from({ length: shown }, (_, i) => `<div class="tab">tab ${i + 1}</div>`).join('') + (tabs > shown ? `<div class="tab">… ${tabs - shown} more</div>` : '');
    el.innerHTML = proposed
      ? `<div class="tabsbox">${list}</div><div class="lines"><b>⇢</b>messages inside the browser<br>no connection used</div><div class="box b"><b>Broker</b><br>one per browser<br>lives in no tab</div><div class="lines"><b>⇒</b>at most 2 connections</div><div class="box h"><b>Harness</b><br>:5099</div>`
      : `<div class="tabsbox">${list}</div><div class="lines"><b>⇶</b>each tab: its own stream,<br>its own held send,<br>its own polls</div><div class="box h"><b>Harness</b><br>:5099<br>6 connections in all</div>`;
  }

  function render() {
    const tabs = +$('#tabs').value;
    $('#busy').max = tabs;
    const busy = Math.min(+$('#busy').value, tabs);
    $('#tabsV').textContent = tabs; $('#busyV').textContent = busy;
    const { now, next } = model(tabs, busy, $('#sent').checked);
    verdict($('#vNow'), drawSlots($('#slotsNow'), now)); table($('#tNow'), now);
    verdict($('#vNew'), drawSlots($('#slotsNew'), next)); table($('#tNew'), next);
    wire($('#wireNow'), tabs, false); wire($('#wireNew'), tabs, true);
  }
  ['tabs', 'busy', 'sent'].forEach((id) => { $('#' + id).oninput = render; });
  render();
})();
