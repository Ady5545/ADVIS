const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { test } = require('node:test');
const { transformSync } = require('esbuild');
const model = { exports: {} };
const src = readFileSync(require.resolve('../src/assistant/dailyBriefModel.ts'), 'utf8');
new Function('module', 'exports', transformSync(src, {loader:'ts',format:'cjs'}).code)(model, model.exports);
const { buildDailyBrief } = model.exports;
const time = (day,hour) => new Date(2026, 11, day, hour).getTime();
const reminder = (title,dueAt,handledAt=null) => ({title,dueAt,handledAt});
test('daily briefing distinguishes overdue, today, tomorrow and completed today', () => {
  const result=buildDailyBrief(time(4,12), [
    reminder('Old',time(3,19)), reminder('This morning',time(4,11)),
    reminder('This evening',time(4,19)), reminder('Tomorrow',time(5,9)),
    reminder('Finished',time(4,9),time(4,10)), reminder('Previous',time(3,9),time(3,10)),
    reminder('Later',time(6,9)),
  ], [{decision:'Revisit today',revisitOn:'2026-12-04'},{decision:'Future',revisitOn:'2026-12-05'}]);
  assert.deepEqual(result.overdue.map(x=>x.title),['Old','This morning']);
  assert.deepEqual(result.today.map(x=>x.title),['This evening']);
  assert.deepEqual(result.tomorrow.map(x=>x.title),['Tomorrow']);
  assert.deepEqual(result.completed.map(x=>x.title),['Finished']);
  assert.deepEqual(result.revisits.map(x=>x.decision),['Revisit today']);
});
test('missing local sources are distinguished from empty lists; overdue revisits remain visible', () => {
  const result = buildDailyBrief(time(4,12), null, [{decision:'Old revisit',revisitOn:'2026-12-01'},{decision:'No date',revisitOn:null}]);
  assert.deepEqual(result.unavailable,['Reminders']);
  assert.deepEqual(result.revisits.map(x=>x.decision),['Old revisit']);
  assert.deepEqual(buildDailyBrief(time(4,12),[],null).unavailable,['Decision journal']);
});
