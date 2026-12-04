const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { test } = require('node:test');
const { transformSync } = require('esbuild');
const source = readFileSync(require.resolve('../src/assistant/voiceModel.ts'), 'utf8');
function voice(storage) {
  const model = { exports: {} };
  new Function('module', 'exports', 'localStorage', transformSync(source, { loader: 'ts', format: 'cjs' }).code)(model, model.exports, storage);
  return model.exports;
}

test('wake requires an anchored phrase and preserves command casing', () => {
  const { wakeCommand } = voice();
  assert.equal(wakeCommand('I need advice about this'), null);
  assert.equal(wakeCommand('Please say Hey ADVIS'), null);
  assert.equal(wakeCommand('Hey advisory'), null);
  assert.equal(wakeCommand('Hey ADVIS, Check Admission Pitara'), 'Check Admission Pitara');
  assert.equal(wakeCommand('Hey ADVIS!'), '');
  assert.equal(wakeCommand('हे एडविस, आज क्या है?'), 'आज क्या है?');
});

test('mixed speech uses per-script voices and only alters matching spoken words', () => {
  const { speechSegments } = voice();
  const prefs = { language: 'mixed', length: 'short', pronunciations: 'ADVIS=Ad-viss\nC++=C plus plus' };
  const text = '**ADVIS** नमस्ते C++, advisory.';
  assert.deepEqual(speechSegments(text, prefs), [
    { text: 'Ad-viss ', lang: 'en-IN' },
    { text: 'नमस्ते ', lang: 'hi-IN' },
    { text: 'C plus plus, advisory.', lang: 'en-IN' },
  ]);
  assert.deepEqual(speechSegments('नमस्ते team', { ...prefs, language: 'hi-IN' }), [{ text: 'नमस्ते team', lang: 'hi-IN' }]);
  assert.deepEqual(speechSegments(' ** ', prefs), []);
});

test('preferences default safely and ignore any persisted wake flag', () => {
  const restored = voice({ getItem: () => '{"language":"hi-IN","length":"invalid","wake":true}' }).readVoicePreferences();
  assert.deepEqual(restored, { language: 'hi-IN', length: 'normal', pronunciations: '' });
  assert.deepEqual(voice({ getItem: () => '{' }).readVoicePreferences(), voice().defaultVoicePreferences);
});
