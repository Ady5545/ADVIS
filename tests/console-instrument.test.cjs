const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { test } = require('node:test');
const { transformSync } = require('esbuild');

const source = readFileSync(require.resolve('../src/assistant/consoleInstrument.ts'), 'utf8');
const model = { exports: {} };
new Function('module', 'exports', transformSync(source, { loader: 'ts', format: 'cjs' }).code)(model, model.exports);
const { instrumentReadout } = model.exports;

test('the optical instrument reports only its current state', () => {
  assert.deepEqual(instrumentReadout('ONLINE', false), { label: 'Standby', signal: 'standby' });
  assert.deepEqual(instrumentReadout('LISTENING', false), { label: 'Listening', signal: 'voice' });
  assert.deepEqual(instrumentReadout('SPEAKING', true), { label: 'Speaking', signal: 'voice' });
  assert.deepEqual(instrumentReadout('SEARCHING', false), { label: 'Searching', signal: 'working' });
  assert.deepEqual(instrumentReadout('ANALYZING', false), { label: 'Analyzing', signal: 'working' });
});

test('waiting for speech is distinct from speaking and cannot mask offline or error states', () => {
  assert.deepEqual(instrumentReadout('ONLINE', true), { label: 'Starting speech', signal: 'boot' });
  assert.deepEqual(instrumentReadout('CONNECTING', false), { label: 'Connecting', signal: 'boot' });
  assert.deepEqual(instrumentReadout('OFFLINE', true), { label: 'Offline', signal: 'caution' });
  assert.deepEqual(instrumentReadout('ERROR', true), { label: 'Core error', signal: 'caution' });
});
