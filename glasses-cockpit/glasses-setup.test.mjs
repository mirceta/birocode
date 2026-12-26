import test from 'node:test';
import assert from 'node:assert/strict';
import { SEQUENCES, createSetupRunner } from './glasses-setup.mjs';

const ok = (note) => async () => ({ ok: true, note });
const no = (note) => async () => ({ ok: false, note });
const base = { link: ok('answers'), wake: ok('Awake'), battery: ok('80 %') };

test('every step names an existing kind, human steps have instructions', () => {
  for (const s of Object.values(SEQUENCES)) for (const st of s.steps) {
    assert.ok(['auto', 'human'].includes(st.by), st.id);
    if (st.by === 'auto') assert.ok(st.run, st.id); else assert.ok(st.instruction, st.id);
  }
});

test('m1: auto steps run in order, a human step without a passing check waits, Done continues, a failure stops', async () => {
  const calls = [];
  const actions = { ...base, glassesPlugged: no('no external display'), mirroring: ok('already mirroring'), capture: no('black') };
  for (const k of Object.keys(actions)) { const f = actions[k]; actions[k] = async (a) => { calls.push(k); return f(a); }; }
  const r = createSetupRunner({ actions, setTimer: () => 0, clearTimer: () => {} });
  let s = await r.start('m1');
  const run = s.sequences[0].run;
  assert.equal(run.state, 'waiting');
  assert.deepEqual(run.steps.map((x) => x.state), ['done', 'done', 'done', 'waiting', 'todo', 'todo']);
  assert.deepEqual(calls, ['link', 'wake', 'battery', 'glassesPlugged']);
  // the human presses Done, but the glasses are still not there: not yet
  s = await r.done('m1');
  assert.equal(s.notYet, 'no external display');
  // the glasses arrive
  actions.glassesPlugged = async () => ({ ok: true, note: 'XREAL One Pro 1920×1080' });
  s = await r.done('m1');
  const run2 = s.sequences[0].run;
  assert.equal(run2.state, 'failed', 'the capture failed');
  assert.deepEqual(run2.steps.map((x) => x.state), ['done', 'done', 'done', 'done', 'done', 'fail']);
  assert.equal(run2.steps[5].note, 'black');
  // retry resumes at the failed step only
  calls.length = 0; actions.capture = async () => { calls.push('capture'); return { ok: true, note: '174 KB' }; };
  s = await r.start('m1', { resume: true });
  assert.equal(s.sequences[0].run.state, 'done');
  assert.deepEqual(calls, ['capture'], 'only the failed step ran again');
  assert.equal(s.sequences[0].run.steps[5].note, '174 KB');
});

test('a human step whose check already passes is skipped over; polling advances a waiting step', async () => {
  let plugged = false; const timers = [];
  const actions = { ...base, glassesPlugged: async () => (plugged ? { ok: true, note: 'there' } : { ok: false, note: 'not yet' }), mirroring: ok('mirror'), capture: ok('png') };
  const r = createSetupRunner({ actions, setTimer: (fn) => { timers.push(fn); return timers.length; }, clearTimer: () => {} });
  await r.start('m1');
  assert.equal(r.snapshot().sequences[0].run.state, 'waiting');
  assert.equal(timers.length, 1, 'a poll is armed');
  plugged = true;
  assert.equal(await r.poll('m1'), true);
  assert.equal(r.snapshot().sequences[0].run.state, 'done');
  // a fresh start with the glasses already there never waits
  const s = await r.start('m1');
  assert.equal(s.sequences[0].run.state, 'done');
  assert.equal(s.sequences[0].run.steps[3].note, 'there');
});

test('m3: a human step without a check waits for Done; starting another sequence stops the waiting one', async () => {
  const actions = { ...base, glassesPlugged: ok('there'), pocketxrInstalled: ok('1.9.2'), mirroring: ok('mirror'), helper: ok('handed'), space: ok('open'),
    panel: async (app) => ({ ok: true, note: 'Pocket XR: ' + app }), recentre: ok('tapped'), capture: ok('png'), glasses169: ok('1920'), closeSpace: ok('none'), desktop: no('refused') };
  const r = createSetupRunner({ actions, setTimer: () => 0, clearTimer: () => {} });
  let s = await r.start('m3');
  const m3 = () => r.snapshot().sequences[2].run;
  assert.equal(m3().state, 'waiting'); assert.equal(m3().steps.find((x) => x.state === 'waiting').id, 'glassesMenu');
  s = await r.start('m2');
  assert.equal(m3().state, 'stopped');
  assert.equal(s.sequences[1].run.state, 'failed'); assert.equal(s.sequences[1].run.steps.find((x) => x.state === 'fail').id, 'desktop');
  await r.start('m3');
  s = await r.done('m3');
  assert.equal(s.sequences[2].run.state, 'done');
  assert.equal(s.sequences[2].run.steps.find((x) => x.id === 'panel2').note, 'Pocket XR: Play Store');
  assert.equal(r.reset('m3').sequences[2].run.state, 'idle');
});

test('a saved snapshot is restored on restart: finished runs kept, a run the old process drove is stopped at its step, a changed sequence starts fresh', async () => {
  const actions = { ...base, glassesPlugged: ok('XREAL One Pro'), mirroring: ok('already mirroring'), capture: ok('200 KB') };
  const r1 = createSetupRunner({ actions, setTimer: () => 0, clearTimer: () => {} });
  const s1 = await r1.start('m1');
  assert.equal(s1.sequences[0].run.state, 'done');
  // the old process was waiting in m3 at the glasses-menu step when it died
  const saved = JSON.parse(JSON.stringify(s1));
  const m3 = saved.sequences.find((x) => x.id === 'm3');
  m3.run.state = 'waiting'; m3.run.steps[0].state = 'done'; m3.run.steps[1].state = 'waiting'; saved.active = 'm3';
  // m2's saved steps no longer match the sequence
  saved.sequences.find((x) => x.id === 'm2').run.steps.push({ id: 'gone', state: 'done', note: '', at: null });
  const r2 = createSetupRunner({ actions, setTimer: () => 0, clearTimer: () => {}, initial: saved });
  const s2 = r2.snapshot();
  assert.equal(s2.active, 'm3');
  assert.equal(s2.sequences[0].run.state, 'done', 'm1 kept');
  assert.equal(s2.sequences[0].run.steps[5].note, '200 KB');
  const m3b = s2.sequences.find((x) => x.id === 'm3').run;
  assert.equal(m3b.state, 'stopped');
  assert.deepEqual(m3b.steps.slice(0, 3).map((x) => x.state), ['done', 'todo', 'todo']);
  assert.match(m3b.steps[1].note, /restarted/);
  assert.equal(s2.sequences.find((x) => x.id === 'm2').run.state, 'idle', 'm2 fresh');
  // Retry continues m3 from the stopped step
  const s3 = await r2.start('m3', { resume: true });
  assert.equal(s3.sequences.find((x) => x.id === 'm3').run.steps[0].state, 'done');
});

test('twin: a soft step that fails is a warning and the run goes on to the human step', async () => {
  const actions = { ...base, glassesPlugged: ok('XREAL One Pro'), mirroring: ok('mirroring already'), pocketxrInstalled: ok('1.9.2'), helper: ok('handed'), space: ok('open'), pocketxrSeesGlasses: ok('accepted'), newInstance: ok('on'), panel: ok('window'), panel2: ok('second window'), desktopSize: ok('1920×1080 @160'), recentre: ok('pressed'), capture: no('flat colour') };
  const r = createSetupRunner({ actions, setTimer: () => 0, clearTimer: () => {} });
  const s = await r.start('twin');
  const run = s.sequences.find((x) => x.id === 'twin').run;
  assert.equal(run.state, 'waiting', 'waiting at "look", not failed');
  assert.equal(run.steps.find((x) => x.id === 'proof').state, 'warn');
  assert.equal(run.steps.find((x) => x.id === 'look').state, 'waiting');
  const s2 = await r.done('twin');
  assert.equal(s2.sequences.find((x) => x.id === 'twin').run.state, 'done');
});
