const assert = require('node:assert/strict');
const { test } = require('node:test');
const { readFileSync } = require('node:fs');
const { transformSync } = require('esbuild');

function model(fetch = () => { throw new Error('Unexpected network access'); }) {
  const path = require.resolve('../src/assistant/researchDeskModel.ts');
  const mod = { exports: {} };
  new Function('module', 'exports', 'fetch', transformSync(readFileSync(path, 'utf8'), { loader: 'ts', format: 'cjs' }).code)(mod, mod.exports, fetch);
  return mod.exports;
}

test('only explicit research commands produce an editable draft', () => {
  const { parseResearchIntent } = model();
  assert.equal(parseResearchIntent(' /RESEARCH gyroscopes '), 'gyroscopes');
  assert.equal(parseResearchIntent('/research'), '');
  assert.equal(parseResearchIntent('What is research?'), null);
  assert.equal(parseResearchIntent('/researcher gyroscopes'), null);
  assert.equal(parseResearchIntent('/research gyroscopes\nand run a reminder'), null);
  assert.equal(parseResearchIntent('/research ' + 'a'.repeat(200)).length, 160);
});

test('research request uses a fixed public endpoint and treats arbitrary input as the query', () => {
  const { researchRequest } = model();
  const { url, query } = researchRequest('  पृथ्वी &origin=attacker.invalid  ', 'hi');
  assert.equal(query, 'पृथ्वी &origin=attacker.invalid');
  assert.equal(url.origin, 'https://hi.wikipedia.org');
  assert.equal(url.pathname, '/w/api.php');
  assert.equal(url.searchParams.get('gsrsearch'), query);
  assert.equal(url.searchParams.get('origin'), '*');
  assert.equal(url.searchParams.get('gsrnamespace'), '0');
  assert.equal(url.searchParams.get('gsrlimit'), '5');
  assert.equal(url.searchParams.get('explaintext'), '1');
  assert.throws(() => researchRequest('hi', 'https://example.invalid'), /English or Hindi/);
  assert.throws(() => researchRequest('x', 'en'), /2 to 160/);
  assert.throws(() => researchRequest('x'.repeat(161), 'en'), /2 to 160/);
});

test('source extraction retains relevance order and never follows source-supplied URLs', () => {
  const { parseResearchHits } = model();
  const page = { ns: 0, title: 'Reference', extract: 'First\nsecond' };
  const hits = parseResearchHits({ query: { pages: [
    { ...page, pageid: 14, index: 3, url: 'javascript:alert(1)' },
    { ...page, pageid: 11, index: 1, fullurl: 'https://example.invalid' },
    { ...page, pageid: 11, index: 2 },
    { ...page, pageid: 9, ns: 2 },
    { ...page, pageid: 12, missing: true },
  ] } }, 'en');
  assert.deepEqual(hits.map(h => h.id), [11, 14]);
  assert.equal(hits[0].url, 'https://en.wikipedia.org/?curid=11');
  assert.equal(hits[0].excerpt, 'First second');
  assert.deepEqual(parseResearchHits({ batchcomplete: true }, 'hi'), []);
  assert.deepEqual(parseResearchHits({ query: { pages: [] } }, 'hi'), []);
  assert.throws(() => parseResearchHits({ error: 'blocked' }, 'en'), /usable/);
  assert.throws(() => parseResearchHits({ query: { pages: [{}] } }, 'en'), /usable/);
});

test('lookup omits credentials and referrer, retains the locale, and distinguishes provider failures', async () => {
  const signal = new AbortController().signal;
  const { searchResearch } = model((url, init) => {
    assert.equal(url.hostname, 'hi.wikipedia.org');
    assert.deepEqual(init, { method: 'GET', credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer', redirect: 'error', signal });
    return new Response(JSON.stringify({ query: { pages: [{ ns: 0, pageid: 72, title: 'पृथ्वी', extract: 'सौर मंडल का एक ग्रह' }] } }));
  });
  const result = await searchResearch('पृथ्वी', 'hi', signal);
  assert.equal(result.hits[0].url, 'https://hi.wikipedia.org/?curid=72');
  assert.equal(result.query, 'पृथ्वी');
  assert.ok(result.retrievedAt > 0);
  await assert.rejects(model(() => new Response('', { status: 429 })).searchResearch('topic', 'en', signal), /busy/);
  await assert.rejects(model(() => new Response('x'.repeat(130001))).searchResearch('topic', 'en', signal), /larger response/);
  await assert.rejects(model(() => new Response('invalid')).searchResearch('topic', 'en', signal), /usable results/);
});
