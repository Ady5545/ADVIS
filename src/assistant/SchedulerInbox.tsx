import { ownerWorkspaceFetch } from './ownerWorkspace';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ListChecks } from 'lucide-react';
import { parseLocalTime } from './missionModel';

const actions = { brief: 'Generate morning briefing', wrap: 'Generate nightly wrap-up', 'review-inbox': 'Review activity timeline' } as const;
type Step = keyof typeof actions;
type Frequency = 'once' | 'daily' | 'weekdays' | 'monthly' | 'interval';
type Job = { snoozed?: true; repeat?: { frequency: Exclude<Frequency, 'once'>; zone: string; days?: number }; steps?: Step[]; id: string; title: string; dueAt: number; status: 'queued' | 'completed' | 'cancelled'; finishedAt: number | null };
type QuietHours = { start: string; end: string; zone?: string };
type Snapshot = { paused: boolean; jobs: Job[]; quietHours: QuietHours | null };
const route = '/api/private/scheduler';
const control = 'min-h-10 rounded-lg border border-cyan-400/40 bg-cyan-950/30 px-3 py-2 text-sm text-cyan-100 hover:bg-cyan-900/60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-300 disabled:opacity-50';
const input = 'min-h-10 w-full min-w-0 rounded-lg border border-cyan-700 bg-slate-950 px-3 py-2 text-sm text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-300';
const displayDate = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

async function getSnapshot(path = '', body?: unknown): Promise<Snapshot | null> {
  const headers = { 'X-ADVIS-Local': 'scheduler-v1', ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) };
  const result = await ownerWorkspaceFetch(route + path, { headers, cache: 'no-store',
    ...(body === undefined ? {} : { method: 'POST', body: JSON.stringify(body) }) });
  if (result.status === 404 && !path) return null;
  const data = await result.json();
  if (!result.ok) throw new Error(data?.error || 'Could not reach the private scheduler.');
  return data;
}

export function SchedulerInbox({ open, ownerPaired, onBrief }: { open: boolean; ownerPaired: boolean; onBrief: (mode: 'today' | 'wrap') => void }) {
  const local = ownerPaired && window.location.hostname === '127.0.0.1' && window.location.protocol === 'http:';
  const [snapshot, setSnapshot] = useState<Snapshot | null | undefined>();
  const [busy, setBusy] = useState(false);
  const mutation = useRef(false);
  const generation = useRef(0);
  const [error, setError] = useState('');
  const [refreshFailed, setRefreshFailed] = useState(false);
  const [title, setTitle] = useState('');
  const [due, setDue] = useState('');
  const [frequency, setFrequency] = useState<Frequency>('once');
  const [days, setDays] = useState('2');
  const [steps, setSteps] = useState<Step[]>([]);
  const [stepProgress, setStepProgress] = useState<Record<string, number>>({});
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const [quietStart, setQuietStart] = useState('22:00');
  const [quietEnd, setQuietEnd] = useState('07:00');
  const savedStart = snapshot?.quietHours?.start;
  const savedEnd = snapshot?.quietHours?.end;

  useEffect(() => {
    if (savedStart && savedEnd) { setQuietStart(savedStart); setQuietEnd(savedEnd); }
  }, [savedStart, savedEnd]);

  useEffect(() => {
    if (!open || !local) return;
    let alive = true;
    let running = false;
    const check = async () => {
      if (running || mutation.current) return;
      running = true;
      const current = generation.current;
      try {
        const data = await getSnapshot();
        if (alive && generation.current === current) { setSnapshot(data); setRefreshFailed(false); }
      } catch {
        if (alive && generation.current === current) setRefreshFailed(true);
      } finally { running = false; }
    };
    void check();
    const timer = window.setInterval(check, 2500);
    return () => { alive = false; window.clearInterval(timer); };
  }, [open, local]);

  async function update(path: string, body: unknown) {
    if (mutation.current) return false;
    mutation.current = true;
    generation.current++;
    setBusy(true);
    setError('');
    try {
      setSnapshot(await getSnapshot(path, body));
      setRefreshFailed(false);
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save the inbox change.');
      return false;
    } finally {
      mutation.current = false;
      setBusy(false);
    }
  }

  function advanceStep(job: Job, index: number, step: Step) {
    if (step === 'review-inbox') document.getElementById('scheduler-activity')?.focus();
    else onBrief(step === 'brief' ? 'today' : 'wrap');
    setStepProgress(previous => ({ ...previous, [job.id]: index + 1 }));
  }

  async function add(e: FormEvent) {
    e.preventDefault();
    try {
      const dueAt = parseLocalTime(due);
      const repeat = frequency === 'once' ? undefined : { frequency, zone, ...(frequency === 'interval' && { days: Number(days) }) };
      if (await update('/jobs', { title, dueAt, repeat, ...(steps.length && { steps }) })) {
        setTitle(''); setDue(''); setFrequency('once'); setSteps([]);
      }
    } catch (err) { setError(err instanceof Error ? err.message : 'Choose a future time.'); }
  }

  const jobs = snapshot ? [...snapshot.jobs].sort((a, b) => {
    if (a.status === 'queued' && b.status === 'queued') return a.dueAt - b.dueAt;
    if (a.status === 'queued') return -1;
    if (b.status === 'queued') return 1;
    return (b.finishedAt ?? b.dueAt) - (a.finishedAt ?? a.dueAt);
  }) : [];
  return <section aria-labelledby="scheduler-title" className="min-w-0 rounded-xl border border-slate-700 p-4">
    <h3 id="scheduler-title" className="mb-2 flex items-center gap-2 text-base font-semibold">
      <ListChecks size={17} aria-hidden="true" className="text-cyan-300" /> Scheduled Inbox
    </h3>
    {!local || snapshot === null ? <p className="text-sm text-slate-300">
      Owner pairing is required. Start the local installation with <code>npm run start:private</code> at <code>127.0.0.1</code>. Existing browser reminders stay separate.
    </p> : snapshot === undefined && !error && !refreshFailed ? <p role="status" className="text-sm text-slate-300">Checking the local worker…</p> : null}
    {refreshFailed && <p role="status" className="mb-2 text-sm text-amber-200">Could not refresh the private inbox. Showing the last available state.</p>}
    {error && <p role="alert" className="mb-2 break-words text-sm text-amber-200">{error}</p>}
    {snapshot && <>
      <p className="mb-3 text-sm text-slate-300">The local worker records due items while the process is running, even with this tab closed. It never executes item text or sends notifications. After downtime or pause, a recurring item is recorded once, then jumps to its next scheduled time.</p>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <button type="button" className={control} disabled={busy} onClick={() => void update('/pause', { paused: !snapshot.paused })}>
          {snapshot.paused ? 'Resume all jobs' : 'Pause all jobs'}
        </button>
        <span role="status" className="text-sm text-cyan-100">{snapshot.paused ? 'Worker paused' : 'Worker active'}</span>
      </div>
      <form onSubmit={add} className="mb-3 grid gap-2">
        <label htmlFor="scheduler-job-title" className="text-sm">Scheduled item</label>
        <input className={input} id="scheduler-job-title" maxLength={140} value={title} onChange={e => setTitle(e.target.value)} required placeholder="Check the briefing" />
        <label htmlFor="scheduler-job-time" className="text-sm">Run at (device time)</label>
        <input className={input} id="scheduler-job-time" type="datetime-local" value={due} onChange={e => setDue(e.target.value)} required />
        <label className="grid gap-1 text-sm">Inbox repeat
          <select className={input} value={frequency} onChange={e => setFrequency(e.target.value as Frequency)}>
            <option value="once">Once</option><option value="daily">Daily</option><option value="weekdays">Weekdays</option>
            <option value="monthly">Monthly</option><option value="interval">Every N days</option>
          </select>
        </label>
        {frequency !== 'once' && <p className="text-xs text-slate-300">Repeats in {zone}, even if you change device time zones.</p>}
        {frequency === 'interval' && <label className="grid gap-1 text-sm">Days between runs
          <input type="number" min={2} max={365} required className={input} value={days} onChange={e => setDays(e.target.value)} />
        </label>}
        <details className="text-sm">
          <summary className="cursor-pointer text-cyan-100">Routine builder{steps.length ? ' · ' + steps.length + ' steps' : ''}</summary>
          <p className="my-2 text-slate-300">Choose steps in order. ADVIS queues them at the scheduled time; you run each from its receipt. Nothing opens automatically.</p>
          <div className="grid gap-1">{(Object.keys(actions) as Step[]).map(step => <label className="flex min-h-8 items-center gap-2" key={step}>
            <input type="checkbox" checked={steps.includes(step)} onChange={e => setSteps(rows => e.target.checked ? [...rows, step] : rows.filter(value => value !== step))} />
            {actions[step]}{steps.includes(step) && ' · Step ' + (steps.indexOf(step) + 1)}
          </label>)}</div>
        </details>
        <button className={control} disabled={busy} type="submit">{steps.length ? 'Schedule routine' : 'Schedule inbox item'}</button>
      </form>
      <details className="mb-3 text-sm">
        <summary className="cursor-pointer text-cyan-100">
          Quiet hours{savedStart && savedEnd ? ': ' + savedStart + '–' + savedEnd : ': Off'}
        </summary>
        <p className="my-2 text-slate-300">Queued items stay pending during these hours, then appear once the quiet window ends. Saved hours are tied to the time zone shown here. Older hours without a saved time zone use the worker’s clock.</p>
        <form className="grid gap-2" onSubmit={e => { e.preventDefault(); void update('/quiet-hours', { quietHours: { start: quietStart, end: quietEnd, zone } }); }}>
          <p>Saved zone: {snapshot.quietHours?.zone || (snapshot.quietHours ? 'Worker local clock' : 'Off')}. Saving uses {zone}.</p>
          <label className="grid gap-1">Quiet hours start<input className={input} type="time" value={quietStart} onChange={e => setQuietStart(e.target.value)} required /></label>
          <label className="grid gap-1">Quiet hours end<input className={input} type="time" value={quietEnd} onChange={e => setQuietEnd(e.target.value)} required /></label>
          <div className="flex flex-wrap gap-2">
            <button className={control} disabled={busy} type="submit">Save quiet hours</button>
            {snapshot.quietHours && <button className={control} disabled={busy} type="button" onClick={() => void update('/quiet-hours', { quietHours: null })}>Turn off quiet hours</button>}
          </div>
        </form>
      </details>
      <h4 id="scheduler-activity" tabIndex={-1} className="mb-2 text-sm font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-300">Activity timeline</h4>
      {!jobs.length ? <p className="text-sm text-slate-300">No inbox items yet.</p> : <ul aria-label="Scheduled items" className="grid gap-2">
        {jobs.map(job => <li key={job.id} className="grid gap-1 border-t border-slate-700 pt-2">
          <span className="min-w-0 break-words text-sm font-semibold">{job.title}</span>
          <span className="text-xs text-slate-300">{displayDate.format(job.dueAt)} · {job.status === 'queued' ? 'Queued' : job.status === 'completed' ? 'Recorded in inbox' : 'Cancelled'}</span>
          {job.repeat && <span className="text-xs text-slate-300">{job.repeat.frequency === 'interval' ? 'Every ' + job.repeat.days + ' days' : job.repeat.frequency} · {job.repeat.zone}</span>}
          {job.finishedAt !== null && <span className="text-xs text-slate-300">{job.status === 'cancelled' ? 'Cancelled' : 'Recorded'} {displayDate.format(job.finishedAt)}</span>}
          {job.steps && <ol className="grid gap-1 text-sm" aria-label={'Steps for ' + job.title}>
            {job.steps.map((step, index) => {
              const progress = stepProgress[job.id] ?? 0;
              return <li key={step}>{index + 1}. {job.status === 'completed' && index === progress
                ? <button className={control} type="button" onClick={() => advanceStep(job, index, step)}>{actions[step]}</button>
                : <span>{actions[step]}{index < progress ? ' · Opened' : ''}</span>}</li>;
            })}
          </ol>}
          {job.status === 'completed' && !job.snoozed && <button className={control + ' justify-self-start'} disabled={busy}
            aria-label={'Snooze ' + job.title + ' for 10 minutes'} type="button"
            onClick={() => void update('/jobs/' + encodeURIComponent(job.id) + '/snooze', {})}>Snooze 10 min</button>}
          {job.snoozed && <span className="text-xs text-slate-300">Snoozed once; see upcoming items.</span>}
          {job.status === 'queued' && <button className={control + ' justify-self-start'} disabled={busy} aria-label={'Cancel ' + job.title} type="button" onClick={() => void update('/jobs/' + encodeURIComponent(job.id) + '/cancel', {})}>Cancel</button>}
        </li>)}
      </ul>}
    </>}
  </section>;
}
