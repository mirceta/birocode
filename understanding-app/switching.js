// "Faster switching in the glasses": a small simulator. The seconds are illustrative estimates, not measurements.
(() => {
  const DEST = [
    { id: 'a1', name: 'Claude Web', kind: 'agent', world: 'studio', color: '#3fb950' },
    { id: 'a2', name: 'living-room', kind: 'agent', world: 'studio', color: '#3fb950' },
    { id: 'v1', name: 'Babysitter view', kind: 'dashboard', world: 'manage', color: '#a371f7' },
    { id: 'v2', name: 'Fleet view', kind: 'dashboard', world: 'manage', color: '#a371f7' },
    { id: 'p1', name: 'Agent on another machine', kind: 'peer', world: 'peer', color: '#d29922' },
    { id: 'pc', name: 'PC desktop', kind: 'desktop', world: 'desktop', color: '#4da3ff' },
  ];
  const MODES = [
    { id: 'today', name: 'Today: one page', note: 'One Chrome page. Crossing from one kind of thing to another replaces the page.' },
    { id: 'tabs', name: 'A · Chrome tabs', note: 'One tab per kind of thing, kept open. The first visit loads it; after that the app only brings the tab forward. Needs the app\'s hold on the phone.' },
    { id: 'deck', name: 'B · One page, several panes', note: 'One page keeps this PC\'s things loaded side by side and shows one. An agent on another machine cannot live in a pane, so it still replaces the page.' },
  ];
  const $ = (id) => document.getElementById(id);
  let mode = 'today', cur = null, warm = new Set(), log = [], busy = false;

  // seconds for going from `from` to `to` in a mode, with the reason in plain words
  function cost(from, to) {
    const same = from && from.world === to.world;
    if (mode === 'today') {
      if (!from) return [5, 'first page load'];
      if (same && to.kind !== 'peer') return [1.5, 'same page, content swapped'];
      if (to.kind === 'peer') return [10, 'leaves for the other machine, signs in, loads'];
      return [7, 'page replaced and loaded again'];
    }
    if (mode === 'tabs') {
      if (!warm.has(to.world)) return [to.kind === 'peer' ? 10 : 5, 'first visit: its tab loads'];
      if (same) return [1.5, 'same tab, content swapped'];
      return [0.5, 'tab brought forward'];
    }
    // deck
    if (to.kind === 'peer') return [10, 'cannot live in a pane: page replaced'];
    if (from && from.kind === 'peer') return [5, 'back from the other machine: the page with the panes loads again'];
    if (!warm.has(to.id)) return [4, 'first visit: its pane loads'];
    return [0.1, 'pane shown'];
  }

  function draw() {
    $('modes').innerHTML = '';
    MODES.forEach((m) => { const b = document.createElement('button'); b.textContent = m.name; b.className = m.id === mode ? 'on' : ''; b.onclick = () => { if (busy) return; mode = m.id; cur = null; warm = new Set(); log = []; draw(); }; $('modes').appendChild(b); });
    $('modeNote').textContent = MODES.find((m) => m.id === mode).note;
    $('dest').innerHTML = '';
    DEST.forEach((d) => { const b = document.createElement('button'); b.innerHTML = `<span class="world" style="background:${d.color}"></span>${d.name}<span class="k">${d.kind}</span>`; b.className = cur && cur.id === d.id ? 'cur' : ''; b.onclick = () => go(d); $('dest').appendChild(b); });
    // what Chrome holds
    const ch = $('chrome'); ch.innerHTML = '';
    if (mode === 'today') ch.innerHTML = `<span class="on">${cur ? 'the one page' : 'empty'}</span>`;
    else if (mode === 'tabs') {
      [['studio', 'agents'], ['manage', 'dashboard'], ['peer', 'other machine'], ['desktop', 'PC desktop']].forEach(([w, label]) => { if (warm.has(w)) ch.innerHTML += `<span class="${cur && cur.world === w ? 'on' : 'warm'}">${label}</span>`; });
      if (!ch.innerHTML) ch.innerHTML = '<span>no tabs yet</span>';
    } else {
      ch.innerHTML = '<span class="on">one page</span>';
      DEST.filter((d) => warm.has(d.id)).forEach((d) => { ch.innerHTML += `<span class="${cur && cur.id === d.id ? 'on' : 'warm'}">pane: ${d.name}</span>`; });
    }
    const pg = $('page');
    pg.style.borderColor = cur ? cur.color : '#2a3442';
    pg.innerHTML = cur ? `<div>${cur.name}<small>${cur.kind}</small></div>` : '<div style="color:#8b98a8;font-weight:400;font-size:15px">Pick a destination below</div>';
    $('log').innerHTML = log.slice(-8).map((l) => `<div><span>→ ${l.to}<br><span class="m">${l.why}</span></span><b class="${l.s <= 1.5 ? 'fast' : 'slow'}">${l.s.toFixed(1)} s</b></div>`).join('');
    const total = log.reduce((a, l) => a + l.s, 0);
    $('total').innerHTML = log.length ? `<b>${log.length}</b> switches · <b>${total.toFixed(1)} s</b> spent waiting` : '';
  }

  function go(d) {
    if (busy || (cur && cur.id === d.id)) return;
    const [s, why] = cost(cur, d);
    busy = true; $('page').classList.add('loading');
    const prog = $('prog'); prog.style.transition = 'none'; prog.style.width = '0'; prog.style.background = s <= 1.5 ? '#3fb950' : '#d29922';
    const shown = Math.min(1600, 120 + s * 150);   // the wait is shortened for the demo
    requestAnimationFrame(() => { prog.style.transition = `width ${shown}ms linear`; prog.style.width = '100%'; });
    setTimeout(() => {
      if (mode === 'deck' && d.kind === 'peer') warm = new Set();           // the page with the panes is gone
      if (mode === 'tabs') warm.add(d.world); else if (mode === 'deck' && d.kind !== 'peer') warm.add(d.id);
      cur = d; log.push({ to: d.name, s, why }); busy = false; $('page').classList.remove('loading'); draw();
    }, shown);
  }
  draw();
})();
