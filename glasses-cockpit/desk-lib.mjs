// Glasses cockpit — the Harness desk: pure helpers. Which address the phone uses to reach the harness
// (the home network, else Tailscale), what the harness answered the phone, which pages go on the two
// screens, and the preflight table. No I/O here; serve.mjs gathers the facts.

export const HARNESS_PORT = 5099;
export const CHROME = 'com.android.chrome';
export const TAILSCALE_PKG = 'com.tailscale.ipn';

/** `ip -4 addr` → [{ iface, ip, prefix }] (loopback left out). */
export function parseIp4(out) {
  const res = []; let iface = '';
  for (const line of (out || '').split(/\r?\n/)) {
    const h = line.match(/^\d+:\s*([^:@\s]+)/); if (h) { iface = h[1]; continue; }
    const m = line.match(/inet (\d+\.\d+\.\d+\.\d+)\/(\d+)/);
    if (m && !m[1].startsWith('127.')) res.push({ iface: (line.match(/\s(\S+)\s*$/) || [])[1] || iface, ip: m[1], prefix: Number(m[2]) });
  }
  return res;
}

const num = (ip) => ip.split('.').reduce((a, b) => (a * 256 + Number(b)) >>> 0, 0);
export const sameSubnet = (a, b, prefix = 24) => { const mask = prefix === 0 ? 0 : (~0 << (32 - prefix)) >>> 0; return (num(a) & mask) === (num(b) & mask); };
/** Tailscale hands out 100.64.0.0/10. A mobile carrier can use the same range, so the interface matters too. */
export const inTailscaleRange = (ip) => sameSubnet(ip, '100.64.0.0', 10);
export const phoneTailscaleIp = (addrs) => (addrs || []).find((a) => /^tun\d*$/.test(a.iface) && inTailscaleRange(a.ip))?.ip || null;
export const pcTailscaleIp = (ifaces) => (ifaces || []).find((a) => /tailscale/i.test(a.iface) && inTailscaleRange(a.ip))?.ip || null;

/**
 * The address the phone should use. Home network first (the phone's Wi-Fi and one of this PC's addresses in
 * one subnet); else Tailscale when both ends have it; else none, with what is missing.
 */
export function pickRoute({ phoneAddrs = [], pcAddrs = [], port = HARNESS_PORT } = {}) {
  const wifi = phoneAddrs.find((a) => /^wlan/.test(a.iface));
  const lan = wifi && pcAddrs.find((p) => !inTailscaleRange(p.ip) && sameSubnet(p.ip, wifi.ip, Math.max(wifi.prefix, p.prefix || 24)));
  if (lan) return { kind: 'lan', host: lan.ip, base: `http://${lan.ip}:${port}`, phoneIp: wifi.ip, why: `the phone's Wi-Fi (${wifi.ip}) and this PC (${lan.ip}) are on one network` };
  const pcTs = pcTailscaleIp(pcAddrs), phTs = phoneTailscaleIp(phoneAddrs);
  if (pcTs && phTs) return { kind: 'tailscale', host: pcTs, base: `http://${pcTs}:${port}`, phoneIp: phTs, why: `not on one network; Tailscale links the phone (${phTs}) and this PC (${pcTs})` };
  const missing = [!pcTs && 'Tailscale on this PC', !phTs && 'Tailscale connected on the phone'].filter(Boolean).join(' and ');
  return { kind: null, host: null, base: null, phoneIp: wifi?.ip || null, why: `the phone is not on this PC's network${wifi ? ` (its Wi-Fi is ${wifi.ip})` : ' (no Wi-Fi)'}; reaching the harness then needs ${missing}` };
}

/** What `curl -w "%{http_code}"` from the phone means. */
export function harnessGate(code, body = '', phoneIp = '') {
  const c = Number(code) || 0;
  if (c === 200) return { state: 'ok', evidence: 'the harness answers the phone (200)' };
  if (c === 403 && /approved list|not on the/i.test(body)) return { state: 'fail', evidence: `the harness refuses the phone: its address ${phoneIp || '(see below)'} is not on the guest list`, fix: `In the harness: Guests tab → add ${phoneIp || 'the phone\'s address'} (name it "phone glasses"). The cockpit does not change the guest list itself.` };
  if (c === 0) return { state: 'fail', evidence: 'no answer: the phone cannot open a connection to the harness', fix: 'Is the harness running, and does Windows Firewall let port 5099 in on this network?' };
  return { state: 'fail', evidence: `the harness answered ${c}`, fix: '' };
}

/**
 * How to make a screen `scale` % big. pocket-xr's new-window size stops at 200 %; past that the window is brought
 * closer instead (what you see grows with size / distance). 250 % = 200 % at 1.7 m instead of 2.1 m.
 */
export function screenPlan(scale, baseDistance = 2.1, maxSize = 200) {
  const want = Math.min(400, Math.max(50, Number(scale) || 100));
  const size = Math.min(maxSize, Math.round(want / 5) * 5);
  const distance = Math.max(0.5, Math.round((baseDistance * size / want) * 10) / 10);
  return { scale: want, size, distance, reached: Math.round(size * baseDistance / distance) };
}

/** The two pages: screen 1 the agents, screen 2 the Management dashboard. */
export function deskUrls(base, selfRepoId) {
  if (!base) return null;
  return { 1: { name: 'Agents', url: `${base}/studio` }, 2: { name: 'Management', url: selfRepoId ? `${base}/api/localview/${selfRepoId}/app/events-feed/manage/index.html` : `${base}/studio/arch` } };
}

/** Chrome's open pages (its /json list) that are on the harness. */
export const harnessTargets = (targets, base) => (targets || []).filter((t) => t.type === 'page' && base && String(t.url || '').startsWith(base));
/** Which screen's page a tab shows, or null. */
export const screenOf = (url, urls) => (!urls ? null : String(url || '').startsWith(urls[2].url) ? 2 : String(url || '').startsWith(urls[1].url) ? 1 : null);

/** The preflight table. `f` = the gathered facts. state: ok | fail | warn | skip. */
export function deskPreflights(f) {
  const c = [], add = (id, group, label, state, evidence, fix = '', fixId = '') => c.push({ id, group, label, state, evidence, fix, fixId });
  const r = f.route || {};
  add('phone', 'Phone', 'Phone answers over Wi-Fi ADB', f.phoneOnline ? 'ok' : 'fail', f.phoneOnline ? 'adb shell answers' : 'the phone does not answer', f.phoneOnline ? '' : 'Unlock the phone; on the home Wi-Fi press Reconnect on the Baseline tab.');
  add('battery', 'Phone', 'Battery', f.battery == null ? 'skip' : f.battery < 20 ? 'fail' : f.battery < 40 ? 'warn' : 'ok', f.battery == null ? 'unknown' : `${f.battery} %${f.charging ? ', charging' : ''}`, f.battery != null && f.battery < 40 ? 'The glasses take the charging port and draw from the phone: charge first.' : '');
  add('harness', 'Network', 'The harness is running on this PC', f.harnessLocal ? 'ok' : 'fail', f.harnessLocal ? `port ${HARNESS_PORT} answers here` : `nothing answers on port ${HARNESS_PORT} here`);
  add('route', 'Network', 'A way from the phone to this PC', r.kind ? 'ok' : 'fail', r.why || 'unknown', r.kind ? '' : 'At home: put the phone on this PC\'s Wi-Fi. Away: Tailscale on both (the two rows below).');
  const home = r.kind === 'lan';
  add('tsPc', 'Network', 'Tailscale on this PC', f.pcTailscale ? 'ok' : home ? 'warn' : 'fail', f.pcTailscale ? `this PC is ${f.pcTailscale} on the tailnet` : f.pcTailscaleInstalled ? 'installed, not connected: works at home, NOT away (4G)' : home ? 'not installed: works at home, NOT away (4G)' : 'not installed or not connected', f.pcTailscale ? '' : f.pcTailscaleInstalled ? 'Fix opens Tailscale: sign in with your account (the cockpit does not).' : 'Fix installs Tailscale on this PC. Then sign in with your account (the cockpit does not).', f.pcTailscale ? '' : 'tsPc');
  add('tsPhone', 'Network', 'Tailscale on the phone', f.phoneTailscale ? 'ok' : home ? 'warn' : 'fail', f.phoneTailscale ? `the phone is ${f.phoneTailscale} on the tailnet` : f.phoneTailscaleInstalled ? 'installed, not connected' : home ? 'not installed: works at home, NOT away (4G)' : 'not installed', f.phoneTailscale ? '' : f.phoneTailscaleInstalled ? 'Fix switches it on (first time: sign in on the phone, same account).' : 'Fix opens Tailscale in the Play Store on the phone: install, sign in with the same account.', f.phoneTailscale ? '' : 'tsPhone');
  if (r.kind) { const g = harnessGate(f.gateCode, f.gateBody, r.phoneIp); add('gate', 'Network', 'The harness lets the phone in', g.state, g.evidence, g.fix || ''); }
  else add('gate', 'Network', 'The harness lets the phone in', 'skip', 'no way to the harness yet');
  add('chrome', 'Screens', 'Chrome on the phone', f.chrome ? 'ok' : 'fail', f.chrome ? `Chrome ${f.chromeVersion || ''}`.trim() : 'not installed');
  add('devtools', 'Screens', 'The cockpit can see and steer Chrome\'s tabs', f.devtools ? 'ok' : f.chrome ? 'warn' : 'skip', f.devtools ? 'Chrome\'s debugging socket answers over ADB' : 'Chrome is not running, or its debugging socket is not there', f.devtools ? '' : 'Open Chrome once on the phone. Without this the cockpit opens the pages but cannot check them.');
  add('pocketxr', 'Screens', 'pocket-xr installed (it places the two screens)', f.pocketxr ? 'ok' : 'fail', f.pocketxr ? 'installed' : 'not installed', f.pocketxr ? '' : 'The M3 tab installs it.');
  add('glasses', 'Screens', 'Glasses plugged into the phone', f.glasses ? 'ok' : 'warn', f.glasses || 'not plugged in', f.glasses ? '' : 'Plug them in when you start Set it up; everything above can be checked without them.');
  const wide = /3840/.test(f.glasses || '');
  add('glassesMode', 'Screens', 'The glasses\' own mode: 2D, Follow, Stabilizer off', !f.glasses ? 'skip' : wide ? 'fail' : 'warn',
    !f.glasses ? 'not plugged in' : wide ? 'the glasses report 3840×1080: their 3D (side by side) or Ultrawide mode is on, so each eye gets half the picture' : 'the glasses report 1920×1080 (2D). Their REAL 3D, Follow / Anchor and Stabilizer cannot be read from here',
    !f.glasses ? '' : 'On the glasses (X = the red button): double-press X → menu → 3D Mode off; press X once for Follow; Spatial Screen → Stabilizer off. Test: both eyes must see the same picture.');
  return c;
}

export const summarizeDesk = (checks) => {
  const fail = checks.filter((x) => x.state === 'fail'), warn = checks.filter((x) => x.state === 'warn');
  return { ready: fail.length === 0, fails: fail.length, warns: warn.length, text: fail.length ? `${fail.length} thing${fail.length === 1 ? '' : 's'} to fix first: ${fail.map((x) => x.label).join(' · ')}` : warn.length ? `Ready, with ${warn.length} note${warn.length === 1 ? '' : 's'}` : 'Ready' };
};
