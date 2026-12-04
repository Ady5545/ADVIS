import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Timer } from 'lucide-react';
import {
  createTimer, emptyClock, formatTime, MAX_TIMERS, pauseStopwatch, pauseTimer, readClock,
  remainingTime, resetStopwatch, resumeTimer, startStopwatch, stopwatchTime, TIMER_KEY,
  writeClock, type LocalClock,
} from './timerModel';

const control = 'min-h-10 rounded-lg border border-cyan-400/40 bg-cyan-950/30 px-3 py-2 text-sm text-cyan-100 hover:bg-cyan-900/60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-300 disabled:opacity-50';
const input = 'min-h-10 w-full rounded-lg border border-cyan-700 bg-slate-950 px-3 py-2 text-sm text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-300';

export function LocalTimers({ now }: { now: number }) {
  const [clock, setClock] = useState(emptyClock);
  const [storageUnavailable, setStorageUnavailable] = useState(false);
  const memoryOnly = useRef(false);
  const [name, setName] = useState('');
  const [minutes, setMinutes] = useState('5');
  const [seconds, setSeconds] = useState('0');
  const [error, setError] = useState('');

  useEffect(() => {
    function sync() {
      if (memoryOnly.current) return;
      try { setClock(readClock(window.localStorage)); }
      catch {
        memoryOnly.current = true;
        setStorageUnavailable(true);
      }
    }
    function onStorage(event: StorageEvent) {
      if (event.key === TIMER_KEY || event.key === null) sync();
    }
    sync();
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  function update(change: (current: LocalClock) => LocalClock) {
    let current = clock;
    if (!memoryOnly.current) {
      try { current = readClock(window.localStorage); }
      catch {
        memoryOnly.current = true;
        setStorageUnavailable(true);
      }
    }
    const next = change(current);
    if (!memoryOnly.current) {
      try { writeClock(window.localStorage, next); }
      catch {
        memoryOnly.current = true;
        setStorageUnavailable(true);
      }
    }
    setClock(next);
  }

  function add(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    try {
      const random = crypto.getRandomValues(new Uint32Array(2));
      const id = `${Date.now()}-${random[0]}-${random[1]}`;
      const timer = createTimer(name, Number(minutes) * 60 + Number(seconds), Date.now(), id);
      update(current => {
        if (current.timers.length >= MAX_TIMERS) throw new Error('Remove a timer before starting another.');
        return { ...current, timers: [...current.timers, timer] };
      });
      setName('');
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not start the timer.');
    }
  }

  const expired = clock.timers.filter(item => remainingTime(item, now) === 0).length;
  const running = clock.stopwatch.startedAt !== null;

  return <section aria-labelledby="mission-local-timers" className="min-w-0 rounded-xl border border-slate-700 p-4">
    <h3 id="mission-local-timers" className="mb-2 flex items-center gap-2 text-base font-semibold">
      <Timer size={17} className="text-cyan-300" aria-hidden="true" /> Timers &amp; stopwatch
    </h3>
    <p className="mb-3 text-sm text-slate-300">Works without the AI and catches up when you return. No alerts when ADVIS is closed.</p>
    {storageUnavailable && <p role="status" className="mb-3 text-sm text-amber-200">Timer storage is unavailable. Changes last only until you reload.</p>}
    <form onSubmit={add} className="grid gap-2">
      <label htmlFor="local-timer-name" className="text-sm">Timer name</label>
      <input data-advis-guide-target="timer-name" id="local-timer-name" className={input} value={name} onChange={e => setName(e.target.value)}
        maxLength={60} placeholder="Tea" required />
      <div className="grid grid-cols-2 gap-2">
        <label className="grid min-w-0 gap-1 text-sm">Minutes
          <input data-advis-guide-target="timer-duration" className={input} type="number" inputMode="numeric" min={0} max={1440} step={1}
            value={minutes} onChange={e => setMinutes(e.target.value)} />
        </label>
        <label className="grid min-w-0 gap-1 text-sm">Seconds
          <input className={input} type="number" inputMode="numeric" min={0} max={59} step={1}
            value={seconds} onChange={e => setSeconds(e.target.value)} />
        </label>
      </div>
      <button data-advis-guide-target="timer-start" className={control} type="submit">Start timer</button>
    </form>
    {error && <p role="alert" className="mt-2 text-sm text-amber-200">{error}</p>}
    <p role="status" className={expired > 0 ? 'mt-3 text-sm text-amber-200' : 'sr-only'}>
      {expired === 1 ? '1 timer finished.' : expired > 0 ? `${expired} timers finished.` : ''}
    </p>
    {clock.timers.length === 0 ? <p className="mt-3 text-sm text-slate-400">No timers set.</p> :
      <ul aria-label="Named timers" className="mt-3 grid gap-2">
        {clock.timers.map(timer => {
          const left = remainingTime(timer, now);
          const paused = timer.deadline === null;
          return <li key={timer.id} className="grid gap-2 border-t border-slate-700 pt-2">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
              <span className="min-w-0 break-words text-sm font-medium">{timer.name}</span>
              <span className="shrink-0 text-sm text-cyan-100">
                <span role="timer" aria-label={`Time left on ${timer.name}`} className="font-mono tabular-nums">{formatTime(Math.ceil(left / 1000) * 1000)}</span>
                {left === 0 ? ' · Finished' : paused ? ' · Paused' : ''}
              </span>
            </div>
            <div className="flex flex-wrap gap-2">
              {left > 0 && <button type="button" className={control} aria-label={`${paused ? 'Resume' : 'Pause'} timer ${timer.name}`}
                onClick={() => update(current => ({
                  ...current,
                  timers: current.timers.map(item => item.id === timer.id
                    ? (paused ? resumeTimer(item, Date.now()) : pauseTimer(item, Date.now()))
                    : item),
                }))}>{paused ? 'Resume' : 'Pause'}</button>}
              <button type="button" className={control} aria-label={`Remove timer ${timer.name}`} onClick={() => {
                update(current => ({ ...current, timers: current.timers.filter(item => item.id !== timer.id) }));
                setError('');
              }}>Remove</button>
            </div>
          </li>;
        })}
      </ul>}
    <div className="mt-4 border-t border-slate-700 pt-3">
      <h4 className="text-sm font-semibold">Stopwatch</h4>
      <p role="timer" aria-label="Stopwatch elapsed time" className="my-2 font-mono text-2xl tabular-nums text-cyan-100">{formatTime(stopwatchTime(clock.stopwatch, now))}</p>
      <div className="flex flex-wrap gap-2">
        <button className={control} type="button" onClick={() => update(current => ({
          ...current,
          stopwatch: running ? pauseStopwatch(current.stopwatch, Date.now()) : startStopwatch(current.stopwatch, Date.now()),
        }))}>{running ? 'Pause stopwatch' : 'Start stopwatch'}</button>
        <button className={control} type="button" disabled={!running && clock.stopwatch.elapsedMs === 0}
          onClick={() => update(current => ({ ...current, stopwatch: resetStopwatch() }))}>Reset stopwatch</button>
      </div>
    </div>
  </section>;
}
