// Evidence shots for fleet task a3b00032 (openspec wifi-keepalive):
//   wifi-settings-off.png          — Management → Settings → Network keep-alive, as shipped: off
//   wifi-settings-reconnecting.png — enabled for "mirkoshome", the loop reconnecting after a drop,
//                                    the facts and the event log
//   wifi-status-cell.png           — Management → Status: the wi-fi cell in every machine's facts
// The harness API is behind the Operator's password, and this box has no Wi-Fi (a wired VM), so
// the shots come from the real Management App bundle served by Vite against a mocked API shaped
// like the real one. Asserts: the card saves (PUT body), "Reconnect now" posts, the status line
// follows the phase, the log lists events, and the Status tab shows ok / reconnecting / down /
// off / no wifi / n/a / ? per machine.
//
//   node client/tests/ui/shot-wifi-keepalive.mjs
import path from 'node:path';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import react from '@vitejs/plugin-react';
import { chromium } from 'playwright';

const clientRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const OUT = path.resolve(clientRoot, '..', 'docs', 'screenshots');
mkdirSync(OUT, { recursive: true });
const now = Date.now();

let settings = { enabled: false, ssid: '', profileName: '', intervalSeconds: 30, minBackoffSeconds: 5, maxBackoffSeconds: 60, adapterResetEnabled: false, resetAfterFailures: 3, adapterName: '', reachabilityEnabled: false, reachabilityTarget: '', reachabilityTimeoutMs: 2500 };
let phase = 'disabled';
let events = [];
const puts = [];
const posts = [];
const status = () => phase === 'disabled'
  ? { phase: 'disabled', enabled: false, requiredSsid: '', currentSsid: null, wlanState: 'connected', dropsLast24h: 0, elevated: false, lastTickAt: now - 4000 }
  : phase === 'ok'
    ? { phase: 'ok', enabled: true, requiredSsid: settings.ssid, currentSsid: settings.ssid, interfaceName: 'Wi-Fi', signal: 81, wlanState: 'connected', connectedSince: now - 3_600_000 * 5, lastDropAt: now - 3_600_000 * 5 - 40_000, lastAttemptAt: now - 3_600_000 * 5 - 12_000, lastAttemptResult: 'reconnected', dropsLast24h: 3, consecutiveFailures: 0, backoffSeconds: 0, nextAttemptAt: null, reachability: 'ping 192.168.1.1 2 ms', lastTickAt: now - 4000, elevated: false }
    : { phase: 'reconnecting', enabled: true, requiredSsid: settings.ssid, currentSsid: null, interfaceName: 'Wi-Fi', wlanState: 'disconnected', connectedSince: null, lastDropAt: now - 47_000, lastAttemptAt: now - 7_000, lastAttemptResult: 'netsh wlan connect name=mirkoshome: Connection request was completed successfully.', dropsLast24h: 4, consecutiveFailures: 1, backoffSeconds: 10, nextAttemptAt: now + 3_000, reachability: null, lastTickAt: now - 2000, elevated: false };
const payload = () => ({ settings, status: status(), events, capabilities: { elevated: false, reconnect: 'netsh wlan connect name=<profile> needs no elevation for a profile this Windows user already saved', adapterReset: 'the harness is NOT elevated: the adapter reset is skipped (netsh interface set interface needs administrator)' } });

const wifi = (state, extra = {}) => ({ state, enabled: state !== 'disabled', ssid: state === 'ok' ? 'mirkoshome' : null, requiredSsid: state === 'disabled' ? null : 'mirkoshome', dropsLast24h: state === 'ok' ? 1 : state === 'reconnecting' ? 3 : 0, detail: null, ...extra });
const machine = (label, sourceId, extra = {}) => ({ machine: label, sourceId, self: false, address: `http://192.168.1.${20 + sourceId.length}:5099`, reachable: true, status: 'ok', detail: null, version: '1.0.0+abcdef0', behind: false, acceptsSends: true, acceptsUpgrades: true, acceptsProvisioning: true, gateOpen: true, allowSends: true, managedCount: 0, overview: null, staleTasks: [], agents: [], ...extra });
const fleet = { at: now, hubVersion: '1.0.0+abcdef0', machines: [
  machine('DESKTOP-POAPPP3', 'self', { self: true, address: null, wifi: wifi('ok') }),
  machine('SPACEX4', 'src-spacex', { wifi: wifi('reconnecting', { detail: 'netsh wlan connect name=mirkoshome failed: There is no profile "mirkoshome" assigned to the specified interface.' }) }),
  machine('MONSTER', 'src-monster', { wifi: wifi('down', { detail: 'reconnect failed: network did not come back' }) }),
  machine('razvoj2016', 'src-razvoj', { wifi: wifi('unsupported', { detail: 'netsh wlan is not available on this machine' }) }),
  machine('laptop', 'src-laptop', { wifi: wifi('disabled') }),
  machine('BIRO-SRV1', 'src-srv1', { version: '1.0.0+0000000', behind: true }),
  machine('HP-LAPTOP-2', 'src-hp2', { reachable: false, status: 'unreachable', detail: 'timeout after 5 s', version: null, wifi: wifi('ok') }),
] };

function mock(pathname, method, body) {
  switch (pathname) {
    case '/api/auth/check': return { authenticated: true };
    case '/api/tasks': return { session: { run: null } };
    case '/api/arch': return { fleet: { selfLabel: 'DESKTOP-POAPPP3' }, gateOpen: true, killSwitch: true, scope: { repoIds: [], fleet: [] }, home: { path: 'C:/arch-home', exists: true, commits: [] }, agents: [], repos: [] };
    case '/api/arch/fleet/status': return fleet;
    case '/api/proxy': return { settings: { role: 'none', homeSubnet: '', allowClients: [], targets: [], via: null, setBrowserProxy: true }, addresses: [{ ip: '192.168.1.50', adapter: 'Wi-Fi', subnet: '192.168.1.0/24' }], port: 5099 };
    case '/api/network/keepalive':
      if (method === 'PUT') {
        puts.push(body);
        settings = { ...settings, ...body, enabled: !!body.enabled && !!String(body.ssid || '').trim() };
        phase = settings.enabled ? 'reconnecting' : 'disabled';
        if (settings.enabled) events = [
          { at: now - 7_000, kind: 'reconnect', text: 'netsh wlan connect name=mirkoshome: Connection request was completed successfully.' },
          { at: now - 47_000, kind: 'drop', text: 'disconnected (no SSID)' },
          { at: now - 3_600_000, kind: 'connected', text: 'on "mirkoshome" (81% signal)' },
          { at: now - 3_600_000 - 5_000, kind: 'settings', text: 'enabled for "mirkoshome"' },
        ];
        return payload();
      }
      return payload();
    case '/api/network/keepalive/reconnect': posts.push('reconnect'); events = [{ at: now, kind: 'operator', text: 'reconnect now requested' }, ...events]; return payload();
    case '/api/network/keepalive/check': posts.push('check'); return payload();
    case '/api/settings/status-pins': return { pins: [] };
    default: return {};
  }
}

const server = await createServer({ root: clientRoot, configFile: false, logLevel: 'error', plugins: [react()], define: { __BUILD_TIME__: '"shot"' }, server: { host: '127.0.0.1', port: 0 } });
await server.listen();
const base = `http://127.0.0.1:${server.httpServer.address().port}`;
const browser = await chromium.launch({ channel: 'chrome' }).catch(() => chromium.launch());
const ctx = await browser.newContext({ viewport: { width: 1380, height: 900 }, deviceScaleFactor: 2 });
await ctx.addInitScript(() => { localStorage.setItem('manageapp.layout', 'tabs'); localStorage.setItem('manageapp.hidden', '[]'); localStorage.setItem('claudeweb_ui_mode', 'advanced'); });
await ctx.route((u) => u.pathname.startsWith('/api/'), (route) => {
  const req = route.request(); const { pathname } = new URL(req.url());
  let body = null; try { body = req.postData() ? JSON.parse(req.postData()) : null; } catch { body = null; }
  route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(mock(pathname, req.method(), body)) });
});
const page = await ctx.newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(e.message));
const shotCard = async (file) => (await page.$('[data-settings-wifi]')).screenshot({ path: path.join(OUT, file) });

// 1) Settings, as shipped: off.
await page.goto(`${base}/manage.html?tab=settings&layout=tabs`, { waitUntil: 'domcontentloaded' });
await page.waitForSelector('[data-settings-wifi] [data-wifi-save]', { timeout: 15000 });
const off = { status: await page.$eval('[data-wifi-status]', (e) => e.dataset.wifiStatus), phase: await page.$eval('[data-wifi-phase]', (e) => e.textContent), reconnectDisabled: await page.$eval('[data-wifi-reconnect]', (b) => b.disabled), perms: await page.$eval('[data-wifi-permissions]', (e) => e.textContent) };
await shotCard('wifi-settings-off.png');

// 2) Enable for mirkoshome, 20 s interval, reachability on; save.
await page.check('[data-wifi-enabled]');
await page.fill('[data-wifi-ssid]', 'mirkoshome');
await page.fill('[data-wifi-interval]', '20');
await page.check('[data-wifi-reach]');
await page.waitForSelector('[data-wifi-reach-target]');
await page.fill('[data-wifi-reach-target]', '192.168.1.1');
await page.click('[data-wifi-save]');
await page.waitForFunction(() => document.querySelector('[data-wifi-status]')?.dataset.wifiStatus === 'reconnecting', null, { timeout: 10000 });
const saved = { put: puts[0], status: await page.$eval('[data-wifi-status]', (e) => e.dataset.wifiStatus), drops: await page.$eval('[data-wifi-drops]', (e) => e.textContent), lastAttempt: await page.$eval('[data-wifi-last-attempt]', (e) => e.textContent), reconnectEnabled: !(await page.$eval('[data-wifi-reconnect]', (b) => b.disabled)) };
await page.click('[data-wifi-log] summary');
await page.waitForSelector('[data-wifi-event]');
const log = await page.$$eval('[data-wifi-event]', (els) => els.map((e) => e.dataset.wifiEvent));
await shotCard('wifi-settings-reconnecting.png');

// 3) Reconnect now.
await page.click('[data-wifi-reconnect]');
await page.waitForFunction(() => document.querySelector('[data-wifi-event="operator"]'), null, { timeout: 10000 });
const reconnect = { posts: [...posts], firstEvent: await page.$eval('[data-wifi-event]', (e) => e.dataset.wifiEvent) };

// 4) Status tab: the wi-fi cell per machine.
await page.goto(`${base}/manage.html?tab=status&layout=tabs`, { waitUntil: 'domcontentloaded' });
await page.waitForSelector('[data-machine-facts] [data-fact="wifi"]', { timeout: 15000 });
const cells = await page.$$eval('[data-machine-facts]', (els) => Object.fromEntries(els.map((e) => [e.dataset.machineFacts, { value: e.querySelector('[data-fact="wifi"] .fs__fact-v')?.textContent, tone: e.querySelector('[data-fact="wifi"]')?.dataset.tone, title: e.querySelector('[data-fact="wifi"]')?.title }])));
const firstFacts = await page.$$eval('[data-machine-facts="self"] [data-fact]', (els) => els.map((e) => e.dataset.fact));
await (await page.$('[data-fleet-status]') || page).screenshot({ path: path.join(OUT, 'wifi-status-cell.png') });
await browser.close();
await server.close();

const checks = {
  shipsOff: off.status === 'disabled' && off.reconnectDisabled && /no elevation/i.test(off.perms),
  savePostsTheWholeCard: saved.put?.enabled === true && saved.put?.ssid === 'mirkoshome' && saved.put?.intervalSeconds === 20 && saved.put?.reachabilityEnabled === true && saved.put?.reachabilityTarget === '192.168.1.1',
  statusFollowsThePhase: saved.status === 'reconnecting' && saved.drops === '4' && /completed successfully/.test(saved.lastAttempt) && saved.reconnectEnabled,
  logListsEvents: log.join(',') === 'reconnect,drop,connected,settings',
  reconnectNowPosts: reconnect.posts.includes('reconnect') && reconnect.firstEvent === 'operator',
  statusCellPerMachine: cells.self?.value === 'ok' && cells.self?.tone === 'ok' && cells['src-spacex']?.value === 'reconnecting' && cells['src-spacex']?.tone === 'warn' && /no profile/.test(cells['src-spacex']?.title || '') && cells['src-monster']?.value === 'down' && cells['src-razvoj']?.value === 'no wifi' && cells['src-laptop']?.value === 'off' && cells['src-srv1']?.value === 'n/a' && cells['src-hp2']?.value === '?',
  wifiSitsBetweenGateAndMaySend: firstFacts.indexOf('wifi') === firstFacts.indexOf('gate') + 1 && firstFacts.indexOf('allow') === firstFacts.indexOf('wifi') + 1,
  noPageErrors: errs.length === 0,
};
console.log(JSON.stringify({ off, saved, log, reconnect, cells, firstFacts, errs, checks }, null, 2));
process.exit(Object.values(checks).every(Boolean) ? 0 : 1);
