const assert = require('node:assert/strict');
const { test } = require('node:test');
const { processButlerTurn } = require('../ButlerEngine');

async function turn(replyPreferences) {
  let request;
  const reply = await processButlerTurn({
    message: 'What is a useful writing habit?',
    replyPreferences,
    chatHistories: {},
    butlerContext: {},
    detectSpatialAction: () => null,
    resolveScientificEntityServer: () => null,
    masterBrainRoute: () => 'CONVERSATION_AGENT',
    getGeminiClient: () => ({ models: { generateContent: input => {
      request = input;
      return { text: 'Model fixture reply.' };
    } } }),
  });
  assert.equal(reply.reply, 'Model fixture reply.');
  return request.config.systemInstruction;
}

test('the actual generation path forwards validated length and language preferences', async () => {
  const short = await turn({ length: 'short', language: 'hi-IN' });
  const normal = await turn({ length: 'normal', language: 'en-IN' });
  const detailed = await turn({ length: 'detailed', language: 'mixed' });
  assert.match(short, /one or two concise sentences/);
  assert.match(short, /Hindi in Devanagari/);
  assert.match(normal, /Use a moderate level of detail/);
  assert.match(normal, /Use English/);
  assert.match(detailed, /detailed, structured answer/);
  assert.match(detailed, /mixed with English/);
});

test('custom or malformed preference text does not enter provider instructions', async () => {
  const baseline = await turn(undefined);
  const invalid = await turn({length:'unrecognized-length-fixture',language:'unrecognized-language-fixture'});
  assert.equal(invalid, baseline);
  assert.doesNotMatch(invalid, /unrecognized-.*-fixture/);
});
