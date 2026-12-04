const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { test } = require('node:test');
const { transformSync } = require('esbuild');
const source = readFileSync(require.resolve('../src/assistant/jarvisTargetPlacement.ts'), 'utf8');
const model = { exports: {} };
new Function('module', 'exports', transformSync(source, { loader: 'ts', format: 'cjs' }).code)(model, model.exports);
const { intersectGuideRects, placeJarvisTarget } = model.exports;

const rect = (left, top, right, bottom) => ({ left, top, right, bottom });
const viewport = rect(0, 0, 300, 240);

test('normal targets have a padded outline and a downward pointer outside the control', () => {
  const placement = placeJarvisTarget(rect(70, 80, 140, 120), viewport);
  assert.deepEqual(placement.outline, rect(67, 77, 143, 123));
  assert.equal(placement.arrow.side, 'top');
  assert.equal(placement.arrow.tip.x, 105);
  assert.ok(placement.arrow.tail.y < placement.arrow.tip.y);
  assert.ok(placement.arrow.tip.y < placement.outline.top);
});

test('clipping uses the visible rectangle and flips the arrow near the top edge', () => {
  const bounds = rect(10, 20, 210, 180);
  const target = rect(-5, 5, 45, 50);
  assert.deepEqual(intersectGuideRects(target, bounds), rect(10, 20, 45, 50));
  const placement = placeJarvisTarget(target, bounds);
  assert.deepEqual(placement.outline, rect(10, 20, 48, 53));
  assert.equal(placement.arrow.side, 'bottom');
  assert.ok(placement.arrow.tip.y > placement.outline.bottom);
  assert.ok(placement.arrow.tail.y > placement.arrow.tip.y);
});

test('a tight vertical layout falls back to a side arrow, or outline only with no safe space', () => {
  const bounds = rect(5, 10, 155, 55);
  const side = placeJarvisTarget(rect(40, 12, 130, 53), bounds);
  assert.equal(side.arrow.side, 'left');
  assert.ok(side.arrow.tail.x < side.arrow.tip.x && side.arrow.tip.x < side.outline.left);
  const tight = placeJarvisTarget(rect(0, 0, 150, 70), bounds);
  assert.deepEqual(tight, { outline: rect(5, 10, 153, 55), arrow: null });
});

test('offscreen, sliver, invalid and zero-area boxes are not highlighted', () => {
  assert.equal(placeJarvisTarget(rect(301, 40, 350, 70), viewport), null);
  assert.equal(placeJarvisTarget(rect(295, 40, 350, 70), viewport), null);
  assert.equal(placeJarvisTarget(rect(6, 40, 6, 70), viewport), null);
  assert.equal(placeJarvisTarget(rect(7, NaN, 19, 70), viewport), null);
  assert.equal(placeJarvisTarget(rect(7, 20, 19, 70), rect(0, 0, Infinity, 240)), null);
});
