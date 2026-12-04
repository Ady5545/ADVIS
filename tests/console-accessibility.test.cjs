const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { test } = require('node:test');
const { transformSync } = require('esbuild');
const model = { exports: {} };
const source = readFileSync(require.resolve('../src/assistant/consoleAccessibility.ts'), 'utf8');
new Function('require', 'module', 'exports', transformSync(source, { loader: 'ts', format: 'cjs' }).code)(require, model, model.exports);
const { QUIET_CONSOLE_KEY, readQuietPreference, writeQuietPreference, resolveReducedMotion, subscribeToMotionPreference } = model.exports;

test('quiet console defaults off, persists only the exact setting and tolerates blocked storage', () => {
  const map = new Map();
  const storage = { getItem: key => map.get(key) ?? null, setItem: (key, value) => map.set(key, value) };
  assert.equal(readQuietPreference(storage), false);
  writeQuietPreference(storage, true);
  assert.equal(map.get(QUIET_CONSOLE_KEY), 'true');
  assert.equal(readQuietPreference(storage), true);
  writeQuietPreference(storage, false);
  assert.equal(readQuietPreference(storage), false);
  assert.equal(readQuietPreference({ getItem() { throw new Error('blocked'); } }), false);
  assert.doesNotThrow(() => writeQuietPreference({ setItem() { throw new Error('blocked'); } }, true));
  assert.equal(readQuietPreference({ getItem: () => 'unexpected' }), false);
});

test('quiet mode reduces motion independently of the OS setting', () => {
  assert.equal(resolveReducedMotion(false, false), false);
  assert.equal(resolveReducedMotion(true, false), true);
  assert.equal(resolveReducedMotion(false, true), true);
  assert.equal(resolveReducedMotion(true, true), true);
});

test('reactive motion preference subscribes to changes and detaches', () => {
  let listener;
  let calls = 0;
  const query = {
    addEventListener(event, fn) { assert.equal(event, 'change'); listener = fn; },
    removeEventListener(event, fn) { assert.equal(event, 'change'); assert.equal(listener, fn); listener = undefined; },
  };
  const unsubscribe = subscribeToMotionPreference(query, () => calls++);
  listener();
  assert.equal(calls, 1);
  unsubscribe();
  assert.equal(listener, undefined);
  assert.doesNotThrow(() => subscribeToMotionPreference(undefined, () => {})());
});

test('legacy media-query listeners also detach cleanly', () => {
  let listener;
  const unsubscribe = subscribeToMotionPreference({
    addListener(fn) { listener = fn; },
    removeListener(fn) { assert.equal(fn, listener); listener = undefined; },
  }, () => {});
  assert.equal(typeof listener, 'function');
  unsubscribe();
  assert.equal(listener, undefined);
});
