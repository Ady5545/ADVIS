const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const esbuild = require('esbuild');

const mod = { exports: {} };
const source = fs.readFileSync(path.join(__dirname, '../src/assistant/deckProjectsPulseModel.ts'), 'utf8');
new Function('module', 'exports', esbuild.transformSync(source, { loader: 'ts', format: 'cjs' }).code)(mod, mod.exports);

const { isOrbitProject, summarizeOrbitProjects, publishPitaraSnapshot, readPitaraSnapshot, subscribePitaraSnapshot } = mod.exports;
const active = { id: 'one', name: 'Owner project', status: 'ACTIVE', updatedAt: 1700000000000 };

test('Project Orbit validates dashboard fields and ignores malformed timestamps and status', () => {
  assert.equal(isOrbitProject(active), true);
  for (const row of [{ ...active, name: '' }, { ...active, status: 'UNKNOWN' }, { ...active, updatedAt: Infinity }, { ...active, id: '' }])
    assert.equal(isOrbitProject(row), false);
});

test('Project Orbit prefers the exact selected project, otherwise latest active only', () => {
  const newer = { ...active, id: 'two', updatedAt: active.updatedAt + 5 };
  const archived = { ...active, id: 'three', status: 'ARCHIVED', updatedAt: active.updatedAt + 10 };
  const list = [active, newer, archived];
  assert.deepEqual(summarizeOrbitProjects(list, 'one'), { project: active, total: 3, selected: true });
  assert.deepEqual(summarizeOrbitProjects(list, 'unavailable'), { project: newer, total: 3, selected: false });
  assert.deepEqual(summarizeOrbitProjects([archived], null), { project: undefined, total: 1, selected: false });
});

test('Pitara Pulse mirrors an explicit aggregate import and unsubscribes cleanly', () => {
  const brief = { site: 'admissionpitara.com', source: 'Telemetry', metric: 'sessions', count: 0, comparisonCount: null,
    windowStart: '2026-01-01T00:00:00Z', windowEnd: '2026-01-02T00:00:00Z', observedAt: '2026-01-02T01:00:00Z' };
  assert.equal(readPitaraSnapshot(), null);
  const seen = [];
  const stop = subscribePitaraSnapshot(() => seen.push(readPitaraSnapshot()));
  publishPitaraSnapshot(brief);
  stop();
  publishPitaraSnapshot({ ...brief, count: 5 });
  assert.deepEqual(seen, [brief]);
  assert.equal(readPitaraSnapshot().count, 5);
});
