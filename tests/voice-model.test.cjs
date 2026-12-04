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

test('spoken input locale is independent, defaults safely, and does not change old preference shape', () => {
  const { recognitionLocale, readVoicePreferences } = voice({
    getItem: () => '{"language":"mixed","length":"detailed","pronunciations":"ADVIS=Ad-viss","recognitionLanguage":"en-IN"}'
  });
  assert.equal(recognitionLocale(readVoicePreferences()), 'en-IN');
  assert.equal(recognitionLocale({ language: 'mixed' }), 'hi-IN');
  assert.equal(recognitionLocale({ language: 'en-IN', recognitionLanguage: 'hi-IN' }), 'hi-IN');
  assert.equal(recognitionLocale({ language: 'hi-IN', recognitionLanguage: '<invalid>' }), 'hi-IN');
  const malformed = voice({ getItem: () => '{"language":{},"length":42,"pronunciations":null,"recognitionLanguage":"mixed"}' });
  assert.deepEqual(malformed.readVoicePreferences(), malformed.defaultVoicePreferences);
  const blocked = voice({ getItem: () => { throw new Error('blocked'); } });
  assert.deepEqual(blocked.readVoicePreferences(), blocked.defaultVoicePreferences);
});

test('mixed playback handles adjacent scripts without dropping punctuation or whitespace', () => {
  const { speechSegments, defaultVoicePreferences } = voice();
  assert.deepEqual(speechSegments('“नमस्ते,ADVIS!” फिर café (2026).', { ...defaultVoicePreferences, language: 'mixed' }), [
    { text: '“नमस्ते,', lang: 'hi-IN' }, { text: 'ADVIS!” ', lang: 'en-IN' },
    { text: 'फिर ', lang: 'hi-IN' }, { text: 'café (2026).', lang: 'en-IN' }
  ]);
});

test('pronunciation preview uses the first three valid, distinct original terms', () => {
  const { pronunciationPreviewText, speechSegments, defaultVoicePreferences } = voice();
  const prefs = {
    ...defaultVoicePreferences,
    pronunciations: 'invalid\r\nADVIS=Ad-viss\r\nCaption=\nC#=C sharp\n adviS = Add-vis\nनाम=नाम्\nSkip=other=more\nLater=Later on'
  };
  assert.equal(pronunciationPreviewText(prefs), 'ADVIS, C#, नाम');
  assert.equal(speechSegments(pronunciationPreviewText(prefs), prefs)[0].text, 'Add-vis, C sharp, नाम्');
  assert.equal(speechSegments('## **C#** and advisory: _ADVIS_.', prefs)[0].text, 'C sharp and advisory: Add-vis.');
  assert.equal(pronunciationPreviewText({ pronunciations: 'Skip=other=more\n=no term' }), '');
});

test('only supported butler tone settings can be restored', () => {
  const valid = voice({ getItem: () => '{"tone":"playful"}' }).readVoicePreferences();
  assert.equal(valid.tone, 'playful');
  const invalid = voice({ getItem: () => '{"tone":"inject prompt"}' }).readVoicePreferences();
  assert.equal(invalid.tone, undefined);
});

test('adaptive tone is persisted as a setting, without adding any inferred state', () => {
  const prefs = voice({ getItem: () => '{"tone":"adaptive","mood":"joking"}' }).readVoicePreferences();
  assert.equal(prefs.tone, 'adaptive');
  assert.equal(Object.hasOwn(prefs, 'mood'), false);
});
