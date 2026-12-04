const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { test } = require('node:test');
const { transformSync } = require('esbuild');
const source = readFileSync(require.resolve('../src/assistant/workspaceLayoutModel.ts'), 'utf8');
const model = { exports: {} };
new Function('module', 'exports', transformSync(source, { loader: 'ts', format: 'cjs' }).code)(model, model.exports);
const { DEFAULT_WORKSPACE_LAYOUT, layoutStorageKey, readWorkspaceLayout, writeWorkspaceLayout, resetWorkspaceLayout } = model.exports;

function memoryStorage() {
  const files = new Map();
  return {
    getItem: key => files.get(key) ?? null,
    setItem: (key, value) => files.set(key, value),
    removeItem: key => files.delete(key),
  };
}

test('defaults leave optional panels visible and workspace layouts never affect another slot', () => {
  const store = memoryStorage();
  const compact = { showSidePanels: false, showConversation: true };
  const silent = { showSidePanels: true, showConversation: false };
  assert.deepEqual(readWorkspaceLayout(store, 'personal'), { showSidePanels: true, showConversation: true });
  writeWorkspaceLayout(store, 'personal', compact);
  writeWorkspaceLayout(store, 'project:123', silent);
  assert.deepEqual(readWorkspaceLayout(store, 'personal'), compact);
  assert.deepEqual(readWorkspaceLayout(store, 'project:123'), silent);
  assert.deepEqual(readWorkspaceLayout(store, 'project:other'), DEFAULT_WORKSPACE_LAYOUT);
  resetWorkspaceLayout(store, 'project:123');
  assert.deepEqual(readWorkspaceLayout(store, 'project:123'), DEFAULT_WORKSPACE_LAYOUT);
  assert.deepEqual(readWorkspaceLayout(store, 'personal'), compact);
});

test('only validated boolean layout settings are loaded or saved', () => {
  const store = memoryStorage();
  const key = layoutStorageKey('personal');
  store.setItem(key, 'corrupt');
  assert.throws(() => readWorkspaceLayout(store, 'personal'), /read/i);
  store.setItem(key, JSON.stringify({ showSidePanels: true, showConversation: false, secret: 'discard' }));
  assert.deepEqual(readWorkspaceLayout(store, 'personal'), { showSidePanels: true, showConversation: false });
  writeWorkspaceLayout(store, 'personal', { showSidePanels: true, showConversation: true, secret: 'discard' });
  assert.deepEqual(JSON.parse(store.getItem(key)), DEFAULT_WORKSPACE_LAYOUT);
  assert.throws(() => writeWorkspaceLayout(store, 'personal', { showSidePanels: 'false', showConversation: true }), /layout/i);
});

test('invalid and oversized workspace IDs do not touch storage', () => {
  const blocked = { getItem() { throw new Error('Should not read'); }, setItem() { throw new Error('Should not write'); }, removeItem() { throw new Error('Should not remove'); } };
  for (const id of ['', 'project/secret', 'project with spaces', 'a'.repeat(101)]) {
    assert.equal(layoutStorageKey(id), null);
    assert.deepEqual(readWorkspaceLayout(blocked, id), DEFAULT_WORKSPACE_LAYOUT);
    assert.throws(() => writeWorkspaceLayout(blocked, id, DEFAULT_WORKSPACE_LAYOUT), /workspace/i);
    assert.throws(() => resetWorkspaceLayout(blocked, id), /workspace/i);
  }
});
