// A working model of channel surfing, small enough to watch: the phone, the two lists of orders, the page in the glasses.
// Three rule sets: how it was, how it is since the fixes of 29 Dec, and the proposed "one wish, checked until true".
(() => {
  const $ = (id) => document.getElementById(id);
  const TARGETS = {
    A: { name: 'Claude Web', loc: 'hub' }, B: { name: 'busi-quest', loc: 'hub' }, D: { name: 'Dashboard', loc: 'hub' },
    L: { name: 'web-flow', loc: 'laptop' },
  };
  const PLACE = { hub: 'home PC', laptop: 'laptop', pc: 'PC desktop' };
  const STALE = 5, TICK = 850;
  const MODES = [
    ['old', 'How it was', 'Orders are sent to where the phone thinks the screen is. Whatever is not picked up waits.'],
    ['fixed', 'Since 29 Dec', 'The page at home skips orders that waited too long, a hidden page does not listen, the app does not send blind. The laptop still runs the old page.'],
    ['new', 'Proposed', 'The phone only states a wish. The home PC compares wish and reality every moment and corrects until they match.'],
  ];
  let S, mode = 'old', timer = null, script = null;

  function reset(keepHidden) {
    S = { tick: 0, n: 0, pageLoc: 'hub', shows: 'Claude Web', lastHome: 'Claude Web', queues: { hub: [], laptop: [] }, seen: { hub: 0, laptop: 0 },
      belief: { loc: 'hub', shows: 'Claude Web' }, hidden: keepHidden ? S.hidden : false, hiddenSeen: 0, hiddenShows: 'Claude Web', afterHome: null,
      wish: null, verdict: '', log: [], flash: null };
    say('Press the buttons on the phone, or play one of the stories below.');
  }
  const log = (s, cls) => { S.log.unshift({ s, cls: cls || '' }); S.log = S.log.slice(0, 7); };
  const say = (s) => { $('dmCaption').innerHTML = s; };
  const enq = (loc, o) => { const order = Object.assign({ n: ++S.n, age: 0, state: 'waiting' }, o); S.queues[loc].push(order); return order; };
  const label = (o) => o.type === 'open' ? `open ${o.name}` : o.type === 'hop' ? `go to laptop: ${o.name}` : o.type === 'home' ? 'go home' : 'show PC desktop';

  // ---- the phone ----
  function press(key) {
    if (mode === 'new') { S.wish = key === 'PC' ? { loc: 'pc', name: 'PC desktop' } : key === 'H' ? { loc: 'hub', name: S.lastHome } : TARGETS[key]; log(`phone: I wish to see “${S.wish.name}”`, 'p'); render(); return; }
    if (key === 'H') { if (S.pageLoc === 'pc') { S.pageLoc = 'hub'; S.shows = S.lastHome; log('glasses: back on the harness page at home', 'g'); } render(); return; }
    // where does the phone think the screen is?
    let where = S.belief.loc;
    if (mode === 'old' && S.hidden) where = 'hub';                                   // a hidden page at home says "glasses is here"
    if (mode === 'fixed') {
      if (S.pageLoc === 'pc' && key !== 'PC') { S.pageLoc = 'hub'; S.shows = S.lastHome; log('app: the PC desktop is showing, I bring the harness back first', 'p'); }
      where = S.pageLoc === 'pc' ? 'hub' : S.pageLoc;                                 // it looks the place up instead of remembering
    }
    if (key === 'PC') { enq(where, { type: 'pc' }); log(`phone → ${PLACE[where]} list: show PC desktop`, 'p'); render(); return; }
    const t = TARGETS[key];
    if (t.loc === 'hub') {
      if (where === 'hub') { enq('hub', { type: 'open', name: t.name }); log(`phone → home list: open ${t.name}`, 'p'); }
      else {
        enq('laptop', { type: 'home' }); log('phone → laptop list: go home', 'p');
        if (mode === 'old') { enq('hub', { type: 'open', name: t.name }); log(`phone → home list: open ${t.name} (at once)`, 'p'); }
        else S.afterHome = { type: 'open', name: t.name };
      }
    } else {
      if (where === 'laptop') { enq('laptop', { type: 'open', name: t.name }); log(`phone → laptop list: open ${t.name}`, 'p'); }
      else { enq('hub', { type: 'hop', name: t.name }); log(`phone → home list: go to the laptop, open ${t.name}`, 'p'); }
    }
    S.belief = { loc: t.loc, shows: t.name };                                         // it assumes it worked
    render();
  }

  // ---- one moment passes ----
  function run(o, who) {
    if (who === 'hidden') { if (o.type === 'open') S.hiddenShows = o.name; o.state = 'hidden'; log(`HIDDEN page ran “${label(o)}”. Nobody saw it.`, 'bad'); return; }
    o.state = 'done';
    if (o.type === 'open') { S.shows = o.name; if (S.pageLoc === 'hub') S.lastHome = o.name; }
    else if (o.type === 'hop') { S.pageLoc = 'laptop'; S.shows = o.name; }
    else if (o.type === 'home') { S.pageLoc = 'hub'; S.shows = S.lastHome; }
    else if (o.type === 'pc') { S.pageLoc = 'pc'; S.shows = 'PC desktop'; }
    S.flash = S.tick;
    log(`glasses ran “${label(o)}”` + (o.age > STALE ? `, an order ${o.age} moments old` : ''), o.age > STALE ? 'bad' : 'g');
  }
  function tick() {
    S.tick++;
    for (const k of ['hub', 'laptop']) for (const o of S.queues[k]) if (o.state === 'waiting') o.age++;
    // the visible page asks the machine it is on, and takes ONE order per moment
    if (S.pageLoc === 'hub' || S.pageLoc === 'laptop') {
      const loc = S.pageLoc, o = S.queues[loc].find((x) => x.n > S.seen[loc]);
      if (o) {
        S.seen[loc] = o.n;
        if (mode !== 'old' && loc === 'hub' && o.age > STALE) { o.state = 'skipped'; log(`glasses skipped “${label(o)}”: it waited too long`, 'ok'); }
        else run(o, 'page');
      }
    }
    // a second harness tab, hidden behind the visible one, at home
    if (S.hidden && mode === 'old') { const o = S.queues.hub.find((x) => x.n > S.hiddenSeen); if (o) { S.hiddenSeen = o.n; if (o.state === 'waiting') run(o, 'hidden'); } }
    if (mode === 'fixed' && S.afterHome && S.pageLoc === 'hub') { const o = S.afterHome; S.afterHome = null; enq('hub', o); log(`app: the page is home now → home list: ${label(o)}`, 'p'); }
    // proposed: the home PC compares the wish with what the page reports, and corrects
    if (mode === 'new' && S.wish) {
      const ok = S.pageLoc === S.wish.loc && S.shows === S.wish.name;
      if (ok) { if (S.verdict !== 'showing') log(`home PC: the glasses show “${S.wish.name}”. Wish fulfilled.`, 'ok'); S.verdict = 'showing'; }
      else {
        S.verdict = 'on its way';
        const busy = (S.pageLoc === 'hub' || S.pageLoc === 'laptop') && S.queues[S.pageLoc].some((x) => x.state === 'waiting');
        if (!busy) {
          if (S.pageLoc === 'pc') { S.pageLoc = 'hub'; S.shows = S.lastHome; log('home PC: the PC desktop is showing, it steps aside', 'ok'); }
          else {
            const here = S.pageLoc, w = S.wish;
            const o = w.loc === 'pc' ? { type: 'pc' } : w.loc === here ? { type: 'open', name: w.name } : w.loc === 'laptop' ? { type: 'hop', name: w.name } : { type: 'home' };
            enq(here, o); log(`home PC sees a difference → ${PLACE[here]} list: ${label(o)}`, 'ok');
          }
        }
      }
    }
    if (script) stepScript();
    render();
  }

  // ---- the stories ----
  const STORIES = {
    pile: { name: '▶ Story 1: old orders run later', steps: [
      [1, () => press('PC'), 'You press <b>🖥 PC</b>. The glasses switch to the PC desktop. That page takes no orders.'],
      [4, () => press('B'), 'You press <b>busi-quest</b>. Look at the home list: the order is there, but nobody is asking for it.'],
      [3, () => press('A'), 'Nothing happened, so you press <b>★ Claude Web</b>…'],
      [2, () => press('A'), '…and again…'],
      [2, () => press('L'), '…and then try the laptop agent. Four orders are waiting now.'],
      [4, () => press('H'), 'You go <b>⬅ back to the harness</b>. Watch the glasses.'],
      [7, null, 'Under "How it was", this is the "random agents": the page works through everything that waited, one after another. Play it again under the other two rule sets.'] ] },
    hidden: { name: '▶ Story 2: the hidden tab', before: () => { S.hidden = true; }, steps: [
      [1, () => press('L'), 'A second harness tab sits hidden behind the visible one. You switch to the <b>laptop agent</b>.'],
      [4, () => press('A'), 'Now you press <b>★ Claude Web</b> to come home.'],
      [3, () => press('A'), 'Nothing changes in the glasses. You press again…'],
      [3, () => press('B'), '…and try <b>busi-quest</b>.'],
      [5, null, 'Under "How it was": compare "the phone believes" with "really". The hidden tab took every order. Play it again under the other two rule sets.'] ] },
    guess: { name: '▶ Story 3: the phone guesses wrong', steps: [
      [1, () => press('L'), 'You switch to the <b>laptop agent</b>. The phone notes: "the screen is on the laptop".'],
      [4, () => press('PC'), 'You press <b>🖥 PC</b>, do something on the PC desktop…'],
      [4, () => press('H'), '…and come <b>⬅ back to the harness</b>. The page is at home now. The phone still believes "laptop".'],
      [3, () => press('B'), 'You press <b>busi-quest</b>. Believing the screen is on the laptop, the phone first sends "go home" <b>to the laptop\'s list</b>. Nobody is there to read it.'],
      [5, () => press('L'), 'Later you switch to the <b>laptop agent</b> again. Watch what the page finds waiting there.'],
      [7, null, 'Under "How it was", the leftover "go home" throws you straight back home. Play it again under the other two rule sets: no leftover, no bounce.'] ] },
  };
  function play(key) { const st = STORIES[key]; reset(false); if (st.before) st.before(); script = { steps: st.steps.slice(), wait: 0, i: 0 }; say('…'); render(); }
  function stepScript() {
    const st = script.steps[script.i]; if (!st) { script = null; return; }
    if (++script.wait < st[0]) return;
    script.wait = 0; script.i++; if (st[1]) st[1](); say(st[2]);
    if (script.i >= script.steps.length) script = null;
  }

  // ---- drawing ----
  function chips(loc) {
    const q = S.queues[loc].slice(-7);
    if (!q.length) return '<div class="dm-empty">empty</div>';
    return q.map((o) => `<div class="chip ${o.state}${o.state === 'waiting' && o.age > STALE ? ' old' : ''}"><span>#${o.n}</span> ${label(o)}<i>${o.state === 'waiting' ? (o.age > STALE ? `waiting, ${o.age} moments` : 'waiting') : o.state === 'done' ? 'ran' : o.state === 'hidden' ? 'ran in the hidden tab' : 'skipped'}</i></div>`).join('');
  }
  function render() {
    $('dmModes').innerHTML = ''; MODES.forEach(([id, name]) => { const b = document.createElement('button'); b.textContent = name; b.className = id === mode ? 'on' : ''; b.onclick = () => { mode = id; script = null; reset(false); render(); }; $('dmModes').appendChild(b); });
    $('dmModeNote').textContent = MODES.find((m) => m[0] === mode)[2];
    const real = `${S.shows}${S.pageLoc === 'pc' ? '' : ' · on the ' + PLACE[S.pageLoc]}`;
    let believe, mismatch = false;
    if (mode === 'new') believe = S.wish ? `<div class="dm-k">Your wish</div><div class="dm-v">${S.wish.name}</div><div class="dm-verdict ${S.verdict === 'showing' ? 'ok' : 'wait'}">${S.verdict === 'showing' ? '✓ showing it' : S.wish ? '… on its way' : ''}</div>` : '<div class="dm-k">Your wish</div><div class="dm-v m">none yet</div>';
    else { const b = `${S.belief.shows} · on the ${PLACE[S.belief.loc]}`; mismatch = b !== real; believe = `<div class="dm-k">The phone believes the glasses show</div><div class="dm-v ${mismatch ? 'bad' : ''}">${b}</div>`; }
    $('dmBelief').innerHTML = believe;
    $('dmHub').innerHTML = chips('hub'); $('dmLaptop').innerHTML = chips('laptop');
    $('dmScreen').className = 'dm-screen ' + S.pageLoc + (S.flash === S.tick ? ' flash' : '');
    $('dmScreen').innerHTML = `<div class="dm-where">${S.pageLoc === 'pc' ? 'PC desktop page · takes no orders' : 'harness page on the ' + PLACE[S.pageLoc] + ' · asks that machine'}</div><div class="dm-what">${S.shows}</div>` + (S.hidden ? `<div class="dm-hid">hidden tab at home shows: ${S.hiddenShows}${mode === 'old' ? ' · still listening' : ' · not listening'}</div>` : '');
    $('dmReal').innerHTML = mode === 'new' ? '' : mismatch ? '<span class="bad">✗ not what the phone believes</span>' : '<span class="ok">✓ as the phone believes</span>';
    $('dmLog').innerHTML = S.log.map((l) => `<div class="${l.cls}">${l.s}</div>`).join('');
    $('dmHidden').checked = S.hidden;
  }

  document.querySelectorAll('[data-press]').forEach((b) => b.addEventListener('click', () => { script = null; press(b.dataset.press); }));
  $('dmHidden').addEventListener('change', (e) => { S.hidden = e.target.checked; S.hiddenSeen = S.n; render(); });
  $('dmReset').addEventListener('click', () => { script = null; reset(false); render(); });
  const plays = $('dmPlays'); Object.entries(STORIES).forEach(([k, st]) => { const b = document.createElement('button'); b.textContent = st.name; b.onclick = () => play(k); plays.appendChild(b); });
  reset(false); render(); timer = setInterval(tick, TICK);
})();
