const assert = require('node:assert/strict');
const { test } = require('node:test');
const { readFileSync } = require('node:fs');
const { transformSync } = require('esbuild');
const model = { exports: {} };
new Function('module','exports',transformSync(
  readFileSync(require.resolve('../src/assistant/weatherExpansionModel.ts'), 'utf8'), { loader: 'ts', format: 'cjs' }
).code)(model, model.exports);
const { parseWeatherSnapshot, originTransform, anchoredPreview, weatherForecastUrl } = model.exports;

test('reads Open-Meteo data only when numeric and omits incomplete or invalid forecast days', () => {
  const snapshot = parseWeatherSnapshot({
    current: { time:'2026-12-05T12:00', temperature_2m: 0, weather_code: 2, wind_speed_10m: 0 },
    daily: { time:['2026-12-05','2026-12-06','2026-12-07','2026-12-08','2026-02-30'],
      weather_code:[2, 61, null, 0, 1], temperature_2m_max:[9, 8, 5, 2, 8], temperature_2m_min:[-8, 1, 2, 3, 1] }
  });
  assert.deepEqual(snapshot.current, { at:'2026-12-05T12:00', temperature:0, code:2, wind:0 });
  assert.deepEqual(snapshot.days, [
    { date:'2026-12-05', code:2, high:9, low:-8 },
    { date:'2026-12-06', code:61, high:8, low:1 },
  ]);
  assert.equal(parseWeatherSnapshot({ current:{temperature_2m:'2'} }), null);
  assert.equal(parseWeatherSnapshot(null), null);
});

test('accepts legitimate legacy response fields and omits missing wind instead of fabricating zero', () => {
  const response = parseWeatherSnapshot({ current_weather:{time:'2026-12-06T09:00', temperature:15, weathercode:0} });
  assert.deepEqual(response, { current:{at:'2026-12-06T09:00', temperature:15, code:0, wind:null}, days:[], forecastStart:'2026-12-06' });
});

test('location query is narrowed to an approximate coordinate and describes actual requested units', () => {
  const url = new URL(weatherForecastUrl(28.613913, 77.20901));
  assert.equal(url.hostname, 'api.open-meteo.com');
  assert.equal(url.searchParams.get('latitude'), '28.61');
  assert.equal(url.searchParams.get('longitude'), '77.21');
  assert.equal(url.searchParams.get('temperature_unit'), 'celsius');
  assert.equal(url.searchParams.get('wind_speed_unit'), 'kmh');
  assert.equal(url.searchParams.get('forecast_days'), '3');
  assert.throws(() => weatherForecastUrl(100, 30), /location/i);
});

test('uses source center and dimensions for real origin animation, with a no-motion fallback for missing geometry', () => {
  assert.deepEqual(originTransform({left:10,top:210,width:60,height:48},{left:120,top:140,width:300,height:240}),
    { x:-230, y:-26, scaleX:.2, scaleY:.2 });
  assert.equal(originTransform({left:0,top:0,width:0,height:48},{left:120,top:140,width:300,height:240}), null);
});

test('hover preview avoids screen edges and flips from right to left near the edge', () => {
  assert.deepEqual(anchoredPreview({left:20,top:100,width:70,height:40},{width:1024,height:768},{width:230,height:126}),{left:98,top:100});
  assert.deepEqual(anchoredPreview({left:910,top:700,width:70,height:40},{width:1024,height:768},{width:230,height:126}),{left:672,top:632});
});

test('the forecast lays out today and the next two calendar days, without shifting missing data', () => {
  const { dashboardForecast } = model.exports;
  assert.deepEqual(dashboardForecast().map(item => item.label), ['Today', 'Tomorrow', 'Day after']);
  const snapshot = parseWeatherSnapshot({
    current: { time: '2026-12-31T11:00', temperature_2m: 15, weather_code: 0 },
    daily: { time: ['2026-12-31', '2027-01-02', '2027-01-03'],
      weather_code: [0, 2, 3], temperature_2m_max: [17, 18, 21], temperature_2m_min: [12, 11, 16] }
  });
  assert.deepEqual(dashboardForecast(snapshot).map(item => item.day?.date),
    ['2026-12-31', undefined, '2027-01-02']);
});

test('missing current conditions and an incomplete first day do not relabel tomorrow', () => {
  const snapshot = parseWeatherSnapshot({
    daily: { time:['2026-12-05','2026-12-06','2026-12-07'],
      weather_code:[null, 2, 0], temperature_2m_max:[null, 13, 11], temperature_2m_min:[null, 2, 1] },
  });
  assert.equal(snapshot.current, null);
  assert.deepEqual(model.exports.dashboardForecast(snapshot).map(item => item.day?.date),
    [undefined, '2026-12-06', '2026-12-07']);
});
