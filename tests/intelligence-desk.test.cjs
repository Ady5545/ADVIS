const assert = require('node:assert/strict');
const { test } = require('node:test');
const { buildSync } = require('esbuild');

function model(fetchImpl = () => { throw new Error('Unexpected network request'); }) {
  const code = buildSync({ entryPoints: [require.resolve('../src/assistant/intelligenceDeskModel.ts')], bundle: true,
    write: false, platform: 'node', format: 'cjs' }).outputFiles[0].text;
  const mod = { exports: {} };
  new Function('module', 'exports', 'fetch', code)(mod, mod.exports, fetchImpl);
  return mod.exports;
}

test('intelligence commands prepare editable work without running a model', () => {
  const { parseIntelligenceIntent } = model();
  assert.deepEqual(parseIntelligenceIntent('/ask Explain a gyroscope'), { mode: 'answer', prompt: 'Explain a gyroscope', truncated: false });
  assert.deepEqual(parseIntelligenceIntent(' /WRITE एक पत्र लिखो '), { mode: 'draft', prompt: 'एक पत्र लिखो', truncated: false });
  assert.deepEqual(parseIntelligenceIntent('/files'), { mode: 'file', prompt: '', truncated: false });
  assert.deepEqual(parseIntelligenceIntent('/intelligence'), { mode: 'answer', prompt: '', truncated: false });
  assert.equal(parseIntelligenceIntent('write a sentence'), null);
  assert.equal(parseIntelligenceIntent('/asker do something'), null);
  const long = parseIntelligenceIntent('/ask ' + 'x'.repeat(5000));
  assert.equal(long.prompt.length, 4000);
  assert.equal(long.truncated, true);
});

test('availability checks use only the paired local route and validate the response', async () => {
  const signal = new AbortController().signal;
  let calls = 0;
  const { readLocalModelStatus } = model((path, init) => {
    calls++;
    assert.equal(path, '/api/private/intelligence/status');
    assert.equal(init.headers.get('X-ADVIS-Local'), 'intelligence-v1');
    assert.equal(init.cache, 'no-store');
    assert.equal(init.redirect, 'error');
    assert.equal(init.signal, signal);
    return new Response(JSON.stringify({ provider: 'ollama', state: 'ready', models: [{ id: 'fixture:small', sizeBytes: 100 }], checkedAt: 1000 }));
  });
  assert.equal((await readLocalModelStatus(signal)).models[0].id, 'fixture:small');
  assert.equal(calls, 1);
  await assert.rejects(model(() => new Response(JSON.stringify({ state: 'ready', models: [] }))).readLocalModelStatus(signal), /usable/);
});

test('generation rejects mismatched results and never falls back after a local failure', async () => {
  const signal = new AbortController().signal;
  const input = { model: 'fixture:small', mode: 'answer', prompt: 'Explain inertia', language: 'en', tone: 'clear' };
  let calls = 0;
  await assert.rejects(model((path, init) => {
    calls++;
    assert.equal(path, '/api/private/intelligence/generate');
    assert.equal(init.method, 'POST');
    assert.deepEqual(JSON.parse(init.body), input);
    return new Response(JSON.stringify({ error: 'Start the local model service.' }), { status: 503 });
  }).generateLocalResponse(input, signal), /Start the local model service/);
  assert.equal(calls, 1);
  const wrong = { provider: 'ollama', model: 'different', mode: 'answer', text: 'Wrong response', generatedAt: 1000, citations: [] };
  await assert.rejects(model(() => new Response(JSON.stringify(wrong))).generateLocalResponse(input, signal), /usable/);
});

test('file result references must identify selected evidence and quote its actual text', async () => {
  const signal = new AbortController().signal;
  const input = { model: 'fixture:small', mode: 'file', prompt: 'What did the meeting decide?', language: 'en', tone: 'clear',
    evidence: [{ id: 'S1', label: 'notes.txt · lines 1–2', text: 'The launch date is 8 December.\nThe owner is Maya.' }] };
  const result = { provider: 'ollama', model: input.model, mode: 'file', text: 'The launch is on 8 December. [S1]', generatedAt: 1000,
    citations: [{ id: 'S1', quote: 'The launch date is 8 December.' }] };
  const resultOf = value => model(() => new Response(JSON.stringify(value))).generateLocalResponse(input, signal);
  assert.deepEqual((await resultOf(result)).citations, result.citations);
  await assert.rejects(resultOf({ ...result, citations: [{ id: 'S2', quote: result.citations[0].quote }] }), /usable/);
  await assert.rejects(resultOf({ ...result, citations: [{ id: 'S1', quote: 'The launch date is 9 December.' }] }), /usable/);
});

test('exports retain model attribution and exact file source labels and quotes', () => {
  const { formatIntelligenceExport } = model();
  const result = { provider: 'ollama', model: 'fixture:small', mode: 'file', text: 'Launch is on 8 December. [S1]', generatedAt: 1000,
    citations: [{ id: 'S1', quote: 'The launch date is 8 December.' }] };
  const exported = formatIntelligenceExport(result, [{ id: 'S1', label: 'notes.txt · lines 1–2', text: result.citations[0].quote }]);
  assert.match(exported, /fixture:small/);
  assert.match(exported, /notes\.txt · lines 1–2/);
  assert.match(exported, /> The launch date is 8 December\./);
  assert.match(exported, /review/i);
});

test('the selected model check is metadata-only and requires a matching boolean result', async () => {
  const signal = new AbortController().signal;
  const selected = 'embed:latest';
  const check = result => model((path, init) => {
    assert.equal(path, '/api/private/intelligence/check-model');
    assert.equal(init.method, 'POST');
    assert.equal(init.headers.get('X-ADVIS-Local'), 'intelligence-v1');
    assert.equal(init.signal, signal);
    assert.deepEqual(JSON.parse(init.body), { model: selected });
    return Response.json(result);
  }).checkLocalModel(selected, signal);
  assert.equal(await check({ model: selected, completion: false }), false);
  await assert.rejects(check({ model: 'different', completion: true }), /usable/);
  await assert.rejects(check({ model: selected, completion: 'true' }), /usable/);
});
