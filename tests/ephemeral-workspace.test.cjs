const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { test } = require('node:test');
const { transformSync } = require('esbuild');
const source = readFileSync(require.resolve('../src/assistant/ephemeralWorkspaceModel.ts'), 'utf8');
const model = { exports: {} };
new Function('module', 'exports', transformSync(source, { loader: 'ts', format: 'cjs' }).code)(model, model.exports);
const { createEphemeralSession, reduceEphemeralSession, MAX_NOTE_LENGTH, MAX_NOTES } = model.exports;

const change = (state, text) => reduceEphemeralSession(state, { type: 'change-draft', draft: text });
const save = state => reduceEphemeralSession(state, { type: 'save-note' });
const clear = state => reduceEphemeralSession(state, { type: 'clear-session' });

test('sessions start blank and do not share entries or drafts', () => {
  const guest = createEphemeralSession();
  const privateSession = save(change(createEphemeralSession(), 'This session only'));
  assert.deepEqual(guest.notes, []);
  assert.equal(guest.draft, '');
  assert.deepEqual(privateSession.notes.map(note => note.text), ['This session only']);
  assert.deepEqual(createEphemeralSession(), guest);
});

test('notes preserve literal text and can be removed individually without altering other state', () => {
  const text = '<b>Literal</b>\n\tindent';
  const saved = save(change(save(change(createEphemeralSession(), text)), text));
  assert.equal(saved.notice, 'saved');
  assert.equal(saved.draft, '');
  assert.deepEqual(saved.notes.map(note => note.text), [text, text]);
  const editing = change(saved, 'A draft stays here');
  const remaining = reduceEphemeralSession(editing, { type: 'remove-note', id: saved.notes[0].id });
  assert.deepEqual(remaining.notes, [saved.notes[1]]);
  assert.equal(remaining.draft, 'A draft stays here');
  assert.equal(remaining.notice, 'removed');
  assert.equal(saved.notes.length, 2);
});

test('session clear forgets both unsaved text and note entries', () => {
  const session = change(save(change(createEphemeralSession(), 'a note')), 'a draft');
  const reset = clear(session);
  assert.deepEqual(reset.notes, []);
  assert.equal(reset.draft, '');
  assert.equal(reset.notice, 'cleared');
  assert.equal(save(change(reset, 'new')).notes.length, 1);
});

test('blank and oversized drafts and full note lists are not saved or silently truncated', () => {
  const start = createEphemeralSession();
  assert.equal(save(change(start, '\n\t')).notice, 'blank');
  const oversized = 'x'.repeat(MAX_NOTE_LENGTH + 1);
  const tooLong = save(change(start, oversized));
  assert.equal(tooLong.notice, 'too-long');
  assert.equal(tooLong.draft, oversized);
  assert.equal(save(change(start, 'x'.repeat(MAX_NOTE_LENGTH))).notes.length, 1);
  let filled = start;
  for (let index = 0; index < MAX_NOTES; index++) filled = save(change(filled, 'Scratch note ' + index));
  assert.equal(filled.notes.length, MAX_NOTES);
  const rejected = save(change(filled, 'One too many'));
  assert.equal(rejected.notice, 'full');
  assert.equal(rejected.draft, 'One too many');
  assert.deepEqual(rejected.notes, filled.notes);
});
