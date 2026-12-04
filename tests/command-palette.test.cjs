const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { test } = require('node:test');
const { transformSync } = require('esbuild');
const model = { exports: {} };
const source = readFileSync(require.resolve('../src/assistant/commandPaletteModel.ts'), 'utf8');
new Function('module', 'exports', transformSync(source, { loader: 'ts', format: 'cjs' }).code)(model, model.exports);

const { COMMANDS, PIN_KEY, readPins, searchCommands, togglePin } = model.exports;

function storage(initial = null) {
  let raw = initial;
  return {
    getItem(key) { assert.equal(key, PIN_KEY); return raw; },
    setItem(key, next) { assert.equal(key, PIN_KEY); raw = next; },
  };
}

test('palette searches the fixed navigation catalog by label and keyword', () => {
  assert.deepEqual(searchCommands('pointer walkthrough', []).map(command => command.id), ['guide']);
  assert.deepEqual(COMMANDS.map(({ id }) => id).sort(),
    ['briefing', 'calendar', 'center', 'daily', 'decisions', 'devices', 'guide', 'inbox', 'intelligence', 'reminders', 'research', 'settings', 'templates', 'timers']);
  assert.deepEqual(searchCommands('local model', []).map(({ id }) => id), ['intelligence']);
  assert.deepEqual(searchCommands('  DECISION  journal ', []).map(({ id }) => id), ['decisions']);
  assert.deepEqual(searchCommands('wikipedia lookup', []).map(({ id }) => id), ['research']);
  assert.deepEqual(searchCommands('import ics', []).map(({ id }) => id), ['calendar']);
  assert.deepEqual(searchCommands('activity timeline', []).map(({ id }) => id), ['inbox']);
  assert.deepEqual(searchCommands('stopwatch', []).map(({ id }) => id), ['timers']);
  assert.deepEqual(searchCommands('arbitrary network command', []), []);
});

test('pinning persists and pin order promotes matching commands only', () => {
  const use = storage();
  assert.deepEqual(readPins(use), []);
  assert.deepEqual(togglePin(use, 'templates'), ['templates']);
  assert.deepEqual(togglePin(use, 'timers'), ['templates', 'timers']);
  assert.deepEqual(searchCommands('', readPins(use)).slice(0, 2).map(({ id }) => id), ['templates', 'timers']);
  assert.deepEqual(searchCommands('timers', readPins(use)).map(({ id }) => id), ['timers']);
  assert.deepEqual(togglePin(use, 'templates'), ['timers']);
});

test('unknown IDs are ignored in saved pins and never become commands', () => {
  const use = storage(JSON.stringify(['missing', 'devices', 'devices', 'inbox', { id: 'timers' }]));
  assert.deepEqual(readPins(use), ['devices', 'inbox']);
  assert.throws(() => togglePin(use, 'illegal'), /Unknown command/);
  assert.deepEqual(readPins(use), ['devices', 'inbox']);
});

test('corrupt or blocked storage does not acknowledge a pin change', () => {
  const broken = storage('{');
  assert.throws(() => togglePin(broken, 'devices'), /read/);
  assert.equal(broken.getItem(PIN_KEY), '{');
  const blocked = storage();
  blocked.setItem = () => { throw new Error('Storage blocked'); };
  assert.throws(() => togglePin(blocked, 'devices'), /blocked/i);
  assert.deepEqual(readPins(blocked), []);
});
