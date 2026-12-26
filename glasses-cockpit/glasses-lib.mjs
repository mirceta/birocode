// Glasses cockpit — pure logic. Parses what adb reports and turns it into preflights.
// No I/O here; serve.mjs runs adb and hands the text in.

export const PHONE = '192.168.1.100:5555';
export const PHONE_IP = PHONE.split(':')[0];

/** Every physical display the phone knows: name, physical id (what `screencap -d` takes), size, state, product. */
export function parseDisplays(dumpsysDisplay) {
  const out = [];
  const re = /DisplayDeviceInfo\{"([^"]*)": uniqueId="([^"]*)", (\d+) x (\d+),(.*?)\}\s*$/gm;
  let m;
  while ((m = re.exec(dumpsysDisplay))) {
    const rest = m[5];
    const idm = /^local:(\d+)$/.exec(m[2]);
    const name = /name=([^,}]*)/.exec(rest)?.[1]?.trim() || '';
    const state = /\bstate (\w+)/.exec(rest)?.[1] || '';
    const type = /\btype (\w+)/.exec(rest)?.[1] || '';
    out.push({ label: m[1], id: idm ? idm[1] : m[2], width: Number(m[3]), height: Number(m[4]), product: name, state, type });
  }
  return out;
}

/** The glasses, if the phone sees them as a display. XREAL names its product; the manufacturer PnP id is MRG. */
export function glassesDisplay(displays) {
  return displays.find((d) => /xreal/i.test(d.product) || /MRG/.test(d.product)) || displays.find((d) => d.type === 'EXTERNAL') || null;
}

/** The phone's own screen that is ON (the cover screen when folded, the inner one when open). */
export function phoneDisplay(displays) {
  const internal = displays.filter((d) => d.type === 'INTERNAL');
  return internal.find((d) => d.state === 'ON') || internal[0] || null;
}

export function parseBattery(dumpsysBattery) {
  const level = Number(/level: (\d+)/.exec(dumpsysBattery)?.[1]);
  const status = Number(/status: (\d+)/.exec(dumpsysBattery)?.[1]);
  const ac = /AC powered: true/.test(dumpsysBattery), usb = /USB powered: true/.test(dumpsysBattery);
  return { level: Number.isFinite(level) ? level : null, charging: status === 2 || ac || usb, status };
}

/** Where media goes now: `dumpsys audio` prints "Devices: usb_headset(4000000)" per stream. */
export function parseAudioDevice(dumpsysAudio) {
  const m = /Devices:\s*([a-z_0-9]+)/i.exec(dumpsysAudio);
  return m ? m[1] : '';
}

export function parseWifiIp(ipAddr) {
  return /inet (\d+\.\d+\.\d+\.\d+)/.exec(ipAddr)?.[1] || '';
}

/** `dumpsys display`: the logical display id of the external (glasses) display, what `dumpsys window` calls mDisplayId. */
export function parseGlassesLogicalId(dumpsysDisplay) {
  const m = /DisplayInfo\{"HDMI screen", displayId (\d+)/.exec(dumpsysDisplay || '');
  return m ? Number(m[1]) : null;
}

/** `dumpsys SurfaceFlinger` shows a MirrorRoot with "(Mirroring) Display N" when an external display is fed by a mirror of display N. */
export function parseMirror(dumpsysSF) {
  const m = /\(Mirroring\) Display (\d+) name="([^"]*)"/.exec(dumpsysSF || '');
  return m ? { source: Number(m[1]), sourceName: m[2] } : null;
}

/** The last projection-mode events in the log: what the Honor projection panel set and what the PC manager ended in. */
export function parseProjectionLog(logcat) {
  const sets = [...(logcat || '').matchAll(/ControlPanelService: Set projection mode: (\w+)/g)].map((m) => m[1]);
  const modes = [...(logcat || '').matchAll(/desktopModeChanged calling pkg=\S+ newMode=(-?\d+)/g)].map((m) => Number(m[1]));
  const requested = sets.at(-1) || '';
  const ended = modes.length ? (modes.at(-1) === 1 ? 'desktop' : modes.at(-1) === 0 ? 'mirroring' : 'switching') : '';
  // the phone's refusal leaves no log line of its own: desktop asked for, mirroring is where it ended
  return { requested, ended, refused: requested === 'desktop' && ended === 'mirroring' };
}

export function parseWakefulness(dumpsysPower) {
  return /mWakefulness=(\w+)/.exec(dumpsysPower)?.[1] || '';
}

/** screencap -p on a multi-display phone prints a warning line before the PNG: cut to the PNG signature. */
export function pngOffset(buf) {
  return buf.indexOf(Buffer.from([0x89, 0x50, 0x4e, 0x47]));
}

/**
 * The baseline preflights. `r` is what serve.mjs gathered:
 * { devices, echo, wifiIp, adbEnabled, adbWifi, stayOn, wakefulness, battery:{level,charging}, displays, audio, model }
 * Each check: id, label, state ok | warn | fail, evidence (a short string, never a secret).
 */
export function preflights(r) {
  const checks = [];
  const listed = (r.devices || '').split(/\r?\n/).find((l) => l.startsWith(PHONE));
  const online = !!listed && /\tdevice/.test(listed);
  checks.push({ id: 'listed', label: 'Phone known to adb over Wi-Fi', state: online ? 'ok' : 'fail',
    evidence: listed ? listed.replace(/\s+/g, ' ') : `${PHONE} not in adb devices` });
  checks.push({ id: 'answers', label: 'Phone answers a shell command', state: r.echo === 'ok' ? 'ok' : 'fail',
    evidence: r.echo === 'ok' ? `echo ok in ${r.echoMs ?? '?'} ms${r.model ? ' · ' + r.model : ''}` : (r.echoError || 'no answer') });
  checks.push({ id: 'wifi', label: `Phone on the LAN at ${PHONE_IP}`, state: r.wifiIp === PHONE_IP ? 'ok' : r.wifiIp ? 'warn' : 'fail',
    evidence: r.wifiIp ? `wlan0 ${r.wifiIp}` : 'no wlan0 address read' });
  const dbg = r.adbEnabled === '1', dbgWifi = r.adbWifi === '1';
  checks.push({ id: 'debugging', label: 'USB + wireless debugging on', state: dbg && dbgWifi ? 'ok' : dbg ? 'warn' : 'fail',
    evidence: `adb_enabled=${r.adbEnabled ?? '?'} adb_wifi_enabled=${r.adbWifi ?? '?'}` });
  const stay = Number(r.stayOn) > 0;
  checks.push({ id: 'awake', label: 'Screen wakeable (stays on while powered)', state: stay ? 'ok' : 'warn',
    evidence: `stay_on_while_plugged_in=${r.stayOn ?? '?'} · now ${r.wakefulness || '?'}` });
  const b = r.battery || {};
  checks.push({ id: 'battery', label: 'Battery', state: b.level == null ? 'fail' : b.level >= 20 || b.charging ? 'ok' : 'warn',
    evidence: b.level == null ? 'not read' : `${b.level} %${b.charging ? ', charging' : ', not charging (the glasses take the port)'}` });
  const g = glassesDisplay(r.displays || []);
  checks.push({ id: 'glasses', label: 'Glasses seen as a display', state: g ? (g.state === 'ON' ? 'ok' : 'warn') : 'fail',
    evidence: g ? `${g.product || g.label} ${g.width}×${g.height}, ${g.state}, id ${g.id}` : 'no external display: plug the glasses into the phone' });
  const mir = r.mirror, win = Number(r.glassesWindows) || 0;
  checks.push({ id: 'fed', label: 'Glasses fed with a picture (a mirror of a phone screen, or an app window of their own)', state: mir || win ? 'ok' : g ? 'warn' : 'fail',
    evidence: mir ? `MirrorRoot of display ${mir.source} "${mir.sourceName}"${win ? ` + ${win} window(s) on display ${r.glassesLogicalId}` : ''}`
      : win ? `${win} app window(s) on display ${r.glassesLogicalId} (no mirror: an app owns the glasses)` : g ? 'no mirror root and no window: the glasses may be black' : 'no glasses' });
  checks.push({ id: 'audio', label: 'Audio routed to the glasses', state: /usb_headset/i.test(r.audio || '') ? 'ok' : g ? 'warn' : 'fail',
    evidence: r.audio ? `media device ${r.audio}` : 'not read' });
  return checks;
}

export function summarize(checks) {
  const fail = checks.filter((c) => c.state === 'fail').length, warn = checks.filter((c) => c.state === 'warn').length;
  return { ok: fail === 0, fail, warn, pass: checks.length - fail - warn, total: checks.length };
}

// ---- pocket-xr (milestone 3, first candidate) ----------------------------------------------------
export const POCKETXR = {
  pkg: 'com.hayeco.flipspaces',
  helperMain: 'com.hayeco.flipspaces.platform.helper.HelperMain',
  helperName: 'pocketxr_helper',
  helperLog: '/data/local/tmp/pocketxr-helper.log',
  spaceActivity: 'com.hayeco.flipspaces/com.hayeco.flipspaces.spatial.SpaceActivity',
  settingsAction: 'com.hayeco.flipspaces.SETTINGS', // MainActivity.ACTION_SETTINGS: the phone screen with the app list, not the trackpad
};

/** `dumpsys package <pkg>`: version and uid, or null when not installed. */
export function parsePackage(dumpsysPackage) {
  const v = /versionName=(\S+)/.exec(dumpsysPackage || ''), c = /versionCode=(\d+)/.exec(dumpsysPackage || ''), u = /\b(?:appId|userId)=(\d+)/.exec(dumpsysPackage || '');
  return v ? { versionName: v[1], versionCode: Number(c?.[1] || 0), uid: Number(u?.[1] || 0) } : null;
}

/**
 * The shell line pocket-xr itself runs over Wireless debugging to start its helper (HelperLaunch.kt in its source):
 * app_process with its APK as class path, as the shell user, in its own session. From this PC's adb no pairing code is needed.
 */
export function pocketxrHelperCommand(apkPath, uid, versionCode) {
  const q = (x) => "'" + String(x).replace(/'/g, "'\\''") + "'";
  const run = `app_process -Djava.class.path=${q(apkPath)} /system/bin --nice-name=${POCKETXR.helperName} ${q(POCKETXR.helperMain)} ${q(POCKETXR.pkg)} ${uid} ${versionCode}`;
  const io = `</dev/null >${POCKETXR.helperLog} 2>&1`;
  return `pkill -f '^${POCKETXR.helperName}' >/dev/null 2>&1; : >${POCKETXR.helperLog}; ` +
    `if command -v setsid >/dev/null 2>&1; then setsid ${run} ${io} & else nohup ${run} ${io} & fi; ` +
    `pid=$!; i=0; while [ $i -lt 50 ] && ! grep -q 'helper starting' ${POCKETXR.helperLog} 2>/dev/null; do sleep 0.1; i=$((i+1)); done; echo POCKETXR_HELPER_STARTED $pid`;
}

/** The helper's log: did it start and hand its binder to the app. */
export function parseHelperLog(log) {
  const started = /helper starting: pid (\d+)/.exec(log || '');
  return { started: !!started, pid: started ? Number(started[1]) : null, handed: /binder handed to \S+ \(try \d+\): ok/.test(log || ''), panelHost: /panel host made/.test(log || '') };
}

/**
 * The panels as Android sees them: pocket-xr's helper makes one virtual display per app window, named
 * "Pocket XR: <app>" (owner com.android.shell). From `dumpsys display | grep DisplayDeviceInfo`.
 */
export function parsePocketxrPanels(dumpsysDisplay) {
  return [...(dumpsysDisplay || '').matchAll(/DisplayDeviceInfo\{"Pocket XR: ([^"]+)"/g)].map((m) => m[1]);
}

/** The panels' logical displays: `DisplayInfo{"Pocket XR: Chrome", displayId 45` → [{ name: 'Chrome', id: 45 }] (one per window; a name may repeat). */
export function parsePanelDisplays(dumpsysDisplay) {
  const seen = new Set(), out = [];
  for (const m of (dumpsysDisplay || '').matchAll(/DisplayInfo\{"Pocket XR: ([^"]+)", displayId (\d+)/g)) {
    const id = Number(m[2]); if (seen.has(id)) continue; seen.add(id); out.push({ name: m[1], id });
  }
  return out;
}

/** pocket-xr's own perf line names how many app panels the Space draws: "prepare: N panel copies". */
export function parsePanels(logcat) {
  const m = [...(logcat || '').matchAll(/prepare: (\d+) panel copies/g)];
  return m.length ? Number(m.at(-1)[1]) : null;
}

// ---- the phone's screen as uiautomator dumps it -------------------------------------------------
/** `uiautomator dump` XML → the labelled nodes with their bounds and centres; nodes without a size are dropped. */
export function parseUiNodes(xml) {
  const nodes = [];
  for (const m of (xml || '').matchAll(/<node\b[^>]*>/g)) {
    const n = m[0];
    const attr = (k) => { const a = new RegExp(` ${k}="([^"]*)"`).exec(n); return a ? a[1].replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&') : ''; };
    const b = /bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/.exec(n);
    if (!b) continue;
    const [x1, y1, x2, y2] = b.slice(1, 5).map(Number);
    if (x2 <= x1 || y2 <= y1) continue;
    nodes.push({ text: attr('text'), desc: attr('content-desc'), cls: attr('class').split('.').pop(), clickable: attr('clickable') === 'true', checkable: attr('checkable') === 'true', checked: attr('checked') === 'true', bounds: [x1, y1, x2, y2], center: [(x1 + x2) >> 1, (y1 + y2) >> 1] });
  }
  return nodes;
}

/** The first node whose text or content-desc equals `label` (case-insensitive), optionally of one class (e.g. EditText). */
export function uiNode(nodes, label, cls) {
  const want = String(label).toLowerCase();
  return nodes.find((n) => (!cls || n.cls === cls) && (n.text.toLowerCase() === want || n.desc.toLowerCase() === want)) || null;
}

/**
 * pocket-xr's "Open an app on the glasses" list (its settings screen, under Advanced): the search field, then one row per
 * app = a label line over its package name. Returns the row to tap for `label` (exact, case-insensitive) or, when
 * `label` is empty, the first row under the field; null when the list is not on the screen.
 */
export function pocketxrAppRow(nodes, label) {
  const field = nodes.find((n) => n.cls === 'EditText');
  if (!field) return null;
  const below = nodes.filter((n) => n.cls === 'TextView' && n.bounds[1] >= field.bounds[3]);
  const isPkg = (t) => /^[a-z][\w]*(\.[\w]+)+$/i.test(t);
  const rows = [];
  for (let i = 0; i + 1 < below.length; i++) if (!isPkg(below[i].text) && isPkg(below[i + 1].text)) rows.push({ label: below[i].text, pkg: below[i + 1].text, center: below[i].center });
  if (!label) return rows[0] || null;
  const want = String(label).toLowerCase();
  return rows.find((r) => r.label.toLowerCase() === want) || rows.find((r) => r.label.toLowerCase().startsWith(want)) || null;
}

/** pocket-xr's answer to a tap on that list, read from its snackbar: what route it took, in its own words. */
export function pocketxrLaunchMessage(nodes) {
  const texts = nodes.map((n) => n.text).filter(Boolean);
  const said = texts.find((t) => /as a panel|Plug in the glasses|would not open the Space|opens? on the glasses|refused|Opening the Space/i.test(t)) || null;
  return { message: said, panel: !!said && /as a panel/i.test(said), noGlasses: !!said && /Plug in the glasses/i.test(said) };
}

// ---- pocket-xr's Menu sliders (New windows size / distance) ------------------------------------------
/**
 * The two slider rows of pocket-xr's Menu → Windows and glasses, read off their labels: "New windows size: 100 %" is a
 * 0–100 slider over 50–200 % in steps of 5; "New windows distance: 1.4 m" one over 0.5–5 m in steps of 0.1 (its
 * NewWindowSize.kt). Returns { kind, value, pos } or null.
 */
export function parseMenuSlider(label) {
  const t = String(label || '');
  let m = /size:\s*(\d+)\s*%/i.exec(t);
  if (m) { const v = Number(m[1]); return { kind: 'size', value: v, pos: Math.round((Math.min(200, Math.max(50, v)) - 50) * 100 / 150) }; }
  m = /distance:\s*([\d.]+)\s*m/i.exec(t);
  if (m) { const v = Number(m[1]); return { kind: 'distance', value: v, pos: Math.round((Math.min(5, Math.max(0.5, v)) - 0.5) * 100 / 4.5) }; }
  return null;
}
/** The value a slider position gives back: size in 5 % steps, distance in 0.1 m steps. */
export function menuSliderValue(kind, pos) {
  const p = Math.min(100, Math.max(0, pos));
  if (kind === 'size') return Math.min(200, Math.max(50, Math.round((50 + p * 1.5) / 5) * 5));
  return Math.min(5, Math.max(0.5, Math.round((0.5 + p * 0.045) * 10) / 10));
}
/**
 * Where to tap a slider for position `pos` (0–100): its touch maps x over the view's width less 20 dp of padding each
 * side (SpeedSlider.at: (x − pad) / span × 100, truncated), so the tap lands half a step past the exact spot.
 */
export function menuSliderTapX(bounds, pos, padPx) {
  const [x1, , x2] = bounds, span = Math.max(1, x2 - x1 - 2 * padPx);
  return Math.round(x1 + padPx + span * (Math.min(100, Math.max(0, pos)) + 0.5) / 100);
}
/** The slider view right under its label row: the wide, short node whose top sits within 200 px below the label. */
export function sliderUnder(nodes, label) {
  if (!label) return null;
  return nodes.find((n) => n !== label && n.bounds[1] >= label.bounds[3] - 5 && n.bounds[1] <= label.bounds[3] + 200 && n.bounds[2] - n.bounds[0] > 600 && n.bounds[3] - n.bounds[1] >= 60 && n.bounds[3] - n.bounds[1] <= 220 && !n.text && !n.desc) || null;
}
