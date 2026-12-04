const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { test } = require('node:test');
const { buildSync } = require('esbuild');

const model = { exports: {} };
const source = readFileSync(require.resolve('../src/useSpeechRecognition.ts'), 'utf8');
const { text } = buildSync({
  stdin: { contents: source, resolveDir: require('node:path').join(__dirname, '../src'), loader: 'ts' },
  platform: 'node', format: 'cjs', bundle: true, packages: 'external', write: false,
}).outputFiles[0];
new Function('module', 'exports', 'require', text)(model, model.exports, require);

const { captureFailure, capturedWords, captureLocale } = model.exports;

test('recognition selects one explicit browser locale, including Hindi in mixed playback mode', () => {
  assert.equal(captureLocale('en-IN'), 'en-IN');
  assert.equal(captureLocale('hi-IN'), 'hi-IN');
  assert.equal(captureLocale('mixed'), 'hi-IN');
});

test('transcript collects only the final results from the browser changed index', () => {
  const results = [
    Object.assign([{ transcript: 'Already handled' }], { isFinal: true }),
    Object.assign([{ transcript: '  Keep This ' }], { isFinal: true }),
    Object.assign([{ transcript: 'draft fragment' }], { isFinal: false }),
    Object.assign([{ transcript: 'और यह भी' }], { isFinal: true }),
  ];
  assert.equal(capturedWords({ results, resultIndex: 1 }), 'Keep This और यह भी');
  assert.equal(capturedWords({ results, resultIndex: 4 }), '');
});

test('recognizer failures distinguish permission, audio hardware, service and network', () => {
  assert.match(captureFailure('not-allowed').message, /permission denied/i);
  assert.match(captureFailure('audio-capture').message, /microphone.*unavailable/i);
  assert.match(captureFailure('service-not-allowed').message, /speech recognition service/i);
  assert.equal(captureFailure('network').status, 'offline');
  assert.match(captureFailure('network').message, /draft is still here/i);
  assert.match(captureFailure('no-speech').message, /no speech/i);
  assert.match(captureFailure('language-not-supported').message, /language/i);
});
