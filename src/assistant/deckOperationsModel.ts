import type { Appointment } from './calendarSnapshot';
import type { Reminder } from './missionModel';

const minute = 60_000;
const hour = 60 * minute;
const day = 24 * hour;

function inTime(ms: number) {
  const minutes = Math.ceil(ms / minute);
  if (minutes < 60) return `In ${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `In ${hours}h${minutes % 60 ? ` ${minutes % 60}m` : ''}`;
  return `In ${Math.floor(hours / 24)}d${hours % 24 ? ` ${hours % 24}h` : ''}`;
}

type Glance = { label: string; detail?: string; tone: 'calm' | 'live' | 'notice'; progress?: number };
export type NextUpGlance = Glance & { section: 'reminders' | 'calendar' | 'daily' };

export function describeNextUp({
  reminders, appointments, ownerPaired, now,
}: {
  reminders: Reminder[] | null; appointments: Appointment[] | null; ownerPaired: boolean; now: number;
}): NextUpGlance {
  // The calendar's floating all-day dates use a UTC date key, not the UTC day at this instant.
  const date = new Date(now);
  const allDayKey = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
  const waiting = (reminders ?? []).filter(row => row.handledAt === null);
  const due = waiting.filter(row => row.dueAt <= now).sort((a, b) => a.dueAt - b.dueAt);
  const meetings = ownerPaired ? appointments ?? [] : [];
  const ongoing = meetings.filter(row => !row.allDay && row.start <= now && row.end > now).sort((a, b) => a.start - b.start);
  if (due.length) return {
    label: `${due.length === 1 ? 'Due' : `${due.length} due`} · ${due[0].title}`,
    section: 'reminders', tone: 'notice', progress: 1,
  };
  if (ongoing.length) return {
    label: `Now · ${ongoing[0].title}`, section: 'calendar', tone: 'live', progress: 1,
  };
  const future = [
    ...waiting.filter(row => row.dueAt > now).map(row => ({ at: row.dueAt, title: row.title, section: 'reminders' as const })),
    ...meetings.filter(row => !row.allDay && row.start > now).map(row => ({ at: row.start, title: row.title, section: 'calendar' as const })),
  ].sort((a, b) => a.at - b.at)[0];
  if (future) return {
    label: `${inTime(future.at - now)} · ${future.title}`,
    detail: `${future.title} · ${new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(future.at)}`,
    section: future.section, tone: 'live', progress: Math.max(0, 1 - (future.at - now) / day),
  };
  const allDay = meetings.find(row => row.allDay && row.start <= allDayKey && row.end > allDayKey);
  if (allDay) return { label: `All day · ${allDay.title}`, section: 'calendar', tone: 'live' };
  if (!reminders) return { label: 'Reminders unavailable', section: 'reminders', tone: 'notice' };
  if (!ownerPaired) return { label: 'No upcoming reminders', section: 'reminders', tone: 'calm' };
  if (!appointments) return { label: 'No reminders · Calendar not loaded', section: 'calendar', tone: 'calm' };
  return { label: 'No upcoming items', section: 'daily', tone: 'calm' };
}

type Receipt = { title: string; status: 'queued' | 'completed' | 'cancelled'; dueAt: number; finishedAt: number | null };
export type OperationsInbox = { paused: boolean; jobs: Receipt[] };
type InboxRead =
  | { status: 'loading' | 'unavailable' | 'error' }
  | { status: 'ready'; value: OperationsInbox };

const isTime = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value <= 8.64e15;

export function parseOperationsInbox(value: unknown): OperationsInbox | null {
  if (!value || typeof value !== 'object') return null;
  const inbox = value as Partial<OperationsInbox>;
  if (typeof inbox.paused !== 'boolean' || !Array.isArray(inbox.jobs) || inbox.jobs.length > 200) return null;
  if (inbox.jobs.some(job => !job || typeof job.title !== 'string' || !job.title.trim() || job.title.length > 140 ||
    !isTime(job.dueAt) || !['queued', 'completed', 'cancelled'].includes(job.status) ||
    (job.status === 'queued' ? job.finishedAt !== null : !isTime(job.finishedAt)))) return null;
  return { paused: inbox.paused, jobs: inbox.jobs };
}

export type ActivityRead = InboxRead;
export function describeActivity(read: ActivityRead, ownerPaired: boolean, now: number): Glance {
  if (!ownerPaired) return { label: 'Pair to view inbox', tone: 'calm' };
  if (read.status === 'loading') return { label: 'Checking local inbox…', tone: 'calm' };
  if (read.status === 'unavailable') return { label: 'Local scheduler off', tone: 'calm' };
  if (read.status !== 'ready') return { label: 'Could not refresh inbox', tone: 'notice' };
  const { paused, jobs } = read.value;
  const recorded = jobs.filter(row => row.status === 'completed').sort((a, b) => b.finishedAt! - a.finishedAt!);
  const queued = jobs.filter(row => row.status === 'queued');
  const due = queued.filter(row => row.dueAt <= now).length;
  const detail = recorded[0] ? `Latest receipt: ${recorded[0].title}` : undefined;
  const counts = [recorded.length ? `${recorded.length} recorded` : '',
    due ? `${due} due` : queued.length ? `${queued.length} queued` : ''].filter(Boolean).join(' · ');
  return { label: paused ? (counts ? `Paused · ${counts}` : 'Worker paused') : counts || 'No inbox activity',
    detail, tone: paused || due ? 'notice' : recorded.length || queued.length ? 'live' : 'calm' };
}
