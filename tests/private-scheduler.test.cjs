const assert = require('node:assert/strict');
const { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { test } = require('node:test');
const { createPrivateScheduler } = require('../src/assistant/privateScheduler.cjs');

function harness(t, initial = new Date(2026, 11, 4, 12).getTime()) {
  const dir = mkdtempSync(join(tmpdir(), 'advis-scheduler-'));
  const file = join(dir, 'jobs.json');
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  let now = initial;
  const reopen = () => createPrivateScheduler({ file, now: () => now });
  return { dir, file, initial, worker: reopen(), reopen, advance: ms => { now += ms; } };
}

test('an overdue queued job produces exactly one durable inbox receipt across restarts', t => {
  const h = harness(t);
  assert.deepEqual(h.worker.snapshot(), { paused: false, jobs: [], quietHours: null });
  assert.deepEqual(readdirSync(h.dir), []);
  const dueAt = h.initial + 1000;
  const queued = h.worker.schedule({ title: ' Check queue ', dueAt }).jobs[0];
  assert.deepEqual(queued, { id: queued.id, title: 'Check queue', dueAt, status: 'queued', finishedAt: null });
  assert.deepEqual(h.worker.tick().jobs, [queued]);
  h.advance(5000);
  const completion = h.reopen().tick().jobs[0];
  assert.deepEqual(completion, { ...queued, status: 'completed', finishedAt: h.initial + 5000 });
  const durable = readFileSync(h.file, 'utf8');
  h.advance(80000);
  assert.deepEqual(h.reopen().tick().jobs, [completion]);
  assert.equal(readFileSync(h.file, 'utf8'), durable);
  assert.deepEqual(readdirSync(h.dir), ['jobs.json']);
});

test('pause-all survives restart, allows cancellation, then resumes eligible overdue work once', t => {
  const h = harness(t);
  h.worker.setPaused(true);
  const [first] = h.worker.schedule({ title: 'Cancel this', dueAt: h.initial + 1 }).jobs;
  const [, second] = h.worker.schedule({ title: 'Keep this', dueAt: h.initial + 2 }).jobs;
  h.advance(2000);
  const restored = h.reopen();
  assert.equal(restored.tick().paused, true);
  assert.deepEqual(restored.snapshot().jobs.map(job => job.status), ['queued', 'queued']);
  restored.cancel(first.id);
  const result = restored.setPaused(false);
  assert.equal(result.paused, false);
  assert.deepEqual(result.jobs.map(job => [job.id, job.status, job.finishedAt]), [
    [first.id, 'cancelled', h.initial + 2000],
    [second.id, 'completed', h.initial + 2000],
  ]);
  h.advance(4000);
  assert.deepEqual(h.reopen().tick(), result);
  assert.throws(() => restored.cancel(second.id), { code: 'JOB_NOT_QUEUED' });
  assert.throws(() => restored.cancel('missing'), { code: 'JOB_NOT_FOUND' });
});

test('overnight quiet hours hold receipts on both sides of midnight and end exclusively', t => {
  const initial = new Date(2026, 11, 4, 22, 0).getTime();
  const h = harness(t, initial);
  const hours = { start: '22:00', end: '07:00' };
  assert.deepEqual(h.worker.setQuietHours(hours).quietHours, hours);
  h.worker.schedule({ title: 'Overnight', dueAt: initial });
  assert.equal(h.worker.tick().jobs[0].status, 'queued');
  h.advance(2 * 60 * 60 * 1000);
  assert.equal(h.reopen().tick().jobs[0].status, 'queued');
  h.advance(7 * 60 * 60 * 1000 - 1);
  assert.equal(h.worker.tick().jobs[0].status, 'queued');
  h.advance(1);
  assert.equal(h.worker.tick().jobs[0].status, 'completed');
  assert.equal(h.worker.setQuietHours(null).quietHours, null);
});

test('same-day quiet hours apply only inside the start-inclusive/end-exclusive window', t => {
  const initial = new Date(2026, 11, 4, 11, 59).getTime();
  const h = harness(t, initial);
  h.worker.setQuietHours({ start: '12:00', end: '13:00' });
  h.worker.schedule({ title: 'Before', dueAt: initial });
  h.worker.schedule({ title: 'During', dueAt: initial + 60_000 });
  assert.deepEqual(h.worker.tick().jobs.map(j => j.status), ['completed', 'queued']);
  h.advance(60_000);
  assert.deepEqual(h.worker.tick().jobs.map(j => j.status), ['completed', 'queued']);
  h.advance(60 * 60_000);
  assert.deepEqual(h.worker.tick().jobs.map(j => j.status), ['completed', 'completed']);
});

test('invalid user input leaves storage unchanged and uses safe error codes', t => {
  const h = harness(t);
  for (const data of [null, {}, { title: ' ', dueAt: h.initial },
    { title: 'Before now', dueAt: h.initial - 1 },
    { title: 'Not a date', dueAt: h.initial + 0.1 },
    { title: 'Far future', dueAt: h.initial + 500 * 24 * 60 * 60_000 },
    { title: 'X'.repeat(141), dueAt: h.initial }]) {
    assert.throws(() => h.worker.schedule(data), { code: 'INVALID_INPUT' });
  }
  for (const quietHours of [{ start: '9:00', end: '17:00' }, { start: '09:00', end: '09:00' },
    { start: '24:00', end: '17:00' }, { start: '00:60', end: '09:00' }]) {
    assert.throws(() => h.worker.setQuietHours(quietHours), { code: 'INVALID_INPUT' });
  }
  assert.throws(() => h.worker.setPaused('false'), { code: 'INVALID_INPUT' });
  assert.deepEqual(readdirSync(h.dir), []);
});

test('corruption and filesystem failures never reset or expose private paths', t => {
  const h = harness(t);
  for (const invalid of ['{', JSON.stringify({ version: 1, paused: false, jobs: [{
    id: 'invalid', title: 'Invalid terminal receipt', dueAt: h.initial, status: 'completed', finishedAt: null,
  }], quietHours: null })]) {
    writeFileSync(h.file, invalid);
    assert.throws(() => h.worker.tick(), error => error.code === 'SCHEDULER_UNAVAILABLE' && !error.message.includes(h.dir));
    assert.throws(() => h.worker.schedule({ title: 'Do not overwrite', dueAt: h.initial }), { code: 'SCHEDULER_UNAVAILABLE' });
    assert.equal(readFileSync(h.file, 'utf8'), invalid);
  }
  const impossible = createPrivateScheduler({ file: join(h.file, 'nested.json'), now: () => h.initial });
  assert.throws(() => impossible.setPaused(true), error => error.code === 'SCHEDULER_UNAVAILABLE' && !error.message.includes(h.dir));
});

test('queue capacity never drops queued work and recovers when a terminal receipt can be pruned', t => {
  const h = harness(t);
  const ready = h.initial + 3000;
  let sample;
  for (let i = 0; i < 200; i++) {
    sample = h.worker.schedule({ title: `Queued ${i}`, dueAt: ready }).jobs;
  }
  assert.equal(sample.length, 200);
  assert.throws(() => h.worker.schedule({ title: 'At capacity', dueAt: ready }), { code: 'QUEUE_FULL' });
  h.worker.cancel(sample[0].id);
  const { jobs } = h.worker.schedule({ title: 'After cancellation', dueAt: ready });
  assert.equal(jobs.length, 200);
  assert.ok(!jobs.some(job => job.id === sample[0].id));
  assert.equal(jobs.at(-1).title, 'After cancellation');
});

test('a failed atomic replacement leaves the previous inbox intact and removes the temp file', t => {
  const h = harness(t);
  h.worker.schedule({ title: 'Keep this', dueAt: h.initial + 1 });
  const before = readFileSync(h.file, 'utf8');
  const fs = require('node:fs');
  const normalRename = fs.renameSync;
  fs.renameSync = () => { throw new Error('simulated replacement failure containing ' + h.file); };
  try {
    assert.throws(() => h.worker.setPaused(true), error => error.code === 'SCHEDULER_UNAVAILABLE' &&
      !error.message.includes(h.file));
  } finally {
    fs.renameSync = normalRename;
  }
  assert.equal(readFileSync(h.file, 'utf8'), before);
  assert.deepEqual(readdirSync(h.dir), ['jobs.json']);
  assert.equal(h.reopen().snapshot().paused, false);
});
