import test from 'node:test';
import assert from 'node:assert/strict';
import { parsePanelDisplays, parseGlassesLogicalId, POCKETXR, parsePackage, pocketxrHelperCommand, parseHelperLog, parsePanels, parsePocketxrPanels, parseMirror, parseProjectionLog, parseDisplays, glassesDisplay, phoneDisplay, parseBattery, parseAudioDevice, parseWifiIp, parseWakefulness, pngOffset, preflights, summarize, PHONE, parseUiNodes, uiNode, pocketxrAppRow, pocketxrLaunchMessage, parseMenuSlider, menuSliderValue, menuSliderTapX, sliderUnder } from './glasses-lib.mjs';

const DUMP = `  DisplayDeviceInfo{"Built-in screen": uniqueId="local:4630946846403687043", 2156 x 2344, modeId 1, touch INTERNAL, rotation 0, type INTERNAL, address {port=131}, deviceProductInfo DeviceProductInfo{name=, manufacturerPnpId=QCM}, state OFF, committedState OFF}
  DisplayDeviceInfo{"Built-in screen": uniqueId="local:4630946324137792644", 1060 x 2376, modeId 7, touch INTERNAL, type INTERNAL, deviceProductInfo DeviceProductInfo{name=, manufacturerPnpId=QCM}, state ON, committedState ON}
  DisplayDeviceInfo{"HDMI screen": uniqueId="local:4626964009369245189", 3840 x 1080, modeId 47, touch EXTERNAL, rotation 0, type EXTERNAL, address {port=5}, deviceProductInfo DeviceProductInfo{name=XREAL One Pro, manufacturerPnpId=MRG, productId=16640}, state ON, committedState ON, FLAG_PRESENTATION}
`;

test('parseDisplays reads the three displays with physical ids and products', () => {
  const d = parseDisplays(DUMP);
  assert.equal(d.length, 3);
  assert.deepEqual(d[2], { label: 'HDMI screen', id: '4626964009369245189', width: 3840, height: 1080, product: 'XREAL One Pro', state: 'ON', type: 'EXTERNAL' });
  assert.equal(d[0].state, 'OFF');
});

test('glassesDisplay finds XREAL, phoneDisplay the internal screen that is ON', () => {
  const d = parseDisplays(DUMP);
  assert.equal(glassesDisplay(d).id, '4626964009369245189');
  assert.equal(phoneDisplay(d).id, '4630946324137792644');
  assert.equal(glassesDisplay(d.slice(0, 2)), null);
});

test('battery, audio, wifi, wakefulness parsers', () => {
  assert.deepEqual(parseBattery('  AC powered: false\n  USB powered: false\n  status: 3\n  level: 30\n'), { level: 30, charging: false, status: 3 });
  assert.equal(parseBattery('status: 2\nlevel: 80').charging, true);
  assert.equal(parseAudioDevice('   Current: 1 (earpiece): 10\n   Devices: usb_headset(4000000)\n'), 'usb_headset');
  assert.equal(parseWifiIp('    inet 192.168.1.100/24 brd 192.168.1.255 scope global wlan0'), '192.168.1.100');
  assert.equal(parseWakefulness('  mWakefulness=Awake\n'), 'Awake');
});

test('pngOffset skips the multi-display warning', () => {
  const buf = Buffer.concat([Buffer.from('[Warning] Multiple displays were found\n'), Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2])]);
  assert.equal(buf.subarray(pngOffset(buf))[0], 0x89);
  assert.equal(pngOffset(Buffer.from('nothing')), -1);
});

test('preflights: all green when everything is as on 26 Dec', () => {
  const c = preflights({ devices: `List of devices attached\n${PHONE}\tdevice\n`, echo: 'ok', echoMs: 40, model: 'VER-N49', wifiIp: '192.168.1.100',
    adbEnabled: '1', adbWifi: '1', stayOn: '7', wakefulness: 'Awake', battery: { level: 30, charging: false }, displays: parseDisplays(DUMP), audio: 'usb_headset', mirror: { source: 0, sourceName: 'Built-in screen' } });
  assert.deepEqual(summarize(c), { ok: true, fail: 0, warn: 0, pass: 9, total: 9 });
  assert.match(c.find((x) => x.id === 'glasses').evidence, /XREAL One Pro 3840×1080, ON/);
});

test('preflights: phone gone = listed, answers, wifi fail; glasses missing = fail; low battery = warn', () => {
  const c = preflights({ devices: 'List of devices attached\n', echo: '', echoError: 'timeout', displays: [], battery: { level: 12, charging: false } });
  const by = Object.fromEntries(c.map((x) => [x.id, x.state]));
  assert.equal(by.listed, 'fail'); assert.equal(by.answers, 'fail'); assert.equal(by.wifi, 'fail'); assert.equal(by.glasses, 'fail'); assert.equal(by.battery, 'warn');
  assert.equal(summarize(c).ok, false);
});

test('parseMirror reads the composer mirror root; parseProjectionLog reads what was asked and what came of it', () => {
  assert.deepEqual(parseMirror('    ├─ MirrorRoot#5498 pid=2806 uid=1000\n    │  └─ (Mirroring) Display 0 name="Built-in screen"#50\n'), { source: 0, sourceName: 'Built-in screen' });
  assert.equal(parseMirror('nothing'), null);
  const log = 'I HnPCExplorer#ControlPanelService: Set projection mode: desktop\nI HwAudioService: desktopModeChanged calling pkg=android.uid.system:1000 newMode=-1\nI HwAudioService: desktopModeChanged calling pkg=android.uid.system:1000 newMode=0\n';
  assert.deepEqual(parseProjectionLog(log), { requested: 'desktop', ended: 'mirroring', refused: true });
  assert.deepEqual(parseProjectionLog(log.replace('newMode=0', 'newMode=1')), { requested: 'desktop', ended: 'desktop', refused: false });
  assert.deepEqual(parseProjectionLog(''), { requested: '', ended: '', refused: false });
});

test('pocket-xr: package, helper command, helper log, panels', () => {
  assert.deepEqual(parsePackage('    versionCode=361 minSdk=30 targetSdk=36\n    versionName=1.9.2\n    appId=10551\n'), { versionName: '1.9.2', versionCode: 361, uid: 10551 });
  assert.equal(parsePackage("Unable to find package: com.hayeco.flipspaces"), null);
  const cmd = pocketxrHelperCommand('/data/app/x/base.apk', 10551, 361);
  assert.match(cmd, /^pkill -f '\^pocketxr_helper'/);
  assert.match(cmd, /setsid app_process -Djava.class.path='\/data\/app\/x\/base.apk' \/system\/bin --nice-name=pocketxr_helper 'com.hayeco.flipspaces.platform.helper.HelperMain' 'com.hayeco.flipspaces' 10551 361 <\/dev\/null >\/data\/local\/tmp\/pocketxr-helper.log 2>&1 &/);
  assert.match(cmd, /echo POCKETXR_HELPER_STARTED \$pid$/);
  assert.deepEqual(parseHelperLog('12-26 12:02:13.156 helper starting: pid 8724, uid 2000\n12-26 12:02:13.167 binder handed to com.hayeco.flipspaces (try 1): ok\n12-26 12:02:13.501 panel host made\n'), { started: true, pid: 8724, handed: true, panelHost: true });
  assert.deepEqual(parseHelperLog('helper starting: pid 1\nbinder handed to com.hayeco.flipspaces (try 1): no answer\n'), { started: true, pid: 1, handed: false, panelHost: false });
  assert.equal(parsePanels('I FlipSpaces/Space: perf: 60 fps; prepare: 0 panel copies, 0 skipped\n...prepare: 2 panel copies, 1 skipped'), 2);
  assert.equal(parsePanels(''), null);
  assert.equal(POCKETXR.pkg, 'com.hayeco.flipspaces');
});

test('parsePocketxrPanels: one virtual display per app window', () => {
  const d = 'DisplayDeviceInfo{"HDMI screen": uniqueId="local:4626964009369245189", 1920 x 1080}\n' +
    'DisplayDeviceInfo{"Pocket XR: Chrome": uniqueId="virtual:com.android.shell,2000,Pocket XR: Chrome,0", 1786 x 976}\n' +
    'DisplayDeviceInfo{"Pocket XR: Play Store": uniqueId="virtual:com.android.shell,2000,Pocket XR: Play Store,1", 1786 x 976}';
  assert.deepEqual(parsePocketxrPanels(d), ['Chrome', 'Play Store']);
  assert.deepEqual(parsePocketxrPanels('DisplayDeviceInfo{"HDMI screen": x}'), []);
});

test('fed: an app window on the glasses display counts as fed when no mirror root exists', () => {
  assert.equal(parseGlassesLogicalId('DisplayInfo{"Built-in screen", displayId 0, ...}\nDisplayInfo{"HDMI screen", displayId 23, ...}'), 23);
  const base = { devices: `${PHONE}\tdevice`, echo: 'ok', wifiIp: '192.168.1.100', adbEnabled: '1', adbWifi: '1', stayOn: '7', battery: { level: 50 }, displays: parseDisplays(DUMP), audio: 'usb_headset' };
  assert.equal(preflights({ ...base, mirror: null, glassesWindows: 2, glassesLogicalId: 23 }).find((c) => c.id === 'fed').state, 'ok');
  assert.equal(preflights({ ...base, mirror: null, glassesWindows: 0 }).find((c) => c.id === 'fed').state, 'warn');
});

test('ui dump: nodes, the pocket-xr app list rows, the launch message', () => {
  const xml = `<?xml version='1.0'?><hierarchy rotation="0">
<node index="0" text="" class="android.widget.FrameLayout" content-desc="" clickable="false" bounds="[0,0][1060,2376]">
<node index="1" text="Open an app on the glasses" class="android.widget.TextView" content-desc="" clickable="false" bounds="[66,1383][632,1443]"/>
<node index="2" text="Chrome" class="android.widget.EditText" content-desc="" clickable="true" bounds="[48,1467][1012,1659]"/>
<node index="3" text="Search apps" class="android.widget.TextView" content-desc="" clickable="false" bounds="[96,1467][322,1515]"/>
<node index="4" text="Chrome" class="android.widget.TextView" content-desc="" clickable="false" bounds="[228,1719][416,1791]"/>
<node index="5" text="com.android.chrome" class="android.widget.TextView" content-desc="" clickable="false" bounds="[228,1791][605,1839]"/>
<node index="6" text="Chrome Beta" class="android.widget.TextView" content-desc="" clickable="false" bounds="[228,1917][416,1989]"/>
<node index="7" text="com.chrome.beta" class="android.widget.TextView" content-desc="" clickable="false" bounds="[228,1989][605,2037]"/>
<node index="8" text="" class="android.widget.Button" content-desc="Don&apos;t allow" clickable="true" bounds="[0,0][0,0]"/>
</node></hierarchy>`;
  const nodes = parseUiNodes(xml);
  assert.equal(nodes.length, 8, 'the sizeless button is dropped');
  assert.deepEqual(uiNode(nodes, 'open an app on the glasses').center, [349, 1413]);
  assert.equal(uiNode(nodes, 'Chrome', 'EditText').bounds[3], 1659);
  assert.deepEqual(pocketxrAppRow(nodes, 'chrome'), { label: 'Chrome', pkg: 'com.android.chrome', center: [322, 1755] });
  assert.equal(pocketxrAppRow(nodes, 'Chrome Beta').pkg, 'com.chrome.beta');
  assert.equal(pocketxrAppRow(nodes, '').label, 'Chrome', 'no label = the first row');
  assert.equal(pocketxrAppRow(nodes, 'Firefox'), null);
  assert.equal(pocketxrAppRow([], 'Chrome'), null, 'no field = the list is not on the screen');
  const said = parseUiNodes('<node text="Plug in the glasses first. Chrome needs an external display to open on." class="android.widget.TextView" content-desc="" clickable="false" bounds="[0,2200][1060,2300]"/>');
  assert.deepEqual(pocketxrLaunchMessage(said), { message: 'Plug in the glasses first. Chrome needs an external display to open on.', panel: false, noGlasses: true });
  assert.equal(pocketxrLaunchMessage(parseUiNodes('<node text="Adding Chrome as a panel." class="android.widget.TextView" content-desc="" clickable="false" bounds="[0,2200][1060,2300]"/>')).panel, true);
  assert.deepEqual(pocketxrLaunchMessage(nodes), { message: null, panel: false, noGlasses: false });
});

test('parsePanelDisplays: logical ids of the panel displays, a repeated name kept, a repeated id not', () => {
  const dump = `  mBaseDisplayInfo=DisplayInfo{"HDMI screen", displayId 42, real 1920 x 1080}
  mBaseDisplayInfo=DisplayInfo{"Pocket XR: Chrome", displayId 45, real 1736 x 976}
  mOverrideDisplayInfo=DisplayInfo{"Pocket XR: Chrome", displayId 45, real 1920 x 1080}
  mBaseDisplayInfo=DisplayInfo{"Pocket XR: Chrome", displayId 47, real 1736 x 976}
  mBaseDisplayInfo=DisplayInfo{"Pocket XR: Play Store", displayId 46, real 1786 x 976}`;
  assert.deepEqual(parsePanelDisplays(dump), [{ name: 'Chrome', id: 45 }, { name: 'Chrome', id: 47 }, { name: 'Play Store', id: 46 }]);
  assert.deepEqual(parsePanelDisplays(''), []);
});

test('ui dump: a switch node carries checkable and checked', () => {
  const xml = '<node text="Open a new instance" class="android.widget.TextView" bounds="[80,900][700,960]" /><node text="" class="android.view.View" checkable="true" checked="false" clickable="true" bounds="[900,890][1020,970]" />';
  const nodes = parseUiNodes(xml);
  assert.equal(nodes[1].checkable, true); assert.equal(nodes[1].checked, false); assert.equal(nodes[0].checkable, false);
});

test('menu sliders: the labels read, positions and values round-trip, the tap lands inside the padding', () => {
  assert.deepEqual(parseMenuSlider('New windows size: 100 %'), { kind: 'size', value: 100, pos: 33 });
  assert.deepEqual(parseMenuSlider('New windows distance: 1.4 m'), { kind: 'distance', value: 1.4, pos: 20 });
  assert.equal(parseMenuSlider('Wallpaper'), null);
  assert.equal(menuSliderValue('size', 33 + 10), 115); assert.equal(menuSliderValue('size', 0), 50); assert.equal(menuSliderValue('size', 100), 200);
  assert.equal(menuSliderValue('distance', 20 + 5), 1.6); assert.equal(menuSliderValue('distance', 0), 0.5); assert.equal(menuSliderValue('distance', 100), 5);
  assert.equal(menuSliderTapX([0, 0, 1060, 120], 0, 60), 65); assert.equal(menuSliderTapX([0, 0, 1060, 120], 100, 60), 1005);
  const label = { text: 'New windows size: 100 %', desc: '', bounds: [80, 900, 700, 960] };
  const slider = { text: '', desc: '', bounds: [0, 980, 1060, 1100] };
  assert.equal(sliderUnder([label, { text: 'x', desc: '', bounds: [0, 980, 1060, 1100] }, slider], label), slider);
  assert.equal(sliderUnder([label], label), null);
});
