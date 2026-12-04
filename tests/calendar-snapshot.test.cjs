const assert = require('node:assert/strict');
const { test } = require('node:test');
const { buildSync } = require('esbuild');
const model = { exports: {} };
new Function('module', 'exports', buildSync({
  entryPoints: [require.resolve('../src/assistant/calendarSnapshot.ts')], bundle: true, write: false, format: 'cjs',
}).outputFiles[0].text)(model, model.exports);
const { parseCalendar, calendarDay, readCalendar, saveCalendar } = model.exports;

const ics = (...lines) => ['BEGIN:VCALENDAR', 'VERSION:2.0', ...lines, 'END:VCALENDAR'].join('\r\n');
const event = (...lines) => ['BEGIN:VEVENT', ...lines, 'END:VEVENT'];
const noon = new Date(2026, 11, 4, 12).getTime();
const localUtc = (hour, min = 0) => new Date(2026, 11, 4, hour, min).toISOString().replace(/[-:]|\.000/g, '');

test('a read-only calendar import detects overlap without storing unnecessary event fields', () => {
  const parsed = parseCalendar(ics(
    ...event('DTSTART:' + localUtc(9), 'DTEND:' + localUtc(10), 'SUMMARY:First\\, meeting',
      'DESCRIPTION:private detail', 'ATTENDEE:mailto:person@example.com', 'URL:https://example.com/',
      'BEGIN:VALARM', 'SUMMARY:Do not import alarm', 'END:VALARM'),
    ...event('DTSTART:' + localUtc(9, 30), 'DTEND:' + localUtc(10), 'SUMMARY:Second',
      ' meeting'),
    ...event('DTSTART:' + localUtc(10), 'DTEND:' + localUtc(11), 'SUMMARY:Adjacent'),
    ...event('DTSTART;VALUE=DATE:20261203', 'DTEND;VALUE=DATE:20261205', 'SUMMARY:All-day trip'),
  ), noon);
  const day = calendarDay(parsed, noon);
  assert.deepEqual(day.rows.map(row => row.title), ['All-day trip', 'First, meeting', 'Secondmeeting', 'Adjacent']);
  assert.deepEqual([...day.overlap].map(row => row.title), ['First, meeting', 'Secondmeeting']);
  assert.doesNotMatch(JSON.stringify(parsed), /person@example|private detail|example\.com|alarm/);
});

test('known time zones work and ambiguous or recurring entries are explicitly omitted', () => {
  const parsed = parseCalendar(ics(
    ...event('DTSTART;TZID=Asia/Kolkata:20261204T090000', 'SUMMARY:IST meeting'),
    ...event('DTSTART:20261204T090000', 'SUMMARY:Floating'),
    ...event('DTSTART:20261204T090000Z', 'RRULE:FREQ=DAILY', 'SUMMARY:Recurring'),
    ...event('DTSTART:20260230T090000Z', 'SUMMARY:Invalid'),
  ), noon);
  assert.equal(parsed.events[0].start, Date.parse('2026-12-04T03:30:00Z'));
  assert.equal(parsed.omitted, 3);
  assert.throws(() => parseCalendar(ics(...event('DTSTART;TZID=Custom/Zone:20261204T090000')), noon), /No supported/);
  assert.throws(() => parseCalendar('<html>fake export</html>', noon), /not a calendar/);
});

test('calendar snapshot can be removed without retaining the import', () => {
  const map = new Map();
  const storage = { getItem: key => map.get(key), setItem: (key, value) => map.set(key, value), removeItem: key => map.delete(key) };
  const parsed = parseCalendar(ics(...event('DTSTART;TZID=Asia/Kolkata:20261204T090000')), noon);
  saveCalendar(storage, parsed);
  assert.deepEqual(readCalendar(storage), parsed);
  saveCalendar(storage, null);
  assert.equal(readCalendar(storage), null);
  assert.equal(map.size, 0);
});
