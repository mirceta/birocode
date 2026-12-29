// The office desk in the glasses: how the phone, the XREAL glasses and the harness could give the
// Operator two of his big screens away from the office. A plan, drawn 26 Dec 2026. What is marked
// "proven" comes from the machine-cockpit agent's glasses cockpit (its state.json and log of 26 Dec);
// what is marked "to test" or "missing" I have not verified. Nothing here is built by me yet.
(function () {
  const $ = (s) => document.querySelector(s);
  const P = (c, t) => `<span class="pill ${c}">${t}</span>`;
  const stars = (n) => `<span class="stars" title="${n} of 5">${'★'.repeat(n)}<i>${'★'.repeat(5 - n)}</i></span>`;
  const table = (head, rows) => `<div class="scroll"><table class="t"><tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</table></div>`;
  const panel = (title, body, note, cls = '') => `<section class="panel ${cls}"><h2>${title}</h2>${note ? `<p class="note">${note}</p>` : ''}${body}</section>`;
  const ST = { proven: ['g', 'proven'], built: ['b', 'built, not checked by eye'], test: ['y', 'to test'], missing: ['r', 'missing'], yours: ['d', 'needs your hands'] };

  // ---------- 1 · the idea
  const screenHarness = `<div class="scr"><div class="scr-bar">🤖 Harness · agent tabs <span>screen 1</span></div><div class="scr-body chat"><div class="bub me">add the export button to the invoice page</div><div class="bub">Done: the button is on the invoice page, next to Print. Tests pass.</div><div class="bub me">ok deploy it</div><div class="bub">Deploying… health check 200.</div><div class="comp">Type a message…</div></div></div>`;
  const screenManage = `<div class="scr"><div class="scr-bar">🗂 Management · Babysitter <span>screen 2</span></div><div class="scr-body grid3">${[['prg', 'working', ''], ['web-flow', 'working', ''], ['lab', 'question', 'w'], ['scraper', 'finished', ''], ['birocode', 'working', ''], ['cockpit', 'stuck', 'b'], ['ai-platform', 'idle', ''], ['legal', 'finished', ''], ['msg-platform', 'capped', 'w']].map((c) => `<div class="card ${c[2]}"><b>${c[0]}</b><span>${c[1]}</span></div>`).join('')}</div></div>`;
  $('#t-idea').innerHTML =
    `<section class="panel hero"><div class="pn">The goal · 26 December 2026</div><h2>Away from the office, put the glasses on and have two of your big screens in front of you: the harness on one, the dashboard on the other, with a keyboard and a mouse.</h2><p>The phone is the computer in your pocket, the glasses are the monitors, and the harness in the office keeps doing the work. Nothing new has to run on the phone except a browser.</p></section>` +
    panel('Your desk today, and the same desk in the glasses', `<div class="desk">
        <figure><div class="mons"><div class="mon" data-l="43″ · 3840×2160"><div class="win h">agent tabs</div><div class="win m">Management</div></div><div class="mon" data-l="43″ · 3840×2160"><div class="win i">IDE</div><div class="win x">browser</div></div></div><div class="legend"><span><i style="background:#7fb3e6"></i>harness: the agents' tabs</span><span><i style="background:#e6c27f"></i>Management dashboard</span><span><i style="background:#b9a6ee"></i>IDE</span><span><i style="background:#8fd6ad"></i>other</span></div><figcaption><b>In the office:</b> two monitors, two Chrome windows on each. Four windows of 1920×2160.</figcaption></figure>
        <figure><div class="mons"><div class="mon one" data-l="glasses · 1920×1080"><div class="win h">agent tabs</div></div><div class="mon one" data-l="glasses · 1920×1080"><div class="win m">Management</div></div></div><div class="legend"><span>turn your head left or right to go from one to the other</span></div><figcaption><b>In the glasses:</b> two screens side by side, one window on each. Two windows of 1920×1080.</figcaption></figure></div>`,
      'The office layout is from your own description: the dashboard in the right window, the agents\' tabs in the left one.') +
    panel('Try it: turn your head', `<div class="look"><div class="look-view"><div class="look-strip" id="strip">${screenHarness}${screenManage}</div></div><div class="look-ctl"><button class="btn" id="lookL">← look left</button><input type="range" id="lookR" min="0" max="100" value="0"><button class="btn" id="lookRt">look right →</button><span id="lookT"></span></div></div>`,
      'A mock of what the glasses show. The frame is what you see at one moment; the screens stay where they are in space and your head moves across them. The phone already does this with two Chrome windows (the machine-cockpit agent\'s "Twin screens").') +
    panel('How much screen you really get', `<div class="px">${[['Office: four windows', 4 * 1920 * 2160, '#7fb3e6'], ['Glasses: two screens', 2 * 1920 * 1080, '#7fe0ad'], ['One office window', 1920 * 2160, '#93a0b0'], ['One glasses screen', 1920 * 1080, '#93a0b0']].map((r) => `<div class="pxr"><div>${r[0]}</div><div class="pxb"><div style="width:${(r[1] / (4 * 1920 * 2160)) * 100}%;background:${r[2]}"></div></div><div><b>${(r[1] / 1e6).toFixed(1)}</b> million pixels</div></div>`).join('')}</div>`,
      'The glasses give a quarter of the office\'s pixels, and each screen is half as tall as one office window. So the honest target is "two of the four windows, each half height", not the whole desk. The harness pages will need a denser layout to feel right at 1080 lines.');
  const strip = $('#strip'), range = $('#lookR'), lt = $('#lookT');
  const look = (v) => { range.value = v; strip.style.transform = `translateX(${-(v / 100) * 52.4}%)`; lt.textContent = v < 30 ? 'looking at screen 1: the agent' : v > 70 ? 'looking at screen 2: the dashboard' : 'between the two'; };
  range.oninput = () => look(Number(range.value)); $('#lookL').onclick = () => look(0); $('#lookRt').onclick = () => look(100); look(0);

  // ---------- 2 · how it connects
  const HOPS = {
    home: [['👓', 'Glasses', 'XREAL One Pro · two 1080p views', 'USB-C cable', 'proven'], ['📱', 'Phone', 'Honor Magic V2 · pocket-xr Space with two Chrome windows', 'home or office Wi-Fi', 'proven'], ['🚪', 'The harness\'s door', 'its address on the local network, port 5099', 'same machine', 'test'], ['🖥', 'Hub harness', 'the agents keep working here', '', 'proven']],
    away: [['👓', 'Glasses', 'XREAL One Pro · two 1080p views', 'USB-C cable', 'proven'], ['📱', 'Phone', 'Honor Magic V2 · pocket-xr Space with two Chrome windows', 'mobile data', 'test'], ['🚪', 'The harness\'s door', 'the public HTTPS address · login · allowed-address list', 'office network', 'test'], ['🖥', 'Hub harness', 'the agents keep working here', '', 'proven']],
  };
  const KC = { proven: '#3fb97a', test: '#e0a23a', missing: '#d9605a' };
  const drawChain = (w) => {
    $('#chain').innerHTML = HOPS[w].map((h, i, a) => `<div class="hop" style="--k:${KC[a[i + 1] ? a[i + 1][4] : h[4]]}"><div class="ico">${h[0]}</div><b>${h[1]}</b><span>${h[2]}</span><em>${P(ST[h[4]][0], ST[h[4]][1])}</em>${h[3] ? `<i class="lk">${h[3]}</i><i class="packet">•</i>` : ''}</div>`).join('');
    document.querySelectorAll('.where button').forEach((b) => b.classList.toggle('on', b.dataset.w === w));
    $('#chainNote').innerHTML = w === 'home'
      ? 'At home or in the office the phone and the hub are on the same network. The phone\'s Chrome opens the harness directly. I have not yet opened the harness in the glasses\' Chrome windows; that is the first thing to try.'
      : 'Away, the phone reaches the harness through its public HTTPS address, which asks for the login and only lets listed addresses in. A phone on mobile data changes its address, so that gate is the open question: it has to let your phone in without letting everyone in.';
  };
  $('#t-link').innerHTML =
    panel('The chain, hop by hop', `<div class="where"><button data-w="home">On the same Wi-Fi</button><button data-w="away">Away, on mobile data</button></div><div class="chain" id="chain"></div><p class="note" id="chainNote" style="margin-top:14px"></p>`, 'Each box is one thing that has to work. The colour says whether it is proven.') +
    panel('What travels over the chain', table(['', 'Harness pages in the phone\'s browser', 'The office PC\'s screens, streamed'], [
      ['<b>What is sent</b>', 'Web pages and text. The phone draws them itself.', 'A video of the PC\'s screens, and your key presses back.'],
      ['<b>Needs from the network</b>', 'Very little. Works on mobile data.', 'A fast, steady link. Poor on mobile data.'],
      ['<b>Text sharpness</b>', 'Native 1080p, drawn on the phone.', 'A 4K screen squeezed into 1080p: small text blurs.'],
      ['<b>Delay when you type</b>', 'Same as on any web page.', 'Noticeable; depends on the link.'],
      ['<b>What you can use</b>', 'Everything the harness serves: agents, dashboard, files, local apps.', 'Anything on the PC, including the IDE.'],
    ]), 'These are the two ways to get the office in front of you. They are compared on the next tab.') +
    panel('Keyboard and mouse', table(['Way', 'State', 'Note'], [
      ['Bluetooth keyboard and mouse paired with the phone', P('y', 'to test'), 'The natural choice for real work. The cockpit\'s task T5; not checked yet.'],
      ['The phone as a trackpad (pocket-xr)', P('g', 'proven'), 'Works today and moves, sizes and places the windows. Slow for typing.'],
      ['The harness\'s own phone remote', P('b', 'exists'), 'A page that drives a big screen from the phone. Built for the sofa, not for this, but the idea is the same.'],
    ]));
  document.querySelectorAll('.where button').forEach((b) => { b.onclick = () => drawChain(b.dataset.w); });
  drawChain('home');

  // ---------- 3 · three routes
  const ROUTES = [
    ['#3fb97a', 'A · Harness pages in the phone\'s Chrome', 'Each glasses screen is a Chrome window on the phone, opened on a harness page.', ['Light: works on mobile data', 'Sharp text at 1080p', 'Nothing to install on the office PC', 'No IDE: only what the harness serves', 'Harness pages are laid out for 2160 lines, not 1080'], 'Start here.', [5, 5, 5, 3, 4]],
    ['#4da3ff', 'B · The office PC\'s real screens, streamed', 'The PC sends its screens as video to a window in the glasses (Apollo on the PC, pocket-xr on the phone).', ['Exactly your office screens, IDE included', 'Needs a fast link and a way into the office network', 'One install on the PC with admin rights, and a pairing PIN you type', '4K squeezed to 1080p: small text blurs', 'The PC has to be on and unlocked'], 'The second step, for the IDE.', [2, 3, 2, 5, 3]],
    ['#6b7684', 'C · The harness\'s Screen tab', 'The harness already shows snapshots of the host\'s desktop.', ['Exists today', 'A still picture every two seconds', 'View only: no typing, no clicking'], 'Not a way to work. Useful to glance at the PC.', [5, 2, 5, 1, 1]],
  ];
  const CRIT = ['Works on mobile data', 'Text is readable', 'Little to set up', 'Covers your whole desk', 'Feels like the office'];
  $('#t-routes').innerHTML =
    panel('Three ways to get the office into the glasses', `<div class="routes">${ROUTES.map((r) => `<div class="route" style="--k:${r[0]}"><h3>${r[1]}</h3><p>${r[2]}</p><ul>${r[3].map((x) => `<li>${x}</li>`).join('')}</ul><div class="verdict" style="color:${r[0]}">${r[4]}</div></div>`).join('')}</div>`) +
    panel('Side by side', table(['What matters', ...ROUTES.map((r) => r[1].split(' · ')[0] + ' · ' + r[1].split(' · ')[1].split(' ').slice(0, 3).join(' '))], CRIT.map((c, i) => [`<b>${c}</b>`, ...ROUTES.map((r) => stars(r[5][i]))])), 'My rating, before any of it is tried in the glasses. The stars for route B are the least certain: they depend on the link.') +
    panel('My recommendation', `<div class="cols"><div><h3>First: route A</h3><p>It needs no new software anywhere, it is what works away from the office, and most of your day is in harness pages anyway. The work is on the harness side: a layout that fits 1080 lines, and a login that lets your phone in from outside.</p></div><div><h3>Then: route B, for the IDE</h3><p>Prepare it so that one of the two screens can be a PC screen when you need the IDE. The machine-cockpit agent already has this as its task T6, waiting for you to run one installer on the PC.</p></div></div>`);

  // ---------- 4 · what exists
  const HAVE = [
    ['Glasses show the phone', 'glasses cockpit', 'proven', 'machine-cockpit agent', 'Mirroring works; captured.'],
    ['Two Chrome windows side by side in the glasses, from one button', 'glasses cockpit · Twin screens', 'built', 'machine-cockpit agent', 'The sequence runs by itself on a plug-in. You have not yet put the glasses on and said it is usable (its task T2).'],
    ['Size and distance of the windows from the PC', 'glasses cockpit', 'proven', 'machine-cockpit agent', 'Size 100 → 115 %, distance 2.1 → 2.3 m, live.'],
    ['Undo a stuck glasses mode without replugging', 'glasses cockpit', 'missing', 'to take over', 'Its task T4. "Steady" mode blanked the picture once.'],
    ['Keyboard and mouse into the windows', 'phone', 'test', 'to take over', 'Its task T5.'],
    ['Chrome shows desktop pages, not phone pages', 'phone', 'test', 'to take over', 'Its task T7. Without it the harness shows its phone layout.'],
    ['The harness reachable from the phone at home', 'harness', 'test', 'me', 'Should simply work on the same Wi-Fi. Not tried in the glasses\' windows.'],
    ['The harness reachable from the phone away', 'harness', 'test', 'me', 'The public door exists, with a login and a list of allowed addresses. Whether mobile data gets through is the question.'],
    ['Harness pages that fit 1080 lines', 'harness', 'missing', 'me', 'Today\'s layout is made for tall windows.'],
    ['Each screen opens on the right page by itself', 'harness + cockpit', 'missing', 'me', 'Screen 1 the agents, screen 2 the dashboard, after one button.'],
    ['Live updates with two windows open on the phone', 'harness', 'test', 'me', 'The harness shares one live connection per browser. I have not checked that the phone\'s Chrome supports the mechanism; it falls back to one connection per page if not.'],
    ['"Open harness" puts an agent in the other window', 'harness', 'test', 'me', 'Built for desktop Chrome\'s windows. On the phone the windows are separate app instances.'],
    ['The PC\'s screens as a window', 'cockpit + PC', 'yours', 'you, once', 'Run one installer on the PC as admin and type one pairing PIN. Its task T6.'],
  ];
  const cnt = (k) => HAVE.filter((h) => h[2] === k).length;
  $('#t-have').innerHTML =
    panel('What exists, and what is missing', `<div style="display:flex;height:30px;border-radius:6px;overflow:hidden;margin-bottom:8px">${[['proven', '#3fb97a'], ['built', '#4da3ff'], ['test', '#e0a23a'], ['missing', '#d9605a'], ['yours', '#6b7684']].map((x) => `<div style="width:${(cnt(x[0]) / HAVE.length) * 100}%;background:${x[1]};color:#0b0f13;font-weight:800;text-align:center;line-height:30px" title="${ST[x[0]][1]}">${cnt(x[0])}</div>`).join('')}</div>` +
      table(['Piece', 'Where', 'State', 'Whose', 'Note'], HAVE.map((h) => [`<b>${h[0]}</b>`, h[1], P(ST[h[2]][0], ST[h[2]][1]), h[3], h[4]])),
      'The glasses side is from the machine-cockpit agent\'s own record of 26 December. The harness side is my reading; none of it has been tried in the glasses.') +
    panel('The hardware limits that do not go away', table(['Limit', 'What it means'], [
      ['1920×1080 per screen', 'A quarter of the office\'s pixels. Two windows, not four.'],
      ['One cable from the phone', 'The phone powers the glasses. Hours of use drain it; a hub with power pass-through may be needed.'],
      ['The screens are placed by pocket-xr', 'A third-party app on the phone. If it breaks with a phone update, the two-screen set-up breaks.'],
      ['The glasses were set up on an Honor Magic V2', 'Everything proven so far is for that phone.'],
    ]));

  // ---------- 5 · plan
  const STEPS = [
    ['Hand-over from the machine-cockpit agent', 'It commits its work, writes a hand-over file and stops. A brief is filed and waits for your click. That agent is outside the arch\'s scope, so it has to be added to the scope first.', 'you: scope + one click'],
    ['You put the glasses on once', 'The Twin screens are built but nobody has looked through them. Everything after this assumes two readable screens.', 'you: your eyes'],
    ['Open the harness in both windows, at home', 'Screen 1 the agents, screen 2 the dashboard, on the same Wi-Fi. Find out what breaks: layout, login, live updates, the two-window behaviour.', 'me'],
    ['Make it one button', 'The cockpit\'s sequence ends with the two windows on the right harness pages, in desktop mode, at the right size.', 'me'],
    ['A layout for 1080 lines', 'A dense mode for the agent chat and the dashboard, switched on for the glasses.', 'me'],
    ['Keyboard and mouse', 'Pair a Bluetooth keyboard and mouse with the phone and check them inside the windows.', 'you pair · I check'],
    ['From outside', 'Decide how your phone gets through the public door on mobile data, then try it away from the Wi-Fi.', 'you decide · I build'],
    ['The IDE: one screen from the PC', 'Route B, prepared so a screen can be the PC when you need it.', 'you: one installer · me'],
  ];
  $('#t-plan').innerHTML =
    panel('The steps, in order', `<div class="steps">${STEPS.map((s, i) => `<div class="step"><div class="n">${i + 1}</div><div><b>${s[0]}</b><p>${s[1]}</p></div><div class="who">${P(s[2].startsWith('me') ? 'b' : 'y', s[2])}</div></div>`).join('')}</div>`, 'Steps 1 to 4 get you two harness screens at home. Step 7 is what makes it work away from the office.') +
    panel('What I need from you', table(['Question', 'Why it matters'], [
      ['Away from the office, how should your phone be let in?', 'The public door only lets listed addresses through, and mobile data changes address. The choices are a private link between phone and office (a VPN), or a login on the phone that the door trusts. This decides step 7.'],
      ['Which two of the four windows do you want?', 'I assumed the agents\' tabs and the Management dashboard. If the IDE matters more than the dashboard, route B moves up.'],
      ['Should the glasses app stay in the machine-cockpit repo?', 'I asked that agent for its recommendation in the hand-over. It is your call.'],
    ])) +
    panel('Where the hand-over stands', table(['Item', 'State'], [
      ['Brief to the machine-cockpit agent', 'Filed as request 7a0c795807c64f6b; waits for your approval on Repo Agent Requests.'],
      ['That agent in the arch\'s scope', 'Not yet. Without it the hub refuses to deliver the brief.'],
      ['What I read myself', 'Its repo, its goal document and its record of 26 December. I did not touch the phone or the glasses.'],
    ]));

  document.querySelectorAll('#tabs button').forEach((b) => { b.onclick = () => { document.querySelectorAll('#tabs button').forEach((x) => x.classList.toggle('on', x === b)); document.querySelectorAll('.tab').forEach((x) => x.classList.toggle('on', x.id === b.dataset.tab)); window.scrollTo(0, 0); }; });
})();
