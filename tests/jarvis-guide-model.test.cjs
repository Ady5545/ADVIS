const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { test } = require('node:test');
const { transformSync } = require('esbuild');

const model = { exports: {} };
const source = readFileSync(require.resolve('../src/assistant/jarvisGuideModel.ts'), 'utf8');
new Function('module', 'exports', transformSync(source, { loader: 'ts', format: 'cjs' }).code)(model, model.exports);
const { GUIDES, guideReducer, initialGuideState } = model.exports;

test('guide catalog contains the approved steps targeting only named interface anchors', () => {
  assert.deepEqual(Object.keys(GUIDES), ['reminder', 'timer', 'sources', 'devices']);
  const stepTargets = Object.fromEntries(Object.entries(GUIDES).map(([id, guide]) => [
    id, guide.steps.map(step => {
      assert.ok(guide.label && step.title && step.instruction);
      return step.target;
    }),
  ]));
  assert.deepEqual(stepTargets, {
    reminder: ['reminder-title', 'reminder-time', 'reminder-submit'],
    timer: ['timer-name', 'timer-duration', 'timer-start'],
    sources: ['source-url', 'source-save'],
    devices: ['devices-setup', 'devices-open'],
  });
});

test('starting guides changes instructional state without losing queued guides', () => {
  const start = guideReducer(initialGuideState, { type: 'start', id: 'reminder' });
  assert.deepEqual(start, { current: 'reminder', index: 0, queue: [], paused: false, completion: null });
  const queued = guideReducer(start, { type: 'queue', id: 'timer' });
  const keyboard = guideReducer(queued, { type: 'next' });
  assert.equal(keyboard.index, 1);
  assert.equal(guideReducer(keyboard, { type: 'previous' }).index, 0);
  assert.deepEqual(guideReducer(keyboard, { type: 'start', id: 'devices' }), {
    current: 'devices', index: 0, queue: ['timer'], paused: false, completion: null,
  });
  assert.deepEqual(guideReducer(keyboard, { type: 'start', id: 'timer' }), {
    current: 'timer', index: 0, queue: [], paused: false, completion: null,
  });
});

test('queue starts while idle, deduplicates pending work, and advances in order at completion', () => {
  const start = guideReducer(initialGuideState, { type: 'queue', id: 'sources' });
  assert.equal(start.current, 'sources');
  const queued = ['timer', 'devices', 'reminder', 'timer', 'sources'].reduce((state, id) =>
    guideReducer(state, { type: 'queue', id }), start);
  assert.deepEqual(queued.queue, ['timer', 'devices', 'reminder']);
  const finalStep = guideReducer(queued, { type: 'next' });
  assert.equal(finalStep.index, 1);
  assert.deepEqual(guideReducer(finalStep, { type: 'next' }), {
    current: 'timer', index: 0, queue: ['devices', 'reminder'], paused: false, completion: 'sources',
  });
  assert.deepEqual(guideReducer(guideReducer(start, { type: 'next' }), { type: 'next' }), {
    current: null, index: 0, queue: [], paused: false, completion: 'sources',
  });
});

test('paused guides cannot advance and Stop clears current, queue, pause and completion', () => {
  const active = guideReducer(guideReducer(initialGuideState, { type: 'start', id: 'timer' }), { type: 'next' });
  const paused = guideReducer(active, { type: 'pause' });
  assert.equal(paused.paused, true);
  assert.strictEqual(guideReducer(paused, { type: 'next' }), paused);
  assert.strictEqual(guideReducer(paused, { type: 'previous' }), paused);
  const withQueue = guideReducer(paused, { type: 'queue', id: 'devices' });
  assert.deepEqual(guideReducer(withQueue, { type: 'resume' }), { ...withQueue, paused: false });
  assert.deepEqual(guideReducer(withQueue, { type: 'stop' }), initialGuideState);
  assert.deepEqual(guideReducer({ ...initialGuideState, completion: 'timer' }, { type: 'stop' }), initialGuideState);
});

test('missing or unsupported guide IDs and idle navigation have no effects', () => {
  for (const action of [
    { type: 'start' }, { type: 'queue', id: '__proto__' }, { type: 'start', id: 'remote-command' },
    { type: 'next' }, { type: 'previous' }, { type: 'pause' }, { type: 'resume' }, { type: 'unsupported' },
  ]) {
    assert.strictEqual(guideReducer(initialGuideState, action), initialGuideState);
  }
});
