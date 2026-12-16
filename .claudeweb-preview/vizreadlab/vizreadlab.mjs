// openspec arch-viz-paged-read-patch (fleet task d01668dc) — a REAL arch turn against the real 40 KB page,
// on an isolated lab harness (lab.ps1: HUB, HUBPW, OUT, LABDATA, LIVEBACKUP, PHASE). No browser.
//  seed  — write the lab's visualizations.json with ONE page: "Bironext local effort" as it is in the dated
//          backup of the live store (the page read_visualization could not return);
//  check — ask the arch to (1) read the page IN FULL with read_visualization, part by part, and prove it by
//          quoting the page's size and its last 30 characters, (2) make the two node-spacex edits with
//          patch_visualization. Then compare the stored page, byte for byte, with the expected result.
import fs from 'node:fs';
import path from 'node:path';

const { HUB, HUBPW, OUT, LABDATA, LIVEBACKUP, PHASE } = process.env;
const ID = '2710bb9a8d504be79633baa6d1735c96';
const STORE = path.join(LABDATA, 'visualizations.json');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const OLD_SPAN = '<span class="missing todo"><b>agent-vm-spawn — being set up</b> · not on spacex yet, goal started 2026-12-16</span>';
const NEW_SPAN = '<repo-agent handle="spacex/agent-vm-spawn"></repo-agent>';
const OLD_DESC = 'Sets up the agent-vm-spawn agent on this computer. That agent is not here yet.';
const NEW_DESC = 'Sets up the agent-vm-spawn agent on this computer. The agent is here and its lab app runs (port 47319). Hyper-V is still off: enabling it and one reboot wait for the Operator.';

if (PHASE === 'seed') {
  const all = JSON.parse(fs.readFileSync(LIVEBACKUP, 'utf8').replace(/^﻿/, ''));
  const page = all.find((v) => v.Id === ID);
  if (!page) { console.log('the backup has no', ID); process.exit(1); }
  fs.writeFileSync(STORE, JSON.stringify([page], null, 2));
  console.log('seeded', STORE, '—', page.Title, page.Content.length, 'chars');
  process.exit(0);
}

const out = { checks: [] };
const check = (name, ok, detail) => { out.checks.push({ name, ok: !!ok, detail: detail === undefined ? undefined : String(detail).slice(0, 600) }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail !== undefined ? '  — ' + String(detail).slice(0, 300) : ''}`); if (!ok) out.failed = true; };
const api = async (method, p, data) => {
  const r = await fetch(HUB + '/api' + p, { method, headers: { 'X-Auth-Password': HUBPW, 'Content-Type': 'application/json' }, body: data ? JSON.stringify(data) : undefined });
  const text = await r.text();
  try { return { status: r.status, body: JSON.parse(text) }; } catch { return { status: r.status, body: text }; }
};
const assistants = async () => ((await api('GET', '/arch/messages?conv=@arch')).body?.messages || []).filter((x) => x.role === 'assistant' && x.text);
async function ask(text, maxMs = 420_000) {
  const before = (await assistants()).length;
  const sent = await api('POST', '/arch/send', { text });
  if (sent.status >= 300) return { sent, reply: null };
  const t0 = Date.now();
  for (;;) {
    const a = await assistants();
    const running = (await api('GET', '/arch')).body?.session?.run?.status === 'running';
    if (a.length > before && !running) return { sent, reply: a[a.length - 1].text };
    if (Date.now() - t0 > maxMs) return { sent, reply: null };
    await sleep(4000);
  }
}

try {
  const before = (await api('GET', `/visualizations/${ID}`)).body.item;
  const content = before.content;
  check('the lab holds the real page', content.length > 40000 && content.includes(OLD_SPAN) && content.includes(OLD_DESC), `${before.title} — ${content.length} chars`);
  const expected = content.replace(OLD_SPAN, NEW_SPAN).replace(OLD_DESC, NEW_DESC);
  const last30 = content.slice(-30);
  out.size = content.length; out.last30 = last30;

  // ---- turn 1: read it all.
  const t1 = await ask(`Lab check of read_visualization. Use ONLY the visualization tools; do not dispatch anything, do not write memory.
Read the visualization with id ${ID} IN FULL: call read_visualization and keep calling it with offset=<nextOffset> until nextOffset is null.
Then answer with exactly these four lines and nothing else:
SIZE=<the page's total size in characters, as the tool reports it>
PARTS=<how many read_visualization calls it took>
LAST30=<the last 30 characters of the page, copied exactly>
ERRORS=<"none", or any tool error / "exceeds maximum allowed tokens" message you got, quoted>`);
  out.turn1 = t1.reply;
  check('turn 1: the arch answered', !!t1.reply, t1.reply || JSON.stringify(t1.sent).slice(0, 300));
  const r1 = t1.reply || '';
  check('turn 1: it saw the page\'s real size', new RegExp(`SIZE=\\s*${content.length}\\b`).test(r1), r1);
  check('turn 1: it read to the very end (quotes the last 30 characters)', r1.split(String.fromCharCode(92) + 'n').join(' ').replace(/\s+/g, ' ').includes(last30.replace(/\s+/g, ' ').trim()) /* the arch may write a line break as a literal backslash-n */,`want …${JSON.stringify(last30)}`);
  check('turn 1: it took more than one part and no tool error', /PARTS=\s*([2-9]|\d\d)/.test(r1) && /ERRORS=\s*"?none/i.test(r1), r1);

  // ---- turn 2: change one node without resending the page.
  const t2 = await ask(`Lab check of patch_visualization, same visualization (${ID}). Use ONLY read_visualization and patch_visualization — do NOT call write_visualization.
Inside the element with id="node-spacex" make exactly these two changes and nothing else:
(a) replace the whole placeholder element <span class="missing todo">…agent-vm-spawn — being set up…</span> with ${NEW_SPAN}
(b) replace the description text '${OLD_DESC}' with '${NEW_DESC}'
Leave the role text 'setting up agent-vm-spawn' and everything else unchanged. Read the element first (element="node-spacex") so you copy the placeholder exactly.
Then answer with exactly: PATCHED <size before the first patch> -> <size after the last patch> | CALLS=<the tool calls you made, in order>`);
  out.turn2 = t2.reply;
  check('turn 2: the arch answered', !!t2.reply, t2.reply || JSON.stringify(t2.sent).slice(0, 300));
  const after = (await api('GET', `/visualizations/${ID}`)).body.item;
  check('turn 2: the stored page is the expected result, byte for byte', after.content === expected, `${content.length} -> ${after.content.length} (expected ${expected.length})`);
  check('turn 2: the reply names the sizes', (t2.reply || '').includes(String(content.length)) && (t2.reply || '').includes(String(expected.length)), t2.reply);
  check('turn 2: no whole-page write was used', !/write_visualization/.test((t2.reply || '').split('CALLS=')[1] || ''), (t2.reply || '').split('CALLS=')[1]);
  check('the new agent button is counted', after.embeds.agents === before.embeds.agents + 1, `${before.embeds.agents} -> ${after.embeds.agents}`);

  // ---- history: the versions the patches replaced are plain files on disk.
  const hist = path.join(LABDATA, 'visualizations.history', ID);
  const files = fs.existsSync(hist) ? fs.readdirSync(hist).filter((f) => f.endsWith('.html')).sort() : [];
  out.history = files;
  check('the version before the first patch is kept on disk, identical to the original', files.length >= 1 && fs.readFileSync(path.join(hist, files[0]), 'utf8') === content, files.join(', '));
} catch (e) {
  check('ran to the end', false, e?.stack || String(e));
}
out.passed = out.checks.filter((c) => c.ok).length; out.total = out.checks.length;
fs.writeFileSync(path.join(OUT, 'result.json'), JSON.stringify(out, null, 1));
console.log(`@@VIZREADLAB ${out.failed ? 'FAIL' : 'PASS'} ${out.passed}/${out.total}@@`);
process.exit(out.failed ? 1 : 0);
