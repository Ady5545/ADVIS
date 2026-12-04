const { test } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const express = require('express');
const { privateSchedulerRouter } = require('../src/assistant/privateSchedulerRouter.cjs');

const snapshot = { paused: false, jobs: [], quietHours: null };
const headers = { 'X-ADVIS-Local': 'scheduler-v1' };
async function serve(scheduler, check) {
  const app = express();
  app.use('/api/private/scheduler', privateSchedulerRouter(scheduler, () => true));
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  try { await check(origin + '/api/private/scheduler', origin); }
  finally { await new Promise(resolve => server.close(resolve)); }
}

test('private routes are disabled unless a local scheduler was passed in', async () => {
  await serve(null, async url => {
    const res = await fetch(url, { headers });
    assert.equal(res.status, 404);
    assert.match(res.headers.get('cache-control'), /no-store/);
  });
});

test('private routes require intentional same-host local requests', async () => {
  let reads = 0;
  await serve({ snapshot: () => { reads++; return snapshot; } }, async (url, origin) => {
    assert.equal((await fetch(url)).status, 404);
    assert.equal((await fetch(url, { headers: { ...headers, Origin: 'https://fixture.invalid' } })).status, 404);
    assert.equal((await fetch(url, { headers: { ...headers, 'X-Forwarded-Host': 'fixture.invalid' } })).status, 404);
    assert.equal(reads, 0);
    const allowed = await fetch(url, { headers: { ...headers, Origin: origin } });
    assert.equal(allowed.status, 200);
    assert.deepEqual(await allowed.json(), snapshot);
    assert.equal(reads, 1);
  });
});

test('mutation contract rejects non-JSON and hides local filesystem errors', async () => {
  const scheduler = { setPaused: paused => ({ ...snapshot, paused }),
    schedule() { throw Object.assign(new Error('/private/test/path'), { code: 'EACCES' }); } };
  await serve(scheduler, async url => {
    const send = (route, body, json = true) => fetch(url + route, {
      method: 'POST', headers: json ? { ...headers, 'Content-Type': 'application/json' } : headers, body,
    });
    assert.equal((await send('/pause', '{"paused":true}', false)).status, 415);
    assert.equal((await send('/pause', '{')).status, 400);
    const paused = await send('/pause', '{"paused":true}');
    assert.equal(paused.status, 200);
    assert.equal((await paused.json()).paused, true);
    const unavailable = await send('/jobs', '{"title":"Fixture"}');
    assert.equal(unavailable.status, 503);
    assert.doesNotMatch(await unavailable.text(), /private\/test\/path/);
  });
});
