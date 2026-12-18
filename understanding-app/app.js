// A repo agent manages its own local apps (openspec agent-local-apps-self-service) — a working
// model of the two records every tool writes and the three surfaces that read them.
const $ = (id) => document.getElementById(id);
const HARNESS_PORT = 5099;

// prg's state: the registry rows (id, name, port, kind, updatedBy) and the cache findings (by port).
let reg = [{ id: 'understanding', name: 'Understanding', port: 0, kind: 'harness' }, { id: 'goal', name: 'Goal', port: 0, kind: 'harness' }];
let cache = [];
let consoleLines = [];
let file = null;
let done = new Set();

const CALLS = [
  { k: 'register', label: 'register_local_app · Admin console :5300 apps/admin "npm run dev"', run() {
      if (reg.some((a) => a.port === 5300)) return bad('conflict', 'port 5300 is already registered as admin-console — update_local_app changes it, remove_local_app frees it');
      reg.push({ id: 'admin-console', name: 'Admin console', port: 5300, kind: 'repo', updatedBy: 'agent:prg' });
      cache = cache.filter((f) => f.port !== 5300).concat({ port: 5300, folder: 'apps/admin', startCommand: 'npm run dev', buildCommand: '' });
      consoleLines.unshift('Register · Admin console (agent) — registered by agent:prg, folder <repo>\\apps\\admin, start: npm run dev');
      return ok('registered', 'Admin console (:5300, id admin-console) is on the Local tab and the dock now; <code>my_local_apps action start app=admin-console</code> launches it. Both records written in one call.');
    } },
  { k: 'harness', label: 'register_local_app · Sneaky :5099', run() {
      return bad('error', `port ${HARNESS_PORT} is the harness itself — a local app cannot be registered on it. Nothing written.`);
    } },
  { k: 'escape', label: 'register_local_app · folder ../other', run() {
      return bad('error', 'folder ../other leaves your repo folder — an app\'s folder must be under the checkout. Nothing written.');
    } },
  { k: 'update', label: 'update_local_app · app=admin-console port=5310 startCommand="npm start"', run() {
      const a = reg.find((x) => x.id === 'admin-console');
      if (!a) return bad('not-found', 'no local app "admin-console" for prg — register it first');
      const f = cache.find((x) => x.port === a.port) || { folder: '', buildCommand: '' };
      cache = cache.filter((x) => x.port !== a.port).concat({ port: 5310, folder: f.folder, startCommand: 'npm start', buildCommand: f.buildCommand });
      a.port = 5310; a.updatedBy = 'agent:prg';
      consoleLines.unshift('Update · Admin console (agent) — admin-console changed by agent:prg: port 5300 → 5310, start → "npm start"');
      return ok('updated', 'Only the given fields changed; the id (and the Local-tab URL) stayed; the cache row moved from :5300 to :5310 keeping its folder.');
    } },
  { k: 'operator', label: 'Operator adds :5400 on the Local tab (no folder, no command)', run() {
      if (reg.some((a) => a.port === 5400)) return bad('—', 'already there');
      reg.push({ id: 'app-5400', name: 'App :5400', port: 5400, kind: 'repo', updatedBy: 'operator' });
      return ok('operator', 'The Operator\'s form writes the registry only: no folder, no start command — <code>my_local_apps</code> says "registered but never discovered". No 🤖 on the tile: stamped <code>operator</code>.');
    } },
  { k: 'fill', label: 'update_local_app · app=5400 folder=apps/api startCommand="dotnet run"', run() {
      const a = reg.find((x) => x.port === 5400);
      if (!a) return bad('not-found', 'no local app "5400" for prg — let the Operator add it first');
      cache = cache.filter((x) => x.port !== 5400).concat({ port: 5400, folder: 'apps/api', startCommand: 'dotnet run', buildCommand: '' });
      a.updatedBy = 'agent:prg';
      consoleLines.unshift('Update · App :5400 (agent) — app-5400 changed by agent:prg: folder → <repo>\\apps\\api, start → "dotnet run"');
      return ok('updated', 'The Operator\'s row gained a folder and a start command; it is now startable and restamped <code>agent:prg</code> (the last change is the agent\'s).');
    } },
  { k: 'export', label: 'export_local_apps', run() {
      const apps = reg.filter((a) => a.kind === 'repo').map((a) => { const f = cache.find((x) => x.port === a.port) || {}; return { id: a.id, name: a.name, port: a.port, folder: f.folder ?? '', startCommand: f.startCommand ?? '', buildCommand: f.buildCommand ?? '' }; });
      file = { format: 'claude-web/local-apps@1', repo: 'prg', exportedAt: '2026-12-18T12:00:00Z', exportedBy: 'agent:prg', apps };
      const missing = apps.filter((a) => !a.startCommand).map((a) => a.name);
      return ok('exported', `${apps.length} app(s) written to <code>local-apps.json</code>${missing.length ? ` — no start command recorded for ${missing.join(', ')}` : ''}. Commit it; <code>import_local_apps</code> on a fresh checkout registers the same apps.`);
    } },
  { k: 'remove', label: 'remove_local_app · app=Admin console', run() {
      const a = reg.find((x) => x.id === 'admin-console');
      if (!a) return bad('not-found', 'no local app "Admin console" for prg');
      reg = reg.filter((x) => x !== a); cache = cache.filter((x) => x.port !== a.port);
      consoleLines.unshift(`Remove · Admin console (agent) — unregistered (id admin-console, :${a.port}) by agent:prg; its cached folder / commands dropped too`);
      return ok('removed', 'Gone from the Local tab and the dock. Removing a registration stops nothing — a listening app is stopped with <code>my_local_apps action stop</code> first.');
    } },
  { k: 'import', label: 'import_local_apps (from the exported file)', run() {
      if (!file) return bad('not-found', 'local-apps.json does not exist — export_local_apps writes one');
      let added = 0, updated = 0, unchanged = 0;
      for (const e of file.apps) {
        const m = reg.find((a) => a.id === e.id) || reg.find((a) => a.kind === 'repo' && a.port === e.port);
        const f = m && cache.find((x) => x.port === m.port);
        if (!m) { reg.push({ id: e.id, name: e.name, port: e.port, kind: 'repo', updatedBy: 'agent:prg' }); cache.push({ port: e.port, folder: e.folder, startCommand: e.startCommand, buildCommand: e.buildCommand }); added++; }
        else if (m.name === e.name && m.port === e.port && f && f.folder === e.folder && f.startCommand === e.startCommand) unchanged++;
        else { cache = cache.filter((x) => x.port !== m.port).concat({ port: e.port, folder: e.folder, startCommand: e.startCommand, buildCommand: e.buildCommand }); m.name = e.name; m.port = e.port; m.updatedBy = 'agent:prg'; updated++; }
      }
      if (added + updated) consoleLines.unshift(`Import · local apps (agent) — imported local-apps.json into prg: ${added} added, ${updated} updated, ${unchanged} unchanged by agent:prg`);
      return ok(added + updated ? 'imported' : 'imported (no change)', `${added} added, ${updated} updated, ${unchanged} unchanged. Matched by id, then by port; an identical file is a no-op with no console line.`);
    } },
  { k: 'other', label: 'another repo\'s agent: remove_local_app · app="Admin console"', run() {
      return bad('not-found', 'no local app "Admin console" for <b>other</b> — the call speaks for the repo in its MCP URL, so prg\'s list is never even consulted. Nothing written.');
    } },
];

const ok = (status, text) => ({ ok: true, status, text });
const bad = (status, text) => ({ ok: false, status, text });

function render(res) {
  $('calls').innerHTML = CALLS.map((c) => `<button data-k="${c.k}" class="${done.has(c.k) ? 'on' : ''}">${c.label}</button>`).join('');
  $('calls').querySelectorAll('button').forEach((b) => b.addEventListener('click', () => { const c = CALLS.find((x) => x.k === b.dataset.k); done.add(c.k); render(c.run()); }));
  $('say').innerHTML = res ? `<span class="${res.ok ? 'ok' : 'bad'}">${res.status}</span> — ${res.text}` : 'Pick a call. Every answer says what was written, what the Operator now sees, and what to do next.';
  $('reg').textContent = reg.map((a) => `${a.id.padEnd(14)} ${a.name.padEnd(14)} ${a.kind === 'harness' ? '(harness)' : ':' + a.port}  ${a.updatedBy ? 'updatedBy=' + a.updatedBy : ''}`).join('\n');
  $('cache').textContent = cache.length ? cache.map((f) => `:${f.port}  folder=${JSON.stringify(f.folder)}  start=${JSON.stringify(f.startCommand)}${f.buildCommand ? '  build=' + JSON.stringify(f.buildCommand) : ''}`).join('\n') : '(no cache — nothing discovered or registered with a folder yet)';
  $('tiles').innerHTML = reg.map((a) => `<span class="tile ${a.kind}${a.updatedBy?.startsWith('agent:') ? ' agent' : ''}" title="${a.kind === 'harness' ? ':0 · harness' : `:${a.port} · set by ${a.updatedBy?.startsWith('agent:') ? 'agent ' + a.updatedBy.slice(6) : 'the Operator'} · just now`}">${a.updatedBy?.startsWith('agent:') ? '🤖 ' : ''}${a.name}${a.kind === 'repo' ? ` <span class="port">:${a.port}</span>` : ''}</span>`).join('');
  $('console').innerHTML = consoleLines.length ? '<b>Event Console:</b><br>' + consoleLines.slice(0, 4).map((l) => '· ' + l).join('<br>') : 'Event Console: nothing yet. Hover a tile for its tooltip.';
  $('file').textContent = file ? JSON.stringify(file, null, 2) : '(not exported yet — click export_local_apps above)';
}

const GUARDS = [
  ['🔒', 'Own repo only', 'No repo argument exists; the repo comes from the MCP URL the harness wrote. A test registers, updates and removes on repo A while B holds an app on the same port and asserts B is unchanged.'],
  ['🚫', 'Not the harness port', 'register / update / import refuse port 5099 (the harness itself). Kind is always <code>repo</code>: loopback, proxied exactly like an Operator registration.'],
  ['📁', 'Folders and files under the checkout', '<code>folder</code>, export <code>path</code> and import <code>path</code> are resolved under the repo; absolute paths and <code>..</code> escapes are refused and named.'],
  ['1️⃣', 'One app per port, one id', 'A second registration on a registered port answers <code>conflict</code> and names <code>update_local_app</code>; a taken id too.'],
  ['🛡️', 'Harness apps untouchable', 'Understanding, Goal, the Lab and the events feed answer <code>always-on</code> to update and remove, are never in the export, and <code>replace</code> never prunes them.'],
  ['▶️', 'Start runs as the panel runs it', 'The start command is stored as text and launched only by the Local Apps panel\'s own runner: detached, in the app\'s folder, with the same refusal to stop the harness. No new right — the agent could already write any file and launch any process in its checkout; what it gains is the harness knowing about the app.'],
  ['🧾', 'Who and when', 'Every write stamps <code>agent:&lt;handle&gt;</code> + time on the row, lands in the Event Console titled "… (agent)" and in the autopilot audit.'],
];
$('guards').innerHTML = GUARDS.map(([ic, t, d]) => `<div class="guard"><div class="ic">${ic}</div><div><b>${t}</b><div class="muted">${d}</div></div></div>`).join('');

render(null);
