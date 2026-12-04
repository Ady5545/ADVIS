const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { test } = require('node:test');
const { transformSync } = require('esbuild');

const model = { exports: {} };
const source = readFileSync(require.resolve('../src/assistant/timerModel.ts'), 'utf8');
new Function('module', 'exports', transformSync(source, { loader: 'ts', format: 'cjs' }).code)(model, model.exports);

const {
  TIMER_KEY, emptyClock, createTimer, remainingTime, pauseTimer, resumeTimer,
  stopwatchTime, startStopwatch, pauseStopwatch, resetStopwatch,
  readClock, writeClock, formatTime,
} = model.exports;

function memoryStore(initial = null) {
  let value = initial;
  return {
    getItem(key) { assert.equal(key, TIMER_KEY); return value; },
    setItem(key, next) { assert.equal(key, TIMER_KEY); value = next; },
  };
}

test('named timer uses a deadline and remains expired after reload without a ticking tab', () => {
  const storage = memoryStore();
  const timer = createTimer('  Tea  ', 65, 10000, 'tea');
  assert.equal(timer.name, 'Tea');
  writeClock(storage, { ...emptyClock(), timers: [timer] });
  const [restored] = readClock(storage).timers;
  assert.equal(remainingTime(restored, 21000), 54000);
  assert.equal(remainingTime(restored, 76000), 0);
  assert.equal(remainingTime(restored, 85000), 0);
});

test('paused timer holds its remainder and resumes from the current time', () => {
  const timer = createTimer('Tea', 5, 10000, 'tea');
  const paused = pauseTimer(timer, 11500);
  assert.equal(paused.deadline, null);
  assert.equal(remainingTime(paused, 50000), 3500);
  const resumed = resumeTimer(paused, 50000);
  assert.equal(remainingTime(resumed, 52000), 1500);
  assert.equal(remainingTime(resumed, 53500), 0);
  assert.deepEqual(resumeTimer(pauseTimer(timer, 20000), 50000), pauseTimer(timer, 20000));
});

test('stopwatch survives reload, excludes pauses and resets to stopped', () => {
  const storage = memoryStore();
  let clock = emptyClock();
  clock = { ...clock, stopwatch: startStopwatch(clock.stopwatch, 10000) };
  writeClock(storage, clock);
  const running = readClock(storage).stopwatch;
  assert.equal(stopwatchTime(running, 15000), 5000);
  assert.equal(stopwatchTime(running, 8000), 0);
  const paused = pauseStopwatch(running, 15000);
  assert.equal(stopwatchTime(paused, 25000), 5000);
  assert.equal(stopwatchTime(startStopwatch(paused, 25000), 27000), 7000);
  assert.equal(stopwatchTime(startStopwatch(running, 11000), 15000), 5000);
  assert.deepEqual(resetStopwatch(), { elapsedMs: 0, startedAt: null });
});

test('invalid input and invalid stored state do not create active clocks', () => {
  assert.throws(() => createTimer('', 1, 10000, 'blank'), /name/i);
  assert.throws(() => createTimer('Zero', 0, 10000, 'zero'), /duration/i);
  assert.throws(() => createTimer('Too long', 86401, 10000, 'long'), /duration/i);
  assert.throws(() => createTimer('Fractional', 2.2, 10000, 'fraction'), /duration/i);
  assert.throws(() => readClock(memoryStore('{')), /saved/i);
  assert.throws(() => readClock(memoryStore(JSON.stringify({ timers: [], stopwatch: { elapsedMs: -1, startedAt: null } }))), /saved/i);
  assert.equal(formatTime(3661000), '1:01:01');
  assert.equal(formatTime(59000), '00:59');
  assert.equal(formatTime(0), '00:00');
});
