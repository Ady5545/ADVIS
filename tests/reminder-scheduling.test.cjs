const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {test} = require('node:test');
const {transformSync} = require('esbuild');
const m = {exports: {}};
const source = readFileSync(require.resolve('../src/assistant/missionModel.ts'), 'utf8');
new Function('module', 'exports', transformSync(source, {loader:'ts', format:'cjs'}).code)(m, m.exports);
const {isReminderRequest, proposeReminder, toLocalInput, parseLocalTime, createReminder, completeReminder, snoozeReminder, readReminders, writeReminders} = m.exports;
const local = (month, day, hour = 9) => new Date(2026, month - 1, day, hour).getTime();

test('recognizes local reminder requests and drafts explicit future times without writing', () => {
  assert.equal(isReminderRequest(' remind me tomorrow at 7 pm to Check Admission Pitara'), true);
  assert.equal(isReminderRequest('Explain how to remind me tomorrow'), false);
  assert.deepEqual(proposeReminder('Remind me tomorrow at 7 pm to Check Admission Pitara', local(12,4)), {title:'Check Admission Pitara', due:toLocalInput(local(12,5,19))});
  assert.deepEqual(proposeReminder('Remind me to Stretch in 20 minutes', local(12,4)), {title:'Stretch', due:toLocalInput(local(12,4)+20*60000)});
  const ambiguous=proposeReminder('remind me tomorrow at seven to Call Maya', local(12,4));
  assert.equal(ambiguous.title,'Call Maya');
  assert.equal(ambiguous.due,'');
  assert.match(ambiguous.note,/AM or PM/);
  assert.match(proposeReminder('remind me to File the report', local(12,4)).note,/Choose/);
});

test('local time input rejects calendar rollover instead of changing the request', () => {
  assert.equal(parseLocalTime('2026-12-04T09:00'), local(12,4));
  assert.throws(() => parseLocalTime('2026-02-30T09:00'), /valid/);
  assert.throws(() => parseLocalTime('2026-01-01T01:00Z'), /valid/);
});

test('monthly reminders preserve the original day after a short month', () => {
  const reminder=createReminder('Report', local(1,31), local(1,1), 'monthly', 'monthly');
  const feb=completeReminder(reminder, local(1,31));
  const mar=completeReminder(feb, local(2,28));
  assert.equal(feb.dueAt, local(2,28));
  assert.equal(mar.dueAt, local(3,31));
  assert.equal(mar.handledAt, null);
});

test('weekday and custom recurrence skip missed occurrences, preserving cadence after snooze', () => {
  const friday=createReminder('Check logs', local(12,4), local(12,3), 'weekdays', 'weekdays', 'Original wording');
  const snoozed=snoozeReminder(friday,local(12,4),60);
  assert.equal(snoozed.dueAt,local(12,4,10));
  assert.equal(snoozed.request,'Original wording');
  assert.equal(completeReminder(snoozed,local(12,4,10)).dueAt,local(12,7));
  const everyThree=createReminder('Check filters', local(12,4),local(12,3),'custom',{everyDays:3});
  assert.equal(completeReminder(everyThree,local(12,11)).dueAt,local(12,13));
});

test('one-off reminders remain compatible with old storage and never snooze after completion', () => {
  const old={id:'old',title:'Legacy',dueAt:local(12,4),handledAt:null};
  let blob=JSON.stringify([old]);
  const storage={getItem:()=>blob,setItem:(_,v)=>{blob=v}};
  assert.deepEqual(readReminders(storage),[old]);
  const done=completeReminder(old,local(12,4));
  assert.equal(done.handledAt,local(12,4));
  assert.throws(() => snoozeReminder(done,local(12,4),10), /pending/);
  writeReminders(storage,[done]);
  assert.deepEqual(readReminders(storage),[done]);
});

test('local scheduling rejects nonexistent and repeated clock times in a DST zone', () => {
  const {execFileSync} = require('node:child_process');
  const code = transformSync(source, {loader:'ts', format:'cjs'}).code;
  execFileSync(process.execPath, ['-e', code + `
    const assert = require('node:assert/strict');
    assert.throws(() => module.exports.parseLocalTime('2026-03-08T02:30'), /valid/);
    assert.throws(() => module.exports.parseLocalTime('2026-11-01T01:30'), /occurs twice/);
    assert.equal(module.exports.parseLocalTime('2026-11-01T03:30'), Date.parse('2026-11-01T08:30:00Z'));
  `], {env: {...process.env, TZ: 'America/New_York'}});
});

test('supports time-first relative reminders and explicit ISO dates without guessing invalid values', () => {
  const now = local(12, 4) + 23_000;
  assert.deepEqual(proposeReminder('Remind me in 20 minutes to Stretch', now), {title: 'Stretch', due: toLocalInput(local(12, 4) + 21 * 60_000)});
  assert.deepEqual(proposeReminder('/remind Send report 2026-12-05 at 19:00', now), {title: 'Send report', due: '2026-12-05T19:00'});
  assert.equal(proposeReminder('remind me 2026-02-30 at 8 am to Audit', now).due, '');
});
