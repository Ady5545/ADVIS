const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { test } = require('node:test');
const { transformSync } = require('esbuild');
const compiled = {exports:{}};
const s = readFileSync(require.resolve('../src/assistant/jarvisGuideIntent.ts'),'utf8');
new Function('module','exports',transformSync(s,{loader:'ts',format:'cjs'}).code)(compiled,compiled.exports);
const { parseLocalGuideIntent: parse } = compiled.exports;
test('the local guide accepts explicit guide aliases without executing the named action', () => {
  assert.equal(parse('/guide'),null);
  assert.equal(parse(' /Guide   reminder! '),'reminder');
  assert.equal(parse('/guide timers'),'timer');
  assert.equal(parse('/guide bookmarks'),'sources');
  assert.equal(parse('Show me how to pair a device.'),'devices');
});
test('unknown guide options stay local and normal conversation keeps its existing route', () => {
  assert.equal(parse('/guide https://example.invalid/'),null);
  assert.equal(parse('/guide __proto__'),null);
  assert.equal(parse('Tell me how a timer works.'),undefined);
  assert.equal(parse('Remind me to set a timer.'),undefined);
});
