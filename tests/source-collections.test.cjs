const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { test } = require('node:test');
const { transformSync } = require('esbuild');
const model = { exports: {} };
new Function('module', 'exports', transformSync(
  readFileSync(require.resolve('../src/assistant/sourceCollectionModel.ts'), 'utf8'),
  { loader: 'ts', format: 'cjs' },
).code)(model, model.exports);
const { SOURCE_COLLECTIONS_KEY, makeSource, readSources, addSource, removeSource, groupSources } = model.exports;

const draft = { project: 'Workspace', collection: 'Research', url: 'https://example.com/paper', title: 'A paper', notes: 'Relevant to July' };
function fakeStorage() {
  const values = new Map();
  return { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
}

test('source labels are trimmed and URLs must be explicit HTTP(S) without credentials', () => {
  assert.deepEqual(makeSource({ ...draft, project: ' Workspace ' }, 'a'), { id: 'a', ...draft });
  for (const url of ['javascript:alert(1)', 'data:text/html,hi', 'file:///tmp/test', '//example.com', 'https:example.com', 'https://u:p@example.com']) {
    assert.throws(() => makeSource({ ...draft, url }, 'a'), /HTTP or HTTPS/i);
  }
  assert.throws(() => makeSource({ ...draft, collection: ' ' }, 'a'), /collection/i);
});

test('same project and collection labels group together and search limits the matching sources', () => {
  const a = makeSource(draft, 'a');
  const b = makeSource({ ...draft, project: 'workspace', collection: 'research', title: 'B paper', notes: 'August' }, 'b');
  const c = makeSource({ ...draft, project: 'Other' }, 'c');
  const grouped = groupSources([a, b, c]);
  assert.deepEqual(grouped.map(group => [group.project, group.collections.length]), [['Other', 1], ['Workspace', 1]]);
  assert.deepEqual(grouped[1].collections[0].sources.map(entry => entry.id), ['a', 'b']);
  assert.deepEqual(groupSources([a, b, c], 'WORKSPACE', 'july')[0].collections[0].sources.map(entry => entry.id), ['a']);
});

test('sources are persisted, read, and removed by ID; invalid stored data is not overwritten', () => {
  const storage = fakeStorage();
  const a = makeSource(draft, 'a');
  assert.deepEqual(readSources(storage), []);
  assert.deepEqual(addSource(storage, a), [a]);
  assert.throws(() => addSource(storage, a), /ID already/i);
  assert.deepEqual(readSources(storage), [a]);
  assert.deepEqual(removeSource(storage, 'a'), []);
  assert.deepEqual(readSources(storage), []);
  const invalid = '[{"id":"unsafe","url":"javascript:alert(1)"}]';
  storage.setItem(SOURCE_COLLECTIONS_KEY, invalid);
  assert.throws(() => addSource(storage, a), /could not be read/i);
  assert.equal(storage.getItem(SOURCE_COLLECTIONS_KEY), invalid);
});
