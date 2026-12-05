'use strict';
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { test } = require('node:test');
const { mkdtempSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { createApp } = require('../server');

const now = Date.parse('2026-12-05T06:00:00.000Z');
const fixture = {
  schemaVersion: 1, measurement: 'website_page_views', windowStart: '2026-11-29T00:00:00.000Z',
  windowEnd: '2026-12-05T05:30:00.000Z', latestEventAt: '2026-12-05T05:15:00.000Z',
  pageViews: 120, uniqueVisitorIds: 45,
};
const mobile = 'mobile_fixture_only_0000000000000000000000';
const upstream = 'pitara_fixture_only_0000000000000000000000';

test('authenticates before upstream access and returns only a fresh aggregate', async () => {
  const root = mkdtempSync(join(tmpdir(), 'advis-pitara-fixture-'));
  const originalEnvironment = process.env.NODE_ENV;
  const originalMobile = process.env.ADVIS_MOBILE_API_TOKEN;
  const originalUpstream = process.env.ADVIS_PITARA_EXPORT_TOKEN;
  let server;
  try {
    process.env.NODE_ENV = 'production';
    process.env.ADVIS_MOBILE_API_TOKEN = mobile;
    delete process.env.ADVIS_PITARA_EXPORT_TOKEN;
    let fetches = 0;
    let fake = () => Response.json(fixture);
    const app = await createApp({
      dataDirectory: root,
      pitaraTraffic: { now: () => now, fetchImpl: async (url, init) => {
        fetches++;
        assert.equal(url, 'https://www.admissionpitara.com/api/integrations/advis/traffic');
        assert.equal(init.method, 'GET');
        assert.equal(init.redirect, 'error');
        assert.equal(init.headers.Authorization, 'Bearer ' + upstream);
        return fake();
      } },
    });
    server = app.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const url = 'http://127.0.0.1:' + server.address().port + '/api/mobile/pitara';
    const read = (token = mobile) => fetch(url, { headers: { Authorization: 'Bearer ' + token } });
    assert.equal((await fetch(url, { method: 'HEAD' })).status, 405);
    assert.equal((await read('wrong')).status, 401);
    assert.equal((await read()).status, 503);
    process.env.ADVIS_PITARA_EXPORT_TOKEN = mobile;
    assert.equal((await read()).status, 503);
    assert.equal(fetches, 0);
    process.env.ADVIS_PITARA_EXPORT_TOKEN = upstream;
    const good = await read();
    assert.match(good.headers.get('cache-control'), /no-store/);
    assert.deepEqual(await good.json(), { status: 'ok', ...fixture });
    assert.equal(fetches, 1);
    fake = () => Response.json({ ...fixture, pageViews: 0, uniqueVisitorIds: null, latestEventAt: null });
    assert.equal((await (await read()).json()).pageViews, 0);
    const bad = [
      () => Response.json({ ...fixture, users: ['should never leave Pitara'] }),
      () => Response.json({ ...fixture, uniqueVisitorIds: 121 }),
      () => Response.json({ ...fixture, windowEnd: '2026-12-03T05:30:00.000Z' }),
      () => Response.json({ ...fixture, latestEventAt: fixture.windowEnd }),
      () => Response.json({ ...fixture, pageViews: '120' }),
      () => Response.json({ ...fixture, latestEventAt: null }),
      () => new Response('a'.repeat(5000), { headers: { 'Content-Type': 'application/json' } }),
      () => new Response('raw upstream credential details', { status: 403 }),
      () => new Response(JSON.stringify(fixture), { status: 302, headers: { Location: 'https://other.example' } }),
    ];
    for (const invalid of bad) {
      fake = invalid;
      const denied = await read();
      assert.equal(denied.status, 502);
      assert.deepEqual(await denied.json(), { status: 'unavailable' });
    }
  } finally {
    if (server) await new Promise(resolve => server.close(resolve));
    for (const [key, old] of [['NODE_ENV', originalEnvironment], ['ADVIS_MOBILE_API_TOKEN', originalMobile], ['ADVIS_PITARA_EXPORT_TOKEN', originalUpstream]]) {
      if (old === undefined) delete process.env[key]; else process.env[key] = old;
    }
    rmSync(root, { recursive: true, force: true });
  }
});
