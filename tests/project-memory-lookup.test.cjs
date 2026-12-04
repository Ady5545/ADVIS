const assert = require('node:assert/strict');
const { test } = require('node:test');
const { buildSync } = require('esbuild');
const model = { exports: {} };
const { text } = buildSync({
  stdin: {
    contents: "export * from './projectMemoryLookup'; export { makeMemory, saveMemory, deleteMemory, readProjectMemory } from './workspaceMemoryModel';",
    resolveDir: require('node:path').join(__dirname, '../src/assistant'),
    loader: 'ts',
  },
  platform: 'node', format: 'cjs', bundle: true, write: false,
}).outputFiles[0];
new Function('module', 'exports', text)(model, model.exports);
const { lookupProjectMemory, MAX_MEMORY_LOOKUP_QUERY, MAX_MEMORY_LOOKUP_RESULTS,
  makeMemory, saveMemory, deleteMemory, readProjectMemory } = model.exports;

const now = Date.parse('2026-12-04T12:00:00Z');
const defaultDraft = { kind: 'fact', subject: 'Support window', wording: 'Calendar opens tomorrow', sourceLabel: 'Meeting notes', expiresOn: '' };
const row = (project, id, custom = {}, timestamp = now) =>
  makeMemory(project, { ...defaultDraft, ...custom }, timestamp, id);

test('lookup matches only the exact active project, with no prior wording or unrelated fields in the result', () => {
  const active = row('Work', 'known', { wording: '  प्रोजेक्ट Calendar opens at 7  ' });
  const edited = makeMemory('Work', { ...defaultDraft, wording: 'Current opening is at 9' }, now + 1, active.id, active);
  const other = row('work', 'known', { wording: 'Private Calendar material from lowercase project' });
  const scratch = row('Other', 'scratch', { wording: 'Calendar draft from a different scope' });
  const result = lookupProjectMemory([edited, other, scratch], 'Work', 'current Meeting', '2026-12-04');
  assert.equal(result.total, 1);
  assert.deepEqual(result.matches[0], {
    id: 'known', subject: edited.subject, wording: edited.wording, sourceLabel: edited.sourceLabel,
    createdAt: now, updatedAt: now + 1,
  });
  assert.equal(lookupProjectMemory([edited, other, scratch], 'Work', 'Calendar', '2026-12-04').total, 0);
  assert.equal(lookupProjectMemory([active, other, scratch], 'Work', 'प्रोजेक्ट calendar', '2026-12-04').total, 1);
  assert.equal(lookupProjectMemory([active, other, scratch], 'work', 'lowercase calendar', '2026-12-04').total, 1);
});

test('expiry is inclusive, and one matching row still does not bypass an unmatching conflict', () => {
  const expired = row('Work', 'expired', { kind: 'preference', subject: 'Summary format', wording: 'Match this value', expiresOn: '2026-12-03' });
  const throughToday = row('Work', 'today', { kind: 'preference', subject: 'Opening time', wording: 'Match this value', expiresOn: '2026-12-04' });
  const conflicts = [
    row('Work', 'a', { wording: 'Match this value' }),
    row('Work', 'b', { subject: 'support  WINDOW', wording: 'Opposite value' }),
  ];
  const results = lookupProjectMemory([expired, throughToday, ...conflicts], 'Work', 'match this', '2026-12-04');
  assert.deepEqual(results.matches.map(item => item.id), ['today']);
  assert.equal(lookupProjectMemory([throughToday], 'Work', 'match', '2026-12-05').total, 0);
});

test('empty and oversized searches do not expose records; nonempty results are capped newest first', () => {
  const fixtures = Array.from({ length: 20 }, (_, i) => row('Work', String(i), { subject: 'Note ' + i, wording: 'Calendar' }, now + i));
  assert.deepEqual(lookupProjectMemory(fixtures, 'Work', '  ', '2026-12-04'), { total: 0, matches: [] });
  assert.deepEqual(lookupProjectMemory(fixtures, 'Work', 'a'.repeat(MAX_MEMORY_LOOKUP_QUERY + 1), '2026-12-04'), { total: 0, matches: [] });
  const result = lookupProjectMemory(fixtures, 'Work', 'calendar', '2026-12-04');
  assert.equal(result.total, 20);
  assert.equal(result.matches.length, MAX_MEMORY_LOOKUP_RESULTS);
  assert.deepEqual(result.matches.map(entry => Number(entry.id)), Array.from({ length: MAX_MEMORY_LOOKUP_RESULTS }, (_, i) => 19 - i));
});

test('deletion through the project store immediately removes the next lookup result', () => {
  const values = new Map();
  const storage = { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
  const entry = row('Work', 'remove-me');
  saveMemory(storage, entry.project, entry);
  assert.equal(lookupProjectMemory(readProjectMemory(storage, 'Work'), 'Work', 'calendar', '2026-12-04').total, 1);
  deleteMemory(storage, 'Work', entry);
  assert.equal(lookupProjectMemory(readProjectMemory(storage, 'Work'), 'Work', 'calendar', '2026-12-04').total, 0);
});
