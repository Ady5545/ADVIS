const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { test } = require('node:test');
const { transformSync } = require('esbuild');
const model = { exports: {} };
new Function('module', 'exports', transformSync(
  readFileSync(require.resolve('../src/assistant/workspaceMemoryModel.ts'), 'utf8'),
  { loader: 'ts', format: 'cjs' },
).code)(model, model.exports);

const { WORKSPACE_MEMORY_KEY, makeMemory, readProjectMemory, saveMemory, deleteMemory,
  previewMemory, exportMemory } = model.exports;
const now = Date.parse('2026-12-04T12:00:00Z');
const draft = { kind: 'fact', subject: 'Service owner', wording: 'Alex\nManages the queue.', sourceLabel: 'My notes', expiresOn: '' };

function fakeStorage() {
  const values = new Map();
  return { getItem: key => values.get(key) ?? null, setItem: (key, val) => values.set(key, val) };
}
const remember = (project, id, fields = {}) => makeMemory(project, { ...draft, ...fields }, now, id);

test('reads, changes, deletes, and exports stay within the exact selected project', () => {
  const storage = fakeStorage();
  const a = remember('Work', 'common');
  const b = remember('work', 'common', { wording: 'Wrong workspace' });
  saveMemory(storage, 'Work', a);
  saveMemory(storage, 'work', b);
  assert.deepEqual(readProjectMemory(storage, ' Work '), [a]);
  assert.deepEqual(readProjectMemory(storage, 'work'), [b]);
  assert.throws(() => saveMemory(storage, 'work', a), /different project/i);
  const exported = JSON.parse(exportMemory(storage, 'Work', now));
  assert.equal(exported.project, 'Work');
  assert.deepEqual(exported.entries, [a]);
  assert.doesNotMatch(JSON.stringify(exported), /Wrong workspace/);
  deleteMemory(storage, 'Work', a);
  assert.deepEqual(readProjectMemory(storage, 'Work'), []);
  assert.deepEqual(readProjectMemory(storage, 'work'), [b]);
});

test('explicit edits update current wording and retain the original wording and dates', () => {
  const storage = fakeStorage();
  const a = remember('Work', 'memory', { wording: '  exact wording\n' });
  saveMemory(storage, 'Work', a);
  const updated = makeMemory('Work', { ...draft, wording: 'Edited wording' }, now + 1, 'memory', a);
  saveMemory(storage, 'Work', updated, a);
  assert.equal(updated.originalWording, '  exact wording\n');
  assert.equal(updated.wording, 'Edited wording');
  assert.equal(updated.sourceLabel, 'My notes');
  assert.equal(updated.createdAt, now);
  assert.equal(updated.updatedAt, now + 1);
  assert.throws(() => saveMemory(storage, 'Work', updated, a), /changed/i);
  assert.throws(() => deleteMemory(storage, 'Work', a), /changed/i);
});

test('preview includes only selected, active and non-conflicting memories from that project', () => {
  const storage = fakeStorage();
  const a = remember('Work', 'active', { kind: 'preference', subject: 'Length', wording: 'Short', expiresOn: '2026-12-04' });
  const b = remember('Work', 'conflict-a', { wording: 'Alex' });
  const c = remember('Work', 'conflict-b', { subject: 'service Owner', wording: 'Bea' });
  const d = remember('Work', 'expired', { kind: 'preference', subject: 'Time', expiresOn: '2026-12-03' });
  const e = remember('Other', 'foreign');
  for (const row of [a, b, c, d, e]) saveMemory(storage, row.project, row);
  const preview = previewMemory(storage, 'Work', ['active', 'conflict-a', 'expired', 'foreign'], '2026-12-04');
  assert.deepEqual(preview.entries, [a]);
  assert.deepEqual(preview.expired, [d]);
  assert.deepEqual(preview.conflicts.flatMap(group => group.map(item => item.id)).sort(), ['conflict-a', 'conflict-b']);
  assert.deepEqual(previewMemory(storage, 'Work', ['active'], '2026-12-05').entries, []);
  assert.throws(() => remember('Work', 'invalid-day', { kind: 'preference', expiresOn: '2027-02-29' }), /expiry/i);
});

test('corrupt storage is not overwritten', () => {
  const storage = fakeStorage();
  storage.setItem(WORKSPACE_MEMORY_KEY, '[{"broken":true}]');
  assert.throws(() => saveMemory(storage, 'Work', remember('Work', 'memory')), /could not be read/i);
  assert.equal(storage.getItem(WORKSPACE_MEMORY_KEY), '[{"broken":true}]');
});
