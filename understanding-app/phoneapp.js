// The phone app ("Glasses Desk"): why a normal app cannot do the set-up, how ours gets the same powers the PC has,
// what is built and what has run. State 27 Dec 2026: built and installed; not yet opened on the phone (it was locked).
(function () {
  const host = document.querySelector('#t-app'); if (!host) return;
  const P = (c, t) => `<span class="pill ${c}">${t}</span>`;
  const table = (head, rows) => `<div class="scroll"><table class="t"><tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</table></div>`;
  const panel = (title, body, note, cls = '') => `<section class="panel ${cls}"><h2>${title}</h2>${note ? `<p class="note">${note}</p>` : ''}${body}</section>`;
  const hop = (ico, name, sub, k) => `<div class="hop" style="--k:${k}"><div class="ico">${ico}</div><b>${name}</b><span>${sub}</span></div>`;

  const FEAT = [
    ['Is it ready', 'Five checks, refreshed every 15 s: the app\'s link to the phone, battery, glasses plugged in and in 2D, harness reachable, pocket-xr\'s Space', 'b', 'built'],
    ['Red warning', 'A red box when the glasses report 3D or UltraWide, with which buttons to press on the glasses', 'b', 'built'],
    ['Set up the two screens', 'The PC\'s Harness desk run on the phone: pocket-xr\'s two settings off, clean start, helper, Space, side by side, desktop size, the two harness pages', 'b', 'built'],
    ['Recentre', 'One big button, for when the glasses are on your head', 'b', 'built'],
    ['Fix pocket-xr settings', 'Its own 3D off and "Recenter follows head tilt" off, on demand', 'b', 'built'],
    ['Text size in the windows', 'A − / A + for both Chrome windows: smaller text shows more page', 'b', 'built'],
    ['Dictate instead of typing', 'Speak; the words go into the text box that has the cursor in the glasses. With or without Enter', 'b', 'built'],
    ['Harness address', 'A field, so the same app works at home and over Tailscale', 'b', 'built'],
  ];
  const WAYS = [
    ['A real app with the debugging link to itself', 'Our app connects to the phone\'s own debugging service, exactly like the PC does, and runs the same commands', 'Everything the PC does', 'This is what is built', 'g'],
    ['The PC program inside a terminal app (Termux)', 'The existing program runs unchanged in a terminal on the phone', 'Everything', 'Not needed now; the fallback if the app\'s link gives trouble', 'd'],
    ['A real app using accessibility', 'Reads and taps other apps through Android\'s accessibility service', 'Checks and pocket-xr\'s settings; not the clean start, the helper or window sizes', 'Rejected: cannot do the whole job', 'd'],
  ];

  host.innerHTML =
    `<section class="panel hero"><div class="pn">The phone app · 27 December 2026</div><h2>"Glasses Desk": one app on the phone that checks, sets up, recentres, zooms and takes dictation, with no PC.</h2><p>Built and installed on the phone. It has not been opened yet: the phone was locked when I tried, and I do not type PINs. Nothing below has been seen working on the phone.</p></section>` +
    panel('Why this needed more than an ordinary app', `<div class="cols">
        <div><h3>Today: the PC drives the phone</h3><div class="chain" style="grid-template-columns:repeat(2,1fr)">${hop('🖥', 'PC', 'the Glasses app, port 5332', '#3fb97a')}${hop('📱', 'Phone', 'debugging link over Wi-Fi', '#3fb97a')}</div><p class="note" style="margin-top:12px">The debugging link lets the PC tap inside other apps, restart pocket-xr\'s helper and resize its windows. A normal app is not allowed any of that.</p></div>
        <div><h3>Now: the phone drives itself</h3><div class="chain" style="grid-template-columns:repeat(2,1fr)">${hop('📱', 'Glasses Desk', 'our app', '#4da3ff')}${hop('🔧', 'The phone\'s own debugging service', 'same link, from inside', '#e0a23a')}</div><p class="note" style="margin-top:12px">The app speaks the debugging protocol to the phone it runs on. The phone asks once whether to trust it. After that it has the PC\'s powers.</p></div></div>`) +
    panel('What is in the app', table(['Feature', 'What it does', 'State'], FEAT.map((f) => [`<b>${f[0]}</b>`, f[1], P(f[2], f[3])])), 'All written, compiled and installed. "Built" here means exactly that; none has run on the phone yet.') +
    panel('The screen', `<div class="mock"><div class="mk-h">Glasses Desk<span>The harness on two screens in the glasses</span></div>
        <div class="mk-alarm">⚠ The glasses are in 3D or UltraWide.<br>Red button twice → Spatial Screen → UltraWide Mode off.</div>
        <div class="mk-c"><i>IS IT READY</i><p class="g">✓ This app can reach the phone's controls</p><p class="a">! Battery 34 %</p><p class="g">✓ Glasses 1920×1080 (2D)</p><p class="g">✓ Harness reachable</p><p class="a">! pocket-xr Space closed</p></div>
        <div class="mk-c"><i>SET UP</i><div class="mk-b gr">▶ Set up the two screens</div><div class="mk-r"><div class="mk-b bl">◎ Recentre</div><div class="mk-b">Fix pocket-xr settings</div></div></div>
        <div class="mk-c"><i>TEXT SIZE IN THE WINDOWS</i><div class="mk-r"><div class="mk-b">A − smaller</div><div class="mk-b">A + bigger</div></div></div>
        <div class="mk-c"><i>DICTATE INSTEAD OF TYPING</i><div class="mk-r"><div class="mk-b vi">🎤 Speak</div><div class="mk-b vi">🎤 Speak + Enter</div></div></div></div>`,
      'A drawing of the app\'s one screen, in the order it is laid out. The red box only shows when the glasses are in the wrong mode.') +
    panel('How dictation and zoom reach the glasses', table(['You do', 'The app does', 'Limit'], [
      ['Press Speak and talk', 'Android\'s own speech recognition turns it into text. Plain text is typed into the window that has the cursor; text with accents goes through the clipboard and a paste', 'A text box in the glasses must have the cursor first. The recognition is Google\'s and needs the network'],
      ['Press A − or A +', 'Changes the density of both pocket-xr windows by a step: the page is laid out for a bigger or smaller screen', 'Both windows together. It is the same mechanism as the PC\'s "Text smaller / bigger"'],
    ])) +
    panel('The ways considered', table(['Way', 'How', 'Covers', 'Verdict'], WAYS.map((w) => [`<b>${w[0]}</b>`, w[1], w[2], P(w[4], w[3])]))) +
    panel('What has to happen before it can be called working', `<div class="steps">${[
      ['Unlock the phone and open Glasses Desk', 'It is installed. The first check will try the link.', 'you'],
      ['Allow it when the phone asks "Allow USB debugging?"', 'Tick "Always allow". This gives the app the same powers this PC has over the phone. It can be withdrawn in Developer options → Revoke USB debugging authorisations.', 'you, once'],
      ['First real run', 'Checks, then Set up with the glasses plugged in. I expect faults: the set-up was ported in one go and has never run.', 'me, with you wearing them'],
      ['After a phone restart', 'The debugging port closes at every restart. Today it is reopened from the PC with a cable. Making the phone reopen it by itself is not built.', 'open'],
    ].map((s, i) => `<div class="step"><div class="n">${i + 1}</div><div><b>${s[0]}</b><p>${s[1]}</p></div><div class="who">${P(s[2].startsWith('me') ? 'b' : s[2] === 'open' ? 'r' : 'y', s[2])}</div></div>`).join('')}</div>`) +
    panel('Where it lives', table(['Thing', 'Where'], [
      ['Source', '<code>glasses-app/</code> in this repo: three Java files and a manifest'],
      ['Build', '<code>bash glasses-app/build.sh</code> — no Gradle; about ten seconds; a 29 KB app'],
      ['On the phone', 'Installed as "Glasses Desk"'],
    ]));
})();
