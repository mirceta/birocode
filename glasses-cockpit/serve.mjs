// Glasses cockpit — a small local app: the XREAL One Pro on the Honor Magic V2, driven from this PC
// over Wi-Fi ADB. Node built-ins only; loopback on both stacks; relative URLs (the harness proxies it
// under a sub-path). Anything that acts on the phone needs the `x-cockpit: 1` header.
//
// Run:  node serve.mjs        (port 5332)   or   wscript launch-detached.vbs
// Data (the experiment log) lives outside the repo: %APPDATA%\ClaudeWeb\glasses-cockpit\log.json

import { createServer } from 'node:http';
import { connect as tcpConnect } from 'node:net';
import { networkInterfaces } from 'node:os';
import { execFile } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, normalize } from 'node:path';
import { createSetupRunner } from './glasses-setup.mjs';
import { HARNESS_PORT, CHROME, TAILSCALE_PKG, screenPlan, parseIp4, pickRoute, phoneTailscaleIp, pcTailscaleIp, harnessGate, deskUrls, harnessTargets, screenOf, deskPreflights, summarizeDesk } from './desk-lib.mjs';
import { PHONE, parseDisplays, glassesDisplay, phoneDisplay, parseBattery, parseAudioDevice, parseWifiIp, parseWakefulness, parseMirror, parseGlassesLogicalId, parseProjectionLog, pngOffset, preflights, summarize, POCKETXR, parsePackage, pocketxrHelperCommand, parseHelperLog, parsePanels, parsePocketxrPanels, parsePanelDisplays, parseUiNodes, uiNode, pocketxrAppRow, pocketxrLaunchMessage, parseMenuSlider, menuSliderValue, menuSliderTapX, sliderUnder } from './glasses-lib.mjs';

const ROOT = dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 5332;
const DATA_DIR = process.env.GLASSES_DATA || join(process.env.APPDATA || ROOT, 'ClaudeWeb', 'glasses-cockpit');
const LOG = join(DATA_DIR, 'log.json');
const SETUP = join(DATA_DIR, 'setup.json');
const ADB = process.env.ADB || [
  join(process.env.LOCALAPPDATA || '', 'Android', 'Sdk', 'platform-tools', 'adb.exe'),
  'adb',
].find((p) => p === 'adb' || existsSync(p));

// ---- adb ------------------------------------------------------------------------------------
function adb(args, { timeout = 8000, binary = false, serial = PHONE } = {}) {
  const full = serial ? ['-s', serial, ...args] : args;
  return new Promise((resolve) => {
    const t0 = Date.now();
    execFile(ADB, full, { timeout, maxBuffer: 64 * 1024 * 1024, encoding: binary ? 'buffer' : 'utf8', windowsHide: true },
      (err, stdout, stderr) => resolve({ ok: !err, out: stdout, err: err ? (String(stderr || '').trim() || err.message) : '', ms: Date.now() - t0 }));
  });
}
const sh = (cmd, o) => adb(['shell', cmd], o).then((r) => (r.ok ? String(r.out).trim() : ''));

// ---- the Harness desk ----------------------------------------------------------------------
const SELF_REPO = process.env.HARNESS_SELF_REPO || 'c7a98bafdf4d433d990f870a0eda8725';   // the birocode agent's repo: its Management dashboard
const CDP_PORT = 9333;
let deskRecentredAt = 0;   // when the Operator's "I have them on" Recentre was pressed in this run (0 = not yet)
// The desk's own settings: how big the two screens are, and when the Operator last said the glasses' own settings are right.
const DESK_FILE = join(DATA_DIR, 'desk.json');
const SIZES = { asis: 0, both: 100, big: 150, full: 200, huge: 250 };   // 0 = the cockpit leaves size and distance alone (set by hand in pocket-xr)   // % of pocket-xr's default window: both in view · bigger · one fills the view · larger than the view
const deskSettings = () => { try { return { size: 0, ...JSON.parse(readFileSync(DESK_FILE, 'utf8')) }; } catch { return { size: 0 }; } };
const saveDesk = (patch) => { const s = { ...deskSettings(), ...patch }; mkdirSync(DATA_DIR, { recursive: true }); writeFileSync(DESK_FILE, JSON.stringify(s, null, 2)); return s; };
const httpJson = async (url, ms = 4000) => { const c = new AbortController(); const t = setTimeout(() => c.abort(), ms); try { const r = await fetch(url, { signal: c.signal }); return { status: r.status, body: await r.json().catch(() => null) }; } catch { return { status: 0, body: null }; } finally { clearTimeout(t); } };

/** Everything the desk's preflights need. `light`: skip the slower probes (Chrome's socket, pocket-xr, glasses). */
async function deskFacts({ light = false } = {}) {
  const pcAddrs = Object.entries(networkInterfaces()).flatMap(([iface, list]) => (list || []).filter((x) => x.family === 'IPv4' && !x.internal).map((x) => ({ iface, ip: x.address, prefix: Number(String(x.cidr || '').split('/')[1]) || 24 })));
  const [echo, ipOut, pkgs, bat, local] = await Promise.all([sh('echo ok'), sh('ip -4 addr'), sh(`pm list packages | grep -E "${CHROME}$|${TAILSCALE_PKG}$|${POCKETXR.pkg}$"`), sh('dumpsys battery'), httpJson(`http://127.0.0.1:${HARNESS_PORT}/api/health`)]);
  const phoneAddrs = parseIp4(ipOut), route = pickRoute({ phoneAddrs, pcAddrs });
  const b = parseBattery(bat);
  const f = { phoneOnline: echo === 'ok', battery: echo === 'ok' ? b.level : null, charging: b.charging, harnessLocal: local.status === 200, route,
    pcTailscale: pcTailscaleIp(pcAddrs), phoneTailscale: phoneTailscaleIp(phoneAddrs), phoneTailscaleInstalled: pkgs.includes(TAILSCALE_PKG), pcTailscaleInstalled: existsSync(TAILSCALE_EXE), chrome: pkgs.includes(CHROME), pocketxr: pkgs.includes(POCKETXR.pkg) };
  if (route.kind) {
    // the phone itself asks the harness: this is the request the glasses' Chrome will make
    const out = await sh(`curl -s -m 5 -w "\\n%{http_code}" ${route.base}/api/health`, { timeout: 9000 });
    const lines = out.split(/\r?\n/); f.gateCode = Number(lines.pop()) || 0; f.gateBody = lines.join(' ');
  }
  if (!light) {
    const [sock, disp, ver] = await Promise.all([sh('grep -c "@chrome_devtools_remote" /proc/net/unix'), sh('dumpsys display | grep DisplayDeviceInfo'), sh(`dumpsys package ${CHROME} | grep -m1 versionName=`)]);
    f.devtools = Number(sock) > 0; f.chromeVersion = (ver.match(/versionName=(\S+)/) || [])[1] || '';
    const g = glassesDisplay(parseDisplays(disp)); f.glasses = g ? `${g.product} ${g.width}×${g.height}` : null;
  }
  return f;
}

/** Chrome's tabs on the phone, through its debugging socket forwarded over ADB. */
async function cdpTargets() {
  const fw = await adb(['forward', `tcp:${CDP_PORT}`, 'localabstract:chrome_devtools_remote']);
  if (!fw.ok) return { ok: false, error: 'adb forward to Chrome\'s debugging socket failed: ' + fw.err };
  const r = await httpJson(`http://127.0.0.1:${CDP_PORT}/json`);
  return Array.isArray(r.body) ? { ok: true, targets: r.body } : { ok: false, error: 'Chrome\'s debugging socket does not answer (is Chrome open on the phone?)' };
}
/** One command to one tab over its debugging WebSocket. */
function cdpSend(target, method, params = {}, ms = 8000) {
  return new Promise((resolve) => {
    let done = false; const fin = (v) => { if (done) return; done = true; clearTimeout(t); try { ws.close(); } catch { /* closed */ } resolve(v); };
    const ws = new WebSocket(target.webSocketDebuggerUrl.replace(/^ws:\/\/[^/]+/, `ws://127.0.0.1:${CDP_PORT}`));
    const t = setTimeout(() => fin({ ok: false, error: 'no answer from the tab' }), ms);
    ws.onopen = () => ws.send(JSON.stringify({ id: 1, method, params }));
    ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id === 1) fin(m.error ? { ok: false, error: m.error.message } : { ok: true, result: m.result }); };
    ws.onerror = () => fin({ ok: false, error: 'could not open the tab\'s debugging socket' });
  });
}
const PAGE_PROBE = `(async () => { let h = 0; try { h = (await fetch('/api/health', { cache: 'no-store' })).status; } catch (e) { h = -1; } const text = (document.body ? document.body.innerText : '').trim(); const unauth = text.length < 400 && /Unauthorized|log in or supply/i.test(text); return JSON.stringify({ login: !!document.querySelector('input[type=password]'), unauth, rendered: !unauth && text.length > 20 && document.querySelectorAll('body *').length > 15, health: h, width: innerWidth, height: innerHeight, title: document.title }); })()`;
/** The harness pages open in Chrome, each with what it shows: which screen's page, login or not, rendered, can it call the harness. */
async function deskPages() {
  const f = await deskFacts({ light: true }); const urls = deskUrls(f.route.base, SELF_REPO);
  if (!urls) return { ok: false, error: f.route.why };
  const t = await cdpTargets(); if (!t.ok) return t;
  const pages = [];
  for (const tg of harnessTargets(t.targets, f.route.base)) {
    const r = await cdpSend(tg, 'Runtime.evaluate', { expression: PAGE_PROBE, awaitPromise: true, returnByValue: true });
    let info = {}; try { info = JSON.parse(r.result?.result?.value || '{}'); } catch { /* not ready */ }
    pages.push({ id: tg.id, url: tg.url, screen: screenOf(tg.url, urls), title: info.title || tg.title, login: !!info.login, unauth: !!info.unauth, rendered: !!info.rendered, health: info.health ?? 0, width: info.width || 0, height: info.height || 0 });
  }
  return pages.length ? { ok: true, pages, urls } : { ok: false, error: 'no harness page is open in Chrome on the phone' };
}
/**
 * Screen n's harness page into the n-th Chrome window of the Space (by display id, lowest first). First the
 * Android way: a VIEW intent to Chrome on that window's display. If no tab shows the page afterwards, the
 * debugging way: a tab that is not yet a desk page is sent there. `swap` opens the OTHER page instead.
 */
const TAILSCALE_EXE = 'C:\\Program Files\\Tailscale\\tailscale-ipn.exe';
const runPc = (file, args, timeout) => new Promise((res) => execFile(file, args, { timeout, windowsHide: true, maxBuffer: 8 * 1024 * 1024 }, (err, out, e2) => res({ ok: !err, out: String(out || ''), err: String(e2 || err?.message || '') })));
/** The repairs behind the Fix buttons of the preflight table. Installing and switching on; signing in stays the Operator's. */
async function deskFix(id) {
  if (id === 'tsPc') {
    if (!existsSync(TAILSCALE_EXE)) {
      const r = await runPc('winget', ['install', '--id', 'Tailscale.Tailscale', '-e', '--silent', '--accept-source-agreements', '--accept-package-agreements'], 420000);
      if (!existsSync(TAILSCALE_EXE)) return { ok: false, error: 'Tailscale did not install: ' + (r.err || r.out).trim().split(/\r?\n/).filter(Boolean).slice(-2).join(' / ') };
    }
    execFile('cmd', ['/c', 'start', '', TAILSCALE_EXE], { windowsHide: true }, () => {});
    return { ok: true, note: 'Tailscale is installed and opened on this PC. Sign in from its tray icon with your account; this row turns green by itself.' };
  }
  if (id === 'tsPhone') {
    const pkgs = await sh('pm list packages ' + TAILSCALE_PKG);
    if (!pkgs.includes(TAILSCALE_PKG)) { await sh(`input -d 0 keyevent KEYCODE_WAKEUP; am start --display 0 -a android.intent.action.VIEW -d 'market://details?id=${TAILSCALE_PKG}' >/dev/null 2>&1`); return { ok: true, note: 'The Play Store is open on Tailscale on the phone: press Install, open it, sign in with the same account.' }; }
    await sh(`am broadcast -a ${TAILSCALE_PKG}.CONNECT_VPN -n ${TAILSCALE_PKG}/.IPNReceiver >/dev/null 2>&1; sleep 5`, { timeout: 15000 });
    const on = phoneTailscaleIp(parseIp4(await sh('ip -4 addr')));
    if (on) return { ok: true, note: `Tailscale is on: the phone is ${on}` };
    await sh(`monkey -p ${TAILSCALE_PKG} -c android.intent.category.LAUNCHER 1 >/dev/null 2>&1`);
    return { ok: true, note: 'Tailscale is open on the phone: sign in / switch it on there.' };
  }
  return { ok: false, error: 'no repair for ' + id };
}

async function openHarnessPage(n, { swap = false } = {}) {
  const f = await deskFacts({ light: true }); const urls = deskUrls(f.route.base, SELF_REPO);
  if (!urls) return { ok: false, error: f.route.why };
  const want = urls[swap ? (n === 1 ? 2 : 1) : n]; if (!want) return { ok: false, error: 'screen 1 or 2' };
  await reviveClosedPanels('Chrome');
  // "Side by side" puts the first-made window on the RIGHT (seen 26 Dec 17:55: display 74 right, 75 left). Screen 1 = the left one = the newer window.
  let wins = []; for (let i = 0; i < 5 && wins.length < 2; i++) { if (i) await pause(1500); wins = (await panelDisplays('Chrome')).sort((a, b) => b.id - a.id); }   // arranging rebuilds the windows: give them a moment
  const win = wins[n - 1];
  if (!win) return { ok: false, error: `no Chrome window ${n} in the Space (${wins.length} there)` };
  await sh(`am start --display ${win.id} -a android.intent.action.VIEW -d '${want.url}' -p ${CHROME} >/dev/null 2>&1; sleep 3`, { timeout: 12000 });
  let t = await cdpTargets();
  const has = () => t.ok && t.targets.some((x) => x.type === 'page' && String(x.url).startsWith(want.url));
  if (has()) return { ok: true, note: `${want.name} opened in Chrome window ${n} (display ${win.id}) by an Android intent` };
  if (!t.ok) return { ok: true, note: `${want.name} sent to Chrome window ${n} (display ${win.id}); not checked: ${t.error}` };
  const free = t.targets.filter((x) => x.type === 'page' && !screenOf(x.url, urls))[0] || t.targets.filter((x) => x.type === 'page')[n - 1];
  if (!free) return { ok: false, error: 'Chrome has no tab to send to the harness' };
  const nav = await cdpSend(free, 'Page.navigate', { url: want.url });
  await new Promise((r) => setTimeout(r, 2500)); t = await cdpTargets();
  return nav.ok && has() ? { ok: true, note: `${want.name} opened by steering a Chrome tab (the intent did not land); which window it is in is for your eyes` } : { ok: false, error: `could not open ${want.name}: ${nav.error || 'the tab did not go there'}` };
}

async function gather() {
  const devices = (await adb(['devices'], { serial: null })).out || '';
  const echo = await adb(['shell', 'echo', 'ok']);
  const r = { devices, echo: echo.ok ? String(echo.out).trim() : '', echoMs: echo.ms, echoError: echo.err };
  if (r.echo === 'ok') {
    const [model, wifi, adbEnabled, adbWifi, stayOn, power, batt, disp, audio, sf, logical] = await Promise.all([
      sh('getprop ro.product.manufacturer; getprop ro.product.model'),
      sh('ip -4 addr show wlan0'),
      sh('settings get global adb_enabled'),
      sh('settings get global adb_wifi_enabled'),
      sh('settings get global stay_on_while_plugged_in'),
      sh('dumpsys power | grep mWakefulness='),
      sh('dumpsys battery'),
      sh('dumpsys display | grep DisplayDeviceInfo'),
      sh('dumpsys audio | grep -m1 Devices:'),
      sh("dumpsys SurfaceFlinger | grep -E 'MirrorRoot|\\(Mirroring\\)'"),
      sh("dumpsys display | grep -oE 'DisplayInfo\\{\"HDMI screen\", displayId [0-9]+' | head -1"),
    ]);
    const glassesLogicalId = parseGlassesLogicalId(logical);
    const glassesWindows = glassesLogicalId == null ? 0 : Number(await sh(`dumpsys window windows | grep -c 'mDisplayId=${glassesLogicalId}'`)) || 0;
    Object.assign(r, { model: model.replace(/\s+/g, ' '), wifiIp: parseWifiIp(wifi), adbEnabled, adbWifi, stayOn, wakefulness: parseWakefulness(power),
      battery: parseBattery(batt), displays: parseDisplays(disp), audio: parseAudioDevice(audio), mirror: parseMirror(sf), glassesLogicalId, glassesWindows });
  } else {
    Object.assign(r, { displays: [], battery: {} });
  }
  return r;
}

async function state() {
  const r = await gather();
  const checks = preflights(r);
  return { at: new Date().toISOString(), phone: PHONE, adb: ADB, model: r.model || '', wifiIp: r.wifiIp || '', battery: r.battery, wakefulness: r.wakefulness || '',
    displays: r.displays, glasses: glassesDisplay(r.displays), phoneScreen: phoneDisplay(r.displays), audio: r.audio || '', mirror: r.mirror || null, checks, summary: summarize(checks) };
}

// ---- projection mode (Honor's wired-projection sheet, driven by taps on the cover screen) ------------
// The sheet is a system window of com.hihonor.desktop.explorer; there is no settings key or public intent
// for the mode (checked 26 Dec: `settings list` unchanged across a switch, the switch goes through the
// hwPcManager service). So the button does what a thumb does. Coordinates are for the cover screen (1060×2376).
const PROJ_GREP = "grep -E 'ControlPanelService: Set projection mode|desktopModeChanged calling'";
async function projectionState() {
  const [sf, log, props] = await Promise.all([
    sh("dumpsys SurfaceFlinger | grep -E 'MirrorRoot|\\(Mirroring\\)'"),
    sh(`logcat -d | ${PROJ_GREP} | tail -20`, { timeout: 20000 }),
    sh("getprop | grep -E 'hw.pc.display|hw.pc.cast.mode|sys.desktop.mode|mscw.pc.casting.displayid'"),
  ]);
  const list = props.split(/\r?\n/).filter(Boolean);
  // the live word, not the log's: Honor sets sys.desktop.mode while its desktop owns the glasses (the log empties when logcat rotates)
  const desktopNow = list.some((l) => /sys\.desktop\.mode\]: \[1\]/.test(l));
  return { mirror: parseMirror(sf), log: parseProjectionLog(log), props: list, desktopNow };
}
async function setProjection(mode) {
  // Honor's "Wired screen projection" sheet, reached from the casting notification's gear. Every tap is on a node found
  // in a UI dump — a fixed tap map once opened a notification instead (26 Dec 15:39) — and the result is read from the
  // live property sys.desktop.mode, not the log.
  const disp = parseDisplays(await sh('dumpsys display | grep DisplayDeviceInfo'));
  const g = glassesDisplay(disp);
  if (!g) return { ok: false, error: 'the phone sees no glasses display; plug them in first' };
  const want = mode === 'desktop';
  const before = await projectionState();
  if (before.desktopNow === want) return { ok: true, requested: mode, ended: mode, already: true, mirror: before.mirror, glasses: g };
  const find = (nodes, re) => nodes.find((n) => re.test(n.text) || re.test(n.desc)) || null;
  await sh('input keyevent KEYCODE_WAKEUP; wm dismiss-keyguard; cmd statusbar expand-notifications; sleep 2');
  let nodes = await uiDump();
  const banner = find(nodes, /screen casting|screen projection|projection mode/i);
  const gear = banner && nodes.find((n) => n.clickable && n !== banner && n.bounds[0] > banner.bounds[2] - 40 && n.bounds[1] < banner.bounds[3] && n.bounds[3] > banner.bounds[1]);
  if (!banner || !gear) {
    await sh('cmd statusbar collapse');
    return { ok: false, error: 'the casting notification (with its gear) is not in the shade — it is there while the glasses are plugged in; unplug and replug them, then retry', seen: nodes.map((n) => n.text || n.desc).filter(Boolean).slice(0, 12) };
  }
  await tapAt(gear.center); await pause(1800); nodes = await uiDump();
  const row = find(nodes, /^projection mode$/i);
  if (!row) { await sh('input -d 0 keyevent KEYCODE_BACK; cmd statusbar collapse'); return { ok: false, error: 'the projection sheet did not open ("Projection mode" row not found)', seen: nodes.map((n) => n.text || n.desc).filter(Boolean).slice(0, 12) }; }
  await tapAt(row.center); await pause(1500); nodes = await uiDump();
  const choice = find(nodes, want ? /^desktop mode$/i : /^mirroring mode$/i) || find(nodes, want ? /desktop mode/i : /mirroring/i);
  if (!choice) { await sh('input -d 0 keyevent KEYCODE_BACK; input -d 0 keyevent KEYCODE_BACK; cmd statusbar collapse'); return { ok: false, error: `no "${want ? 'Desktop mode' : 'Mirroring mode'}" choice in the sheet`, seen: nodes.map((n) => n.text || n.desc).filter(Boolean).slice(0, 12) }; }
  await tapAt(choice.center); await pause(7000);
  // a refusal leaves a dialog ("Desktop mode is not supported") with an OK button: dismiss it so the phone is usable
  const dlg = await sh("dumpsys window windows | grep -c 'com.hihonor.desktop.explorer'");
  let refused = false;
  if (Number(dlg) > 0) { const okBtn = find(await uiDump(), /^ok$/i); if (okBtn) await tapAt(okBtn.center); refused = true; await pause(1000); }
  await sh('cmd statusbar collapse');
  const after = await projectionState();
  const ended = after.desktopNow ? 'desktop' : 'mirroring';
  return { ok: ended === mode, requested: mode, ended, refused: refused || (want && ended !== 'desktop'), dialogDismissed: Number(dlg) > 0, mirror: after.mirror, glasses: glassesDisplay(parseDisplays(await sh('dumpsys display | grep DisplayDeviceInfo'))) };
}

// ---- the experiment log ---------------------------------------------------------------------
function readLog() { try { return JSON.parse(readFileSync(LOG, 'utf8')); } catch { return []; } }
function appendLog(entry) {
  mkdirSync(DATA_DIR, { recursive: true });
  const log = readLog(); log.push({ at: new Date().toISOString(), ...entry }); writeFileSync(LOG, JSON.stringify(log, null, 2)); return log;
}

// ---- pocket-xr (milestone 3, first candidate) -----------------------------------------------------
// Installed over adb from its GitHub release (v1.9.2, SHA-256 checked). Its helper is the shell line the app itself
// would run over Wireless debugging; run from this PC's adb it needs no pairing code. The Space is the app's own
// activity on the glasses display; its app windows are "panels" (virtual displays the helper makes).
async function pocketxrState() {
  const pkg = parsePackage(await sh(`dumpsys package ${POCKETXR.pkg} | grep -E 'versionName=|versionCode=|appId='`));
  if (!pkg) return { installed: false };
  const [helperLog, ps, win, perf, disp] = await Promise.all([
    sh(`grep -E 'helper starting|binder handed|panel host made' ${POCKETXR.helperLog} 2>/dev/null | tail -3`),
    sh(`pgrep -f '^${POCKETXR.helperName}'`),
    sh("dumpsys window windows | grep -E '^ *Window #[0-9]+ Window\\{[^}]*flipspaces' | grep -oE 'Window\\{[^}]*flipspaces[^}]*\\}'"),   // real window entries only: a closed Space is still NAMED elsewhere in the dump (26 Dec: "already open" while the glasses showed the phone)
    sh("logcat -d | grep -E 'FlipSpaces/Space: perf' | tail -1", { timeout: 25000 }),
    sh('dumpsys display | grep DisplayDeviceInfo'),
  ]);
  const windows = win.split(/\r?\n/).filter(Boolean).map((w) => /flipspaces\/[\w.]*\.(\w+)\}?/.exec(w)?.[1] || w);
  const g = glassesDisplay(parseDisplays(disp));
  return { installed: true, ...pkg, helper: { ...parseHelperLog(helperLog), running: !!ps.trim(), pid: Number(ps.trim().split(/\s+/)[0]) || null },
    spaceOpen: windows.includes('SpaceActivity'), windows, panelNames: parsePocketxrPanels(disp), panels: parsePocketxrPanels(disp).length || parsePanels(perf), glasses: g };
}
async function pocketxrHelperStart() {
  const pkg = parsePackage(await sh(`dumpsys package ${POCKETXR.pkg} | grep -E 'versionName=|versionCode=|appId='`));
  if (!pkg) return { ok: false, error: 'pocket-xr is not installed' };
  const apk = (await sh(`pm path ${POCKETXR.pkg}`)).split(/\r?\n/)[0].replace(/^package:/, '');
  const out = await sh(pocketxrHelperCommand(apk, pkg.uid, pkg.versionCode), { timeout: 20000 });
  await new Promise((r) => setTimeout(r, 1500));
  const log = parseHelperLog(await sh(`cat ${POCKETXR.helperLog}`));
  return { ok: log.handed, out: out.trim(), ...log };
}
async function pocketxrStart() {
  // the app on the phone (its Space opens on the glasses by itself when they are plugged in and the helper answers)
  const launcher = (await sh(`cmd package resolve-activity --brief -c android.intent.category.LAUNCHER ${POCKETXR.pkg} | tail -1`)).trim();
  await sh(`input keyevent KEYCODE_WAKEUP; am start --display 0 -n ${launcher} >/dev/null 2>&1; sleep 3`); // --display 0: a bare start lands the trackpad on the glasses
  const helper = await pocketxrHelperStart();
  await new Promise((r) => setTimeout(r, 4000));
  let st = await pocketxrState(), pressed = false;
  // The Space does not always open by itself (seen 26 Dec 17:09 after the projection switch: the trackpad says
  // "Your glasses are connected." with a button "Open the Space"). Press it.
  if (!st.spaceOpen) {
    const btn = uiNode(await trackpad(), 'Open the Space');
    if (btn) { await tapAt(btn.center); pressed = true; for (let i = 0; i < 5 && !st.spaceOpen; i++) { await pause(2000); st = await pocketxrState(); } }
  }
  return { ok: st.spaceOpen && helper.ok, helper, pressed, ...st };
}

// The phone's screen as uiautomator sees it (labels + bounds); the glasses display is left alone.
/** The phone screen's UI nodes. `--windows` dumps every display: a plain dump follows input focus, which sits on pocket-xr's Space on the glasses once it is up and then shows nothing of the phone (14:37). Only display 0 is parsed. */
const uiDump = async () => {
  const xml = await sh('uiautomator dump --windows /sdcard/ui.xml >/dev/null 2>&1; cat /sdcard/ui.xml', { timeout: 20000 });
  const m = /<display id="0">([\s\S]*?)<\/display>/.exec(xml);
  return parseUiNodes(m ? m[1] : xml);
};
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const tapAt = ([x, y]) => sh(`input -d 0 tap ${x} ${y}`);
/**
 * Puts an app into the Space as a panel the way a finger would: pocket-xr's settings screen on the PHONE's display
 * (a bare `am start` lands its trackpad on the glasses, over the Space — learnt 26 Dec), Advanced, "Open an app on
 * the glasses", the search field, the first matching row. The answer is pocket-xr's own snackbar.
 */
async function pocketxrPanel(app, { second = false } = {}) {
  const label = String(app || '').trim().slice(0, 60);
  if (!label) return { ok: false, error: 'name the app (its launcher label, e.g. Chrome)' };
  const LANDMARKS = ['Pocket XR', 'Your Space', 'Advanced', 'Open an app on the glasses', 'Check for updates', 'Spatial windows'];
  const swipe = async (from, to) => { await sh(`input -d 0 swipe 530 ${from} 530 ${to} 400`); await pause(1100); return uiDump(); };
  await sh(`input keyevent KEYCODE_WAKEUP; am start --display 0 -a ${POCKETXR.settingsAction} -n ${POCKETXR.pkg}/.MainActivity >/dev/null 2>&1`);
  await pause(2500);
  let nodes = await uiDump();
  const onSettings = () => LANDMARKS.some((l) => uiNode(nodes, l));
  // a sub-screen of pocket-xr left open (head tracking, Spatial windows…) sits over the settings screen: Back out of it
  for (let i = 0; i < 3 && !onSettings() && uiNode(nodes, 'Back'); i++) { await sh('input -d 0 keyevent KEYCODE_BACK'); await pause(1300); nodes = await uiDump(); }
  const deny = uiNode(nodes, "Don't allow"); if (deny) { await tapAt(deny.center); await pause(1200); nodes = await uiDump(); }
  if (!onSettings()) return { ok: false, error: 'pocket-xr\'s settings screen did not open on the phone', seen: nodes.map((n) => n.text || n.desc).filter(Boolean).slice(0, 6) };
  for (let i = 0; i < 6 && !uiNode(nodes, 'Advanced'); i++) nodes = await swipe(2100, 500);
  if (!uiNode(nodes, 'Advanced')) return { ok: false, error: 'no Advanced card on pocket-xr\'s settings screen' };
  if (!uiNode(nodes, 'Open an app on the glasses')) {
    // the card is folded: open it (a tap on an open one folds it, so check and tap once more if needed)
    await tapAt(uiNode(nodes, 'Advanced').center); await pause(1500); nodes = await uiDump();
    if (!uiNode(nodes, 'Open an app on the glasses')) nodes = await swipe(2100, 1100);
    if (!uiNode(nodes, 'Open an app on the glasses') && uiNode(nodes, 'Advanced')) { await tapAt(uiNode(nodes, 'Advanced').center); await pause(1500); nodes = await swipe(2100, 1100); }
  }
  let field = nodes.find((n) => n.cls === 'EditText');
  for (let i = 0; i < 2 && !field; i++) { nodes = await swipe(2100, 1100); field = nodes.find((n) => n.cls === 'EditText'); }
  if (!field) return { ok: false, error: 'the "Open an app on the glasses" search field is not on the screen' };
  let row = pocketxrAppRow(nodes, label);
  if (!row || field.text.toLowerCase() !== label.toLowerCase()) {
    // clear the field (its ✕ when it holds text, else backspaces), then the query (input text takes %s for a space)
    const clear = uiNode(nodes, '✕');
    if (clear) { await tapAt(clear.center); await pause(900); nodes = await uiDump(); field = nodes.find((n) => n.cls === 'EditText') || field; }
    else if (field.text && field.text !== 'Search apps') { await tapAt(field.center); await sh(`input keyevent KEYCODE_MOVE_END; i=0; while [ $i -lt ${field.text.length + 2} ]; do input keyevent KEYCODE_DEL; i=$((i+1)); done`, { timeout: 30000 }); }
    await tapAt(field.center); await pause(600);
    await sh(`input text '${label.replace(/'/g, '').replace(/ /g, '%s')}'`); await pause(2000);
    await sh('input -d 0 keyevent KEYCODE_BACK'); await pause(700); // the keyboard away, so the rows under the field are on the screen
    nodes = await uiDump();
    row = pocketxrAppRow(nodes, label);
    // the rows are under the field, often below the screen's edge: bring them up (the field must stay visible for the parser)
    for (let i = 0; i < 2 && !row && nodes.find((n) => n.cls === 'EditText'); i++) { nodes = await swipe(2000, 1400); row = pocketxrAppRow(nodes, label); }
  }
  if (!row) return { ok: false, error: `no app named "${label}" in pocket-xr's list`, query: label, field: (nodes.find((n) => n.cls === 'EditText') || {}).text, under: nodes.filter((n) => n.cls === 'TextView').map((n) => n.text).slice(-6) };
  const before = parsePocketxrPanels(await sh('dumpsys display | grep DisplayDeviceInfo'));
  await tapAt(row.center); await pause(1500);
  const said = pocketxrLaunchMessage(await uiDump());
  await pause(2500);
  const st = await pocketxrState();
  // the proof is Android's: a new virtual display "Pocket XR: <app>" owned by the helper (the snackbar is often gone by now)
  const made = st.panelNames.filter((n) => !before.includes(n));
  const grew = st.panelNames.length > before.length; // a second window of the same app repeats its name: count it
  return { ok: made.length > 0 || grew || said.panel, app: row.label, pkg: row.pkg, ...said, made, grew, second, spaceOpen: st.spaceOpen, panels: st.panels, panelNames: st.panelNames, glasses: st.glasses };
}

/** pocket-xr's trackpad on the phone's screen (display 0), its nodes dumped. The bar's keys are found by their labels, not fixed taps: a banner at the top shifts the layout. */
/** pocket-xr's Menu is a drawer over the trackpad. Back does not close it (26 Dec: Back went to the Chrome window in the
 * glasses and closed its page; the drawer stayed, and every later key press landed on it). A tap beside it closes it. */
const MENU_MARKS = ['Open Control Center', 'Windows and glasses', 'Window presets', 'Pocket XR Settings'];
const MENU_ROWS = /^(New windows |Open a new instance|Flat screen in|Glasses setup check|Open on the glasses|Text size in |Shape of |Adjust all windows|Save current windows|Import layouts|Trackpad and controls|Buy me a beer|Pocket mode)/;
// scrolled deep, none of the headings is on screen (27 Dec: "Open the Space" was tapped onto the open drawer): its rows give it away too
const menuOpen = (nodes) => nodes.some((n) => { const t = n.text || n.desc || ''; return MENU_MARKS.some((m) => t.startsWith(m)) || MENU_ROWS.test(t); });
async function closeMenu(nodes) {
  nodes = nodes || await uiDump();
  for (let i = 0; i < 3 && menuOpen(nodes); i++) {
    const m = /(\d+)x(\d+)/.exec(await sh('wm size -d 0')) || [0, 1060, 2376];
    await tapAt([Number(m[1]) - 22, Math.round(Number(m[2]) / 2)]); await pause(1200); nodes = await uiDump();
  }
  return nodes;
}
async function trackpad() {
  await sh(`input keyevent KEYCODE_WAKEUP; wm dismiss-keyguard; am start --display 0 -n ${POCKETXR.pkg}/.MainActivity >/dev/null 2>&1`);
  await pause(2200);
  let nodes = await closeMenu(await uiDump());
  // a settings screen left open sits over the trackpad: Back out until the bar's Recentre key is there
  for (let i = 0; i < 3 && !uiNode(nodes, 'Recentre') && !uiNode(nodes, 'Menu'); i++) { await sh('input -d 0 keyevent KEYCODE_BACK'); await pause(1200); nodes = await uiDump(); }
  return nodes;
}
/** A key of the trackpad's bar pressed by its label (Recentre, Steady mode, Home, Back, Menu, Move, Resize, Further, Closer). */
async function trackpadKey(label) {
  const nodes = await trackpad();
  const k = uiNode(nodes, label);
  if (!k) return { ok: false, error: `no "${label}" key on pocket-xr's trackpad`, seen: nodes.map((n) => n.text || n.desc).filter(Boolean).slice(0, 10) };
  await tapAt(k.center); await pause(1500);
  return { ok: true, out: `${label} pressed` };
}
/**
 * A switch in the trackpad's Menu sheet (Steady mode; Lock screens; Head scroll; under "Windows and glasses": Open a new
 * instance, Flat screen in Immersive, Open on the glasses when plugged in). The sheet is scrolled to the end, the group
 * expanded when closed, the switch read, tapped only when it differs from `on`, read again.
 */
async function menuSwitch(labelPrefix, on, group = null) {
  let nodes = await trackpad();
  const menu = uiNode(nodes, 'Menu');
  if (!menu) return { ok: false, error: 'no Menu key on pocket-xr\'s trackpad' };
  await tapAt(menu.center); await pause(1500); nodes = await uiDump();
  const label = () => nodes.find((n) => (n.text || n.desc || '').toLowerCase().startsWith(labelPrefix.toLowerCase()));
  const sw = () => { const l = label(); if (!l) return null; return nodes.find((n) => n.checkable && n.bounds[1] <= l.bounds[1] + 10 && n.bounds[3] >= l.bounds[3] - 10 && n.bounds[0] < l.bounds[0]) || null; };
  const scroll = async (from, to) => { await sh(`input -d 0 swipe 40 ${from} 40 ${to} 400`); await pause(1100); nodes = await uiDump(); };
  // from the sheet's top, in steps of about a screen half: the switch, or its group's row (content-desc "<group>, closed" / ", open") to expand
  for (let i = 0; i < 3; i++) await scroll(700, 2000);
  for (let i = 0; i < 8 && !sw(); i++) {
    const closed = group && nodes.find((n) => (n.desc || '') === `${group}, closed`);
    if (closed) { await tapAt(closed.center); await pause(1300); nodes = await uiDump(); if (sw()) break; }
    await scroll(1800, 900);
  }
  let k = sw();
  if (!k) { await closeMenu(); return { ok: false, error: `no "${labelPrefix}" switch in pocket-xr's Menu`, seen: nodes.map((n) => n.text || n.desc).filter(Boolean).slice(0, 14) }; }
  const was = k.checked;
  if (was !== on) { await tapAt(k.center); await pause(1300); nodes = await uiDump(); k = sw() || k; }
  await closeMenu();
  return { ok: k.checked === on, was, now: k.checked, out: `"${labelPrefix}" ${k.checked ? 'on' : 'off'}${was !== k.checked ? ` (was ${was ? 'on' : 'off'})` : ' already'}` };
}
/** pocket-xr's "Open a new instance if the app is already running": on, a second launch of an app is a second window. */
const pocketxrNewInstance = (on) => menuSwitch('Open a new instance', on, 'Windows and glasses');

/** Panels of `name` whose app is gone (pocket-xr shows "App closed · Reopen" in them): the app is started on that display again. */
async function reviveClosedPanels(name = 'Chrome', pkg = CHROME) {
  const ps = await panelDisplays(name); const revived = [];
  for (const p of ps) {
    const has = await sh(`dumpsys window windows | grep -E 'mDisplayId=${p.id}|Window #' | grep -B1 'mDisplayId=${p.id}' | grep -c '${pkg}/'`);
    if (Number(has) > 0) continue;
    const act = (await sh(`cmd package resolve-activity --brief -c android.intent.category.LAUNCHER ${pkg} | tail -1`)).trim();
    await sh(`am start --display ${p.id} -n ${act} >/dev/null 2>&1; sleep 2`); revived.push(p.id);
  }
  return revived;
}
/** The panels' logical displays, with a name filter. */
async function panelDisplays(name) {
  const all = parsePanelDisplays(await sh('dumpsys display | grep -E "DisplayInfo\\{\\"Pocket XR"'));
  return name ? all.filter((p) => p.name.toLowerCase() === name.toLowerCase()) : all;
}

/**
 * A window's display forced to a desktop-class size: `wm size 1920x1080 -d N; wm density 160 -d N`. pocket-xr makes a
 * panel 44 px per degree at 330 dpi (a new window 1736×976 = 853×480 dp: a phone); with the override Android lays the
 * app out at 1920×1080 dp (xlarge, like a 1080p monitor) and scales it into the panel's pixels. Off: `wm size reset`.
 */
async function desktopSize(on, name = 'Chrome') {
  const ps = await panelDisplays(name);
  if (!ps.length) return { ok: false, error: `no ${name ? '"' + name + '" ' : ''}window in the Space` };
  const cmd = ps.map((p) => (on ? `wm size 1920x1080 -d ${p.id}; wm density 160 -d ${p.id}` : `wm size reset -d ${p.id}; wm density reset -d ${p.id}`)).join('; ');
  await sh(cmd + '; sleep 2');
  const back = [];
  for (const p of ps) { const o = await sh(`wm size -d ${p.id}; wm density -d ${p.id}`); back.push(`${p.name} (display ${p.id}): ${o.replace(/\s+/g, ' ').trim()}`); }
  const okAll = on ? back.every((b) => /Override size: 1920x1080/.test(b) && /Override density: 160/.test(b)) : back.every((b) => !/Override/.test(b));
  return { ok: okAll, displays: ps, out: back.join(' · ') };
}

// ---- the control bar: pocket-xr's keys and Menu sliders, the windows' text size ---------------------
// pocket-xr's trackpad (TrackpadActivity.coverButton): Recentre / Back / Home act on a release; Move and Resize pick up
// the window UNDER THE CURSOR on the press and the next drag on the pad moves it (Move: orbits) or sizes it (Resize:
// sideways scales, right = larger; up / down pushes and pulls), the same key again drops it; Closer and Further step once
// per press and repeat while held (300 ms, then every 50 ms, growing); Curve steps flat → half → full. All need the Space.
const PAD = { cx: 530, cy: 1250 }; // the pad's middle on the cover screen (1060×2376), clear of the top row and the bar
const PLAIN_KEYS = ['Recentre', 'Back', 'Home'];
const noSpace = () => ({ ok: false, error: 'pocket-xr\'s Space is not on the glasses, so its keys do nothing. In Honor\'s modes (M1, M2) recentre is the glasses\' own X button (double-click it for the menu).' });
async function keyPress(label, holdMs = 0) {
  if (!(await pocketxrState()).spaceOpen) return noSpace();
  const nodes = await trackpad();
  const k = uiNode(nodes, label);
  if (!k) return { ok: false, error: `no "${label}" key on pocket-xr's trackpad`, seen: nodes.map((n) => n.text || n.desc).filter(Boolean).slice(0, 10) };
  if (holdMs > 0) await sh(`input -d 0 swipe ${k.center[0]} ${k.center[1]} ${k.center[0]} ${k.center[1]} ${holdMs}`); else await tapAt(k.center);
  await pause(900);
  return { ok: true, out: holdMs ? `${label} held ${(holdMs / 1000).toFixed(1)} s` : `${label} pressed` };
}
/** The window under the cursor picked up by `key` (Move or Resize), the pad dragged by (dx, dy), the key pressed again to drop it. */
async function windowDrag(key, dx, dy, what) {
  if (!(await pocketxrState()).spaceOpen) return noSpace();
  let nodes = await trackpad();
  const k = uiNode(nodes, key);
  if (!k) return { ok: false, error: `no "${key}" key on pocket-xr's trackpad`, seen: nodes.map((n) => n.text || n.desc).filter(Boolean).slice(0, 10) };
  await tapAt(k.center); await pause(700);
  const x0 = Math.round(PAD.cx - dx / 2), y0 = Math.round(PAD.cy - dy / 2);
  await sh(`input -d 0 swipe ${x0} ${y0} ${x0 + dx} ${y0 + dy} 700`); await pause(500);
  nodes = await uiDump(); const k2 = uiNode(nodes, key) || k;
  await tapAt(k2.center); await pause(600);
  return { ok: true, out: `${what}: ${key} pressed, the pad dragged ${dx ? (dx > 0 ? 'right' : 'left') + ' ' + Math.abs(dx) : ''}${dy ? (dy > 0 ? 'down' : 'up') + ' ' + Math.abs(dy) : ''} px, dropped — it acted on the window under the cursor` };
}
/** The control bar's window actions. */
async function windowAct(act, hold) {
  if (act === 'lock' || act === 'unlock') return lockWindows(act === 'lock');
  // 1.1.15: with Lock screens on, the window keys pick nothing up and step nothing — unlock first
  const locked = uiNode(await trackpad(), 'Locked');
  let note = '';
  if (locked) { await tapAt(locked.center); await pause(900); note = ' (the windows were locked: unlocked first)'; }
  const r = await windowStep(act, hold);
  if (note && r.out) r.out += note;
  return r;
}
/** pocket-xr's Lock screens key (labelled Lock, Locked when on): on, nothing moves. */
async function lockWindows(on) {
  if (!(await pocketxrState()).spaceOpen) return noSpace();
  const nodes = await trackpad();
  const k = uiNode(nodes, 'Locked') || uiNode(nodes, 'Lock');
  if (!k) return { ok: false, error: 'no Lock key on pocket-xr\'s trackpad' };
  const was = (k.text || k.desc).toLowerCase() === 'locked';
  if (was !== on) { await tapAt(k.center); await pause(900); }
  const now = uiNode(await uiDump(), 'Locked') ? true : false;
  return { ok: now === on, was, now, out: `windows ${now ? 'locked' : 'unlocked'}${was === now ? ' already' : ''}` };
}
async function windowStep(act, hold) {
  switch (act) {
    case 'closer': case 'further': return keyPress(act === 'closer' ? 'Closer' : 'Further', hold ? 900 : 0);
    case 'bigger': return windowDrag('Resize', 320, 0, 'Bigger');
    case 'smaller': return windowDrag('Resize', -320, 0, 'Smaller');
    case 'left': return windowDrag('Move', -300, 0, 'Left');
    case 'right': return windowDrag('Move', 300, 0, 'Right');
    case 'up': return windowDrag('Move', 0, -260, 'Up');
    case 'down': return windowDrag('Move', 0, 260, 'Down');
    case 'curve': return keyPress('Curve');
    default: return { ok: false, error: `no window action "${act}"` };
  }
}
/**
 * A slider row of the trackpad's Menu → Windows and glasses ("New windows size: N %", "New windows distance: N m"),
 * moved by `delta` of its 0–100 run (size: 100 = 150 %; distance: 100 = 4.5 m). The row's label carries the value; the
 * slider is the wide view right under it; a tap sets it. Windows already open keep their size.
 */
async function menuSlider(what, delta) {
  const prefix = what === 'distance' ? 'New windows distance' : 'New windows size', group = 'Windows and glasses';
  let nodes = await trackpad();
  const menu = uiNode(nodes, 'Menu');
  if (!menu) return { ok: false, error: 'no Menu key on pocket-xr\'s trackpad' };
  await tapAt(menu.center); await pause(1500); nodes = await uiDump();
  const label = () => nodes.find((n) => (n.text || n.desc || '').toLowerCase().startsWith(prefix.toLowerCase()));
  const scroll = async (from, to) => { await sh(`input -d 0 swipe 40 ${from} 40 ${to} 400`); await pause(1100); nodes = await uiDump(); };
  for (let i = 0; i < 3; i++) await scroll(700, 2000);
  for (let i = 0; i < 8 && !(label() && sliderUnder(nodes, label())); i++) {
    const closed = nodes.find((n) => (n.desc || '') === `${group}, closed`);
    if (closed) { await tapAt(closed.center); await pause(1300); nodes = await uiDump(); if (label() && sliderUnder(nodes, label())) break; }
    await scroll(label() ? 1500 : 1800, label() ? 1100 : 900);
  }
  const l = label(), sl = sliderUnder(nodes, l);
  if (!l || !sl) { await closeMenu(); return { ok: false, error: `no "${prefix}" slider in pocket-xr's Menu`, seen: nodes.map((n) => n.text || n.desc).filter(Boolean).slice(0, 14) }; }
  const was = parseMenuSlider(l.text || l.desc);
  if (!was) { await closeMenu(); return { ok: false, error: `cannot read "${l.text || l.desc}"` }; }
  const dpi = Number((/(\d+)/.exec(await sh('wm density -d 0')) || [])[1]) || 480;
  const pos = Math.min(100, Math.max(0, was.pos + delta));
  await tapAt([menuSliderTapX(sl.bounds, pos, Math.round(20 * dpi / 160)), sl.center[1]]); await pause(1200);
  nodes = await uiDump();
  const now = parseMenuSlider((label() || {}).text || (label() || {}).desc) || was;
  await closeMenu();
  const unit = what === 'distance' ? ' m' : ' %';
  const wanted = menuSliderValue(was.kind, pos);
  return { ok: now.value === wanted || now.value !== was.value, was: was.value, now: now.value, out: `${prefix}: ${was.value}${unit} → ${now.value}${unit}${now.value === was.value ? ' (unchanged: at the end of its range, or the tap missed)' : ''} — windows opened from now on` };
}
/** The Menu's Space → Arrange choice ("Side by side", "Main + side", "Stacked"): every window put in that layout. */
async function arrangeWindows(label = 'Side by side') {
  let nodes = await trackpad();
  const menu = uiNode(nodes, 'Menu');
  if (!menu) return { ok: false, error: 'no Menu key on pocket-xr\'s trackpad' };
  await tapAt(menu.center); await pause(1500); nodes = await uiDump();
  const swipe = async (from, to) => { await sh(`input -d 0 swipe 40 ${from} 40 ${to} 400`); await pause(1100); nodes = await uiDump(); };
  const choice = () => nodes.find((n) => (n.text || n.desc) === label && n.center[1] > 300 && n.center[1] < 2000);
  for (let i = 0; i < 3; i++) await swipe(700, 2000);                      // to the top of the drawer
  for (let i = 0; i < 8 && !choice(); i++) {
    const closed = nodes.find((n) => (n.desc || n.text || '') === 'Space, closed' && n.center[1] < 2000);
    if (closed) { await tapAt(closed.center); await pause(1300); nodes = await uiDump(); if (choice()) break; }
    await swipe(1600, 1100);
  }
  const c = choice();
  if (!c) { await closeMenu(); return { ok: false, error: `no "${label}" in pocket-xr's Menu → Space`, seen: nodes.map((n) => n.text || n.desc).filter(Boolean).slice(0, 14) }; }
  await tapAt(c.center); await pause(1500);
  await closeMenu(); await pause(2500);   // the windows are rebuilt in their new places
  return { ok: true, out: `windows arranged: ${label}` };
}
/**
 * pocket-xr's own 3D ("3D: windows at real depth", Settings → Spatial windows) switched off. With it on, pocket-xr asks the
 * glasses for their 3D mode on every plug-in, and a flat 1920×1080 picture then reaches each eye as a different half
 * (27 Dec: "3D keeps coming back"). Read and set through the phone's settings screen, by label.
 */
/** A switch in pocket-xr's settings (the phone screen), found by its label, optionally inside a group; set to `want`. */
async function pocketxrSetting(label, want, group = null) {
  await sh(`input -d 0 keyevent KEYCODE_WAKEUP; wm dismiss-keyguard; am start --display 0 -a ${POCKETXR.settingsAction} -n ${POCKETXR.pkg}/.MainActivity >/dev/null 2>&1`); await pause(2500);
  const edge = async (from, to, ms = 450) => { await sh(`input -d 0 swipe 25 ${from} 25 ${to} ${ms}`); await pause(900); };   // along the edge: never across a slider
  const onScreen = (n) => n.center[1] > 300 && n.center[1] < 2100;
  const row = (nodes) => { const l = nodes.find((n) => (n.text || n.desc) === label && onScreen(n)); if (!l) return null; const y = l.center[1]; return nodes.find((n) => n.checkable && n.bounds[1] <= y && y <= n.bounds[3]) || null; };
  const back = () => sh(`am start --display 0 -n ${POCKETXR.pkg}/.MainActivity >/dev/null 2>&1`);
  const top = async () => { for (let i = 0; i < 5; i++) await sh('input -d 0 swipe 25 700 25 2000 250'); await pause(900); };
  let nodes = await uiDump(), r = row(nodes);
  if (!r) {
    // a sub-screen left open from before: its Back key leads to the main list
    const bk = nodes.find((n) => (n.text || n.desc) === 'Back' && n.center[1] < 400); if (bk && !group) { await tapAt(bk.center); await pause(1500); }
    await top(); nodes = await uiDump();
    if (group) {
      let g = null;
      for (let i = 0; i < 12 && !g; i++) { g = nodes.find((n) => (n.text || n.desc || '').startsWith(group) && onScreen(n)); if (!g) { await edge(1700, 800); nodes = await uiDump(); } }
      if (!g) { await back(); return { ok: false, error: `no "${group}" group in pocket-xr's settings (did an update rename it?)`, seen: nodes.map((n) => n.text || n.desc).filter(Boolean).slice(0, 14) }; }
      await tapAt(g.center); await pause(1800); nodes = await uiDump();
    }
    for (let i = 0; i < 14 && !(r = row(nodes)); i++) { await edge(1700, 1100); nodes = await uiDump(); }
  }
  if (!r) { await back(); return { ok: false, error: `no "${label}" switch in pocket-xr's settings`, seen: nodes.map((n) => n.text || n.desc).filter(Boolean).slice(0, 14) }; }
  if (r.checked === want) { await back(); return { ok: true, changed: false, out: `"${label}" was already ${want ? 'on' : 'off'}` }; }
  await tapAt(r.center); await pause(1800);
  const after = row(await uiDump());
  await back();
  return after && after.checked === want ? { ok: true, changed: true, out: `"${label}" was ${want ? 'off' : 'on'}: switched ${want ? 'on' : 'off'}` } : { ok: false, error: `"${label}" did not switch ${want ? 'on' : 'off'}` };
}
/**
 * The two pocket-xr settings that broke the desk on 27 Dec, both set off:
 * - "3D: windows at real depth": with it on, pocket-xr asks the glasses for 3D at every plug-in ("3D keeps coming back").
 * - "Recenter follows head tilt": with it on, a recentre while the glasses point down (lying on the desk, hanging, being put
 *   on) makes "ahead" the floor (log: "straight ahead 89 deg below the horizon"), and then a head turn ROLLS the windows.
 *   Off, a recentre always puts the windows on the horizon, whichever way the glasses were tilted.
 */
async function pocketxr3dOff() { return pocketxrSetting('3D: windows at real depth', false, 'Spatial windows'); }
async function pocketxrSteadySettings() {
  const a = await pocketxrSetting('3D: windows at real depth', false, 'Spatial windows');
  const b = await pocketxrSetting('Recenter follows head tilt', false);
  const said = [a, b].map((r) => r.out || r.error).join(' · ');
  return a.ok && b.ok ? { ok: true, out: said, changed: !!(a.changed || b.changed) } : { ok: false, error: said };
}
/** A Menu slider set to a VALUE (size in %, distance in m): read it, then one tap at the place of that value. */
async function menuSliderTo(what, want) {
  const read = await menuSlider(what, 0);
  if (read.was == null) return { ok: false, error: read.error || 'could not read the slider' };
  const unit = what === 'distance' ? ' m' : ' %';
  if (Number(read.was) === want) return { ok: true, out: `new windows ${what} already ${want}${unit}` };
  const kind = what === 'distance' ? 'distance' : 'size';
  let pos = -1; for (let p = 0; p <= 100 && pos < 0; p++) if (Number(menuSliderValue(kind, p)) === want) pos = p;
  let cur = -1; for (let p = 0; p <= 100 && cur < 0; p++) if (Number(menuSliderValue(kind, p)) === Number(read.was)) cur = p;
  if (pos < 0 || cur < 0) return { ok: false, error: `no slider place for ${want}${unit} (it is ${read.was}${unit})` };
  const r = await menuSlider(what, pos - cur);
  return Number(r.now) === want ? { ok: true, out: `new windows ${what}: ${read.was}${unit} → ${want}${unit}` } : { ok: false, error: `it went to ${r.now}${unit}, not ${want}${unit}` };
}
/** The text size inside every app window: the panel displays' density stepped by `delta` dpi (more dpi = bigger text, less page). */
async function textSize(delta, name) {
  const ps = await panelDisplays(name);
  if (!ps.length) return { ok: false, error: `no ${name ? '"' + name + '" ' : ''}window in the Space` };
  const back = [];
  for (const p of ps) {
    const o = await sh(`wm density -d ${p.id}`);
    const cur = Number((/Override density: (\d+)/.exec(o) || /Physical density: (\d+)/.exec(o) || [])[1]) || 330;
    const next = Math.max(100, Math.min(480, cur + delta));
    await sh(`wm density ${next} -d ${p.id}`);
    back.push(`${p.name} (display ${p.id}): ${cur} → ${next} dpi`);
  }
  return { ok: true, out: back.join(' · ') + ' — more dpi is bigger text and less page' };
}

// ---- the set-up sequences (one button per mode) ---------------------------------------------------
// glasses-setup.mjs holds the steps; these are the actions they name. Each returns { ok, note }.
async function captureGlasses(mode) {
  const d = parseDisplays(await sh('dumpsys display | grep DisplayDeviceInfo'));
  const g = glassesDisplay(d);
  if (!g) return { ok: false, note: 'the phone sees no glasses display' };
  const r = await adb(['exec-out', 'screencap', '-p', '-d', g.id], { binary: true, timeout: 20000 });
  const off = r.ok ? pngOffset(r.out) : -1;
  if (off < 0) return { ok: false, note: 'no PNG from the phone: ' + (r.err || '') };
  const png = r.out.subarray(off);
  if (png.length < 40000) return { ok: false, note: `the capture is a flat colour (${png.length} bytes): the display is protected since a projection switch — unplug and replug the glasses, then retry` };
  mkdirSync(DATA_DIR, { recursive: true }); writeFileSync(join(DATA_DIR, `proof-${mode}.png`), png);
  return { ok: true, note: `${g.width}×${g.height}, ${Math.round(png.length / 1024)} KB — shown below` };
}
/** Packages with an app window on the glasses display that are not pocket-xr's (an app window over the Space). */
async function strayOnGlasses() {
  const g = parseGlassesLogicalId(await sh("dumpsys display | grep -oE 'DisplayInfo\\{\"HDMI screen\", displayId [0-9]+' | head -1"));
  if (g == null) return [];
  const out = await sh(`dumpsys window windows | grep -E '^  Window #|mDisplayId=' | grep -B1 'mDisplayId=${g}' | grep -oE ' u0 [a-zA-Z0-9_.]+/' | sort -u`);
  return out.split('\n').map((l) => l.trim().replace(/^u0 /, '').replace(/\/$/, '')).filter((p) => p && p !== POCKETXR.pkg);
}

/** Honor's desktop mode on the glasses display (its SecondLauncher / Dock / TopBar windows), or ''. */
async function honorDesktopOnGlasses() {
  const g = parseGlassesLogicalId(await sh("dumpsys display | grep -oE 'DisplayInfo\\{\"HDMI screen\", displayId [0-9]+' | head -1"));
  if (g == null) return '';
  const out = await sh(`dumpsys window windows | grep -E '^  Window #|mDisplayId=' | grep -B1 'mDisplayId=${g}' | grep -oE 'u0 (SecondLauncher|Dock|TopBar)' | sort -u`);
  return out.split('\n').map((l) => l.replace(/^u0 /, '').trim()).filter(Boolean).join(', ');
}

const setupActions = {
  async link() {
    let r = await gather();
    if (r.echo !== 'ok') { await adb(['connect', PHONE], { serial: null, timeout: 10000 }); r = await gather(); }
    return r.echo === 'ok' ? { ok: true, note: `${r.model} answers in ${r.echoMs} ms · LAN ${r.wifiIp || '?'}` } : { ok: false, note: `no answer from ${PHONE}: is the phone on the same Wi-Fi, Wireless debugging on? (${r.echoError || 'adb connect failed'})` };
  },
  async wake() { await adb(['shell', 'input', 'keyevent', 'KEYCODE_WAKEUP']); const w = parseWakefulness(await sh('dumpsys power | grep mWakefulness=')); return w === 'Awake' ? { ok: true, note: 'Awake' } : { ok: false, note: `the phone is ${w || 'not answering'}; unlock it once` }; },
  async battery() { const b = parseBattery(await sh('dumpsys battery')); return { ok: true, note: `${b.level} %${b.charging ? ', charging' : ', not charging (the glasses take the port)'}${b.level < 20 ? ' — low: charge the phone between sessions' : ''}` }; },
  async glassesPlugged() { const g = glassesDisplay(parseDisplays(await sh('dumpsys display | grep DisplayDeviceInfo'))); return g ? { ok: true, note: `${g.product} ${g.width}×${g.height}` } : { ok: false, note: 'the phone lists no external display yet' }; },
  async glasses169() { const g = glassesDisplay(parseDisplays(await sh('dumpsys display | grep DisplayDeviceInfo'))); if (!g) return { ok: false, note: 'no glasses display' }; return g.width <= 1920 ? { ok: true, note: `${g.width}×${g.height}` } : { ok: false, note: `still ${g.width}×${g.height} (ultrawide)` }; },
  async mirroring() { const p = await projectionState(); if (p.mirror) return { ok: true, note: 'already mirroring' }; if (!p.desktopNow && !(await honorDesktopOnGlasses())) return { ok: true, note: 'mirroring is the phone\'s current mode (sys.desktop.mode is off); no switch, so the display stays capturable' }; const r = await setProjection('mirroring'); return r.ok ? { ok: true, note: 'switched to mirroring (Honor\'s desktop mode was on)' } : { ok: false, note: r.error || `asked for mirroring, the phone ended in "${r.ended || '?'}"` }; },
  async desktop() { const r = await setProjection('desktop'); if (r.ok) return { ok: true, note: 'the phone is in desktop mode' }; return { ok: false, note: r.error || (r.refused ? 'the phone refused: "Desktop mode is not supported" — it wants the glasses at 1920×1080' : `ended in "${r.ended || '?'}"`) }; },
  async closeSpace() { const st = await pocketxrState(); if (!st.installed || !st.spaceOpen) return { ok: true, note: 'nothing to close' }; await sh(`am force-stop ${POCKETXR.pkg}; sleep 2`); const after = await pocketxrState(); return after.spaceOpen ? { ok: false, note: 'the Space is still open' } : { ok: true, note: 'pocket-xr closed (its helper keeps running)' }; },
  async pocketxrInstalled() {
    let st = await pocketxrState();
    if (st.installed) return { ok: true, note: `pocket-xr ${st.versionName} (versionCode ${st.versionCode})` };
    const apk = join(process.env.USERPROFILE || '', 'Downloads', 'pocket-xr-apk', 'pocketxr-1.9.2-361.apk');
    if (!existsSync(apk)) return { ok: false, note: 'not installed and no APK at ' + apk + ' — download the release from github.com/pocket-xr/pocket-xr and retry' };
    const r = await adb(['install', '-r', apk], { timeout: 120000 });
    st = await pocketxrState();
    return st.installed ? { ok: true, note: `installed ${st.versionName} from ${apk}` } : { ok: false, note: 'adb install failed: ' + (r.err || r.out) };
  },
  async helper() { const st = await pocketxrState(); if (st.installed && st.helper.running && st.helper.handed) return { ok: true, note: `already running (pid ${st.helper.pid}), binder handed` }; const r = await pocketxrHelperStart(); return r.ok ? { ok: true, note: `binder handed, panel host ${r.panelHost ? 'made' : 'missing'}` } : { ok: false, note: r.error || 'the helper did not hand its binder to the app: ' + (r.out || '') }; },
  async space() {
    const st = await pocketxrState();
    let note;
    if (st.spaceOpen) note = 'already open';
    else {
      const r = await pocketxrStart();
      if (!r.spaceOpen) {
        const honor = await honorDesktopOnGlasses();
        return { ok: false, note: honor ? `the Space cannot open: Honor's desktop mode owns the glasses (${honor}) — the projection step switches to Mirroring; retry from there` : 'the Space did not open; windows: ' + (r.windows || []).join(', ') };
      }
      note = 'SpaceActivity on the glasses display' + (r.pressed ? ' (pressed "Open the Space" on the trackpad)' : '');
    }
    // A panel's app whose virtual display vanished (the glasses were unplugged) lands full-width on the glasses display, over the Space, when they come back. Close it: the panel step reopens it in the Space.
    const stray = await strayOnGlasses();
    if (stray.length) { await sh(stray.map((p) => `am force-stop ${p}`).join('; ') + '; sleep 1'); note += `; closed ${stray.join(', ')} (sat on the glasses over the Space)`; }
    return { ok: true, note };
  },
  async panel(app) { const st = await pocketxrState(); if ((st.panelNames || []).includes(app)) return { ok: true, note: `already in the Space ("Pocket XR: ${app}")` }; const r = await pocketxrPanel(app); if (r.ok) return { ok: true, note: `virtual display "Pocket XR: ${r.made?.[0] || app}"` }; return { ok: false, note: r.error || (r.message ? `pocket-xr said "${r.message}"` : 'no new panel appeared') }; },
  async pocketxrSeesGlasses() {
    const g = glassesDisplay(parseDisplays(await sh('dumpsys display | grep DisplayDeviceInfo')));
    if (!g) return { ok: false, note: 'the phone lists no glasses display' };
    const nodes = await trackpad();
    const banner = nodes.find((n) => /plug in your glasses/i.test(n.text || n.desc || ''));
    if (banner) return { ok: false, note: `pocket-xr still says "${banner.text || banner.desc}" although the phone lists ${g.product} ${g.width}×${g.height}` };
    return { ok: true, note: `pocket-xr accepts the glasses (${g.product} ${g.width}×${g.height})` };
  },
  async newInstance() { const r = await pocketxrNewInstance(true); return r.ok ? { ok: true, note: r.out } : { ok: false, note: r.error || r.out || 'the switch did not turn on' }; },
  async panel2(app) {
    await reviveClosedPanels(app);
    // a second window of the same app: pocket-xr makes it when "Open a new instance" is on
    const have = (await panelDisplays(app)).length;
    if (have >= 2) return { ok: true, note: `already two "${app}" windows in the Space` };
    const r = await pocketxrPanel(app, { second: true });
    const now = (await panelDisplays(app)).length;
    return now >= 2 ? { ok: true, note: `second "${app}" window: ${now} displays "Pocket XR: ${app}"` } : { ok: false, note: r.error || (r.message ? `pocket-xr said "${r.message}"` : `still ${now} "${app}" window(s) — is "Open a new instance" on?`) };
  },
  async desktopSize() { const r = await desktopSize(true, 'Chrome'); return r.ok ? { ok: true, note: r.out } : { ok: false, note: r.error || r.out }; },
  async recentre() { const r = await trackpadKey('Recentre'); return r.ok ? { ok: true, note: 'Recentre pressed on the trackpad' } : { ok: false, note: r.error }; },
  // ---- the Harness desk: the phone reaches the harness, two Chrome windows on its pages ----
  async deskRoute() { const f = await deskFacts({ light: true }); return f.route.kind ? { ok: true, note: `${f.route.why} → ${f.route.base}` } : { ok: false, note: f.route.why }; },
  async tailscalePc() { const f = await deskFacts({ light: true }); if (f.pcTailscale) return { ok: true, note: `this PC is ${f.pcTailscale} on the tailnet` }; return f.route.kind === 'lan' ? { ok: true, note: 'not needed now: the phone is on this PC\'s network. Away from it you will need it.' } : { ok: false, note: 'no Tailscale address on this PC yet' }; },
  async tailscalePhone() { const f = await deskFacts({ light: true }); if (f.phoneTailscale) return { ok: true, note: `the phone is ${f.phoneTailscale} on the tailnet` }; return f.route.kind === 'lan' ? { ok: true, note: 'not needed now: the phone is on this PC\'s network. Away from it you will need it.' } : { ok: false, note: f.phoneTailscaleInstalled ? 'Tailscale is installed on the phone but not connected' : 'Tailscale is not on the phone yet' }; },
  async harnessAllowed() { const f = await deskFacts(); if (!f.route.kind) return { ok: false, note: f.route.why }; const g = harnessGate(f.gateCode, f.gateBody, f.route.phoneIp); return { ok: g.state === 'ok', note: g.evidence + (g.fix ? ' — ' + g.fix : '') }; },
  /** Start over really starts over: whatever was moved, shrunk, tilted or piled up is thrown away and rebuilt. */
  async freshDesk() {
    const said = []; deskRecentredAt = 0;
    // harness tabs from earlier runs (every run opened two more); other tabs are the Operator's and stay
    const f = await deskFacts({ light: true });
    if (f.route.base) { const t = await cdpTargets(); if (t.ok) { const old = harnessTargets(t.targets, f.route.base); for (const x of old) await httpJson(`http://127.0.0.1:${CDP_PORT}/json/close/${x.id}`, 3000); said.push(`${old.length} old harness tab(s) closed`); } }
    const st = await pocketxrState();
    // The windows are virtual displays held by pocket-xr's HELPER, not by the app: closing only the app keeps them, and
    // what comes back are dead cards ("Chrome · App closed", "Chrome moved to your newer window" — 27 Dec). So the helper
    // goes too (the next step starts it again), and Chrome with it, so no Chrome task is left pointing at a dead display.
    const had = (st.panelNames || []).length;
    await sh(`am force-stop ${POCKETXR.pkg}; pkill -f '^${POCKETXR.helperName}'; am force-stop ${CHROME}; sleep 3`, { timeout: 15000 });
    const left = (await panelDisplays()).length;
    if (left) return { ok: false, note: `${left} old window(s) would not close (pocket-xr's helper is still holding them)` };
    said.push(had || st.spaceOpen ? `the Space closed with its ${had} window(s); helper and Chrome restarted clean` : 'nothing was open; helper and Chrome restarted clean');
    return { ok: true, note: said.join(' · ') };
  },
  /** The size of the two screens, set BEFORE the windows are opened (open windows keep their size). */
  async deskSize() {
    if (!deskSettings().size) return { ok: true, note: 'left as it is: size and distance are whatever is set in pocket-xr (chosen under "How big")' };
    const plan = screenPlan(deskSettings().size), said = [], bad = [];
    for (const [what, want] of [['size', plan.size], ['distance', plan.distance]]) {
      const r = await menuSliderTo(what, want);
      (r.ok ? said : bad).push(r.ok ? r.out : `new windows ${what}: ${r.error}`);
    }
    const head = `screens ${plan.scale} % = pocket-xr size ${plan.size} % at ${plan.distance} m`;
    return bad.length ? { ok: false, note: `${head} — ${bad.join(' · ')}` } : { ok: true, note: `${head} · ${said.join(' · ')}` };
  },
  async pxr3dOff() { const r = await pocketxrSteadySettings(); return r.ok ? { ok: true, note: r.out } : { ok: false, note: r.error }; },
  // ---- the end of the run: you have them on, the cockpit recentres, and looks whether the screens are in front ----
  /** "Done" on the wear step = the Operator says the glasses are on his head: NOW a Recentre is right. */
  async recentreWorn() { const r = await trackpadKey('Recentre'); deskRecentredAt = r.ok ? Date.now() : 0; await pause(2500); return r.ok ? { ok: true, note: 'Recentre pressed' } : { ok: false, note: r.error }; },
  /** Passes only after that Recentre, and only if the glasses' picture is not empty (a black frame is ~19 KB; with a window in view it is 100 KB and more). */
  async screensInView() {
    if (!deskRecentredAt) return { ok: false, note: 'put them on, look straight ahead, then press "Done, continue": the cockpit presses Recentre at that moment' };
    const g = glassesDisplay(parseDisplays(await sh('dumpsys display | grep DisplayDeviceInfo')));
    if (!g) return { ok: false, note: 'the glasses are not plugged in' };
    if (g.width > 1920) return { ok: false, note: `the glasses report ${g.width}×${g.height}: their own 3D is on — switch it off on the glasses (red button twice → 3D Mode)` };
    const r = await adb(['exec-out', 'screencap', '-p', '-d', g.id], { binary: true, timeout: 20000 }); const off = r.ok ? pngOffset(r.out) : -1;
    const kb = off >= 0 ? Math.round((r.out.length - off) / 1024) : 0;
    if (kb < 60) { deskRecentredAt = 0; return { ok: false, note: `nothing is in front of the glasses (the picture is empty, ${kb} KB). Look straight ahead and press "Done, continue" again` }; }
    return { ok: true, note: `the screens are in front of you (picture ${kb} KB, ${g.width}×${g.height})` };
  },
  /** After the Space opened: did the glasses stay in 2D? pocket-xr or the glasses themselves can switch to 3D at this moment. */
  async glassesFlat() {
    const g = glassesDisplay(parseDisplays(await sh('dumpsys display | grep DisplayDeviceInfo')));
    if (!g) return { ok: false, note: 'the glasses are not plugged in' };
    return g.width > 1920 ? { ok: false, note: `the glasses switched to ${g.width}×${g.height}: their 3D is on, each eye would get half the picture. On the glasses: red button twice → 3D Mode → off, then Retry` } : { ok: true, note: `2D, ${g.width}×${g.height}` };
  },
  /** Leave the phone the way the Operator needs it: pocket-xr's Menu closed, its trackpad in front. */
  async tidy() { const nodes = await trackpad(); return uiNode(nodes, 'Recentre') ? { ok: true, note: 'pocket-xr\'s trackpad is on the phone, its Menu closed' } : { ok: false, note: 'pocket-xr\'s trackpad is not in front on the phone' }; },
  async arrange() { const r = await arrangeWindows('Side by side'); return r.ok ? { ok: true, note: r.out } : { ok: false, note: r.error }; },
  // The glasses' own settings cannot be read. The Operator's "Done" is remembered for 12 hours, until the glasses are unplugged
  // or report 3840 wide (their 3D / Ultrawide), so he is not asked on every run.
  async glassesModeOk() {
    const g = glassesDisplay(parseDisplays(await sh('dumpsys display | grep DisplayDeviceInfo')));
    if (!g) return { ok: false, note: 'the glasses are not plugged in' };
    if (g.width > 1920) { saveDesk({ glassesOkAt: 0 }); return { ok: false, note: `the glasses report ${g.width}×${g.height}: their 3D or Ultrawide mode is on — switch it off (1)` }; }
    const at = deskSettings().glassesOkAt || 0;
    return Date.now() - at < 12 * 3600 * 1000 ? { ok: true, note: `you confirmed them ${Math.round((Date.now() - at) / 60000)} min ago; the glasses report 1920×1080` } : { ok: false, note: 'not confirmed yet today: set the three things, then press "Done, continue"' };
  },
  async glassesModeConfirm() { saveDesk({ glassesOkAt: Date.now() }); return { ok: true, note: 'noted' }; },
  async openHarness(n) { const r = await openHarnessPage(Number(n)); return r.ok ? { ok: true, note: r.note } : { ok: false, note: r.error }; },
  async harnessLoggedIn() {
    const r = await deskPages(); if (!r.ok) return { ok: false, note: r.error };
    const gate = r.pages.filter((p) => p.login);
    if (gate.length) return { ok: false, note: `screen ${gate.map((p) => p.screen || '?').join(' and ')} shows the harness's password box — type the password there` };
    // signed in on one page: a page that was opened before the sign-in still shows "Unauthorized" until it is loaded again
    const stale = r.pages.filter((p) => p.unauth || !p.rendered);
    if (stale.length) { const t = await cdpTargets(); for (const p of stale) { const tg = t.ok && t.targets.find((x) => x.id === p.id); if (tg) await cdpSend(tg, 'Page.reload', {}); } await pause(3500); const again = await deskPages(); const bad = again.ok ? again.pages.filter((p) => p.login || p.unauth || !p.rendered) : stale; if (bad.length) return { ok: false, note: `signed in, but screen ${bad.map((p) => p.screen || '?').join(' and ')} still does not show its page after a reload` }; return { ok: true, note: `signed in; reloaded screen ${stale.map((p) => p.screen || '?').join(' and ')}` }; }
    return { ok: true, note: `${r.pages.length} harness page(s), none asks for the password` };
  },
  async harnessVerified() {
    const r = await deskPages(); if (!r.ok) return { ok: false, note: r.error };
    const by = (n) => r.pages.find((p) => p.screen === n);
    const bad = [1, 2].map((n) => { const p = by(n); return !p ? `screen ${n}: its page is not open` : p.login ? `screen ${n}: shows the login` : !p.rendered ? `screen ${n}: the page is blank` : p.health !== 200 ? `screen ${n}: the page cannot call the harness (${p.health})` : null; }).filter(Boolean);
    return bad.length ? { ok: false, note: bad.join(' · ') } : { ok: true, note: [1, 2].map((n) => `screen ${n}: "${by(n).title}" ${by(n).width}×${by(n).height}, calls the harness (200)`).join(' · ') };
  },
  // ---- way B: this PC's screens through Apollo ----
  async apolloOnPc() {
    const open = await new Promise((resolve) => { const c = tcpConnect({ host: '127.0.0.1', port: 47989 }, () => { c.destroy(); resolve(true); }); c.on('error', () => resolve(false)); c.setTimeout(1500, () => { c.destroy(); resolve(false); }); });
    const dir = ['C:\\Program Files\\Apollo', 'C:\\Program Files\\Sunshine'].find((d) => existsSync(d));
    if (open) return { ok: true, note: `a game-stream host answers on 47989${dir ? ' (' + dir + ')' : ''}` };
    return { ok: false, note: dir ? `${dir} is there but nothing listens on 47989: start Apollo` : 'no Apollo (nothing on port 47989, no C:\\Program Files\\Apollo)' };
  },
  async pcReachable() {
    const ip = Object.values(networkInterfaces()).flat().find((x) => x.family === 'IPv4' && !x.internal && x.address.startsWith('192.168.1.'))?.address;
    if (!ip) return { ok: false, note: 'this PC has no address on the phone\'s network (192.168.1.x)' };
    const out = await sh(`ping -c 1 -W 2 ${ip} 2>&1 | tail -2`, { timeout: 8000 });
    return /1 received|bytes from/.test(out) ? { ok: true, note: `the phone pings this PC at ${ip}` } : { ok: false, note: `the phone cannot ping ${ip}: ${out.split(/\r?\n/)[0] || 'no answer'}` };
  },
  async pcScreenWindow() {
    const w = await sh("dumpsys window windows | grep -E '^  Window #|mDisplayId=' | grep -A1 'pcscreen.PcScreen' | grep -o 'mDisplayId=[0-9]*' | head -3");
    const ids = [...w.matchAll(/mDisplayId=(\d+)/g)].map((m) => m[1]).filter((d) => d !== '0');
    return ids.length ? { ok: true, note: `PC screen window(s) on display ${ids.join(', ')}` } : { ok: false, note: 'no PC screen window yet' };
  },
  // ---- way C: Android's own desktop windowing ----
  async freeformFeature() {
    const f = await sh("pm list features | grep -iE 'freeform|activities_on_secondary_displays'");
    const props = await sh("getprop | grep -E 'msc.config.desktop_mode|msc.config.freeform_enable'");
    return { ok: true, note: `${f.trim() ? 'declares: ' + f.trim().replace(/\s+/g, ' ') : 'no android.software.freeform_window_management feature'}; Honor's own: ${props.trim().replace(/\s+/g, ' ') || 'no msc.config props'} — an experiment, it may do nothing` };
  },
  async desktopSettings() {
    await sh('settings put global force_desktop_mode_on_external_displays 1; settings put global enable_freeform_support 1');
    const v = await sh('settings get global force_desktop_mode_on_external_displays; settings get global enable_freeform_support');
    const [a, b] = v.split(/\r?\n/);
    return a === '1' && b === '1' ? { ok: true, note: 'both set (undo: settings delete global force_desktop_mode_on_external_displays / enable_freeform_support)' } : { ok: false, note: 'the settings did not take: ' + v };
  },
  async usbThenTcpip() {
    const devs = (await adb(['devices'], { serial: null })).out || '';
    const usb = devs.split(/\r?\n/).map((l) => l.trim().split(/\s+/)).find((p) => p[1] === 'device' && p[0] && !p[0].includes(':'));
    const wifi = await adb(['shell', 'echo', 'ok']);
    if (wifi.ok && String(wifi.out).trim() === 'ok') return { ok: true, note: 'the Wi-Fi link answers' + (usb ? ' (and a USB device is there)' : '') };
    if (!usb) return { ok: false, note: 'no phone on USB yet and the Wi-Fi link is down' };
    await adb(['-s', usb[0], 'tcpip', '5555'], { serial: null, timeout: 10000 });
    await new Promise((r) => setTimeout(r, 2500));
    const c = await adb(['connect', PHONE], { serial: null, timeout: 10000 });
    const again = await adb(['shell', 'echo', 'ok']);
    return again.ok ? { ok: true, note: `Wi-Fi ADB re-opened over the cable (${usb[0]}): ${String(c.out).trim()}` } : { ok: false, note: 'adb tcpip 5555 ran but the Wi-Fi link does not answer yet: ' + String(c.out || c.err).trim() };
  },
  async aospDesktop() {
    const g = parseGlassesLogicalId(await sh("dumpsys display | grep -oE 'DisplayInfo\\{\"HDMI screen\", displayId [0-9]+' | head -1"));
    if (g == null) return { ok: false, note: 'no glasses display' };
    const d = await sh(`dumpsys window displays | awk '/Display: mDisplayId=${g}/{f=1} f&&/mWindowingMode=/{print; exit}'`);
    const mode = /mWindowingMode=(\w+)/.exec(d)?.[1] || '?';
    const wins = await sh(`dumpsys window windows | grep -E '^  Window #|mDisplayId=' | grep -B1 'mDisplayId=${g}' | grep -oE 'u0 [^}/]+' | head -5`);
    const desk = /freeform/.test(mode) || /launcher|desktop|systemui/i.test(wins);
    return { ok: desk, note: `display ${g}: windowing ${mode}; windows: ${wins.trim().replace(/\s+/g, ' ') || 'none'}${desk ? '' : ' — not a desktop: Honor ships its own desktop mode (M2) instead of Android\'s'}` };
  },
  capture: null, // set per mode below
};
/** Pictures after a step of the Harness desk: the glasses display, and each harness page as Chrome draws it. */
const STEP_DIR = join(DATA_DIR, 'steps');
const SHOT_FROM = ['wear', 'flat', 'size', 'front', 'arrange', 'fresh', 'space', 'chrome1', 'chrome2', 'desktop', 'open1', 'open2', 'login', 'verify', 'recentre'];
async function stepShots(mode, def) {
  if (mode !== 'desk' || !SHOT_FROM.includes(def.id)) return null;
  mkdirSync(STEP_DIR, { recursive: true });
  const out = [], save = (name, buf) => { writeFileSync(join(STEP_DIR, name), buf); out.push(name); };
  const g = glassesDisplay(parseDisplays(await sh('dumpsys display | grep DisplayDeviceInfo')));
  if (g) { const r = await adb(['exec-out', 'screencap', '-p', '-d', g.id], { binary: true, timeout: 20000 }); const off = r.ok ? pngOffset(r.out) : -1; if (off >= 0) save(`${mode}-${def.id}-glasses.png`, r.out.subarray(off)); }
  if (def.id === 'front' || def.id === 'recentre') await pause(2500);   // let the Space draw the recentred windows
  if (['open1', 'open2', 'front', 'login', 'verify'].includes(def.id)) {
    const f = await deskFacts({ light: true }), urls = deskUrls(f.route.base, SELF_REPO), t = await cdpTargets();
    if (urls && t.ok) for (const tg of harnessTargets(t.targets, f.route.base).slice(0, 4)) {
      const n = screenOf(tg.url, urls); if (!n || out.includes(`${mode}-${def.id}-screen${n}.png`)) continue;
      const r = await cdpSend(tg, 'Page.captureScreenshot', { format: 'png' }, 6000);
      if (r.ok && r.result?.data) save(`${mode}-${def.id}-screen${n}.png`, Buffer.from(r.result.data, 'base64'));
    }
  }
  return out;
}
const setupRunner = createSetupRunner({
  after: stepShots,
  actions: new Proxy(setupActions, { get: (t, k) => (k === 'capture' ? () => captureGlasses(setupRunner.snapshot().active) : t[k]) }),
  save: (snap) => { try { mkdirSync(DATA_DIR, { recursive: true }); writeFileSync(SETUP, JSON.stringify(snap, null, 2)); } catch { /* best effort */ } },
  initial: (() => { try { return JSON.parse(readFileSync(SETUP, 'utf8')); } catch { return null; } })(), // the runs survive a restart
});

// ---- http -----------------------------------------------------------------------------------
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.json': 'application/json; charset=utf-8', '.md': 'text/markdown; charset=utf-8' };
const json = (res, code, body) => { res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }); res.end(JSON.stringify(body)); };
const readBody = (req) => new Promise((resolve) => { let s = ''; req.on('data', (c) => { s += c; }); req.on('end', () => { try { resolve(s ? JSON.parse(s) : {}); } catch { resolve({}); } }); });
const acts = (req, res) => { if (req.headers['x-cockpit'] === '1') return true; json(res, 403, { error: 'this acts on the phone: send the x-cockpit: 1 header' }); return false; };

createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const p = url.pathname;
  try {
    if (p === '/api/state' && req.method === 'GET') return json(res, 200, await state());
    if (p === '/api/desk' && req.method === 'GET') { const f = await deskFacts(); const checks = deskPreflights(f); const pages = f.devtools ? await deskPages().catch(() => null) : null; return json(res, 200, { at: new Date().toISOString(), settings: deskSettings(), sizes: SIZES, route: f.route, urls: deskUrls(f.route.base, SELF_REPO), checks, summary: summarizeDesk(checks), pages: pages?.ok ? pages.pages : [] }); }
    if (p === '/api/desk/size' && req.method === 'POST') { if (!acts(req, res)) return; const b = await readBody(req); const size = SIZES[String(b.size)]; if (size === undefined) return json(res, 400, { error: 'size: both | big | full | huge' }); const s = saveDesk({ size }); appendLog({ task: 'desk', what: `screen size choice: ${size || 'left as it is'} (applies when the windows are rebuilt: Start over)`, result: 'note' }); return json(res, 200, { ok: true, note: size ? `${size} % — press Start over to rebuild the two screens at this size` : 'the cockpit will leave size and distance alone', settings: s }); }
    if (p === '/api/pocketxr/3doff' && req.method === 'POST') { if (!acts(req, res)) return; const r = await pocketxrSteadySettings(); appendLog({ task: 'desk', what: `pocket-xr's settings: ${r.out || r.error}`, result: r.ok ? 'pass' : 'fail' }); return json(res, 200, r); }
    if (p === '/api/desk/open' && req.method === 'POST') { if (!acts(req, res)) return; const b = await readBody(req); const r = await openHarnessPage(Number(b.screen) || 1, { swap: !!b.swap }); appendLog({ task: 'desk', what: `open harness page on screen ${b.screen}${b.swap ? ' (swapped)' : ''}: ${r.note || r.error}`, result: r.ok ? 'pass' : 'fail' }); return json(res, 200, r); }
    if (p === '/api/desk/fix' && req.method === 'POST') { if (!acts(req, res)) return; const b = await readBody(req); const r = await deskFix(String(b.id || '')); appendLog({ task: 'desk', what: 'Fix button: ' + b.id, result: r.ok ? 'pass' : 'fail', note: r.note || r.error || '' }); return json(res, 200, r); }
    if (p === '/api/log' && req.method === 'GET') return json(res, 200, readLog());
    if (p === '/api/log' && req.method === 'POST') { if (!acts(req, res)) return; const b = await readBody(req); return json(res, 200, appendLog({ task: String(b.task || ''), what: String(b.what || ''), result: String(b.result || 'note'), note: String(b.note || '') })); }
    if (p === '/api/reconnect' && req.method === 'POST') {
      if (!acts(req, res)) return;
      const r = await adb(['connect', PHONE], { serial: null, timeout: 10000 });
      appendLog({ task: 'B3', what: 'reconnect button: adb connect ' + PHONE, result: /connected/.test(r.out) ? 'pass' : 'fail', note: String(r.out || r.err).trim() });
      return json(res, 200, { ok: /connected/.test(r.out), out: String(r.out || r.err).trim() });
    }
    if (p === '/api/wake' && req.method === 'POST') {
      if (!acts(req, res)) return;
      const r = await adb(['shell', 'input', 'keyevent', 'KEYCODE_WAKEUP']);
      const wake = parseWakefulness(await sh('dumpsys power | grep mWakefulness='));
      return json(res, 200, { ok: r.ok && wake === 'Awake', wakefulness: wake, err: r.err });
    }
    if (p === '/api/projection' && req.method === 'GET') return json(res, 200, await projectionState());
    if (p === '/api/projection' && req.method === 'POST') {
      if (!acts(req, res)) return;
      const b = await readBody(req); const mode = b.mode === 'desktop' ? 'desktop' : 'mirroring';
      const r = await setProjection(mode);
      appendLog({ task: 'M2', what: `projection button: ${mode}`, result: r.ok ? 'pass' : 'fail', note: r.error || `requested ${r.requested || '?'}, ended ${r.ended || '?'}${r.refused ? ', the phone refused desktop mode' : ''}` });
      return json(res, 200, r);
    }
    if (p === '/api/pocketxr' && req.method === 'GET') return json(res, 200, await pocketxrState());
    if (p === '/api/pocketxr/helper' && req.method === 'POST') {
      if (!acts(req, res)) return;
      const r = await pocketxrHelperStart();
      appendLog({ task: 'M3.3', what: 'pocket-xr helper started from this PC (app_process, the app\'s own launch line)', result: r.ok ? 'pass' : 'fail', note: r.error || `pid ${r.pid}, binder handed: ${r.handed}, panel host: ${r.panelHost}` });
      return json(res, 200, r);
    }
    if (p === '/api/pocketxr/start' && req.method === 'POST') {
      if (!acts(req, res)) return;
      const r = await pocketxrStart();
      appendLog({ task: 'M3', what: 'launch button: pocket-xr + helper + Space', result: r.ok ? 'pass' : 'fail', note: `space open: ${r.spaceOpen}, helper handed: ${r.helper?.handed}, panels: ${r.panels ?? '?'}` });
      return json(res, 200, r);
    }
    if ((p === '/api/pocketxr/steady' || p === '/api/pocketxr/recentre') && req.method === 'POST') {
      // Buttons on pocket-xr's trackpad (display 0): Steady = Ultrawide canvas, windows in a row; Recentre = windows back in front.
      if (!acts(req, res)) return;
      const before = glassesDisplay(parseDisplays(await sh('dumpsys display | grep DisplayDeviceInfo')));
      if (p === '/api/pocketxr/recentre') { await setupActions.recentre(); const r = { ok: true, out: 'Recentre pressed' }; return json(res, 200, r); }
      const k = await trackpadKey('Steady mode'); if (!k.ok) return json(res, 200, { ok: false, error: k.error }); await pause(12000);
      const after = glassesDisplay(parseDisplays(await sh('dumpsys display | grep DisplayDeviceInfo')));
      const mode = (g) => (g ? `${g.width}×${g.height}` : 'no glasses');
      appendLog({ task: 'M3', what: 'Steady button on the trackpad (toggles pocket-xr\'s Steady mode: Ultrawide + largest screen size, windows in a row)', result: after ? 'pass' : 'fail', note: `glasses ${mode(before)} → ${mode(after)}` });
      return json(res, 200, { ok: !!after, out: `Steady toggled; the glasses went ${mode(before)} → ${mode(after)} (look through them: the picture is not captured in this mode)` });
    }
    if (p === '/api/pocketxr/key' && req.method === 'POST') {
      // the bar's plain keys; Steady mode is deliberately not one of them (it blanked the glasses on 26 Dec)
      if (!acts(req, res)) return; const b = await readBody(req);
      const label = PLAIN_KEYS.find((k) => k.toLowerCase() === String(b.label || '').toLowerCase());
      if (!label) return json(res, 400, { ok: false, error: `key must be one of ${PLAIN_KEYS.join(', ')}` });
      const r = await keyPress(label);
      appendLog({ task: 'CTL', what: `control bar: ${label}`, result: r.ok ? 'pass' : 'fail', note: r.out || r.error || '' });
      return json(res, 200, r);
    }
    if (p === '/api/pocketxr/window' && req.method === 'POST') {
      if (!acts(req, res)) return; const b = await readBody(req);
      const r = await windowAct(String(b.act || ''), !!b.hold);
      appendLog({ task: 'CTL', what: `control bar: window ${b.act}${b.hold ? ' (held)' : ''}`, result: r.ok ? 'pass' : 'fail', note: r.out || r.error || '' });
      return json(res, 200, r);
    }
    if (p === '/api/pocketxr/newwindows' && req.method === 'POST') {
      if (!acts(req, res)) return; const b = await readBody(req);
      const r = await menuSlider(b.what === 'distance' ? 'distance' : 'size', Number(b.delta) || 0);
      appendLog({ task: 'CTL', what: `control bar: new windows ${b.what} ${Number(b.delta) > 0 ? '+' : ''}${b.delta}`, result: r.ok ? 'pass' : 'fail', note: r.out || r.error || '' });
      return json(res, 200, r);
    }
    if (p === '/api/pocketxr/textsize' && req.method === 'POST') {
      if (!acts(req, res)) return; const b = await readBody(req);
      const r = await textSize(Number(b.delta) || 0, b.app || '');
      appendLog({ task: 'CTL', what: `control bar: text size ${Number(b.delta) > 0 ? '+' : ''}${b.delta} dpi`, result: r.ok ? 'pass' : 'fail', note: r.out || r.error || '' });
      return json(res, 200, r);
    }
    if (p === '/api/pocketxr/newinstance' && req.method === 'POST') {
      if (!acts(req, res)) return; const b = await readBody(req);
      const r = await pocketxrNewInstance(b.on !== false && b.on !== 'off');
      appendLog({ task: 'TWIN', what: `pocket-xr "Open a new instance" ${b.on === false || b.on === 'off' ? 'off' : 'on'}`, result: r.ok ? 'pass' : 'fail', note: r.out || r.error || '' });
      return json(res, 200, r);
    }
    if (p === '/api/pocketxr/desktop' && req.method === 'POST') {
      if (!acts(req, res)) return; const b = await readBody(req);
      const on = b.on !== false && b.on !== 'off';
      const app = b.app === undefined ? 'Chrome' : String(b.app); // '' = every window in the Space
      const r = await desktopSize(on, app);
      appendLog({ task: 'TWIN', what: `${app || 'all'} windows' displays ${on ? 'forced to 1920×1080 at 160 dpi' : 'back to pocket-xr\'s size'}`, result: r.ok ? 'pass' : 'fail', note: r.out || r.error || '' });
      return json(res, 200, r);
    }
    if (p === '/api/pocketxr/panel' && req.method === 'POST') {
      if (!acts(req, res)) return;
      const b = await readBody(req);
      const r = await pocketxrPanel(b.app, { second: !!b.second });
      appendLog({ task: 'M3.4', what: `panel button: open ${String(b.app || '?').slice(0, 60)} in the Space`, result: r.ok ? 'pass' : 'fail', note: r.error || `${r.pkg || ''}: ${r.made?.length ? 'virtual display "Pocket XR: ' + r.made.join('", "') + '" made' : 'no new panel'}; ${r.message ? 'pocket-xr said "' + r.message + '"; ' : ''}panels now: ${(r.panelNames || []).join(', ') || r.panels || 0}` });
      return json(res, 200, r);
    }
    if (p === '/api/setup' && req.method === 'GET') return json(res, 200, setupRunner.snapshot());
    if (p === '/api/setup/start' && req.method === 'POST') {
      if (!acts(req, res)) return; const b = await readBody(req);
      // the run goes on by itself; the page polls ./api/setup. Answer within a moment so the button shows the first step running.
      const p0 = setupRunner.start(String(b.mode || ''), { resume: !!b.resume });
      p0.then((r) => { const run = r.sequences?.find((x) => x.id === b.mode)?.run; appendLog({ task: String(b.mode || '').toUpperCase(), what: `set-up button: ${b.resume ? 'retry' : 'start'} ${b.mode}`, result: run?.state === 'done' ? 'pass' : run?.state === 'failed' ? 'fail' : 'note', note: run ? run.steps.filter((s) => s.state !== 'todo').map((s) => `${s.id}: ${s.state}`).join(', ') : 'unknown mode' }); }).catch(() => {});
      const r = await Promise.race([p0, pause(400).then(() => setupRunner.snapshot())]);
      return json(res, 200, r);
    }
    if (p === '/api/setup/done' && req.method === 'POST') {
      if (!acts(req, res)) return; const b = await readBody(req);
      const p0 = setupRunner.done(String(b.mode || '')); p0.catch(() => {});
      return json(res, 200, await Promise.race([p0, pause(2500).then(() => setupRunner.snapshot())]));
    }
    if (p === '/api/setup/reset' && req.method === 'POST') { if (!acts(req, res)) return; const b = await readBody(req); return json(res, 200, setupRunner.reset(String(b.mode || ''))); }
    if (p === '/api/setup/shot' && req.method === 'GET') {
      const f = join(STEP_DIR, String(url.searchParams.get('f') || '').replace(/[^a-z0-9.\-]/gi, ''));
      if (!f.endsWith('.png') || !existsSync(f)) return json(res, 404, { error: 'no such picture' });
      res.writeHead(200, { 'content-type': 'image/png', 'cache-control': 'no-store' }); return res.end(readFileSync(f));
    }
    if (p === '/api/setup/proof' && req.method === 'GET') {
      const f = join(DATA_DIR, `proof-${String(url.searchParams.get('mode') || '').replace(/[^a-z0-9]/g, '')}.png`);
      if (!existsSync(f)) return json(res, 404, { error: 'no proof picture yet' });
      res.writeHead(200, { 'content-type': 'image/png', 'cache-control': 'no-store' }); return res.end(readFileSync(f));
    }
    if (p === '/api/screen' && req.method === 'GET') {
      // which=phone | glasses | <physical display id>. PNG straight from the phone; the warning text before the PNG is cut.
      const which = url.searchParams.get('which') || 'phone';
      let id = which;
      if (which === 'phone' || which === 'glasses') {
        const d = parseDisplays(await sh('dumpsys display | grep DisplayDeviceInfo'));
        const pick = which === 'glasses' ? glassesDisplay(d) : phoneDisplay(d);
        if (!pick) return json(res, 404, { error: which === 'glasses' ? 'the phone sees no glasses display' : 'no phone display' });
        id = pick.id;
      }
      const r = await adb(['exec-out', 'screencap', '-p', '-d', id], { binary: true, timeout: 20000 });
      const off = r.ok ? pngOffset(r.out) : -1;
      if (off < 0) return json(res, 502, { error: 'no PNG from the phone', detail: r.err });
      const png = r.out.subarray(off);
      // a 3840×1080 PNG under 40 KB is a flat colour: after a projection re-negotiation the mirror is a protected layer and the capture comes out black
      const blank = png.length < 40000 && which === 'glasses';
      res.writeHead(200, { 'content-type': 'image/png', 'cache-control': 'no-store', 'x-cockpit-blank': blank ? '1' : '0' }); return res.end(png);
    }
    // static
    let f = p === '/' ? '/index.html' : p;
    const file = normalize(join(ROOT, f));
    if (!file.startsWith(ROOT) || !existsSync(file) || /serve\.mjs$|\.test\.mjs$/.test(file)) { res.writeHead(404); return res.end('not found'); }
    const ext = file.slice(file.lastIndexOf('.'));
    res.writeHead(200, { 'content-type': TYPES[ext] || 'application/octet-stream', 'cache-control': 'no-store' });
    return res.end(readFileSync(file));
  } catch (e) {
    return json(res, 500, { error: e.message });
  }
}).listen(PORT, '127.0.0.1', () => console.log(`glasses cockpit on http://127.0.0.1:${PORT}/ (adb: ${ADB})`));
// the second stack, so http://localhost works whichever family resolves first
try { createServer((req, res) => { res.writeHead(307, { location: `http://127.0.0.1:${PORT}${req.url}` }); res.end(); }).listen(PORT, '::1'); } catch { /* no IPv6 */ }
