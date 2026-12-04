const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const source = readFileSync(join(__dirname, '../desktop/agent.js'), 'utf8');
const now = Date.now();
const offer = (changes = {}) => ({
  id: 'offer-1', kind: 'RTC_SIGNAL', fromDeviceId: 'another-device', fromDeviceName: 'Other browser',
  createdAt: now, expiresAt: now + 120_000,
  payload: { type: 'OFFER', sessionId: 'session-1', scope: 'VIEW_ONLY', sdp: 'fixture' },
  ...changes,
});
async function setup(commands, config = {}) {
  const elements = new Map();
  const writes = [];
  const arms = [];
  const captures = [];
  const peers = [];
  const counters = { stopped: 0, channelClosed: 0 };
  const track = { readyState: 'live', stop: () => { counters.stopped++; }, addEventListener() {} };
  const stream = { getTracks: () => [track], getVideoTracks: () => [track] };
  const endpoint = 'https://owner.invalid';
  const configValue = {
    endpoint, deviceId: 'desktop', deviceName: 'Laptop', networkId: 'owner-network',
    foreground: true, enrolled: true, platform: 'darwin', architecture: 'arm64',
    attendedCaptureSupported: true, screenPermission: 'granted', ...config,
  };
  const api = {
    getConfig: async () => configValue,
    networkRequest: async ({ route, method, body }) => {
      if (body) writes.push({ path: route, body: JSON.parse(JSON.stringify(body)) });
      return { status: 200, data: route === '/api/network/commands' && method === 'GET' ? commands : {} };
    },
    listDisplays: async () => [{ id: 'screen:1:0', name: 'Laptop display' }],
    armCapture: id => { arms.push(id); return true; },
    stopSession: async () => configValue,
    onSessionStopped: callback => { api.localStop = callback; },
  };
  const element = id => {
    if (!elements.has(id)) elements.set(id, {
      handlers: {}, value: '', selectedIndex: 0, hidden: id === 'request',
      addEventListener(name, cb) { this.handlers[name] = cb; },
      replaceChildren() { this.value = ''; },
      add() {},
    });
    return elements.get(id);
  };
  const document = {
    ...element('document'), getElementById: element, visibilityState: 'visible', hasFocus: () => true,
    addEventListener(name, fn) { this.handlers[name] = fn; },
  };
  class Peer {
    transceiver = { receiver: { track: { kind: 'video' } }, sender: {} };
    iceGatheringState = 'complete';
    constructor() { peers.push(this); }
    async setRemoteDescription() {}
    getTransceivers() { return [this.transceiver]; }
    addTrack(t, s) { assert.equal(t, track); assert.equal(s, stream); return this.transceiver.sender; }
    async createAnswer() { return { sdp: 'answer' }; }
    async setLocalDescription(answer) { this.localDescription = answer; }
    close() { this.closed = true; }
  }
  vm.runInNewContext(source, {
    window: { advisAgent: api }, Option: class {}, document, URL, URLSearchParams, AbortSignal,
    navigator: { mediaDevices: { async getDisplayMedia(args) { captures.push(args); return stream; } } },
    RTCPeerConnection: Peer, clearTimeout() {}, setTimeout() { return 1; },

  });
  await new Promise(resolve => setImmediate(resolve));
  return { api, arms, captures, counters, element, peers, writes };
}

test('waits for local approval and explicit per-session display selection, then answers video only', async () => {
  const agent = await setup([offer()]);
  const { element, captures, counters, writes, arms, peers } = agent;
  assert.equal(element('request').hidden, false);
  assert.equal(element('approve').disabled, true);
  assert.equal(captures.length, 0);
  await element('approve').handlers.click({ isTrusted: true });
  assert.equal(captures.length, 0);
  element('display').value = 'screen:1:0';
  element('display').handlers.change();
  await element('approve').handlers.click({ isTrusted: false });
  assert.equal(captures.length, 0);
  await element('approve').handlers.click({ isTrusted: true });
  assert.deepEqual(arms, ['screen:1:0']);
  assert.equal(captures[0].audio, false);
  assert.equal(peers[0].transceiver.direction, 'sendonly');
  assert.equal(writes.find(event => event.body.payload?.type === 'ANSWER').body.payload.scope, 'VIEW_ONLY');
  assert.equal(writes.find(event => event.path.endsWith('/heartbeat')).body.unattendedReady, false);
  peers[0].ondatachannel({ channel: { close: () => { counters.channelClosed++; } } });
  assert.equal(counters.channelClosed, 1);
  element('stop').handlers.click();
  assert.equal(counters.stopped, 1);
  assert.equal(peers[0].closed, true);
  assert.equal(writes.some(event => event.body.payload?.type === 'END'), true);
});

test('hidden, expired, unsupported and unscoped offers are rejected without capturing', async () => {
  const cases = [
    [offer(), { foreground: false }], [offer({ expiresAt: now - 1000 }), {}],
    [offer(), { screenPermission: 'denied' }],
    [offer({ payload: { type: 'OFFER', sessionId: 'session-1', sdp: 'fixture' } }), {}],
  ];
  for (const [command, config] of cases) {
    const { element, captures, writes } = await setup([command], config);
    assert.equal(element('request').hidden, true);
    assert.equal(captures.length, 0);
    assert.equal(writes.some(event => event.body.status === 'REJECTED'), true);
  }
});

test('local Deny clears the request and only sends rejection', async () => {
  const { counters, element, writes } = await setup([offer()]);
  element('deny').handlers.click();
  assert.equal(element('request').hidden, true);
  assert.equal(counters.stopped, 0);
  assert.equal(writes.some(event => event.body.status === 'REJECTED'), true);
  assert.equal(writes.some(event => event.body.payload?.type === 'ANSWER'), false);
});
