import { useRef, useState } from 'react';
import { calendarDay, parseCalendar, readCalendar, saveCalendar, type CalendarSnapshot } from './calendarSnapshot';

const button = 'min-h-10 rounded-lg border border-cyan-400/40 px-3 py-2 text-sm text-cyan-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-300';
const clock = new Intl.DateTimeFormat(undefined, { timeStyle: 'short' });

export function CalendarPreview({ now, onChange }: { now: number; onChange: (value: CalendarSnapshot | null) => void }) {
  const [initial] = useState(() => {
    try { return { snapshot: readCalendar(localStorage), error: '' }; }
    catch { return { snapshot: null, error: 'Could not read the saved calendar snapshot.' }; }
  });
  const [snapshot, setSnapshot] = useState(initial.snapshot);
  const [error, setError] = useState(initial.error);
  const generation = useRef(0);
  const update = (value: CalendarSnapshot | null) => {
    saveCalendar(localStorage, value);
    setSnapshot(value);
    onChange(value);
    setError('');
  };
  const today = snapshot && calendarDay(snapshot, now);
  return <section aria-labelledby="calendar-preview-title" className="grid min-w-0 gap-2 rounded-xl border border-slate-700 p-4">
    <h3 id="calendar-preview-title" className="font-semibold">Calendar &amp; Connections</h3>
    <p className="text-sm text-slate-300">Import an .ics snapshot for today’s agenda and conflict checks. ADVIS reads event titles and times in this browser only. No account, upload, write access, or live sync.</p>
    <label className="grid gap-1 text-sm">Import calendar (.ics)
      <input type="file" accept=".ics,text/calendar" className="w-full min-w-0 text-sm" onChange={async e => {
        const file = e.target.files?.[0]; e.target.value = '';
        if (!file) return;
        const current = ++generation.current;
        try {
          if (file.size > 256_000) throw new Error('Choose an .ics export smaller than 256 kB.');
          const value = parseCalendar(await file.text(), Date.now());
          if (current === generation.current) update(value);
        } catch (err) {
          if (current === generation.current) setError(err instanceof Error ? err.message : 'Calendar could not be imported.');
        }
      }} />
    </label>
    {error && <p role="alert" className="text-sm text-amber-200">{error}</p>}
    {snapshot && today ? <>
      <p className="text-sm text-slate-300">Last imported: {new Date(snapshot.importedAt).toLocaleString()}. Import again to refresh.</p>
      {snapshot.omitted > 0 && <p className="text-sm text-amber-200">{snapshot.omitted} entries omitted: recurring, cancelled, or unsupported event times.</p>}
      <h4 className="text-sm font-semibold">Today’s appointments</h4>
      {today.rows.length ? <ul className="grid gap-1 text-sm">{today.rows.map((row, i) => <li key={i} className="break-words">
        {row.allDay ? 'All day' : clock.format(row.start) + '–' + clock.format(row.end)} · {row.title}
        {today.overlap.has(row) && <span className="text-amber-200"> · Overlap</span>}
      </li>)}</ul> : <p className="text-sm text-slate-300">No appointments for today in this snapshot.</p>}
      <button type="button" className={button + ' justify-self-start'} onClick={() => {
        generation.current++;
        try { update(null); } catch { setError('Could not remove the calendar from this browser.'); }
      }}>Remove calendar snapshot</button>
    </> : <p className="text-sm text-slate-300">Calendar not connected. No other live providers configured here.</p>}
  </section>;
}
