import test from 'node:test';
import assert from 'node:assert/strict';
import { screenPlan, parseIp4, sameSubnet, inTailscaleRange, phoneTailscaleIp, pcTailscaleIp, pickRoute, harnessGate, deskUrls, harnessTargets, screenOf, deskPreflights, summarizeDesk } from './desk-lib.mjs';

// The phone on 26 Dec: on the home Wi-Fi, mobile data on, the carrier's address in Tailscale's range.
const PHONE = `    inet 100.105.188.196/29 scope global rmnet_data2
    inet 10.65.189.199/28 scope global rmnet_data3
    inet 192.168.1.100/24 brd 192.168.1.255 scope global wlan0
    inet 169.254.2.10/24 brd 169.254.2.255 scope global dynamic eth0`;
const PC = [{ iface: 'Ethernet', ip: '192.168.0.138', prefix: 24 }, { iface: 'Wi-Fi', ip: '192.168.1.101', prefix: 24 }];

test('ip addr is parsed with its interface, and a carrier address is not mistaken for Tailscale', () => {
  const a = parseIp4(PHONE);
  assert.deepEqual(a.map((x) => `${x.iface} ${x.ip}/${x.prefix}`), ['rmnet_data2 100.105.188.196/29', 'rmnet_data3 10.65.189.199/28', 'wlan0 192.168.1.100/24', 'eth0 169.254.2.10/24']);
  assert.equal(inTailscaleRange('100.105.188.196'), true);
  assert.equal(phoneTailscaleIp(a), null);                                   // 100.x on rmnet is the carrier
  assert.equal(phoneTailscaleIp([...a, { iface: 'tun0', ip: '100.90.1.2', prefix: 32 }]), '100.90.1.2');
  assert.equal(pcTailscaleIp([...PC, { iface: 'Tailscale', ip: '100.80.3.4', prefix: 32 }]), '100.80.3.4');
  assert.equal(sameSubnet('192.168.1.100', '192.168.1.101'), true);
  assert.equal(sameSubnet('192.168.1.100', '192.168.0.138'), false);
});

test('the route: home network first, Tailscale when away, and what is missing otherwise', () => {
  const home = pickRoute({ phoneAddrs: parseIp4(PHONE), pcAddrs: PC });
  assert.deepEqual([home.kind, home.base, home.phoneIp], ['lan', 'http://192.168.1.101:5099', '192.168.1.100']);
  const awayAddrs = [{ iface: 'rmnet_data2', ip: '100.105.188.196', prefix: 29 }];
  const none = pickRoute({ phoneAddrs: awayAddrs, pcAddrs: PC });
  assert.equal(none.kind, null);
  assert.match(none.why, /Tailscale on this PC and Tailscale connected on the phone/);
  const ts = pickRoute({ phoneAddrs: [...awayAddrs, { iface: 'tun0', ip: '100.90.1.2', prefix: 32 }], pcAddrs: [...PC, { iface: 'Tailscale', ip: '100.80.3.4', prefix: 32 }] });
  assert.deepEqual([ts.kind, ts.base, ts.phoneIp], ['tailscale', 'http://100.80.3.4:5099', '100.90.1.2']);
  // on another Wi-Fi (a café) with Tailscale: Tailscale, not that Wi-Fi
  const cafe = pickRoute({ phoneAddrs: [{ iface: 'wlan0', ip: '10.0.0.7', prefix: 24 }, { iface: 'tun0', ip: '100.90.1.2', prefix: 32 }], pcAddrs: [...PC, { iface: 'Tailscale', ip: '100.80.3.4', prefix: 32 }] });
  assert.equal(cafe.kind, 'tailscale');
});

test('what the harness answered the phone', () => {
  assert.equal(harnessGate(200).state, 'ok');
  const g = harnessGate(403, '{"error":"Your IP (192.168.1.100) is not on the approved list of guests to this site."}', '192.168.1.100');   // seen live 26 Dec
  assert.equal(g.state, 'fail'); assert.match(g.evidence, /192\.168\.1\.100 is not on the guest list/); assert.match(g.fix, /Guests tab/);
  assert.match(harnessGate(0).evidence, /cannot open a connection/);
  assert.match(harnessGate(502).evidence, /502/);
});

test('a screen bigger than pocket-xr\'s 200 % is brought closer instead', () => {
  assert.deepEqual(screenPlan(100), { scale: 100, size: 100, distance: 2.1, reached: 100 });
  assert.deepEqual(screenPlan(200), { scale: 200, size: 200, distance: 2.1, reached: 200 });
  assert.deepEqual(screenPlan(250), { scale: 250, size: 200, distance: 1.7, reached: 247 });
});

test('the two pages and which screen a tab shows', () => {
  const u = deskUrls('http://192.168.1.101:5099', 'abc');
  assert.equal(u[1].url, 'http://192.168.1.101:5099/studio');
  assert.equal(u[2].url, 'http://192.168.1.101:5099/api/localview/abc/app/events-feed/manage/index.html');
  assert.equal(deskUrls(null, 'abc'), null);
  const targets = [{ type: 'page', url: u[1].url + '?x=1' }, { type: 'page', url: 'https://news.example/' }, { type: 'service_worker', url: u[1].url }, { type: 'page', url: u[2].url + '?tab=babysitter' }];
  assert.equal(harnessTargets(targets, 'http://192.168.1.101:5099').length, 2);
  assert.deepEqual(targets.map((t) => screenOf(t.url, u)), [1, null, 1, 2]);
});

test('the preflight table: at home missing Tailscale is a warning (not ready for 4G), away it is required', () => {
  const base = { phoneOnline: true, battery: 38, harnessLocal: true, chrome: true, devtools: true, pocketxr: true, glasses: null };
  const home = deskPreflights({ ...base, route: pickRoute({ phoneAddrs: parseIp4(PHONE), pcAddrs: PC }), gateCode: 403, gateBody: 'not on the approved list' });
  const st = (cs) => Object.fromEntries(cs.map((x) => [x.id, x.state]));
  assert.deepEqual(st(home), { phone: 'ok', battery: 'warn', harness: 'ok', route: 'ok', tsPc: 'warn', tsPhone: 'warn', gate: 'fail', chrome: 'ok', devtools: 'ok', pocketxr: 'ok', glasses: 'warn', glassesMode: 'skip' });
  assert.match(summarizeDesk(home).text, /1 thing to fix first: The harness lets the phone in/);
  const away = deskPreflights({ ...base, battery: 80, route: pickRoute({ phoneAddrs: [{ iface: 'rmnet_data2', ip: '100.105.188.196', prefix: 29 }], pcAddrs: PC }) });
  assert.deepEqual([st(away).route, st(away).tsPc, st(away).tsPhone, st(away).gate], ['fail', 'fail', 'fail', 'skip']);
  const ready = deskPreflights({ ...base, battery: 90, glasses: 'XREAL One Pro 1920×1080', route: pickRoute({ phoneAddrs: parseIp4(PHONE), pcAddrs: PC }), gateCode: 200 });
  assert.deepEqual(summarizeDesk(ready), { ready: true, fails: 0, warns: 3, text: 'Ready, with 3 notes' });
  const sbs = deskPreflights({ ...base, battery: 90, glasses: 'XREAL One Pro 3840×1080', route: pickRoute({ phoneAddrs: parseIp4(PHONE), pcAddrs: PC }), gateCode: 200 });
  assert.equal(st(sbs).glassesMode, 'fail');   // 3840 wide = each eye gets half (seen 26 Dec)
});
