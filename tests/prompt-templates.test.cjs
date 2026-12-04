const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { test } = require('node:test');
const { transformSync } = require('esbuild');
const model = { exports: {} };
new Function('module', 'exports', transformSync(
  readFileSync(require.resolve('../src/assistant/promptTemplateModel.ts'), 'utf8'),
  { loader: 'ts', format: 'cjs' },
).code)(model, model.exports);
const { TEMPLATES_KEY, makeTemplate, readTemplates, saveTemplate, removeTemplate } = model.exports;

function fakeStorage() {
  const items = new Map();
  return { getItem: key => items.get(key) ?? null, setItem: (key, value) => items.set(key, value) };
}

test('templates require a title and prompt, preserving useful whitespace in prompts', () => {
  const prompt = 'Use this format:\n  - Item\n  - Reason\n';
  assert.deepEqual(makeTemplate('  Weekly review  ', prompt, 'test'), { id: 'test', title: 'Weekly review', prompt });
  assert.throws(() => makeTemplate('   ', 'A prompt', 'test'), /template name/i);
  assert.throws(() => makeTemplate('Name', '\n ', 'test'), /prompt text/i);
  assert.throws(() => makeTemplate('Name', 'a'.repeat(4001), 'test'), /4,000/);
});

test('templates persist after reload and edits preserve the original ID and other templates', () => {
  const storage = fakeStorage();
  assert.deepEqual(readTemplates(storage), []);
  const one = makeTemplate('First', 'Do this', 'one');
  const two = makeTemplate('Second', 'Do that', 'two');
  saveTemplate(storage, one);
  assert.deepEqual(saveTemplate(storage, two), [two, one]);
  const edited = makeTemplate('Renamed', 'Start here\nEnd here', 'one');
  assert.deepEqual(saveTemplate(storage, edited, one), [two, edited]);
  assert.deepEqual(readTemplates(storage), [two, edited]);
  removeTemplate(storage, edited);
  assert.deepEqual(readTemplates(storage), [two]);
});

test('stale edit or removal does not overwrite a newer edit', () => {
  const storage = fakeStorage();
  const one = makeTemplate('First', 'Original', 'one');
  const update = makeTemplate('First', 'New', 'one');
  saveTemplate(storage, one);
  saveTemplate(storage, update, one);
  assert.throws(() => saveTemplate(storage, makeTemplate('Mine', 'Stale', 'one'), one), /changed/i);
  assert.throws(() => removeTemplate(storage, one), /changed/i);
  assert.deepEqual(readTemplates(storage), [update]);
});

test('corrupt storage is preserved, and a failed write cannot be mistaken for a save', () => {
  const storage = fakeStorage();
  storage.setItem(TEMPLATES_KEY, '[{"id":"broken"}]');
  const one = makeTemplate('First', 'Prompt', 'one');
  assert.throws(() => saveTemplate(storage, one), /could not be read/i);
  assert.equal(storage.getItem(TEMPLATES_KEY), '[{"id":"broken"}]');
  assert.throws(() => saveTemplate({
    getItem: () => null,
    setItem: () => { throw new Error('storage blocked'); },
  }, one), /storage blocked/);
});
