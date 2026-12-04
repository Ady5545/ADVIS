const assert = require('node:assert/strict');
const { test } = require('node:test');
const { buildSync } = require('esbuild');
const model = { exports: {} };
const { text } = buildSync({
  entryPoints: [require.resolve('../src/assistant/attendedDeviceFlow.ts')],
  platform: 'node', format: 'cjs', bundle: true, write: false,
}).outputFiles[0];
new Function('module', 'exports', text)(model, model.exports);
const { attendedReadiness, orderEnrolledDevices, displayScopeLabel } = model.exports;

const browser = { id: 'browser', platform: 'Windows browser', status: 'ONLINE', lastSeen: 70000, capabilities: ['BROWSER_TAB'], foreground: true };
const desktop = { id: 'desktop', platform: 'ADVIS Desktop Agent', status: 'ONLINE', lastSeen: 70000, capabilities: ['FULL_DESKTOP_CAPTURE'] };
const base = { controllerId: 'here', lastDirectorySync: 70000, now: 71000, rtcAvailable: true, sessionActive: false };

test('authenticated directory shows this browser, online alternatives and offline entries in order without inventing rows', () => {
  const offline = { id: 'previous', status: 'OFFLINE', lastSeen: 4000 };
  const current = { ...browser, id: 'here', current: true };
  const input = [offline, browser, current];
  assert.deepEqual(orderEnrolledDevices(input, 'here').map(({ id }) => id), ['here', 'browser', 'previous']);
  assert.deepEqual(input.map(({ id }) => id), ['previous', 'browser', 'here']);
  assert.deepEqual(orderEnrolledDevices([], 'here'), []);
});

test('only searchable online approved-capable targets offer a live screen view', () => {
  const check = (selected, extra = {}) => attendedReadiness({ ...base, selectedId: selected?.id, selected, ...extra });
  assert.equal(check(browser).ready, true);
  assert.equal(check({ ...browser, id: 'here' }).ready, false);
  assert.equal(check({ ...browser, status: 'OFFLINE' }).ready, false);
  assert.equal(check({ ...browser, foreground: false }).ready, false);
  assert.equal(check(browser, { lastDirectorySync: 0 }).ready, false);
  assert.equal(check(browser, { now: 105000 }).ready, false);
  assert.equal(check(browser, { rtcAvailable: false }).ready, false);
  assert.equal(check(browser, { sessionActive: true }).ready, false);
  assert.equal(check(undefined).ready, false);
});

test('unattended-only desktop agents are never treated as approved or ready', () => {
  const check = selected => attendedReadiness({ ...base, selectedId: selected.id, selected });
  assert.equal(check(desktop).ready, false);
  assert.equal(check({ ...desktop, unattendedReady: true, capabilities: ['FULL_DESKTOP_CAPTURE', 'UNATTENDED_DESKTOP'] }).ready, false);
  const attended = { ...desktop, capabilities: ['FULL_DESKTOP_CAPTURE', 'ATTENDED_DESKTOP_CAPTURE'] };
  assert.equal(check(attended).ready, true);
  assert.equal(check({ ...attended, unattendedReady: true }).ready, false);
  assert.equal(check({ ...attended, capabilities: [...attended.capabilities, 'UNATTENDED_DESKTOP'] }).ready, false);
});

test('only reported capture scopes get specific labels; no inferred desktop-input access', () => {
  assert.equal(displayScopeLabel('monitor'), 'Full display · view only');
  assert.equal(displayScopeLabel('window'), 'Window · view only');
  assert.equal(displayScopeLabel('browser'), 'Browser tab · view only');
  assert.equal(displayScopeLabel('unverified'), 'Selected screen · view only');
});
