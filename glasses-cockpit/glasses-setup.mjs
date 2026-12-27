// Glasses cockpit — the set-up sequences: one per mode (M1 mirroring, M2 Honor desktop mode, M3 pocket-xr's
// Space). Each is a fixed list of steps; the cockpit runs every step it can (`by: auto`), stops at the ones
// only a human can do (`by: human`) with exact instructions, verifies a human step by its `check` when one
// exists (polled while waiting, or on "Done, continue"), and goes on. Pure: the actions are injected.

/** The sequences. `run` / `check` name an action serve.mjs provides; `instruction` is what the human does. */
export const SEQUENCES = {
  m1: {
    id: 'm1', title: 'M1 · a picture (mirroring)',
    goal: 'The phone\'s screen mirrored into the glasses.',
    steps: [
      { id: 'link', by: 'auto', label: 'Reach the phone over Wi-Fi ADB', run: 'link' },
      { id: 'wake', by: 'auto', label: 'Wake the phone\'s screen', run: 'wake' },
      { id: 'battery', by: 'auto', label: 'Battery level (the glasses take the charging port)', run: 'battery' },
      { id: 'plug', by: 'human', label: 'Plug the glasses into the phone\'s USB-C port', check: 'glassesPlugged',
        instruction: 'Plug the XREAL One Pro\'s cable into the phone. The cockpit notices by itself when the phone lists the glasses as a display.' },
      { id: 'mirroring', by: 'auto', label: 'Projection mode = Mirroring (Honor\'s projection sheet)', run: 'mirroring' },
      { id: 'proof', by: 'auto', label: 'Capture what the glasses show', run: 'capture' },
    ],
  },
  m2: {
    id: 'm2', title: 'M2 · one big screen (Honor desktop mode)',
    goal: 'Honor\'s desktop on the glasses: windows, the phone as touchpad.',
    steps: [
      { id: 'link', by: 'auto', label: 'Reach the phone over Wi-Fi ADB', run: 'link' },
      { id: 'wake', by: 'auto', label: 'Wake the phone\'s screen', run: 'wake' },
      { id: 'battery', by: 'auto', label: 'Battery level', run: 'battery' },
      { id: 'plug', by: 'human', label: 'Plug the glasses into the phone\'s USB-C port', check: 'glassesPlugged',
        instruction: 'Plug the XREAL One Pro\'s cable into the phone. The cockpit notices by itself.' },
      { id: 'mode169', by: 'human', label: 'Glasses in a 16:9 mode (the phone\'s desktop mode refuses 3840×1080)', check: 'glasses169',
        instruction: 'On the glasses: double-click the X button for the menu, Spatial Screen → UltraWide Mode → off (or 16:9). The glasses re-connect as 1920×1080 and the cockpit goes on by itself. Skip if the row above already says 1920×1080 — the cockpit checks first.' },
      { id: 'closeSpace', by: 'auto', label: 'Close pocket-xr\'s Space if it owns the glasses', run: 'closeSpace' },
      { id: 'desktop', by: 'auto', label: 'Projection mode = Desktop mode (Honor\'s projection sheet)', run: 'desktop' },
      { id: 'proof', by: 'auto', label: 'Capture what the glasses show', run: 'capture' },
      { id: 'use', by: 'human', label: 'Put the glasses on', instruction: 'The phone\'s screen is now the touchpad; a Bluetooth mouse and keyboard work too. "Done, continue" just closes this sequence.' },
    ],
  },
  m3: {
    id: 'm3', title: 'M3 · several screens (pocket-xr\'s Space)',
    goal: 'Two or more app windows placed in space around you.',
    steps: [
      { id: 'link', by: 'auto', label: 'Reach the phone over Wi-Fi ADB', run: 'link' },
      { id: 'wake', by: 'auto', label: 'Wake the phone\'s screen', run: 'wake' },
      { id: 'battery', by: 'auto', label: 'Battery level', run: 'battery' },
      { id: 'plug', by: 'human', label: 'Plug the glasses into the phone\'s USB-C port', check: 'glassesPlugged',
        instruction: 'Plug the XREAL One Pro\'s cable into the phone. The cockpit notices by itself.' },
      { id: 'installed', by: 'auto', label: 'pocket-xr installed on the phone', run: 'pocketxrInstalled' },
      { id: 'mirroring', by: 'auto', label: 'Projection mode = Mirroring (desktop mode and the Space exclude each other)', run: 'mirroring' },
      { id: 'helper', by: 'auto', label: 'pocket-xr\'s helper started from this PC (no pairing code)', run: 'helper' },
      { id: 'space', by: 'auto', label: 'pocket-xr\'s Space open on the glasses', run: 'space' },
      { id: 'glassesMenu', by: 'human', label: 'Glasses in Follow mode, Stabilizer off',
        instruction: 'On the glasses: press X once until the picture follows your head (Follow, not Anchor); double-click X → Spatial Screen → Stabilizer off. pocket-xr does the anchoring itself. Nothing on the phone shows this, so press "Done, continue" when it is set.' },
      { id: 'panel1', by: 'auto', label: 'First app window: Chrome', run: 'panel:Chrome' },
      { id: 'panel2', by: 'auto', label: 'Second app window: Play Store', run: 'panel:Play Store' },
      { id: 'recentre', by: 'auto', label: 'Bring the windows in front of you (Recentre on the trackpad)', run: 'recentre' },
      { id: 'proof', by: 'auto', label: 'Capture what the glasses show', run: 'capture' },
    ],
  },
  m3pc: {
    id: 'm3pc', title: 'M3 · way B: this PC\'s screens as windows in pocket-xr\'s Space',
    goal: 'Up to three of this PC\'s screens streamed into the glasses as windows (Apollo on the PC, Moonlight\'s protocol in pocket-xr).',
    steps: [
      { id: 'link', by: 'auto', label: 'Reach the phone over Wi-Fi ADB', run: 'link' },
      { id: 'plug', by: 'human', label: 'Plug the glasses into the phone\'s USB-C port', check: 'glassesPlugged', instruction: 'Plug the XREAL One Pro\'s cable into the phone. The cockpit notices by itself.' },
      { id: 'apollo', by: 'human', label: 'Apollo on this PC (pocket-xr\'s "Set up PC screens" installs it, with two extra virtual screens)', check: 'apolloOnPc',
        instruction: 'On this PC, double-click "Set up PC screens.cmd" from pocket-xr\'s pc-helper\\pc-screens folder (the release zip, or the clone under Downloads\\pocket-xr-src). It asks for admin rights, installs Apollo (free, open source, a Sunshine fork with a virtual-display driver) and two more instances for PC screens 2 and 3. Say no to Tailscale ("away from home"). The cockpit notices when Apollo answers on port 47989.' },
      { id: 'reach', by: 'auto', label: 'The phone reaches this PC on the LAN', run: 'pcReachable' },
      { id: 'installed', by: 'auto', label: 'pocket-xr installed on the phone', run: 'pocketxrInstalled' },
      { id: 'helper', by: 'auto', label: 'pocket-xr\'s helper started from this PC', run: 'helper' },
      { id: 'space', by: 'auto', label: 'pocket-xr\'s Space open on the glasses', run: 'space' },
      { id: 'pair', by: 'human', label: 'Pair the phone with Apollo and open a PC screen', check: 'pcScreenWindow',
        instruction: 'In the Space\'s dock press PC screen and pick this PC. pocket-xr shows a 4-digit PIN; type it into Apollo\'s page on this PC (Apollo opens it, or http://localhost:47990 → PIN). The cockpit never sees the PIN. When the PC screen opens in the glasses the cockpit goes on.' },
      { id: 'proof', by: 'auto', label: 'Capture what the glasses show', run: 'capture' },
    ],
  },
  m3aosp: {
    id: 'm3aosp', title: 'M3 · way C: Android\'s own desktop on the external display (experiment)',
    goal: 'Android\'s built-in desktop windowing on the glasses display, turned on through the developer settings. Honor ships its own desktop mode instead, so this may do nothing.',
    steps: [
      { id: 'link', by: 'auto', label: 'Reach the phone over Wi-Fi ADB', run: 'link' },
      { id: 'feature', by: 'auto', label: 'Does the phone declare freeform windows at all?', run: 'freeformFeature' },
      { id: 'settings', by: 'auto', label: 'Developer settings: force desktop mode on external displays, freeform windows (reversible)', run: 'desktopSettings' },
      { id: 'reboot', by: 'human', label: 'Restart the phone, then plug it into this PC by USB once', check: 'usbThenTcpip',
        instruction: 'The two settings take effect after a restart. Restart the phone, unlock it, and plug it into this PC with a USB cable: the Wi-Fi ADB link on port 5555 does not survive a restart and the cockpit re-opens it over the cable (adb tcpip 5555). Then the cable can go.' },
      { id: 'plug', by: 'human', label: 'Plug the glasses into the phone\'s USB-C port', check: 'glassesPlugged', instruction: 'Plug the XREAL One Pro\'s cable into the phone. The cockpit notices by itself.' },
      { id: 'desktop', by: 'auto', label: 'Is the glasses display a desktop now (freeform windowing)?', run: 'aospDesktop' },
      { id: 'proof', by: 'auto', label: 'Capture what the glasses show', run: 'capture' },
    ],
  },
  desk: {
    id: 'desk', title: 'Harness desk · the harness on two screens',
    goal: 'Two 1920×1080 Chrome windows in pocket-xr\'s Space: the agents on screen 1, the Management dashboard on screen 2, both live.',
    // Not a step: the cockpit cannot see or set these, so they are shown as "do this first" above the button.
    before: { title: 'Do this first, on the glasses', text: 'The cockpit cannot reach the glasses\' own menu. Set these three once after plugging the glasses in; then press the button and the rest runs by itself.',
      guide: {
        keys: [['#dc2626', 'Red button', 'X', 'press once: Follow / Anchor · press twice: open or leave the menu · in the menu: pick'],
          ['#111827', 'Black button', 'Quick Button', 'a shortcut; 3D may be on its long press'],
          ['#6b7280', 'Two-part rocker', '+ and −', 'brightness · in the menu: up and down']],
        todo: [['3D off', 'Double-press red → move to 3D Mode with the rocker → red to switch it off → double-press red to leave.', 'Not there? Long-press black. The cockpit switches pocket-xr\'s own 3D off for you, so it does not come back.'],
          ['UltraWide off', 'Double-press red → Spatial Screen → UltraWide Mode → off.', 'In UltraWide the glasses pin a wide screen themselves while pocket-xr moves the windows too: turn your head and the view runs away after a short delay (27 Dec).'],
        ['Follow, not Anchor', 'Press red once.', 'The picture should come along when you turn your head.'],
          ['Stabilizer off', 'Double-press red → Spatial Screen → Stabilizer → off.', 'pocket-xr holds the windows still itself; with both on they move twice.'],
        ['Something looks wrong? Run pocket-xr\'s check', 'On the phone: pocket-xr → Menu → Glasses → "Glasses setup check".', 'It lists the settings your glasses need and runs a 10 second test that the windows stay put.'],
        ['Wear them while it sets up', 'Put the glasses on BEFORE you press the button, and keep your head upright until the two screens appear.', 'pocket-xr decides which way is up at the moment its Space opens. Opened while the glasses lie on the desk, it gets that wrong, and then every head turn rotates the screens (27 Dec).']],
        test: 'Close one eye, then the other. Both must see the same picture. A different window in each eye = 3D is still on.',
      } },
    steps: [
      { id: 'link', by: 'auto', label: 'Reach the phone over Wi-Fi ADB', run: 'link' },
      { id: 'plug', by: 'human', warn: 'GLASSES: have them on your head, or lying the way they sit on a face (arms open, lenses facing forward, right way up). Plugging in restarts their motion sensor.', label: 'Plug the glasses into the phone\'s USB-C port', check: 'glassesPlugged', instruction: 'Plug the XREAL One Pro\'s cable into the phone. If they are plugged in but show a blank room, unplug and replug them once.' },
      { id: 'wake', by: 'auto', label: 'Wake the phone\'s screen', run: 'wake' },
      { id: 'battery', by: 'auto', label: 'Battery level (the glasses take the charging port)', run: 'battery' },
      { id: 'route', by: 'auto', label: 'A way from the phone to the harness (home network, else Tailscale)', run: 'deskRoute' },
      { id: 'tsPc', by: 'human', label: 'Tailscale on this PC (only away from the home network)', check: 'tailscalePc',
        instruction: 'Install Tailscale on this PC (tailscale.com/download) and sign in with your own account; the cockpit never signs in for you. It goes on by itself when this PC has a tailnet address.' },
      { id: 'tsPhone', by: 'human', label: 'Tailscale on the phone (only away from the home network)', check: 'tailscalePhone',
        instruction: 'On the phone: install Tailscale from the Play Store, sign in with the same account, switch it on. The cockpit goes on when the phone has a tailnet address.' },
      { id: 'gate', by: 'human', label: 'The harness lets the phone in (its guest list)', check: 'harnessAllowed',
        instruction: 'The harness only answers addresses on its guest list. Open the harness → Guests tab and add the phone\'s address shown below. The cockpit does not change the guest list. It goes on by itself once the phone gets an answer.' },
      { id: 'mirroring', by: 'auto', label: 'Projection mode = Mirroring (Honor\'s desktop mode owns the glasses otherwise)', run: 'mirroring' },
      { id: 'installed', by: 'auto', label: 'pocket-xr installed on the phone', run: 'pocketxrInstalled' },
      { id: 'pxr3d', by: 'auto', label: 'pocket-xr\'s settings that break the desk, both off: its own 3D (it turns the glasses\' 3D back on at every plug-in) and "Recenter follows head tilt" (a recentre while the glasses point down makes the screens roll when you turn your head)', run: 'pxr3dOff' },
      { id: 'fresh', by: 'auto', warn: 'GLASSES: from here until both screens are up, keep them on your head (or level and still on the table, right way up). The next steps restart pocket-xr\'s head tracking.', label: 'A clean start: the Space and its windows closed, old harness tabs closed', run: 'freshDesk' },
      { id: 'size', by: 'auto', label: 'Screen size (chosen under "How big"; 250 % = pocket-xr\'s largest window, brought closer), set before the windows open', run: 'deskSize' },
      { id: 'helper', by: 'auto', warn: 'GLASSES: hold still for five seconds. pocket-xr measures the sensor\'s drift while nothing moves.', label: 'pocket-xr\'s helper started from this PC', run: 'helper' },
      { id: 'space', by: 'auto', warn: 'GLASSES: upright and still. This is the moment pocket-xr decides which way is UP. Lens-down, upside down, on their side or folded = every head turn will rotate the screens afterwards.', label: 'pocket-xr\'s Space open on the glasses', run: 'space' },
      { id: 'flat', by: 'auto', label: 'The glasses stayed in 2D after the Space opened', run: 'glassesFlat' },
      { id: 'seen', by: 'human', label: 'pocket-xr itself accepts the glasses', check: 'pocketxrSeesGlasses', instruction: 'pocket-xr does not count the glasses as plugged in. Unplug the glasses from the phone and plug them back in; the cockpit goes on by itself.' },
      { id: 'newInstance', by: 'auto', label: 'pocket-xr setting "Open a new instance" on', run: 'newInstance' },
      { id: 'chrome1', by: 'auto', label: 'Screen 1: a Chrome window', run: 'panel:Chrome' },
      { id: 'chrome2', by: 'auto', label: 'Screen 2: a second Chrome window', run: 'panel2:Chrome' },
      { id: 'arrange', by: 'auto', label: 'The two windows next to each other (pocket-xr\'s Arrange: Side by side), wherever they were dragged', run: 'arrange' },
      { id: 'desktop', by: 'auto', label: 'Both windows 1920×1080 at 160 dpi (after arranging, which rebuilds the windows; the harness then lays out as on a monitor)', run: 'desktopSize' },
      { id: 'open1', by: 'auto', label: 'Screen 1 → the harness: the agents', run: 'openHarness:1' },
      { id: 'open2', by: 'auto', label: 'Screen 2 → the harness: the Management dashboard', run: 'openHarness:2' },
      { id: 'wear', by: 'human', check: 'screensInView', confirm: 'recentreWorn', warn: 'GLASSES: on your head, looking straight ahead. Pressing "Done, continue" presses Recentre for you at that moment.', label: 'Put the glasses on, look straight ahead, press "Done, continue": the cockpit recentres and checks the screens are in front of you',
        instruction: 'Recentre makes "straight ahead" whatever the glasses point at in that moment. Done while they lie on the desk, it sets "ahead" to the floor, and then turning your head makes the screens ROTATE instead of staying put (27 Dec).',
        guide: { keys: [],
          todo: [['Put them on and sit as you will work', 'Look straight ahead, head level.', 'Hold still for about five seconds: pocket-xr learns the sensors\' drift while you are still.'],
            ['Press "Done, continue" here', 'The cockpit presses Recentre for you and looks at the glasses\' picture.', 'The two screens jump in front of you. If the picture is empty it says so and you press again.'],
            ['Turn your head left and right', 'The screens must stay where they are, like monitors on a desk.', 'They slide a little and come back = fine. They tilt or roll = Recentre again while looking straight ahead.']],
          test: 'Screens stay put when you turn your head. If they keep rotating: unplug the glasses, plug them back in, and start over.' } },
      { id: 'login', by: 'human', label: 'Signed in to the harness in the phone\'s Chrome', check: 'harnessLoggedIn',
        instruction: 'A harness page in the glasses shows the password box. Type the harness password there yourself (the phone\'s keyboard, or a Bluetooth one); the cockpit never types or stores it. Chrome remembers the sign-in, so this is once. The cockpit goes on when no page asks any more.' },
      { id: 'verify', by: 'auto', label: 'Both pages work: drawn, signed in, and calling the harness', run: 'harnessVerified' },
      { id: 'tidy', by: 'auto', label: 'The phone left ready: pocket-xr\'s Menu closed, its trackpad in front', run: 'tidy' },
      { id: 'proof', by: 'auto', soft: true, warn: 'The picture can be black if the screens are not in front of the glasses at this moment. That alone is not a fault.', label: 'Capture what the glasses show (often blank: the Space\'s display is protected)', run: 'capture' },
      { id: 'look', by: 'human', label: 'Put them on: agents on the left, dashboard on the right?', instruction: 'Look through the glasses: the agents\' page on one screen, the Management dashboard on the other. If the picture looks doubled or the windows lie over each other, close one eye then the other: a different window in each eye means the glasses are in 3D — switch it off in the glasses\' menu (step "The glasses\' own settings"). If they are the wrong way round, press "Swap the two screens" below. Send a short message to an agent from screen 1 and watch its dot change on screen 2 — that is the real test. Then "Done, continue".' },
    ],
  },
  twin: {
    id: 'twin', title: 'Twin screens · two 1080p browser screens side by side',
    goal: 'Two Chrome windows, each a 1920×1080 desktop-class screen, side by side in pocket-xr\'s Space.',
    steps: [
      { id: 'link', by: 'auto', label: 'Reach the phone over Wi-Fi ADB', run: 'link' },
      { id: 'wake', by: 'auto', label: 'Wake the phone\'s screen', run: 'wake' },
      { id: 'plug', by: 'human', label: 'Plug the glasses into the phone\'s USB-C port', check: 'glassesPlugged', instruction: 'Plug the XREAL One Pro\'s cable into the phone. If they are plugged in but show a blank room, unplug and replug them once: pocket-xr asks them for 3D on a plug-in and that undoes a stuck Ultrawide / Steady state.' },
      { id: 'mirroring', by: 'auto', label: 'Projection mode = Mirroring (Honor\'s desktop mode owns the glasses otherwise and the Space cannot open)', run: 'mirroring' },
      { id: 'installed', by: 'auto', label: 'pocket-xr installed on the phone', run: 'pocketxrInstalled' },
      { id: 'helper', by: 'auto', label: 'pocket-xr\'s helper started from this PC', run: 'helper' },
      { id: 'space', by: 'auto', label: 'pocket-xr\'s Space open on the glasses (any app sitting over it closed)', run: 'space' },
      { id: 'seen', by: 'human', label: 'pocket-xr itself accepts the glasses (no "Plug in your glasses" banner on its trackpad)', check: 'pocketxrSeesGlasses', instruction: 'pocket-xr does not count the glasses as plugged in — after a stuck Steady / Ultrawide state it only re-reads them on a plug-in. Unplug the glasses from the phone, wait three seconds, plug them back in. The cockpit notices by itself.' },
      { id: 'newInstance', by: 'auto', label: 'pocket-xr setting "Open a new instance" on (a second Chrome window instead of the first one moving)', run: 'newInstance' },
      { id: 'chrome1', by: 'auto', label: 'Screen 1: Chrome as a window', run: 'panel:Chrome' },
      { id: 'chrome2', by: 'auto', label: 'Screen 2: a second Chrome window', run: 'panel2:Chrome' },
      { id: 'desktop', by: 'auto', label: 'Both Chrome displays forced to 1920×1080 at 160 dpi (a desktop-class screen, not a phone)', run: 'desktopSize' },
      { id: 'recentre', by: 'auto', label: 'Bring the windows in front of you (Recentre)', run: 'recentre' },
      { id: 'proof', by: 'auto', soft: true, label: 'Capture what the glasses show (often blank: the Space\'s display is protected)', run: 'capture' },
      { id: 'look', by: 'human', label: 'Put them on: two browser screens side by side?', instruction: 'Look through the glasses. You should see two Chrome windows next to each other, each laid out like a desktop browser (tab strip, desktop sites). Too small: Resize on the trackpad (drag a corner) — the pixels stay 1920×1080. One behind the other: Move on the trackpad. Then press Done, continue, and say in the chat what you saw.' },
    ],
  },
};

const fresh = (seq) => ({ mode: seq.id, state: 'idle', startedAt: null, finishedAt: null, steps: seq.steps.map((s) => ({ id: s.id, state: 'todo', note: '', at: null })) });

/**
 * The runner. `actions[name]()` → `{ ok, note }`; `save(snapshot)` persists; `setTimer(fn, ms)` / `clearTimer(t)`
 * are injectable for tests. One sequence runs at a time: starting another stops the one waiting for a human.
 */
/**
 * A run from a saved snapshot (the cockpit restarted): finished and failed runs are kept as they were; a run the
 * old process was still driving ("running" or "waiting") is marked stopped at its step — Retry continues there.
 * A saved run whose steps no longer match the sequence (the sequence changed) starts fresh.
 */
function restore(seq, initial) {
  const saved = initial?.sequences?.find((x) => x.id === seq.id)?.run;
  if (!saved || !Array.isArray(saved.steps) || saved.steps.length !== seq.steps.length || saved.steps.some((st, i) => st.id !== seq.steps[i].id)) return fresh(seq);
  const run = { ...fresh(seq), ...saved, steps: saved.steps.map((st) => ({ ...st })) };
  if (run.state === 'running' || run.state === 'waiting') {
    run.state = 'stopped';
    const open = run.steps.find((st) => st.state === 'doing' || st.state === 'waiting');
    if (open) { open.state = 'todo'; open.note = 'the cockpit restarted here — Retry continues from this step'; }
  }
  return run;
}

export function createSetupRunner({ actions, after = null, save = () => {}, now = () => new Date().toISOString(), setTimer = setTimeout, clearTimer = clearTimeout, pollMs = 4000, pollMaxMs = 20 * 60 * 1000, initial = null }) {
  const runs = Object.fromEntries(Object.values(SEQUENCES).map((s) => [s.id, restore(s, initial)]));
  let active = initial?.active && runs[initial.active] ? initial.active : null, timer = null, pollUntil = 0, busy = false;

  const snapshot = () => ({ at: now(), active, sequences: Object.values(SEQUENCES).map((s) => ({ ...s, run: runs[s.id] })) });
  const stepOf = (mode, i) => SEQUENCES[mode].steps[i];
  const current = (mode) => runs[mode].steps.findIndex((s) => s.state !== 'done' && s.state !== 'warn');
  const stopPolling = () => { if (timer) clearTimer(timer); timer = null; };

  async function act(name) {
    const [key, arg] = name.includes(':') ? name.split(/:(.*)/) : [name];
    const fn = actions[key];
    if (!fn) return { ok: false, note: `no action "${key}" in the cockpit` };
    try { return (await fn(arg)) || { ok: false, note: 'the action said nothing' }; } catch (e) { return { ok: false, note: e.message }; }
  }

  /** Runs from the first unfinished step until a human step without a passing check, a failure, or the end. */
  async function advance(mode) {
    if (busy) return runs[mode];
    busy = true;
    try {
      const run = runs[mode];
      for (;;) {
        const i = current(mode);
        if (i < 0) { run.state = 'done'; run.finishedAt = now(); break; }
        const def = stepOf(mode, i), st = run.steps[i];
        if (def.by === 'human') {
          if (def.check) {
            const r = await act(def.check);
            if (r.ok) { Object.assign(st, { state: 'done', note: r.note || 'already so', at: now() }); continue; }
            st.note = r.note || '';
          } else st.note = '';
          st.state = 'waiting'; st.at = now(); run.state = 'waiting'; run.finishedAt = null;
          if (def.check) startPolling(mode);
          break;
        }
        st.state = 'doing'; st.at = now(); run.state = 'running'; run.finishedAt = null; save(snapshot());
        const r = await act(def.run);
        // a soft step may fail without stopping the run (a capture of a protected display): shown as a warning
        Object.assign(st, { state: r.ok ? 'done' : def.soft ? 'warn' : 'fail', note: r.note || '', at: now() });
        // what could be seen right after the step (pictures), so a run is never a black box
        if (after) { try { const shots = await after(mode, def, st); if (shots) st.shots = shots; } catch { /* a picture never fails a step */ } }
        if (!r.ok && !def.soft) { run.state = 'failed'; run.finishedAt = now(); break; }
      }
      save(snapshot());
      return run;
    } finally { busy = false; }
  }

  function startPolling(mode) {
    stopPolling();
    pollUntil = Date.now() + pollMaxMs;
    const tick = async () => {
      timer = null;
      if (active !== mode || runs[mode].state !== 'waiting') return;
      const ok = await poll(mode);
      if (!ok && runs[mode].state === 'waiting' && Date.now() < pollUntil) timer = setTimer(tick, pollMs);
    };
    timer = setTimer(tick, pollMs);
  }

  /** One check of the human step being waited for; on pass the sequence goes on. Returns whether it passed. */
  async function poll(mode) {
    const run = runs[mode]; const i = current(mode);
    if (i < 0 || run.state !== 'waiting') return false;
    const def = stepOf(mode, i);
    if (!def.check) return false;
    const r = await act(def.check);
    if (!r.ok) { run.steps[i].note = r.note || ''; return false; }
    Object.assign(run.steps[i], { state: 'done', note: r.note || '', at: now() });
    stopPolling();
    await advance(mode);
    return true;
  }

  return {
    snapshot,
    /** Start (or retry from the failed / waiting step with `resume`). */
    async start(mode, { resume = false } = {}) {
      if (!SEQUENCES[mode]) throw new Error('no such sequence: ' + mode);
      if (busy) return { error: 'a step is running; wait for it', ...snapshot() };
      if (active && active !== mode) { stopPolling(); if (runs[active].state === 'waiting' || runs[active].state === 'running') runs[active].state = 'stopped'; }
      active = mode;
      const run = runs[mode];
      if (!resume || run.state === 'done' || run.state === 'idle') { runs[mode] = fresh(SEQUENCES[mode]); runs[mode].startedAt = now(); }
      else { const i = run.steps.findIndex((s) => s.state === 'fail' || s.state === 'waiting' || s.state === 'doing'); if (i >= 0) Object.assign(run.steps[i], { state: 'todo', note: '' }); }
      await advance(mode);
      return snapshot();
    },
    /** The human says the waiting step is done: verified by its check when it has one. */
    async done(mode) {
      const run = runs[mode]; const i = current(mode);
      if (i < 0 || run.state !== 'waiting') return { error: 'nothing is waiting for you in ' + mode, ...snapshot() };
      const def = stepOf(mode, i);
      if (def.confirm) await act(def.confirm);   // the human's word is recorded first (a step whose check cannot see the thing itself)
      if (def.check) { const ok = await poll(mode); if (!ok) { save(snapshot()); return { notYet: run.steps[i].note || 'the check still fails', ...snapshot() }; } }
      else { Object.assign(run.steps[i], { state: 'done', note: 'done by hand', at: now() }); stopPolling(); await advance(mode); }
      return snapshot();
    },
    reset(mode) { if (active === mode) { stopPolling(); active = null; } runs[mode] = fresh(SEQUENCES[mode]); save(snapshot()); return snapshot(); },
    poll,
  };
}
