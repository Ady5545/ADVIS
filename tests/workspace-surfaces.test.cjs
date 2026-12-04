const assert = require('node:assert/strict');
const { test } = require('node:test');
const { createElement } = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const { buildSync } = require('esbuild');
const model = { exports: {} };
const code = buildSync({
  entryPoints: [require.resolve('../src/ViewModal.tsx')], bundle: true, write: false, format: 'cjs',
  jsx: 'automatic', platform: 'node', external: ['react', 'react/jsx-runtime', 'lucide-react'], loader: { '.css': 'empty' },
}).outputFiles[0].text;
new Function('module', 'exports', 'require', code)(model, model.exports, require);
const { ViewModal } = model.exports;
const render = (currentView, overrides = {}) => renderToStaticMarkup(createElement(ViewModal, {
  currentView, ownerPaired: true, messages: [], setView() {}, ...overrides,
}));

test('the active workspace declares one moving dialog and private routes stay gated', () => {
  for (const name of ['history', 'memory', 'projects']) {
    const unpaired = render(name, { ownerPaired: false });
    assert.match(unpaired, /data-advis-motion-panel="workspace"/);
    assert.match(unpaired, /data-advis-surface="owner-gate"/);
    assert.match(unpaired, /Owner workspace required/);
    assert.doesNotMatch(unpaired, /Open memory editor|Conversation archive|Loading saved projects/);
  }
  assert.equal(render('home'), '');
  assert.equal(render('devices'), '');
  assert.equal(render('constructor'), '');
});

test('settings exposes genuine named switches and only functional sliders', () => {
  const rendered = render('settings', { strictSecurity: false, soundEnabled: true, cvEnabled: false, setSoundEnabled() {} });
  assert.equal((rendered.match(/role="switch"/g) || []).length, 3);
  assert.match(rendered, /role="switch"[^>]*aria-checked="true"/);
  assert.match(rendered, /Voice feedback/);
  assert.match(rendered, /Speech rate/);
  assert.equal((rendered.match(/type="range"/g) || []).length, 2);
  assert.doesNotMatch(rendered, /PROJECTION DENSITY|Require biometric verification/i);
});

test('memory separates the chat preview from saved records, and status does not invent nominal subsystems', () => {
  const paired = render('memory', {
    messages: [{ role: 'user', timestamp: 0, content: 'My current conversation note' }],
    onOpenWorkspaceMemory() {},
  });
  assert.match(paired, /My current conversation note/);
  assert.match(paired, /not saved memory entries/);
  assert.match(paired, /Open memory editor/);
  const status = render('status', { coreStatus: 'not_configured' });
  assert.match(status, /Model not configured/);
  assert.match(status, /Signals available to this browser/);
  assert.doesNotMatch(status, /NOMINAL|ALLOCATED RAM|\/ 64 GB|100%/);
});
