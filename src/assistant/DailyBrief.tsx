import { useState } from 'react';
import { NotebookPen } from 'lucide-react';
import { buildDailyBrief } from './dailyBriefModel';
import { readReminders } from './missionModel';
import { readDecisions } from './decisionJournalModel';

const control = 'min-h-10 rounded-lg border border-cyan-400/40 bg-cyan-950/30 px-3 py-2 text-sm text-cyan-100 hover:bg-cyan-900/60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-300';
const moment = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

function tryRead<T>(read: () => T): T | null {
  try { return read(); } catch { return null; }
}

function Group({ label, items }: { label: string; items: string[] }) {
  return <div className="border-t border-slate-700 pt-2">
    <h4 className="text-sm font-semibold text-slate-100">{label} ({items.length})</h4>
    {items.length > 0 ? <ul className="mt-1 grid list-disc gap-1 pl-5 text-sm text-slate-300">
      {items.slice(0, 8).map((item, i) => <li key={i} className="break-words">{item}</li>)}
    </ul> : <p className="mt-1 text-sm text-slate-300">None recorded.</p>}
    {items.length > 8 && <p className="mt-1 text-xs text-slate-300">Showing 8 of {items.length}. Open the source list for the rest.</p>}
  </div>;
}

export function DailyBrief() {
  const [brief, setBrief] = useState<{
    mode: 'today' | 'wrap'; asOf: number; data: ReturnType<typeof buildDailyBrief>;
  } | null>(null);
  function generate(mode: 'today' | 'wrap') {
    const asOf = Date.now();
    const reminders = tryRead(() => readReminders(window.localStorage));
    const decisions = tryRead(() => readDecisions(window.localStorage));
    setBrief({ mode, asOf, data: buildDailyBrief(asOf, reminders, decisions) });
  }

  const data = brief?.data;
  return <section aria-labelledby="daily-brief-title" className="min-w-0 rounded-xl border border-slate-700 p-4">
    <h3 id="daily-brief-title" className="mb-2 flex items-center gap-2 text-base font-semibold">
      <NotebookPen size={17} aria-hidden="true" className="text-cyan-300" /> Daily Briefing
    </h3>
    <p className="mb-3 text-sm text-slate-300">Uses this browser’s reminders and Decision Journal. No calendar or task service is connected here.</p>
    <div className="flex flex-wrap gap-2">
      <button type="button" className={control} aria-pressed={brief?.mode === 'today'} onClick={() => generate('today')}>Brief me</button>
      <button type="button" className={control} aria-pressed={brief?.mode === 'wrap'} onClick={() => generate('wrap')}>Wrap up today</button>
    </div>
    {brief && data && <div className="mt-3 grid gap-3">
      <p role="status" className="text-xs text-slate-300">Snapshot from {moment.format(brief.asOf)}.</p>
      {data.unavailable.length > 0 && <p className="text-sm text-amber-200">Could not read: {data.unavailable.join(', ')}.</p>}
      {!data.unavailable.includes('Reminders') && (brief.mode === 'today' ? <>
        <Group label="Due now or overdue" items={data.overdue.map(row => row.title)} />
        <Group label="Later today" items={data.today.map(row => row.title)} />
      </> : <>
        <Group label="One-off reminders marked done today" items={data.completed.map(row => row.title)} />
        <Group label="Carry forward" items={[...data.overdue, ...data.today].map(row => row.title)} />
        <Group label="Already planned for tomorrow" items={data.tomorrow.map(row => row.title)} />
      </>)}
      {!data.unavailable.includes('Decision journal') && <Group label="Decisions to revisit" items={data.revisits.map(row => row.decision + ' · ' + row.revisitOn)} />}
    </div>}
  </section>;
}
