(function () {
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const TABS = ['baseline', 'm1', 'm2', 'm3a', 'm3b', 'm3c', 'twin', 'desk', 'log'];
  const LEGACY = { m3: 'm3a', 'm3/a': 'm3a', 'm3/b': 'm3b', 'm3/c': 'm3c' };
  function showTab() {
    const raw = (location.hash || '#baseline').slice(1);
    const h = LEGACY[raw] || raw.split('/')[0], id = TABS.includes(h) ? h : 'baseline';
    document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('on', t.id === 'tab-' + id));
    document.querySelectorAll('.tabs a').forEach((a) => a.classList.toggle('on', a.dataset.tab === id));
  }
  window.addEventListener('hashchange', showTab); showTab();
  const when = (iso) => new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', second: '2-digit' });
  // every row but the header: by position in the table, not :first-child (each inserted row can get its own tbody)
  const rows = (t) => t.querySelectorAll('tr').forEach((r, i) => { if (i > 0) r.remove(); });
  const post = (path, body) => fetch(path, { method: 'POST', headers: { 'x-cockpit': '1', 'content-type': 'application/json' }, body: JSON.stringify(body || {}) }).then(async (r) => { const j = await r.json().catch(() => ({})); if (!r.ok && !j.error) j.error = 'HTTP ' + r.status; return j; });
  const SPIN = '<span class="spin"></span>';

  // ---- feedback next to whatever was pressed: Working… with seconds, then the result ----
  function feedback(btn) {
    let fb = btn.nextElementSibling; if (!fb || !fb.classList.contains('fb')) { fb = document.createElement('span'); fb.className = 'fb'; btn.after(fb); }
    const t0 = Date.now(); let timer = null;
    const tick = () => { fb.innerHTML = SPIN + ' Working… ' + Math.round((Date.now() - t0) / 1000) + ' s'; };
    tick(); timer = setInterval(tick, 1000); btn.disabled = true; btn.classList.add('working');
    return (ok, text) => { clearInterval(timer); btn.disabled = false; btn.classList.remove('working'); fb.className = 'fb ' + (ok ? 'ok' : 'bad'); fb.textContent = (ok ? '✓ ' : '✗ ') + (text || (ok ? 'done' : 'failed')) + ' · ' + Math.round((Date.now() - t0) / 1000) + ' s'; };
  }

  let last = null;
  async function refresh() {
    $('#sumText').innerHTML = SPIN + ' Checking the phone…';
    const st = await fetch('./api/state', { cache: 'no-store' }).then((r) => r.json());
    last = st;
    const s = st.summary, cls = s.fail ? 'fail' : s.warn ? 'warn' : 'ok';
    $('#banner').className = 'banner ' + cls; $('#sumPill').className = 'pill ' + cls;
    $('#sumPill').textContent = s.fail ? s.fail + ' failing' : s.warn ? s.warn + ' to look at' : 'all good';
    $('#sumText').textContent = s.fail ? 'The phone or the glasses are not where they should be' : st.glasses ? 'Phone reachable, glasses on it' : 'Phone reachable, no glasses on it';
    $('#sumSub').textContent = [st.model, st.wifiIp && 'LAN ' + st.wifiIp, st.battery?.level != null && 'battery ' + st.battery.level + ' %', st.glasses && (st.glasses.product + ' ' + st.glasses.width + '×' + st.glasses.height)].filter(Boolean).join(' · ');
    $('#sumWhen').innerHTML = 'checked<br><b>' + when(st.at) + '</b>';
    const t = $('#checks'); rows(t);
    for (const c of st.checks) t.insertAdjacentHTML('beforeend', `<tr><td>${esc(c.label)}</td><td><span class="pill ${c.state}">${c.state === 'ok' ? 'pass' : c.state}</span></td><td class="dim">${esc(c.evidence)}</td></tr>`);
    const sub = (sel, ids) => { const b = $(sel); if (!b) return; b.innerHTML = ''; for (const c of st.checks.filter((c) => ids.includes(c.id))) b.insertAdjacentHTML('beforeend', `<tr><td>${esc(c.label)}</td><td><span class="pill ${c.state}">${c.state === 'ok' ? 'pass' : c.state}</span></td><td class="dim">${esc(c.evidence)}</td></tr>`); };
    sub('#m2checks', ['answers', 'glasses', 'fed', 'battery']); sub('#m1checks', ['answers', 'glasses', 'audio']);
    const d = $('#displays'); rows(d);
    for (const x of st.displays) d.insertAdjacentHTML('beforeend', `<tr><td>${esc(x.label)}</td><td>${esc(x.product) || '<span class="dim">the phone</span>'}</td><td>${x.width}×${x.height}</td><td>${esc(x.state)}</td><td>${esc(x.type)}</td><td><code>${esc(x.id)}</code></td></tr>`);
  }
  async function loadProjection() {
    const t = $('#m2state'); if (!t) return;
    const p = await fetch('./api/projection', { cache: 'no-store' }).then((r) => r.json());
    t.innerHTML = `<tr><td>Desktop mode now</td><td>${p.desktopNow ? '<span class="ok">on</span> (Honor\'s desktop owns the glasses; pocket-xr\'s Space cannot open until Mirroring)' : 'off: mirroring'}</td></tr>
      <tr><td>Mode last asked for</td><td>${esc(p.log.requested || 'nothing since the phone booted')}</td></tr>
      <tr><td>Mode the phone ended in</td><td>${esc(p.log.ended || 'unknown')}${p.log.refused ? ' <span class="bad">refused</span>' : ''}</td></tr>
      <tr><td>Glasses fed from</td><td>${p.mirror ? 'mirror of display ' + p.mirror.source + ' (' + esc(p.mirror.sourceName) + ')' : '<span class="bad">no mirror root</span>'}</td></tr>
      <tr><td>PC-mode properties</td><td class="dim">${p.props.map(esc).join('<br>')}</td></tr>`;
  }
  async function loadPocketxr() {
    const t = $('#m3state'); if (!t) return;
    const p = await fetch('./api/pocketxr', { cache: 'no-store' }).then((r) => r.json());
    if (!p.installed) { t.innerHTML = '<tr><td>pocket-xr</td><td class="bad">not installed</td></tr>'; return; }
    const y = (b) => b ? '<span class="ok">yes</span>' : '<span class="bad">no</span>';
    t.innerHTML = `<tr><td>Installed</td><td>pocket-xr ${esc(p.versionName)} (versionCode ${p.versionCode}, uid ${p.uid})</td></tr>
      <tr><td>Helper running</td><td>${y(p.helper.running)}${p.helper.pid ? ' · pid ' + p.helper.pid : ''} · binder handed ${y(p.helper.handed)} · panel host ${y(p.helper.panelHost)}</td></tr>
      <tr><td>Space open on the glasses</td><td>${y(p.spaceOpen)} · windows: ${esc(p.windows.join(', ') || 'none')}</td></tr>
      <tr><td>App windows (panels) in the Space</td><td>${p.panelNames && p.panelNames.length ? p.panelNames.length + ': ' + esc(p.panelNames.join(', ')) + ' <span class="dim">(one virtual display "Pocket XR: …" each)</span>' : p.panels ? p.panels : '<span class="dim">none</span>'}</td></tr>
      <tr><td>Glasses</td><td>${p.glasses ? esc(p.glasses.product + ' ' + p.glasses.width + '×' + p.glasses.height) : '<span class="bad">not seen</span>'}</td></tr>`;
  }
  async function loadLog() {
    const log = await fetch('./api/log', { cache: 'no-store' }).then((r) => r.json());
    const t = $('#log'); rows(t);
    for (const e of log.slice().reverse()) t.insertAdjacentHTML('beforeend', `<tr><td>${when(e.at)}</td><td><b>${esc(e.task)}</b></td><td>${esc(e.what)}</td><td class="${e.result === 'pass' ? 'ok' : e.result === 'fail' ? 'bad' : 'dim'}">${esc(e.result)}</td><td class="dim">${esc(e.note)}</td></tr>`);
    if (!log.length) t.insertAdjacentHTML('beforeend', '<tr><td colspan="5" class="dim">Nothing tried yet.</td></tr>');
  }
  async function shot(which, into) {
    const box = $(into) || $('#shots');
    box.insertAdjacentHTML('afterbegin', `<figure class="pending"><div class="card dim">${SPIN} capturing ${which === 'glasses' ? 'the glasses' : 'the phone'}…</div></figure>`);
    try {
      const r = await fetch('./api/screen?which=' + which + '&t=' + Date.now(), { cache: 'no-store' });
      if (!r.ok) throw new Error((await r.json()).error || r.status);
      const blank = r.headers.get('x-cockpit-blank') === '1';
      const url = URL.createObjectURL(await r.blob());
      box.querySelector('figure.pending').outerHTML = `<figure><img class="shot" src="${url}" alt="${which}"><figcaption>${which === 'glasses' ? 'what the glasses show' : "the phone's screen"} · ${when(new Date().toISOString())}${blank ? ' · <span class="bad">a flat colour: the display is protected right now</span>' : ''}</figcaption></figure>`;
      while (box.children.length > 2) box.lastChild.remove();
      return blank ? 'captured, but a flat colour (protected display)' : 'captured';
    } catch (e) { const p = box.querySelector('figure.pending'); if (p) p.remove(); throw e; }
  }
  async function act(btn) {
    const a = btn.dataset.act, done = feedback(btn);
    try {
      if (a === 'recheck') { await refresh(); done(true, 'checked'); }
      else if (a === 'shot-phone' || a === 'shot-glasses') { done(true, await shot(a === 'shot-phone' ? 'phone' : 'glasses', btn.dataset.into)); }
      else {
        const body = btn.dataset.body ? JSON.parse(btn.dataset.body) : btn.dataset.bodyFrom ? { app: ($(btn.dataset.bodyFrom) || {}).value || '' } : {};
        const r = await post('./api/' + a, body);
        const said = r.message ? 'pocket-xr said "' + r.message + '"' : r.out || r.wakefulness || r.error || r.note || (r.ok ? 'done' : 'failed');
        done(!!r.ok, said);
        refresh().catch(() => {}); loadLog(); loadPocketxr(); loadProjection();
      }
    } catch (e) { done(false, 'error: ' + e.message); }
  }

  // ---- the control bar: one definition, on every flow tab (data-controls="space" | "honor") ----
  const B = (act, body, text, title) => `<button data-act="${act}"${body ? ` data-body='${JSON.stringify(body)}'` : ''}${title ? ` title="${esc(title)}"` : ''}>${text}</button>`;
  function controlsHtml(kind, shot) {
    const out = [];
    const row = (group, acts, buttons) => out.push(`<tr><th>${group}</th><td>${buttons.join(' ') || '<span class="dim">no button yet</span>'}</td><td class="dim">${acts}</td></tr>`);
    row('The Space', 'pocket-xr\'s Space on the glasses (it says so when no Space is up)', [
      B('pocketxr/key', { label: 'Recentre' }, 'Recentre', 'recalibrate: the windows back in front of you'), B('pocketxr/key', { label: 'Back' }, 'Back'), B('pocketxr/key', { label: 'Home' }, 'Home')]);
    if (kind === 'space') {
      row('The window under the cursor', 'look at the window first: every key acts on the one under the cursor', [
        B('pocketxr/window', { act: 'closer' }, 'Closer', 'one step'), B('pocketxr/window', { act: 'further' }, 'Further', 'one step'),
        B('pocketxr/window', { act: 'closer', hold: true }, 'Much closer', 'the key held 0.9 s'), B('pocketxr/window', { act: 'further', hold: true }, 'Much further', 'the key held 0.9 s'),
        B('pocketxr/window', { act: 'bigger' }, 'Bigger', 'Resize + a drag right on the pad'), B('pocketxr/window', { act: 'smaller' }, 'Smaller', 'Resize + a drag left on the pad'),
        B('pocketxr/window', { act: 'left' }, '◀ Left', 'Move + a drag on the pad'), B('pocketxr/window', { act: 'right' }, 'Right ▶'), B('pocketxr/window', { act: 'up' }, '▲ Up'), B('pocketxr/window', { act: 'down' }, '▼ Down'),
        B('pocketxr/window', { act: 'curve' }, 'Curve', 'flat → half → full, round again'),
        B('pocketxr/window', { act: 'lock' }, 'Lock', 'pocket-xr\'s Lock screens: nothing moves until unlocked'), B('pocketxr/window', { act: 'unlock' }, 'Unlock', 'the keys above unlock by themselves too')]);
      row('New windows', 'the size and distance windows open at from now on (pocket-xr\'s Menu → Windows and glasses); open windows keep theirs', [
        B('pocketxr/newwindows', { what: 'size', delta: -10 }, 'Size −15 %'), B('pocketxr/newwindows', { what: 'size', delta: 10 }, 'Size +15 %'),
        B('pocketxr/newwindows', { what: 'distance', delta: -5 }, 'Distance −0.2 m'), B('pocketxr/newwindows', { what: 'distance', delta: 5 }, 'Distance +0.2 m')]);
      row('Inside the windows', 'every app window\'s display: Android lays the page out again', [
        B('pocketxr/desktop', { on: true, app: '' }, 'Desktop size on', '1920×1080 at 160 dpi: a desktop page in each window'), B('pocketxr/desktop', { on: false, app: '' }, 'Desktop size off'),
        B('pocketxr/textsize', { delta: -20 }, 'Text smaller', '20 dpi less: more page'), B('pocketxr/textsize', { delta: 20 }, 'Text bigger', '20 dpi more')]);
    } else {
      row('The glasses\' own', 'in Honor\'s modes recentre, brightness and Ultrawide are the glasses\' X button (double-click it for the menu) — until the cockpit speaks their control link (task T4)', []);
    }
    row('Look', 'a picture into the box below', [`<button data-act="shot-glasses" data-into="${shot}">Capture the glasses</button>`, `<button data-act="shot-phone" data-into="${shot}">Capture the phone</button>`]);
    return `<table class="ctl"><tr><th style="width:170px">Group</th><th>Buttons</th><th style="width:30%">Acts on</th></tr>${out.join('')}</table>`;
  }
  document.querySelectorAll('[data-controls]').forEach((el) => { el.innerHTML = controlsHtml(el.dataset.controls, el.dataset.shot || '#shots'); });

  // ---- the set-up sequences: one card per flow tab ----
  let setupTimer = null, setupEvery = 0;
  const STATE_WORD = { todo: 'to do', doing: 'running', done: 'done', fail: 'failed', warn: 'warning', waiting: 'your turn', skipped: 'skipped' };
  const ago = (iso) => iso ? Math.max(0, Math.round((Date.now() - new Date(iso)) / 1000)) + ' s' : '';
  // a human step's how-to as a picture of the buttons, a numbered list and a test: never a paragraph
  const guideHtml = (g) => (!g ? '' : `<div class="guide">
      <div class="gkeys"${g.keys.length ? '' : ' hidden'}>${g.keys.map((k) => `<div class="gkey"><i style="background:${k[0]}"></i><div><b>${esc(k[1])}</b> <span class="dim">= ${esc(k[2])}</span><div class="dim">${esc(k[3])}</div></div></div>`).join('')}</div>
      <ol class="gtodo">${g.todo.map((t) => `<li><b>${esc(t[0])}</b><div>${esc(t[1])}</div><div class="dim">${esc(t[2])}</div></li>`).join('')}</ol>
      <div class="gtest"><b>Test</b> ${esc(g.test)}</div></div>`);
  function renderSetup(snap) {
    for (const seq of snap.sequences) {
      const box = document.querySelector(`.setup[data-mode="${seq.id}"]`); if (!box) continue;
      const run = seq.run, done = run.steps.filter((s) => s.state === 'done' || s.state === 'warn').length;
      const doing = run.steps.find((s) => s.state === 'doing');
      const head = run.state === 'idle' ? 'Not started. One press: the cockpit does every step it can and stops only where it needs your hands.'
        : run.state === 'running' ? `${SPIN} Running — step ${run.steps.indexOf(doing) + 1 || '…'}${doing ? ', ' + ago(doing.at) + ' so far' : ''}` : run.state === 'waiting' ? 'Waiting for you — see the highlighted step.'
        : run.state === 'done' ? 'Set up. ' + seq.goal : run.state === 'failed' ? 'Stopped at a failing step; read its note, then Retry.' : 'Stopped (another sequence was started, or the cockpit restarted).';
      const pill = run.state === 'done' ? 'ok' : run.state === 'failed' ? 'fail' : run.state === 'waiting' ? 'warn' : run.state === 'running' ? 'warn' : 'wait';
      let rowsHtml = '';
      seq.steps.forEach((def, i) => {
        const st = run.steps[i], cls = st.state === 'done' ? 'ok' : st.state === 'fail' ? 'fail' : st.state === 'warn' ? 'warn' : st.state === 'waiting' ? 'warn' : st.state === 'doing' ? 'warn' : 'wait';
        const who = def.by === 'human' ? '<span class="who you">you</span>' : '<span class="who bot">cockpit</span>';
        let note = esc(st.note);
        if (def.by === 'human' && (st.state === 'waiting' || st.state === 'todo')) note = `<div class="instr">${esc(def.instruction)}</div>${guideHtml(def.guide)}` + (st.note ? `<div class="dim">${esc(st.note)}</div>` : '');
        if (st.state === 'doing') note = `<span class="dim">${SPIN} working for ${ago(st.at)}…</span>`;
        if (def.warn) note = `<div class="stepwarn${st.state === 'done' ? ' past' : ''}">⚠ ${esc(def.warn)}</div>` + note;
        if (st.shots && st.shots.length) note += `<div class="stepshots">${st.shots.map((f) => `<a href="./api/setup/shot?f=${encodeURIComponent(f)}&t=${encodeURIComponent(st.at || '')}" target="_blank" title="${esc(f.includes('glasses') ? 'what the glasses showed after this step' : 'the page as Chrome drew it')}"><img loading="lazy" src="./api/setup/shot?f=${encodeURIComponent(f)}&t=${encodeURIComponent(st.at || '')}"><span>${f.includes('glasses') ? 'glasses' : f.includes('screen1') ? 'screen 1' : 'screen 2'}</span></a>`).join('')}</div>`;
        if (st.state === 'waiting') note += `<div class="row" style="margin:6px 0 0"><button data-act="setup-done" data-mode="${seq.id}">Done, continue</button>${def.check ? '<span class="dim">checked every few seconds by itself too</span>' : ''}</div>`;
        rowsHtml += `<tr class="${st.state === 'waiting' ? 'hot' : st.state === 'doing' ? 'live' : ''}"><td>${i + 1}</td><td>${who}</td><td>${esc(def.label)}</td><td><span class="pill ${cls}">${st.state === 'doing' ? SPIN + ' ' : ''}${STATE_WORD[st.state] || st.state}</span></td><td>${note}</td></tr>`;
      });
      const proof = (run.state === 'done' || run.state === 'waiting') && run.steps.some((s, i) => seq.steps[i].run === 'capture' && s.state === 'done') ? `<img class="shot" style="max-width:720px;margin-top:8px" src="./api/setup/proof?mode=${seq.id}&t=${run.finishedAt || run.startedAt}" alt="what the glasses show">` : '';
      const startLabel = run.state === 'idle' ? 'Set it up' : run.state === 'running' ? SPIN + ' Running…' : 'Start over';
      const pose = seq.steps.some((x) => x.warn) ? `<div class="card posecard"><b>⚠ How the glasses must be while it runs</b><div class="poses"><div class="pose ok"><span>🙂👓</span><b>On your head</b>upright, fairly still</div><div class="pose ok"><span>👓</span><b>On the table, as on a face</b>arms open, right way up, lenses forward, not touched</div><div class="pose bad"><span>🙃</span><b>Not like this</b>lens-down, upside down, on their side, folded, or carried around</div></div><div class="dim">Facing the same way is not enough: what matters is which way is UP for the sensor, and that it is still. The steps where it matters carry a ⚠ below.</div></div>` : '';
      const before = seq.before ? `<div class="card before"><b>${esc(seq.before.title)}</b><div class="dim">${esc(seq.before.text)}</div>${guideHtml(seq.before.guide)}</div>` : '';
      box.innerHTML = `${before}${pose}<div class="card ${run.state === 'running' ? 'running' : ''}">
        <div class="row" style="margin:0 0 8px"><span class="pill ${pill}">${done} / ${seq.steps.length}</span><b>${head}</b></div>
        <div class="row" style="margin:0 0 8px">
          <button class="primary" data-act="setup-start" data-mode="${seq.id}" ${run.state === 'running' ? 'disabled' : ''}>${startLabel}</button>
          ${run.state === 'failed' || run.state === 'stopped' ? `<button data-act="setup-retry" data-mode="${seq.id}">Retry from the failed step</button>` : ''}
          ${run.state !== 'idle' && run.state !== 'running' ? `<button data-act="setup-reset" data-mode="${seq.id}">Reset</button>` : ''}
          <span class="dim">${run.startedAt ? 'started ' + when(run.startedAt) : ''}${run.finishedAt ? ' · finished ' + when(run.finishedAt) : ''}</span>
        </div>
        <table class="steps"><tr><th style="width:30px">#</th><th style="width:70px">Who</th><th style="width:34%">Step</th><th style="width:100px">State</th><th>Note / what to do</th></tr>${rowsHtml}</table>${proof}</div>`;
    }
    const running = snap.sequences.some((s) => s.run.state === 'running'), waiting = snap.sequences.some((s) => s.run.state === 'waiting');
    const every = running ? 1500 : waiting ? 3000 : 0;
    if (every !== setupEvery) { if (setupTimer) clearInterval(setupTimer); setupTimer = every ? setInterval(loadSetup, every) : null; setupEvery = every; }
  }
  async function loadSetup() { try { renderSetup(await fetch('./api/setup', { cache: 'no-store' }).then((r) => r.json())); } catch (e) { /* server away */ } }
  async function setupAct(btn) {
    const a = btn.dataset.act, mode = btn.dataset.mode, box = document.querySelector(`.setup[data-mode="${mode}"]`);
    btn.disabled = true; btn.innerHTML = SPIN + ' ' + (a === 'setup-done' ? 'Checking…' : a === 'setup-reset' ? 'Resetting…' : 'Starting…');
    try {
      let snap;
      if (a === 'setup-start') snap = await post('./api/setup/start', { mode });
      else if (a === 'setup-retry') snap = await post('./api/setup/start', { mode, resume: true });
      else if (a === 'setup-done') snap = await post('./api/setup/done', { mode });
      else if (a === 'setup-reset') snap = await post('./api/setup/reset', { mode });
      if (snap && snap.sequences) renderSetup(snap);
      if (snap && snap.error) alert(snap.error);
      if (snap && snap.notYet) { const cell = box && box.querySelector('tr.hot td:last-child'); if (cell) cell.insertAdjacentHTML('beforeend', `<div class="bad">Not yet: ${esc(snap.notYet)}</div>`); }
      refresh().catch(() => {}); loadLog(); loadPocketxr(); loadProjection();
    } catch (e) { alert('error: ' + e.message); loadSetup(); }
  }
  // ---- the Harness desk: preflights, the chain, the two screens ----
  async function loadDesk() {
    const sum = $('#deskSum'); if (!sum) return;
    sum.innerHTML = SPIN + ' Asking the phone to reach the harness…';
    let d; try { d = await fetch('./api/desk', { cache: 'no-store' }).then((r) => r.json()); } catch (e) { sum.textContent = 'the cockpit server did not answer: ' + e.message; return; }
    const st = Object.fromEntries(d.checks.map((c) => [c.id, c]));
    sum.innerHTML = `<span class="pill ${d.summary.ready ? (d.summary.warns ? 'warn' : 'ok') : 'fail'}">${d.summary.ready ? 'ready' : 'not yet'}</span> ${esc(d.summary.text)}`;
    $('#deskAt').textContent = 'checked ' + when(d.at);
    const t = $('#deskChecks'); t.querySelectorAll('tr').forEach((r, i) => { if (i > 0) r.remove(); }); let g = '';
    for (const c of d.checks) { t.insertAdjacentHTML('beforeend', `<tr><td class="dim">${c.group === g ? '' : esc(c.group)}</td><td>${esc(c.label)}</td><td><span class="pill ${c.state === 'skip' ? 'wait' : c.state}">${c.state === 'ok' ? 'pass' : c.state === 'skip' ? 'not needed' : c.state}</span></td><td class="dim">${esc(c.evidence)}</td><td>${c.fixId ? `<button class="fixbtn" data-fix="${esc(c.fixId)}">Fix</button> ` : ''}${esc(c.fix)}</td></tr>`); g = c.group; }
    t.querySelectorAll('button[data-fix]').forEach((b) => b.onclick = async () => { b.disabled = true; b.textContent = 'Fixing…'; const r = await post('./api/desk/fix', { id: b.dataset.fix }); b.parentElement.innerHTML = `<b class="${r.ok ? 'okc' : 'failc'}">${esc(r.note || r.error || '')}</b>`; setTimeout(loadDesk, 6000); });
    // the chain: glasses - phone - link - harness, coloured by the checks
    const hop = (ico, name, sub, c) => `<div class="hop ${c}"><div class="ico">${ico}</div><b>${name}</b><span>${esc(sub)}</span></div>`;
    const link = (label, c) => `<div class="lnk ${c}"><i></i><span>${esc(label)}</span></div>`;
    const col = (...ids) => (ids.some((i) => st[i]?.state === 'fail') ? 'fail' : ids.some((i) => st[i]?.state === 'warn') ? 'warn' : 'ok');
    $('#deskChain').innerHTML = hop('👓', 'Glasses', st.glasses.state === 'ok' ? st.glasses.evidence : 'not plugged in', col('glasses')) + link('USB-C', col('glasses'))
      + hop('📱', 'Phone', `${st.battery.evidence} · Chrome ${st.chrome.state === 'ok' ? 'ok' : 'missing'}`, col('phone', 'battery', 'chrome', 'pocketxr'))
      + link(d.route.kind === 'lan' ? 'home network' : d.route.kind === 'tailscale' ? 'Tailscale' : 'no way yet', col('route'))
      + hop('🚪', 'Guest list', st.gate.state === 'ok' ? 'lets the phone in' : st.gate.state === 'skip' ? 'not reached' : 'refuses ' + (d.route.phoneIp || 'the phone'), st.gate.state === 'skip' ? 'warn' : col('gate')) + link('', col('gate', 'harness'))
      + hop('🖥', 'Harness', d.route.base || 'this PC, port 5099', col('harness'));
    const SZ = [['asis', 'As I set it', 'the cockpit does not touch size or distance; whatever you set in pocket-xr stays', 0], ['both', 'Both in view', 'you see both screens at once; small text', 0.44], ['big', 'Bigger', 'about two thirds of your view each; a small head turn', 0.66], ['full', 'One fills the view', 'like two monitors: one screen in front, turn your head for the other', 0.88], ['huge', 'Larger than the view', 'the largest window, brought closer: you look around inside one screen', 1.1]];
    $('#deskSizes').innerHTML = SZ.map((z) => `<button class="sizecard${d.sizes[z[0]] === d.settings.size ? ' on' : ''}" data-desk="size" data-size="${z[0]}"><div class="fov"><i style="width:${z[3] * 100}%"></i><i style="width:${z[3] * 100}%;left:${z[3] * 100 + 6}%"></i></div><b>${z[1]}${d.sizes[z[0]] ? ' · ' + d.sizes[z[0]] + ' %' : ''}</b><span>${z[2]}</span></button>`).join('') + '<p class="dim" style="flex-basis:100%;margin:4px 0 0">The frame is what you see at one moment. The size applies when the windows are rebuilt: choose, then <b>Start over</b>. The pixels stay 1920×1080 per screen; bigger means larger text, not more of it.</p>';
    const u = d.urls, box = $('#deskScreens');
    box.innerHTML = [1, 2].map((n) => { const p = (d.pages || []).find((x) => x.screen === n); const ok = p && !p.login && p.rendered && p.health === 200;
      return `<div class="card"><b>Screen ${n} · ${u ? esc(u[n].name) : '—'}</b> <span class="pill ${ok ? 'ok' : p ? 'warn' : 'wait'}">${ok ? 'working' : p ? (p.login ? 'asks for the password' : !p.rendered ? 'blank' : 'cannot call the harness') : 'not open'}</span><div class="dim" style="word-break:break-all">${u ? esc(u[n].url) : esc(d.route.why)}</div>${p ? `<div class="dim">"${esc(p.title)}" · ${p.width}×${p.height}</div>` : ''}</div>`; }).join('');
  }
  document.addEventListener('click', async (ev) => {
    const b = ev.target.closest('button[data-desk]'); if (!b || b.disabled) return;
    if (b.dataset.desk === 'refresh') return loadDesk();
    if (b.dataset.desk === 'size') { const r = await post('./api/desk/size', { size: b.dataset.size }); await loadDesk(); const fb = document.createElement('span'); fb.className = 'fb ok'; fb.textContent = '✓ ' + (r.note || r.error); $('#deskSizes').appendChild(fb); return; }
    const done = feedback(b);
    try {
      if (b.dataset.desk === 'swap') { const r1 = await post('./api/desk/open', { screen: 1, swap: true }); const r2 = await post('./api/desk/open', { screen: 2, swap: true }); done(r1.ok && r2.ok, r1.ok && r2.ok ? 'swapped' : (r1.error || r2.error)); }
      else { const r = await post('./api/desk/open', { screen: Number(b.dataset.screen) }); done(r.ok, r.note || r.error); }
    } catch (e) { done(false, e.message); }
    loadDesk(); loadLog();
  });
  // the glasses' mode, watched while the page is open: they can flip to 3D / UltraWide when taken off and put back on
  async function watchGlasses() {
    const box = $('#deskAlarm'); if (!box || document.hidden) return;
    try {
      const st = await fetch('./api/state', { cache: 'no-store' }).then((r) => r.json());
      const g = st.glasses;
      box.innerHTML = g && g.width > 1920 ? `<div class="alarm"><b>⚠ The glasses are in 3D or UltraWide right now (${g.width}×${g.height}).</b> That is why the view doubles or runs away when you turn your head. On the glasses: <b>red button twice</b> → Spatial Screen → <b>UltraWide Mode off</b>, and <b>3D Mode off</b>. This goes away by itself when they report 1920×1080.</div>` : '';
    } catch { /* server away */ }
  }
  setInterval(watchGlasses, 15000); watchGlasses();
  window.addEventListener('hashchange', () => { if (location.hash === '#desk') loadDesk(); });
  loadDesk();

  document.addEventListener('click', (ev) => { const b = ev.target.closest('button[data-act]'); if (!b || b.disabled) return; if (b.dataset.act.startsWith('setup-')) setupAct(b); else act(b); });
  refresh().catch((e) => { $('#sumText').textContent = 'the cockpit server did not answer: ' + e.message; });
  loadLog(); loadProjection(); loadPocketxr(); loadSetup();
  const pxrApp = $('#pxrApp'); if (pxrApp) pxrApp.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') { const b = document.querySelector('button[data-act="pocketxr/panel"][data-body-from]'); if (b) act(b); } });
})();
