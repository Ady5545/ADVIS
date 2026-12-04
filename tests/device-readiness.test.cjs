const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { test } = require('node:test');
const { transformSync } = require('esbuild');
const source = readFileSync(require.resolve('../src/assistant/deviceReadiness.ts'), 'utf8');
const moduleStub = { exports: {} };
new Function('module', 'exports', transformSync(source, { loader: 'ts', format: 'cjs' }).code)(moduleStub, moduleStub.exports);
const { checkDeviceReadiness } = moduleStub.exports;
const desktop = { id: 'desk', platform: 'Mac · ADVIS Desktop Agent', status: 'ONLINE', capabilities: ['FULL_DESKTOP_CAPTURE'], unattendedReady: true };
const base = { selected: desktop, selectedId: 'desk', controllerId: 'browser', now: 51000, lastDirectorySync: 50000, rtcAvailable: true, sessionActive: false };
const preflight = patch => checkDeviceReadiness({ ...base, ...patch });

test('only recently seen, enrolled targets can reach the existing connect button', () => {
  assert.equal(preflight({}).ready, true);
  for (const [patch, label] of [
    [{ selected: { ...desktop, status: 'OFFLINE' } }, 'Device offline'],
    [{ selected: { ...desktop, current: true } }, 'This device'],
    [{ controllerId: 'desk' }, 'This device'],
    [{ selectedId: 'tab:local' }, 'Browser tab shortcut'],
    [{ lastDirectorySync: 16000 }, 'Directory not current'],
    [{ sessionActive: true }, 'Session already open'],
    [{ selected: undefined }, 'Device not listed'],
    [{ rtcAvailable: false }, 'Browser cannot connect'],
    [{ selected: { ...desktop, unattendedReady: false } }, 'Desktop setup required']
  ]) {
    assert.equal(preflight(patch).ready, false);
    assert.equal(preflight(patch).label, label);
  }
});

test('reports tab permission separately, without promoting unidentified clients to desktops', () => {
  const browser = { id: 'desk', platform: 'Web browser', status: 'ONLINE', capabilities: ['BROWSER_TAB'] };
  assert.match(preflight({ selected: browser }).detail, /must accept/);
  assert.equal(preflight({ selected: browser }).kind, 'tab');
  assert.equal(preflight({ selected: { ...browser, capabilities: [] } }).ready, false);
});
