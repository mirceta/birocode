// The PC's desktop in a page: frames in, mouse and keys out. Relative URLs only (it is served under the harness's proxy path).
(() => {
  const pic = document.getElementById('pic'), stat = document.getElementById('stat'), note = document.getElementById('note'), mons = document.getElementById('mons');
  let leave = null, view = -1, mon = Number(localStorage.getItem('mirror.mon') || 0), tag = '', busy = false, fails = 0, last = 0, frames = 0;
  const say = (s) => { note.textContent = s || ''; note.style.display = s ? 'block' : 'none'; };

  fetch('./info').then((r) => r.json()).then((i) => {
    if (mon >= i.monitors.length) mon = 0;
    mons.innerHTML = '';
    i.monitors.forEach((m) => {
      const b = document.createElement('button'); b.textContent = `screen ${m.i + 1}${m.primary ? ' ★' : ''}`; b.className = m.i === mon ? 'on' : '';
      b.onclick = () => { mon = m.i; tag = ''; localStorage.setItem('mirror.mon', mon); [...mons.children].forEach((x, k) => x.className = k === mon ? 'on' : ''); };
      mons.appendChild(b);
    });
  }).catch(() => {});

  // one frame at a time: the next is asked for when the last has arrived, so a slow line simply gives fewer frames
  async function pump() {
    if (busy) return; busy = true;
    try {
      const w = Math.min(1920, Math.round(window.innerWidth * (window.devicePixelRatio || 1)));
      const r = await fetch(`./frame?m=${mon}&w=${w}&q=45&since=${tag}`, { cache: 'no-store' });
      const lv = r.headers.get('X-Leave');
      if (lv !== null) { if (leave === null) leave = lv; else if (lv !== leave) { const at = location.pathname.indexOf('/api/localview/'); location.href = (at > 0 ? location.pathname.slice(0, at) : '') + '/studio?screen=glasses'; return; } }
      const vw = Number(r.headers.get('X-View') ?? -1);
      if (vw >= 0 && vw !== view) { view = vw; if (vw !== mon) { mon = vw; tag = ''; [...mons.children].forEach((x, k) => x.className = k === mon ? 'on' : ''); busy = false; setTimeout(pump, 0); return; } }
      if (r.status === 200) {
        tag = r.headers.get('X-Frame') || '';
        const url = URL.createObjectURL(await r.blob()), old = pic.src;
        pic.src = url; if (old.startsWith('blob:')) URL.revokeObjectURL(old);
        frames++;
      } else if (r.status === 401 || r.status === 403) { say('Not signed in to the harness: press Reset screen in the app.'); }
      else if (r.status !== 204) throw new Error('HTTP ' + r.status);
      fails = 0; if (r.status === 200 || r.status === 204) say('');
    } catch (e) { if (++fails > 3) say('No picture from the PC: ' + (e.message || e)); }
    busy = false;
    setTimeout(pump, fails ? 1500 : 60);
  }
  setInterval(() => { const now = Date.now(); if (last) stat.textContent = ` ${(frames * 1000 / (now - last)).toFixed(1)} fps`; last = now; frames = 0; }, 2000);
  pump();

  // ---- input: positions as a share of the picture, so the PC's own resolution does not matter ----
  let queue = Promise.resolve(), pendingMove = null, moveTimer = 0;
  const post = (o) => { queue = queue.then(() => fetch('./input', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Object.assign({ mon }, o)) }).catch(() => {})); };
  // the picture is fitted inside its box (bars left and right, or above and below): positions count from the picture itself
  const box = () => { const b = pic.getBoundingClientRect(), a = (pic.naturalWidth || 16) / (pic.naturalHeight || 9); let w = b.width, h = b.width / a; if (h > b.height) { h = b.height; w = h * a; } return { left: b.left + (b.width - w) / 2, top: b.top + (b.height - h) / 2, width: w, height: h }; };
  const at = (e) => { const r = box(); return { x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) }; };
  const flushMove = () => { moveTimer = 0; if (pendingMove) { post(Object.assign({ t: 'm' }, pendingMove)); pendingMove = null; } };
  pic.addEventListener('pointermove', (e) => { pendingMove = at(e); if (!moveTimer) moveTimer = setTimeout(flushMove, 40); });
  pic.addEventListener('pointerdown', (e) => { e.preventDefault(); pendingMove = null; post(Object.assign({ t: 'd', b: e.button === 2 ? 2 : e.button === 1 ? 1 : 0 }, at(e))); tag = ''; });
  pic.addEventListener('pointerup', (e) => { e.preventDefault(); post(Object.assign({ t: 'u', b: e.button === 2 ? 2 : e.button === 1 ? 1 : 0 }, at(e))); tag = ''; });
  pic.addEventListener('contextmenu', (e) => e.preventDefault());
  window.addEventListener('wheel', (e) => { e.preventDefault(); post(Object.assign({ t: 'w', d: e.deltaY < 0 ? 1 : -1 }, at(e))); }, { passive: false });
  // keys: the browser's keyCode is the Windows virtual key for letters, digits and the usual control keys
  const key = (down) => (e) => {
    if (e.key === 'Unidentified' || e.keyCode === 229) return;                       // a phone keyboard composing: the text arrives by the input event below
    e.preventDefault(); post({ t: 'k', vk: e.keyCode, down });
  };
  window.addEventListener('keydown', key(true)); window.addEventListener('keyup', key(false));
  window.addEventListener('paste', (e) => { const s = (e.clipboardData || window.clipboardData)?.getData('text'); if (s) { e.preventDefault(); post({ t: 'text', s }); } });
})();
