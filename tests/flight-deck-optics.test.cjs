const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { test } = require('node:test');
const { createElement, Fragment } = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const { transformSync } = require('esbuild');
const source = readFileSync(require.resolve('../src/assistant/CoreOptics.tsx'), 'utf8');
const model = { exports: {} };
new Function('module', 'exports', 'require', transformSync(source, {
  loader: 'tsx', jsx: 'automatic', format: 'cjs',
}).code)(model, model.exports, require);

test('each decorative Flight Deck optic references only its own vector gradients', () => {
  const { CoreOptics } = model.exports;
  const markup = renderToStaticMarkup(createElement(Fragment, null,
    createElement(CoreOptics), createElement(CoreOptics)));
  const ids = [...markup.matchAll(/<radialGradient id="([^"]+)"/g)].map(match => match[1]);
  const fills = [...markup.matchAll(/fill="url\(#([^")]+)\)"/g)].map(match => match[1]);
  assert.equal(ids.length, 4);
  assert.equal(new Set(ids).size, ids.length);
  assert.deepEqual(fills, ids);
  assert.equal((markup.match(/aria-hidden="true"/g) ?? []).length, 2);
  assert.doesNotMatch(markup, /<image|<script|https?:/i);
});
