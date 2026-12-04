import { useEffect, useState } from 'react';
import { NotebookPen } from 'lucide-react';
import { buildDailyBrief } from './dailyBriefModel';
import { readReminders } from './missionModel';
import { readDecisions } from './decisionJournalModel';
import { calendarDay, readCalendar } from './calendarSnapshot';

type Mode = 'today' | 'wrap';
type Brief = { mode: Mode; asOf: number; groups: { label: string; items: string[] }[]; unavailable: string[] };
const savedKey = 'advis.assistant.saved-brief.v1';
function readSaved(): Brief | null {
  const raw = localStorage.getItem(savedKey);
  if (!raw) return null;
  if (raw.length > 32_000) throw new Error('Saved briefing is too large.');
  const data = JSON.parse(raw) as Brief;
  if (!data || !['today', 'wrap'].includes(data.mode) || !Number.isSafeInteger(data.asOf) || Math.abs(data.asOf) > 8.64e15 ||
      !Array.isArray(data.groups) || data.groups.length > 5 || !Array.isArray(data.unavailable) ||
      data.groups.some(g => !g || typeof g.label !== 'string' || !Array.isArray(g.items) || g.items.length > 8 ||
        g.items.some(item => typeof item !== 'string')) || data.unavailable.some(source => typeof source !== 'string')) {
    throw new Error('Invalid saved briefing.');
  }
  return data;
}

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

export function DailyBrief({ request, onSpeak, ownerPaired, speaking }: {
  ownerPaired: boolean; speaking: boolean; request: { mode: Mode } | null; onSpeak?: (text: string) => void;
}) {
  const [brief, setBrief] = useState<Brief | null>(null);
  const [saved, setSaved] = useState(false);
  const [calendarItems, setCalendarItems] = useState<string[] | null>(null);
  const [message, setMessage] = useState('');
  function generate(mode: Mode) {
    const asOf = Date.now();
    const reminders = tryRead(() => readReminders(window.localStorage));
    const decisions = tryRead(() => readDecisions(window.localStorage));
    const calendar = ownerPaired ? tryRead(() => readCalendar(window.localStorage)) : null;
    const data = buildDailyBrief(asOf, reminders, decisions);
    const groups: Brief['groups'] = [];
    if (reminders) {
      if (mode === 'today') groups.push({ label: 'Due now or overdue', items: data.overdue.map(row => row.title) },
        { label: 'Later today', items: data.today.map(row => row.title) });
      else groups.push({ label: 'One-off reminders marked done today', items: data.completed.map(row => row.title) },
        { label: 'Carry forward', items: [...data.overdue, ...data.today].map(row => row.title) },
        { label: 'Already planned for tomorrow', items: data.tomorrow.map(row => row.title) });
    }
    if (decisions) groups.push({ label: 'Decisions to revisit', items: data.revisits.map(row => row.decision + ' · ' + row.revisitOn) });
    const day = calendar && calendarDay(calendar, asOf);
    setCalendarItems(day ? day.rows.map(row => (row.allDay ? 'All day' : new Date(row.start).toLocaleTimeString(undefined, { timeStyle: 'short' })) +
      ' · ' + row.title + (day.overlap.has(row) ? ' · Overlap' : '')) : null);
    setBrief({ mode, asOf, groups, unavailable: data.unavailable });
    setSaved(false);
    setMessage('');
  }

  useEffect(() => {
    if (request) generate(request.mode);
  }, [request]);

  return <section aria-labelledby="daily-brief-title" className="min-w-0 rounded-xl border border-slate-700 p-4">
    <h3 id="daily-brief-title" className="mb-2 flex items-center gap-2 text-base font-semibold">
      <NotebookPen size={17} aria-hidden="true" className="text-cyan-300" /> Daily Briefing
    </h3>
    <p className="mb-3 text-sm text-slate-300">Uses this browser’s reminders{ownerPaired ? ', Decision Journal, and imported calendar' : ' and Decision Journal'}. No live calendar or task service is connected.</p>
    <div className="flex flex-wrap gap-2">
      <button type="button" className={control} aria-pressed={!saved && brief?.mode === 'today'} onClick={() => generate('today')}>Brief me</button>
      <button type="button" className={control} aria-pressed={!saved && brief?.mode === 'wrap'} onClick={() => generate('wrap')}>Wrap up today</button>
      {ownerPaired && <button type="button" className={control} onClick={() => {
        try {
          const value = readSaved();
          if (!value) { setMessage('No briefing has been saved.'); return; }
          setBrief(value); setCalendarItems(null); setSaved(true); setMessage('');
        } catch { setMessage('Could not read the saved briefing.'); }
      }}>Open saved briefing</button>}
    </div>
    {message && <p role="status" className="mt-2 text-sm text-cyan-100">{message}</p>}
    {brief && <div className="mt-3 grid gap-3">
      <p role="status" className="text-xs text-slate-300">{saved ? 'Saved' : 'Current'} {brief.mode === 'today' ? 'morning briefing' : 'nightly wrap-up'} from {moment.format(brief.asOf)}.</p>
      {brief.unavailable.length > 0 && <p className="text-sm text-amber-200">Could not read: {brief.unavailable.join(', ')}.</p>}
      {calendarItems && <Group label="Appointments from the imported calendar" items={calendarItems} />}
      {brief.groups.map(group => <Group key={group.label} {...group} />)}
      <div className="flex flex-wrap gap-2">
        {onSpeak && <button type="button" className={control} onClick={() => {
          const groups = calendarItems ? [{ label: 'Appointments', items: calendarItems }, ...brief.groups] : brief.groups;
          onSpeak((brief.mode === 'today' ? 'Morning briefing. ' : 'Nightly wrap-up. ') + groups.map(group =>
            group.label + ': ' + (group.items.length ? group.items.slice(0, 8).join('. ') : 'None recorded') + '.').join(' '));
        }}>{speaking ? 'Stop reading aloud' : 'Read this brief aloud'}</button>}
        {ownerPaired && (saved ? <button type="button" className={control} onClick={() => {
          try { localStorage.removeItem(savedKey); setBrief(null); setCalendarItems(null); setSaved(false); setMessage('Saved briefing removed.'); }
          catch { setMessage('Could not remove the saved briefing.'); }
        }}>Remove saved briefing</button> : <button type="button" className={control} onClick={() => {
          try {
            localStorage.setItem(savedKey, JSON.stringify({ ...brief, groups: brief.groups.map(g => ({ ...g, items: g.items.slice(0, 8).map(item => item.slice(0, 400)) })) }));
            setMessage('Saved one offline briefing in this browser, without calendar details.');
          } catch { setMessage('Could not save the briefing.'); }
        }}>Save briefing offline</button>)}
      </div>
    </div>}
  </section>;
}
