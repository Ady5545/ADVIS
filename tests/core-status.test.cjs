const assert = require('node:assert/strict');
const { once } = require('node:events');
const { test } = require('node:test');
const { createApp } = require('../server');

test('Core exposes configuration readiness without returning credentials or caching it', async () => {
  const original = process.env.GEMINI_API_KEY;
  const environment = process.env.NODE_ENV;
  const originalMobileToken = process.env.ADVIS_MOBILE_API_TOKEN;
  process.env.NODE_ENV = 'production';
  delete process.env.GEMINI_API_KEY;
  let server;
  try {
    const app = await createApp();
    server = app.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const base = 'http://127.0.0.1:' + server.address().port;
    const read = () => fetch(base + '/api/core-status');
    const first = await read();
    assert.equal(first.status, 200);
    assert.match(first.headers.get('cache-control') ?? '', /no-store/);
    assert.deepEqual(await first.json(), { service: 'advis-core', intelligence: 'not_configured' });
    process.env.GEMINI_API_KEY = '   ';
    assert.deepEqual(await (await read()).json(), { service: 'advis-core', intelligence: 'not_configured' });
    process.env.GEMINI_API_KEY = 'fixture_only_never_sent_to_a_provider';
    const result = await (await read()).text();
    assert.deepEqual(JSON.parse(result), { service: 'advis-core', intelligence: 'configured' });
    assert.doesNotMatch(result, /fixture_only/);
    const health = await fetch(base + '/health');
    assert.deepEqual(await health.json(), { status: 'ok', service: 'advis-core' });
    // The desktop indicator does not change the Android companion's existing health contract.
    process.env.ADVIS_MOBILE_API_TOKEN = 'fixture-mobile-token-only-used-on-loopback';
    assert.equal((await fetch(base + '/api/mobile/health')).status, 401);
    const mobileHealth = await fetch(base + '/api/mobile/health', {
      headers: { authorization: 'Bearer ' + process.env.ADVIS_MOBILE_API_TOKEN }
    });
    assert.deepEqual(await mobileHealth.json(), { status: 'ok', service: 'advis-mobile-api' });

  } finally {
    if (server) await new Promise(resolve => server.close(resolve));
    if (original === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = original;
    if (originalMobileToken === undefined) delete process.env.ADVIS_MOBILE_API_TOKEN;
    else process.env.ADVIS_MOBILE_API_TOKEN = originalMobileToken;
    if (environment === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = environment;
  }
});
