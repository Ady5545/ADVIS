const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { test } = require('node:test');
const css = readFileSync(require.resolve('../src/assistant/softGlass.css'), 'utf8');

function solidToken(name) {
  const match = new RegExp('--advis-' + name + ':\\s*(#[\\da-f]{6})\\b', 'i').exec(css);
  assert.ok(match, 'Color token must have a solid fallback: ' + name);
  return match[1];
}
function luminance(hex) {
  return [0.2126, 0.7152, 0.0722].reduce((sum, weight, i) => {
    const channel = parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16) / 255;
    const linear = channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
    return sum + weight * linear;
  }, 0);
}
function ratio(a, b) {
  const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (high + 0.05) / (low + 0.05);
}

test('regular text and muted labels retain contrast on solid and optically worst glass surfaces', () => {
  // A white backdrop is the worst case behind the 84% dark tint: rgb(49, 59, 64).
  const surfaces = [solidToken('glass-base'), solidToken('panel'), solidToken('raised'), '#313b40'];
  for (const ink of [solidToken('ink'), solidToken('muted')]) {
    for (const background of surfaces) assert.ok(ratio(ink, background) >= 4.5, ink + ' on ' + background);
  }
});

test('blur is feature/preference gated, limited to foreground material and not animated', () => {
  assert.match(css, /@supports\s*\(\(backdrop-filter:/);
  assert.match(css, /prefers-reduced-transparency: no-preference/);
  assert.match(css, /data-advis-quiet="false"\]\s*:is\(\.advis-composer, \.advis-sheet, \.advis-weather-dialog\)/);
  assert.doesNotMatch(css, /(?:transition|animation)[^{};]*backdrop-filter/);
});
