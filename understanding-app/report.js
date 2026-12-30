// The report of the 30 December run: data first, then a little rendering. Relative URLs only.
(() => {
  const $ = (id) => document.getElementById(id);
  const I = (f) => `./report-img/${f}`;
  const POINTS = [
    { t: 'Claude tab shows this agent live', s: 'ok', text: 'Opened in the middle of a turn: the step I was on, "20 steps so far · heard from 3 s ago", and my text as it was written. Between two turns it said "idle · Not working right now". Cause of the old slowness: the tab re-read this whole conversation (490 MB on disk) every 3 seconds. It now follows the live stream and loads the earlier messages only on request.', imgs: ['claude-running.jpg', 'claude-idle.jpg'] },
    { t: 'Doctor tab with five sub-tabs', s: 'ok', text: 'Harness, Display, Screens, Away and the new Surfing. I opened all five on the phone; the first four show the rows and buttons their old tabs had.', imgs: ['doctor-surf.jpg'] },
    { t: 'Old top-level tabs gone', s: 'ok', text: 'The top row reads TV · State · PC · Claude · Doctor.', imgs: ['tv-tab.jpg'] },
    { t: 'Mouse tab gone; Hold, Right click, Touch on the TV tab', s: 'ok', text: 'Right click: the pointer moved and Chrome\'s menu opened under it in the glasses. Hold: after pressing Hold and dragging on the pad, eight lines of text were selected. The Touch switch is there and toggles; its effect was not tested.', imgs: ['rightclick.jpg', 'hold.jpg'] },
    { t: 'Remote tab gone; sign-in under Doctor → Harness', s: 'part', text: 'The Remote tab is gone. The sign-in page now opens from Doctor → Harness → Fix when the app is not signed in, and returns to the Doctor by itself. That path was never run: it needs the app signed out, and I cannot type the password to get back in.', imgs: [] },
    { t: 'Surfing shows the Babysitter rows', s: 'ok', text: 'Pictures of the glasses in all three modes: Working tasks (24 rows, Claude Web highlighted), Recurring tasks (10 rows, busi-quest highlighted), All agents (the big name).', imgs: ['rows-working.jpg', 'rows-recurring.jpg', 'rows-all.jpg'] },
    { t: 'State tab shows the list\'s health', s: 'ok', text: 'Read with a choice open: "list page loaded 5 min ago · 10 rows, last read 11 s ago · on the glasses right now: the list, picked row: prg @ razvoj2016 · last shown while surfing: rows". With the glasses off it said "no list page: the glasses\' screen is off or unplugged".', imgs: ['state-tab.jpg'] },
    { t: 'Doctor → Surfing checks the chain', s: 'ok', text: 'It read the situation correctly both broken ("3 things in the way": glasses off, no page listening, list not ready) and fine ("Surfing has everything it needs"). Three Fixes were pressed for real: complete reset, bring the harness back from the PC desktop, touch service. The test switch came back confirmed at 11:39.', imgs: ['doctor-surf.jpg', 'pc-back.jpg'] },
    { t: 'Nothing broken by the removals', s: 'ok', text: 'A fresh start opens on TV and the bottom swipe bar is gone. At 11:53 the glasses\' screen dropped and came back by itself with the app running: the app reloaded the list, and the rows drew correctly.', imgs: ['replug.jpg', 'tv-tab.jpg'] },
  ];
  const LABEL = { ok: ['verified', 'g'], part: ['built, part untested', 'a'] };
  let sel = 5;
  function draw() {
    $('pts').innerHTML = '';
    POINTS.forEach((p, i) => { const b = document.createElement('button'); b.className = 'pt' + (i === sel ? ' on' : ''); b.innerHTML = `<div class="n">Point ${i + 1}</div><div class="t">${p.t}</div><span class="pill ${LABEL[p.s][1]}">${LABEL[p.s][0]}</span>`; b.onclick = () => { sel = i; draw(); }; $('pts').appendChild(b); });
    const p = POINTS[sel];
    $('ev').innerHTML = `<b>Point ${sel + 1} · ${p.t}</b><p style="margin:6px 0">${p.text}</p><div class="two">${p.imgs.map((f) => `<img src="${I(f)}" alt="">`).join('')}</div>`;
    $('ev').querySelectorAll('img').forEach((im) => im.onclick = () => { $('zoom').querySelector('img').src = im.src; $('zoom').style.display = 'flex'; });
  }
  $('zoom').onclick = () => { $('zoom').style.display = 'none'; };

  const FAULTS = [
    ['After the glasses\' screen came back, nothing was drawn', 'The app put its banners up through its touch service. Android refuses that on a screen that appeared after the service started. The app believed the list was showing; the glasses showed nothing.', 'Both banners use the ordinary "draw over other apps" route, which works on a returned screen.'],
    ['The list arrives in two steps', 'The list page reports 7 rows first and 24 about twenty seconds later. The app took the short list and closed an open choice, because the picked agent was not among the 7.', 'A list is taken only when two readings agree, and never while you are choosing. Rows that arrive mid-choice take over from the big letters.'],
    ['The list was only loaded at the first swipe', 'So the first swipe after putting the glasses on got the big letters: the page was still loading.', 'The list is loaded the moment the glasses\' screen appears.'],
    ['Complete reset gave a wrong verdict', 'It waited for the fresh page on the same work queue the "open Chrome" job needed, so Chrome could only start after the reset had given up.', 'The State tab and the doctor have their own queue. The reset now takes 15 seconds and reports "Exactly one page is listening".'],
    ['The Claude tab showed answers only when complete', 'It re-read the entire conversation every 3 seconds: 490 MB on disk, far too slow over mobile data.', 'It follows the turn\'s live stream; the earlier conversation is behind a button.'],
    ['The touch service stays off after an app update', 'Android keeps it in its list but no longer runs it.', 'The doctor shows it and its Fix restarts it, leaving other apps\' services (the dictation keyboard) untouched.'],
  ];
  $('faults').innerHTML = FAULTS.map((f) => `<div class="card fault"><h3>${f[0]}</h3><div class="b"><span class="note">What happened</span><br>${f[1]}</div><div class="f"><span class="note">Now</span><br>${f[2]}</div></div>`).join('');

  const TL = [
    ['10:55', '', 'You confirm the plan; the goal loop is armed'],
    ['11:03', 'ok', 'Claude tab shows the running turn live on the phone'],
    ['11:09', '', 'The app\'s diary catches the list arriving as 7 rows, then 24, and a choice closing by itself'],
    ['11:13', 'ok', 'Five tabs and the Doctor\'s sub-tabs are on the phone'],
    ['11:16', 'bad', 'The phone reports "Easy Projection: Connection error": no picture to the glasses. The loop stops and asks for you'],
    ['11:29', '', 'You restore the connection and re-arm the loop'],
    ['11:31', 'bad', 'First picture: the app says the list is showing, the glasses show nothing'],
    ['11:34', 'ok', 'After an app restart the rows draw: Working and Recurring both pictured'],
    ['11:36', 'bad', 'Complete reset reports failure although the page came up a moment later'],
    ['11:39', 'ok', 'Doctor → Surfing: all green, test switch confirmed'],
    ['11:41', 'bad', 'The glasses\' screen switches off; a USB port reset from the phone wakes it'],
    ['11:44', '', 'Cause of the invisible list found (touch-service overlay) and fixed'],
    ['11:51', '', 'Cause of the reset\'s wrong verdict found (shared work queue) and fixed'],
    ['11:53', 'ok', 'The screen drops and returns by itself: the list is reloaded and draws'],
    ['11:55', 'ok', 'Complete reset: 15 seconds, "Exactly one page is listening, at home"'],
    ['11:57', 'ok', 'Right click and Hold work in the glasses'],
    ['12:01', 'ok', 'PC desktop shown; the doctor\'s Fix brings the harness back'],
    ['12:05', '', 'Glasses left on Claude Web at home; the loop stops, one point needing you'],
  ];
  $('tl').innerHTML = TL.map((e) => `<div class="${e[1]}"><time>${e[0]}</time>${e[2]}</div>`).join('');
  draw();
})();
