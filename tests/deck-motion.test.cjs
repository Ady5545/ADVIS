const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { test } = require('node:test');
const { transformSync } = require('esbuild');
const src = readFileSync(require.resolve('../src/assistant/deckMotionModel.ts'), 'utf8');
const mod = { exports: {} };
new Function('module', 'exports', transformSync(src, { loader:'ts', format:'cjs' }).code)(mod, mod.exports);
const { justOpened, panelDeparture } = mod.exports;
const base = { mission: false, palette: false, view: 'home' };
const sheet = { x: 200, y: 100, width: 500, height: 480 };

test('visible opener controls direction, with bounded transform and no start-size pop', () => {
  assert.deepEqual(panelDeparture({ x: 0, y: 1000, width: 25, height: 25 }, sheet), { x: -40, y: 42, scale: .965 });
  assert.deepEqual(panelDeparture({ x: 950, y: 0, width: 40, height: 40 }, sheet), { x: 40, y: -42, scale: .965 });
  assert.deepEqual(panelDeparture({ x: 200, y: 100, width: 500, height: 480 }, sheet), { x: 0, y: 0, scale: .99 });
});
test('unknown opener uses small entrance; hidden destination is never animated', () => {
  assert.deepEqual(panelDeparture({ x: 0, y: 0, width: 0, height: 0 }, sheet), { x: 0, y: 10, scale: .985 });
  assert.deepEqual(panelDeparture(null, sheet), { x: 0, y: 10, scale: .985 });
  assert.equal(panelDeparture(null, { ...sheet, height: 0 }), null);
});
test('panel arrivals fire on a new sheet or route only, not on close or repeated state', () => {
  assert.equal(justOpened(base, { ...base, mission: true }), 'mission');
  assert.equal(justOpened(base, { ...base, palette: true }), 'palette');
  assert.equal(justOpened(base, { ...base, view: 'settings' }), 'workspace');
  assert.equal(justOpened({ ...base, view: 'settings' }, { ...base, view: 'memory' }), 'workspace');
  assert.equal(justOpened({ ...base, mission: true }, base), null);
  assert.equal(justOpened(base, base), null);
});
