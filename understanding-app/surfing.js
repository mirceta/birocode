// "Channel surfing: how it works and why it breaks" — data-driven diagrams. No libraries, relative URLs only.
(() => {
  const $ = (id) => document.getElementById(id);
  const NS = 'http://www.w3.org/2000/svg';
  const el = (tag, attrs = {}, text) => { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); if (text != null) e.textContent = text; return e; };

  // ---- the pieces ----
  const NODES = {
    app:   { x: 20,  y: 150, w: 170, h: 78, title: 'Phone app', sub: 'TV tab: swipe, tap, ★',
      holds: ['Its guess of where the screen is (kept for 30 s after a move)', 'The lists of agents and views (re-read every 20–60 s)', 'Which entry you are standing on, and whether a choice is waiting for your tap'],
      note: 'It never hears back whether an order was carried out.' },
    hub:   { x: 280, y: 60,  w: 190, h: 78, title: 'Hub harness', sub: 'home PC · order queue · planner',
      holds: ['A numbered list of orders for pages on the hub', 'Which screens reported in during the last 20 s, and what each shows', 'The addresses and sign-in hand-over for the other machines'],
      note: 'It plans a hop to another machine but does not check that the hop happened.' },
    peer:  { x: 280, y: 240, w: 190, h: 78, title: 'Other machine', sub: 'its own harness · its own queue',
      holds: ['Its own numbered list of orders', 'Its own, often older, copy of the page code'],
      note: 'Seven of them answer today; each can be on a different version.' },
    page:  { x: 580, y: 150, w: 190, h: 78, title: 'Page in the glasses', sub: 'Chrome tab · asks every second',
      holds: ['The number of the last order it ran, per machine and per tab', 'Its own name ("glasses") and id'],
      note: 'It lives on whichever machine it was last sent to, and asks only that machine for orders.' },
    pc:    { x: 580, y: 300, w: 190, h: 60, title: 'PC desktop page', sub: 'shows the PC · listens to nothing',
      holds: ['Nothing about agents'], note: 'While it is showing, no page takes orders at all.' },
  };
  const WIRES = [
    { id: 'app-hub', from: 'app', to: 'hub', label: 'order' },
    { id: 'hub-peer', from: 'hub', to: 'peer', label: 'passes the order on' },
    { id: 'hub-page', from: 'hub', to: 'page', label: 'asks the hub' },
    { id: 'peer-page', from: 'peer', to: 'page', label: 'asks that machine' },
    { id: 'page-pc', from: 'page', to: 'pc', label: 'PC button' },
  ];
  const anchor = (n, side) => side === 'r' ? [n.x + n.w, n.y + n.h / 2] : side === 'l' ? [n.x, n.y + n.h / 2] : side === 't' ? [n.x + n.w / 2, n.y] : [n.x + n.w / 2, n.y + n.h];
  function path(w) {
    const a = NODES[w.from], b = NODES[w.to];
    if (w.id === 'hub-peer' || w.id === 'page-pc') { const [x1, y1] = anchor(a, 'b'), [x2, y2] = anchor(b, 't'); return { d: `M${x1},${y1} L${x2},${y2 - 4}`, lx: x1 + 8, ly: (y1 + y2) / 2 + 4 }; }
    const [x1, y1] = anchor(a, 'r'), [x2, y2] = anchor(b, 'l'); const mx = (x1 + x2) / 2;
    return { d: `M${x1},${y1} C${mx},${y1} ${mx},${y2} ${x2 - 4},${y2}`, lx: mx - 44, ly: (y1 + y2) / 2 + (y2 < y1 ? -10 : y2 > y1 ? 18 : -8) };
  }
  function draw(target, opts = {}) {
    const svg = el('svg', { viewBox: '0 0 790 380' });
    const defs = el('defs'); const mk = el('marker', { id: 'arr', viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 7, markerHeight: 7, orient: 'auto-start-reverse' }); mk.appendChild(el('path', { d: 'M0,0 L10,5 L0,10 z', fill: '#6b7c93' })); defs.appendChild(mk); svg.appendChild(defs);
    (opts.wires || WIRES).forEach((w) => { const p = path(w); svg.appendChild(el('path', { d: p.d, class: 'wire' + ((opts.hotWires || []).includes(w.id) ? ' hot' : '') + ((opts.newWires || []).includes(w.id) ? ' new' : '') })); svg.appendChild(el('text', { x: p.lx, y: p.ly, class: 'wl' }, (opts.labels && opts.labels[w.id]) || w.label)); });
    Object.entries(NODES).forEach(([id, n]) => {
      if (opts.hide && opts.hide.includes(id)) return;
      const r = el('rect', { x: n.x, y: n.y, width: n.w, height: n.h, rx: 10, class: 'box' + ((opts.hot || []).includes(id) ? ' hot' : '') + ((opts.fresh || []).includes(id) ? ' new' : '') + (opts.sel === id ? ' sel' : '') });
      if (opts.onPick) r.addEventListener('click', () => opts.onPick(id));
      svg.appendChild(r);
      svg.appendChild(el('text', { x: n.x + 12, y: n.y + 28, class: 'lbl' }, (opts.titles && opts.titles[id]) || n.title));
      svg.appendChild(el('text', { x: n.x + 12, y: n.y + 48, class: 'sub' }, (opts.subs && opts.subs[id]) || n.sub));
    });
    target.innerHTML = ''; target.appendChild(svg);
  }

  let sel = 'app', hot = [], hotWires = [];
  function side() {
    const n = NODES[sel];
    $('side').innerHTML = `<h3>${n.title}</h3><div class="note">What it remembers</div><ul>${n.holds.map((h) => `<li>${h}</li>`).join('')}</ul><p class="a" style="margin:10px 0 0">${n.note}</p>`;
  }
  const redraw = () => { draw($('diagram'), { sel, hot, hotWires, onPick: (id) => { sel = id; hot = []; hotWires = []; markFault(-1); redraw(); } }); side(); };

  // ---- one swipe, step by step ----
  const FLOWS = [
    { name: 'Agent on the same machine', steps: [
      ['app', [], 'You swipe and tap. The app looks up where the screen is.'],
      ['hub', ['app-hub'], 'The app drops the order "open agent X" into the hub\'s list.'],
      ['page', ['hub-page'], 'Within a second the page asks "anything new?" and gets the order.'],
      ['page', [], 'The page swaps the chat in place. No reload. <b>The good case.</b>'] ] },
    { name: 'Agent on another machine', steps: [
      ['app', [], 'You swipe and tap an agent that lives on another machine.'],
      ['hub', ['app-hub'], 'The hub turns the order into "leave for that machine, signed in, and open agent X".'],
      ['page', ['hub-page'], 'The page on the hub picks it up and leaves.'],
      ['peer', ['peer-page'], 'A whole new page loads on the other machine. From now on the page asks <b>that</b> machine for orders.'],
      ['app', [], 'The app is not told any of this. It assumes it worked and remembers "screen is over there".'] ] },
    { name: 'Back home from another machine', steps: [
      ['app', [], 'You tap a home agent or a dashboard view. The app thinks the screen is on the other machine.'],
      ['peer', ['app-hub', 'hub-peer'], 'Order 1, "go home", is passed through the hub to the other machine\'s list.'],
      ['page', ['peer-page'], 'The page there picks it up and leaves for the hub.'],
      ['hub', ['app-hub'], 'Order 2, "open X", goes into the hub\'s list. The app now waits until the page reports in at home before sending it.'],
      ['page', ['hub-page'], 'The fresh page at home asks for orders. <b>Any older orders waiting in that list are picked up too.</b>'] ] },
    { name: 'While the PC desktop shows', steps: [
      ['pc', ['page-pc'], 'You pressed 🖥 PC. The glasses show the PC desktop page.'],
      ['app', [], 'You swipe or press ★. No page is listening anywhere.'],
      ['hub', ['app-hub'], 'Before last night: the order went into the hub\'s list anyway and waited. Each extra press added one more.'],
      ['page', ['hub-page'], 'Back on the harness, the page ran the whole pile: agent after agent, even "go to the PC desktop" again.'] ] },
  ];
  let flow = 0, step = 0;
  function drawFlow() {
    $('flows').innerHTML = ''; FLOWS.forEach((f, i) => { const b = document.createElement('button'); b.textContent = f.name; b.className = i === flow ? 'on' : ''; b.onclick = () => { flow = i; step = 0; drawFlow(); }; $('flows').appendChild(b); });
    const s = FLOWS[flow].steps;
    $('steps').innerHTML = s.map((x, i) => `<li class="${i === step ? 'on' : ''}" data-i="${i}">${i + 1}. ${x[2]}</li>`).join('');
    [...$('steps').children].forEach((li) => li.onclick = () => { step = Number(li.dataset.i); drawFlow(); });
    draw($('flowDiagram'), { hot: [s[step][0]], hotWires: s[step][1] });
  }
  $('prev').onclick = () => { step = Math.max(0, step - 1); drawFlow(); };
  $('next').onclick = () => { step = Math.min(FLOWS[flow].steps.length - 1, step + 1); drawFlow(); };

  // ---- the faults ----
  const FAULTS = [
    ['Agents flip by themselves when you return to the harness', 'Orders nobody picked up wait in the list and run later, all at once', ['hub', 'peer'], ['hub-page', 'peer-page'], 'a', 'Fixed on the hub page (orders older than 45 s are skipped). Other machines still do it.'],
    ['Presses do nothing on screen', 'A second harness tab, hidden behind the visible one, also calls itself "glasses" and takes the orders', ['page'], ['hub-page'], 'a', 'Fixed on the hub page (a hidden page stops listening). Other machines still do it.'],
    ['Presses do nothing while the PC desktop shows', 'The app sent orders although no page was listening, and said "sent"', ['app', 'pc'], ['app-hub'], 'g', 'Fixed in the app (it brings the harness back first, or says nothing is listening)'],
    ['Coming home lands on the plain page, not the view you chose', 'A page that has just loaded ignores orders sent while it was loading', ['page', 'app'], ['hub-page'], 'g', 'Fixed in the app (it waits until the page reports in)'],
    ['A switch goes to the wrong machine\'s list', 'The app only guesses where the screen is: its memory is 30 s old, and a machine still lists a screen 20 s after it left', ['app', 'hub'], ['app-hub'], 'r', 'Open'],
    ['"Sent", but nothing happened, and no reason given', 'There is no answer channel: no piece tells the app whether the order was carried out', ['app', 'page'], ['app-hub', 'hub-page'], 'r', 'Open. The app only has its own diary.'],
    ['The entry under your finger changes while you choose', 'The Working list is rebuilt every 20 s from live data; since yesterday it follows every agent that starts or stops', ['app'], [], 'r', 'Open'],
    ['A tap on the purple area sometimes opens nothing', 'Not found. Seen twice in testing.', ['app'], [], 'r', 'Open. The app now records it.'],
    ['Fixes do not reach the other machines', 'Each machine serves its own copy of the page code; seven versions are in use', ['peer'], ['peer-page'], 'r', 'Open. Needs a fleet upgrade, or a design that does not depend on it.'],
    ['Old tabs pile up in the glasses\' Chrome', 'Reset, the PC button and sign-in hops each can open a new tab; the old ones stay', ['page'], [], 'a', 'Partly: hidden ones no longer listen on the hub'],
  ];
  const tb = $('faults');
  FAULTS.forEach((f, i) => { const tr = document.createElement('tr'); tr.className = 'f'; tr.innerHTML = `<td>${i + 1}</td><td>${f[0]}</td><td>${f[1]}</td><td>${f[2].map((k) => NODES[k].title).join(', ')}</td><td><span class="pill ${f[4]}">${f[4] === 'g' ? 'fixed' : f[4] === 'a' ? 'partly' : 'open'}</span><div class="note">${f[5]}</div></td>`;
    tr.onclick = () => { hot = f[2]; hotWires = f[3]; sel = f[2][0]; markFault(i); redraw(); $('diagram').scrollIntoView({ behavior: 'smooth', block: 'center' }); }; tb.appendChild(tr); });
  function markFault(i) { [...tb.querySelectorAll('tr.f')].forEach((tr, k) => tr.classList.toggle('on', k === i)); }

  // ---- the proposed design ----
  draw($('newDiagram'), {
    fresh: ['hub'], newWires: ['app-hub', 'hub-page', 'peer-page', 'hub-peer'],
    wires: [
      { id: 'app-hub', from: 'app', to: 'hub', label: 'wish ⇄ verdict' },
      { id: 'hub-peer', from: 'hub', to: 'peer', label: 'orders ⇄ what it shows' },
      { id: 'hub-page', from: 'hub', to: 'page', label: 'orders ⇄ "I show Y"' },
      { id: 'peer-page', from: 'peer', to: 'page', label: 'same, when there' },
      { id: 'page-pc', from: 'page', to: 'pc', label: 'one more wish' },
    ],
    titles: { hub: 'Hub harness  + compare loop' }, subs: { hub: 'one wish per screen · checks until true', app: 'sets the wish · shows the verdict' },
  });

  redraw(); drawFlow();
})();
