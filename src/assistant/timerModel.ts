export const TIMER_KEY = 'advis.assistant.clocks.v1';
export const MAX_TIMERS = 20;
const MAX_SECONDS = 24 * 60 * 60;

export type LocalTimer = {
  id: string;
  name: string;
  deadline: number | null;
  remainingMs: number;
};

export type Stopwatch = { elapsedMs: number; startedAt: number | null };
export type LocalClock = { timers: LocalTimer[]; stopwatch: Stopwatch };
type ClockStorage = Pick<Storage, 'getItem' | 'setItem'>;

export const resetStopwatch = (): Stopwatch => ({ elapsedMs: 0, startedAt: null });
export const emptyClock = (): LocalClock => ({ timers: [], stopwatch: resetStopwatch() });

export function createTimer(name: string, durationSeconds: number, now: number, id: string): LocalTimer {
  const clean = name.trim();
  if (!clean || clean.length > 60) throw new Error('Use a timer name between 1 and 60 characters.');
  if (!Number.isInteger(durationSeconds) || durationSeconds < 1 || durationSeconds > MAX_SECONDS) {
    throw new Error('Set a duration between 1 second and 24 hours.');
  }
  const remainingMs = durationSeconds * 1000;
  return { id, name: clean, deadline: now + remainingMs, remainingMs };
}

export function remainingTime(timer: LocalTimer, now: number) {
  if (timer.deadline === null) return timer.remainingMs;
  return Math.max(0, Math.min(timer.remainingMs, timer.deadline - now));
}

export function pauseTimer(timer: LocalTimer, now: number): LocalTimer {
  return { ...timer, deadline: null, remainingMs: remainingTime(timer, now) };
}

export function resumeTimer(timer: LocalTimer, now: number): LocalTimer {
  if (timer.deadline !== null || timer.remainingMs === 0) return timer;
  return { ...timer, deadline: now + timer.remainingMs };
}

export function stopwatchTime(stopwatch: Stopwatch, now: number) {
  return stopwatch.elapsedMs + (stopwatch.startedAt === null ? 0 : Math.max(0, now - stopwatch.startedAt));
}

export function startStopwatch(stopwatch: Stopwatch, now: number): Stopwatch {
  return stopwatch.startedAt === null ? { ...stopwatch, startedAt: now } : stopwatch;
}

export function pauseStopwatch(stopwatch: Stopwatch, now: number): Stopwatch {
  return { elapsedMs: stopwatchTime(stopwatch, now), startedAt: null };
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const nonNegativeInt = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
const nullableTime = (value: unknown): value is number | null => value === null || nonNegativeInt(value);
function isTimer(value: unknown): value is LocalTimer {
  return isRecord(value) && typeof value.id === 'string' && value.id.length > 0 &&
    typeof value.name === 'string' && value.name.trim().length > 0 && value.name.length <= 60 &&
    nullableTime(value.deadline) && nonNegativeInt(value.remainingMs) && value.remainingMs <= MAX_SECONDS * 1000;
}

export function readClock(storage: ClockStorage): LocalClock {
  const raw = storage.getItem(TIMER_KEY);
  if (raw === null) return emptyClock();
  let value: unknown;
  try { value = JSON.parse(raw); } catch { throw new Error('Saved timers could not be read.'); }
  if (!isRecord(value) || !Array.isArray(value.timers) || value.timers.length > MAX_TIMERS ||
      !value.timers.every(isTimer) || new Set(value.timers.map(timer => timer.id)).size !== value.timers.length ||
      !isRecord(value.stopwatch) || !nonNegativeInt(value.stopwatch.elapsedMs) || !nullableTime(value.stopwatch.startedAt)) {
    throw new Error('Saved timers could not be read.');
  }
  return { timers: value.timers, stopwatch: { elapsedMs: value.stopwatch.elapsedMs, startedAt: value.stopwatch.startedAt } };
}

export function writeClock(storage: ClockStorage, clock: LocalClock) {
  storage.setItem(TIMER_KEY, JSON.stringify(clock));
}

export function formatTime(ms: number) {
  const total = Math.floor(Math.max(0, ms) / 1000);
  const hours = Math.floor(total / 3600);
  const minutes = String(Math.floor(total / 60) % 60).padStart(2, '0');
  const seconds = String(total % 60).padStart(2, '0');
  return `${hours ? `${hours}:` : ''}${minutes}:${seconds}`;
}
