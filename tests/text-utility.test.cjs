const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { test } = require('node:test');
const { transformSync } = require('esbuild');
const model = { exports: {} };
new Function('module', 'exports', transformSync(
  readFileSync(require.resolve('../src/assistant/textUtilityModel.ts'), 'utf8'),
  { loader: 'ts', format: 'cjs' },
).code)(model, model.exports);
const { MAX_TEXT_LENGTH, formatPastedText } = model.exports;

test('normalize spacing handles Windows and classic Mac line breaks without flattening paragraphs', () => {
  assert.equal(formatPastedText(' \t\r\n  Alpha \t  beta  gamma \r\n\r\n   Second    paragraph \r ', 'normalize-spacing'),
    'Alpha beta gamma\n\nSecond paragraph');
});

test('remove blank lines preserves remaining characters and indentation', () => {
  assert.equal(formatPastedText('## Heading\r\n   \r\n  - item  \r\n\t\r\n\tcode\r\n', 'remove-blank-lines'),
    '## Heading\n  - item  \n\tcode');
});

test('extract bullets returns only explicit list items and preserves their order and literal text', () => {
  const input = 'Heading\n  - one  \n│ line\n  • दो\n2. <tag>\r\n3) three\n+ four\n* [ ] check\n1.2 is not a list\n-not a list\n-   ';
  assert.equal(formatPastedText(input, 'extract-bullets'), 'one\nदो\n<tag>\nthree\nfour\n[ ] check');
  assert.equal(formatPastedText('There are no list items here.', 'extract-bullets'), '');
});

test('empty input stays empty, and size or formatter errors fail without truncating', () => {
  assert.equal(formatPastedText('  \r\n\t', 'normalize-spacing'), '');
  assert.equal(formatPastedText('x'.repeat(MAX_TEXT_LENGTH), 'remove-blank-lines').length, MAX_TEXT_LENGTH);
  assert.throws(() => formatPastedText('x'.repeat(MAX_TEXT_LENGTH + 1), 'normalize-spacing'), RangeError);
  assert.throws(() => formatPastedText('Test', 'summarize'), TypeError);
});
