const assert = require('node:assert/strict');
const { test } = require('node:test');
const { buildSync } = require('esbuild');

const { text } = buildSync({
  entryPoints: [require.resolve('../src/assistant/deckDeviceModel.ts')],
  platform: 'node', format: 'cjs', bundle: true, write: false,
}).outputFiles[0];
const model = { exports: {} };
new Function('module', 'exports', text)(model, model.exports);
const { summarizeDeckDevices } = model.exports;

const now = 80_000;
const browser = { id: 'browser', name: 'Peer', platform: 'ADVIS browser', status: 'ONLINE',
  lastSeen: now - 3000, capabilities: ['BROWSER_TAB', 'ATTENDED_SCREEN_CAPTURE'], foreground: true };

test('device widget counts authoritative directory entries and identifies only real attended candidates', () => {
  const result = summarizeDeckDevices([
    { ...browser, id: 'here', current: true, lastSeen: now },
    browser,
    { ...browser, id: 'asleep', name: 'Sleeping laptop', status: 'OFFLINE', lastSeen: now - 40_000 },
    { ...browser, id: 'desktop', platform: 'ADVIS Desktop Agent', capabilities: ['FULL_DESKTOP_CAPTURE', 'UNATTENDED_DESKTOP'], unattendedReady: true },
    { ...browser, id: 'no-capture', capabilities: ['BROWSER_TAB', 'SCREEN_CAPTURE_UNAVAILABLE'] },
  ], 'here', now, true);
  assert.equal(result.online, 4);
  assert.equal(result.offline, 1);
  assert.equal(result.eligible, 1);
  assert.equal(result.mostRecentPeer?.id, 'browser');
  assert.equal(summarizeDeckDevices([browser], 'here', now, false).eligible, 0);
});

test('empty, unverified, malformed, and duplicate directory rows are handled truthfully', () => {
  assert.deepEqual(summarizeDeckDevices([], 'here', now, true), {
    online: 0, offline: 0, eligible: 0, mostRecentPeer: undefined,
  });
  assert.throws(() => summarizeDeckDevices(null, 'here', now, true), /list/);
  assert.throws(() => summarizeDeckDevices([browser, browser], 'here', now, true), /identity/);
  assert.throws(() => summarizeDeckDevices([{ ...browser, status: 'UNKNOWN' }], 'here', now, true), /status/);
  const unverified = summarizeDeckDevices([{ ...browser, capabilities: 'BROWSER_TAB', lastSeen: '1' }], 'here', now, true);
  assert.equal(unverified.eligible, 0);
  assert.equal(unverified.mostRecentPeer, undefined);
});
