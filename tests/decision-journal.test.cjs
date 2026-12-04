const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { test } = require('node:test');
const { transformSync } = require('esbuild');
const source = readFileSync(require.resolve('../src/assistant/decisionJournalModel.ts'), 'utf8');
const model = { exports: {} };
new Function('module', 'exports', transformSync(source, { loader: 'ts', format: 'cjs' }).code)(model, model.exports);
const { JOURNAL_KEY, addDecision, makeDecision, readDecisions, removeDecision } = model.exports;

function fakeStorage() {
  const items = new Map();
  return {
    getItem: key => items.get(key) ?? null,
    setItem: (key, value) => items.set(key, value),
  };
}

test('decisions and reasoning are required, revisit dates are optional and calendar-valid', () => {
  const draft = { decision: '  Choose Plan B  ', reasons: '  Fewer delays\nLower cost  ', revisitOn: '2028-02-29' };
  assert.deepEqual(makeDecision(draft, 100, 'a'), {
    decision: 'Choose Plan B', reasons: 'Fewer delays\nLower cost', revisitOn: '2028-02-29', createdAt: 100, id: 'a',
  });
  assert.equal(makeDecision({ ...draft, revisitOn: '' }, 100, 'b').revisitOn, null);
  assert.throws(() => makeDecision({ ...draft, decision: '' }, 100, 'a'), /decision/i);
  assert.throws(() => makeDecision({ ...draft, reasons: ' ' }, 100, 'a'), /why/i);
  assert.throws(() => makeDecision({ ...draft, revisitOn: '2027-02-29' }, 100, 'a'), /date/i);
});

test('persisted entries can be reviewed after reload and removed by stable ID', () => {
  const storage = fakeStorage();
  const first = makeDecision({ decision: 'First decision', reasons: 'First reason', revisitOn: '' }, 100, 'first');
  const second = makeDecision({ decision: 'Second decision', reasons: 'Second reason', revisitOn: '' }, 200, 'second');
  assert.deepEqual(readDecisions(storage), []);
  addDecision(storage, first);
  assert.deepEqual(addDecision(storage, second), [second, first]);
  assert.deepEqual(readDecisions(storage), [second, first]);
  assert.deepEqual(removeDecision(storage, first.id), [second]);
  assert.deepEqual(readDecisions(storage), [second]);
});

test('corrupt entries are not silently overwritten by a save or delete', () => {
  const storage = fakeStorage();
  const snapshot = '[{"id":"old","decision":"Unrecognized","revisitOn":null}]';
  storage.setItem(JOURNAL_KEY, snapshot);
  const entry = makeDecision({ decision: 'New decision', reasons: 'Reason', revisitOn: '' }, 100, 'new');
  assert.throws(() => addDecision(storage, entry), /could not be read/i);
  assert.throws(() => removeDecision(storage, 'old'), /could not be read/i);
  assert.equal(storage.getItem(JOURNAL_KEY), snapshot);
});

test('a blocked storage write is not reported as successful', () => {
  const storage = { getItem: () => null, setItem: () => { throw new Error('quota exceeded'); } };
  const entry = makeDecision({ decision: 'A decision', reasons: 'Reasons', revisitOn: '' }, 200, 'mid');
  assert.throws(() => addDecision(storage, entry), /quota exceeded/);
});
