const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { transformSync } = require('esbuild');

const js = transformSync(readFileSync(require.resolve('../src/assistant/deckOperationsModel.ts'), 'utf8'),
  { loader: 'ts', format: 'cjs' }).code;
const result = { exports: {} };
new Function('module', 'exports', js)(result, result.exports);
const { describeNextUp, describeActivity, parseOperationsInbox } = result.exports;
const now = Date.UTC(2026, 11, 4, 10, 0);
const hr = 3_600_000;
const row = (title, dueAt, handledAt = null) => ({ id: title, title, dueAt, handledAt });
const event = (title, start, end, allDay = false) => ({ title, start, end, allDay });

test('Next Up prioritizes overdue reminders and ignores completed reminders', () => {
  const data = { reminders: [row('Old reminder', now - hr), row('New reminder', now - 5),
    row('Already done', now - 4 * hr, now - 3 * hr)], appointments: [event('Meeting', now - hr, now + hr)],
    ownerPaired: true, now };
  const glance = describeNextUp(data);
  assert.deepEqual(glance, { label: '2 due · Old reminder', section: 'reminders', tone: 'notice', progress: 1 });
  assert.equal(describeNextUp({ ...data, reminders: [] }).label, 'Now · Meeting');
});

test('Next Up chooses the nearest real upcoming source and shows a bounded countdown', () => {
  const data = { reminders: [row('Reminder', now + hr)], appointments: [event('Planning', now + 10 * 60_000, now + hr)],
    ownerPaired: true, now };
  const glance = describeNextUp(data);
  assert.equal(glance.label, 'In 10m · Planning');
  assert.equal(glance.section, 'calendar');
  assert.ok(glance.progress > 0.95 && glance.progress < 1);
  const unpaired = describeNextUp({ ...data, ownerPaired: false });
  assert.equal(unpaired.label, 'In 1h · Reminder');
  assert.equal(unpaired.section, 'reminders');
});

test('Next Up does not confuse all-day dates with timed appointments or empty sources', () => {
  const current = new Date(now);
  const allDayStart = Date.UTC(current.getFullYear(), current.getMonth(), current.getDate());
  const glance = describeNextUp({ reminders: [], appointments: [event('Travel', allDayStart, allDayStart + 24 * hr, true)],
    ownerPaired: true, now });
  assert.equal(glance.label, 'All day · Travel');
  assert.equal(describeNextUp({ reminders: null, appointments: null, ownerPaired: false, now }).label, 'Reminders unavailable');
  assert.equal(describeNextUp({ reminders: [], appointments: null, ownerPaired: true, now }).label,
    'No reminders · Calendar not loaded');
});

test('Activity Beacon counts actual receipts and pending work without claiming execution', () => {
  const value = parseOperationsInbox({ paused: true, jobs: [
    { title: 'Older receipt', status: 'completed', dueAt: now - 4 * hr, finishedAt: now - 3 * hr },
    { title: 'Latest receipt', status: 'completed', dueAt: now - hr, finishedAt: now - 100 },
    { title: 'Due but paused', status: 'queued', dueAt: now - 100, finishedAt: null },
    { title: 'Cancelled', status: 'cancelled', dueAt: now, finishedAt: now - 1 },
  ] });
  assert.ok(value);
  assert.deepEqual(describeActivity({ status: 'ready', value }, true, now),
    { label: 'Paused · 2 recorded · 1 due', detail: 'Latest receipt: Latest receipt', tone: 'notice' });
  assert.equal(describeActivity({ status: 'ready', value }, false, now).label, 'Pair to view inbox');
  assert.equal(describeActivity({ status: 'error' }, true, now).label, 'Could not refresh inbox');
  assert.equal(describeActivity({ status: 'unavailable' }, true, now).label, 'Local scheduler off');
  assert.equal(parseOperationsInbox({ paused: false, jobs: [{ title: 'Broken', status: 'completed', dueAt: now, finishedAt: null }] }), null);
});
