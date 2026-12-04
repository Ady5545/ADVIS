const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { test } = require('node:test');
const { transformSync } = require('esbuild');
const source = readFileSync(require.resolve('../src/assistant/missionModel.ts'), 'utf8');
const model = { exports: {} };
new Function('module', 'exports', transformSync(source, { loader: 'ts', format: 'cjs' }).code)(model, model.exports);
const { createReminder, dueReminders, readReminders, writeReminders, parseBriefing, describeBriefing } = model.exports;

test('reminders round-trip and overdue items survive a closed workspace', () => {
  const store = new Map();
  const storage = { getItem: key => store.get(key) ?? null, setItem: (key, value) => store.set(key, value) };
  const first = createReminder('  Check Admission Pitara  ', 1630000000700, 1630000000000, 'one');
  const second = createReminder('Late task', 1630000000900, 1630000000000, 'two');
  writeReminders(storage, [second, first]);
  assert.deepEqual(dueReminders(readReminders(storage), 1630000000800), [first]);
  writeReminders(storage, [{ ...first, handledAt: 1630000000800 }, second]);
  assert.deepEqual(dueReminders(readReminders(storage), 1630000001000), [second]);
  assert.throws(() => createReminder('Test', 10, 10, 'invalid'), /future/);
  assert.throws(() => writeReminders({ setItem() { throw new Error('blocked'); } }, [first]), /blocked/);
});

const report = {
  site: 'admissionpitara.com', source: 'Fixture export', metric: 'unique_visitors',
  windowStart: '2026-12-04T00:00:00+05:30', windowEnd: '2026-12-04T13:00:00+05:30',
  observedAt: '2026-12-04T13:05:00+05:30', count: 120, comparisonCount: 100
};
const now = Date.parse('2026-12-04T13:10:00+05:30');
test('traffic briefing validates site, time, counts, source, comparison and staleness', () => {
  const parsed = parseBriefing(JSON.stringify({ ...report, privateRows: ['ignored'] }), now);
  assert.deepEqual(parsed, report);
  assert.equal(describeBriefing(parsed, now).comparison, '20 more than the supplied comparison.');
  assert.equal(describeBriefing(parsed, now).stale, false);
  assert.equal(describeBriefing(parsed, now + 3 * 60 * 60 * 1000).stale, true);
  assert.throws(() => parseBriefing(JSON.stringify({ ...report, count: -1 }), now), /count/);
  assert.throws(() => parseBriefing(JSON.stringify({ ...report, windowStart: report.windowEnd }), now), /window/);
  assert.throws(() => parseBriefing(JSON.stringify({ ...report, site: 'wrong.example' }), now), /Admission Pitara/);
  assert.throws(() => parseBriefing(JSON.stringify({ ...report, observedAt: '2026-12-04T13:05:00' }), now), /dated window/);
  assert.throws(() => parseBriefing('<script>', now), /valid JSON/);
});

test('spoken and typed shortcuts open only specific workspaces', () => {
  const route = model.exports.routeMissionIntent;
  assert.equal(route('/reminders'), 'command-center');
  assert.equal(route('Show Admission Pitara traffic.'), 'command-center');
  assert.equal(route('Show my devices'), 'devices');
  assert.equal(route('Control my laptop'), null);
  assert.equal(route('Show my devices and connect every one'), null);
});

test('Pitara snapshots accept optional aggregate inquiries and ranked public page views, never URL queries', () => {
  const topPages = [{ path: '/', views: 2 }, { path: '/schools/', views: 8 }];
  const parsed = parseBriefing(JSON.stringify({ ...report, inquiries: 0, topPages }), now);
  assert.equal(parsed.inquiries, 0);
  assert.deepEqual(parsed.topPages, [{ path: '/schools', views: 8 }, { path: '/', views: 2 }]);
  assert.throws(() => parseBriefing(JSON.stringify({ ...report, inquiries: -1 }), now), /inquiries/i);
  for (const path of ['/schools?q=private', '//somewhere.com', '/schools#token', '/schools/../admin']) {
    assert.throws(() => parseBriefing(JSON.stringify({ ...report, topPages: [{ path, views: 3 }] }), now), /public site path/);
  }
  assert.throws(() => parseBriefing(JSON.stringify({ ...report,
    topPages: [{ path: '/schools/', views: 3 }, { path: '/schools', views: 4 }] }), now), /once/);
});
