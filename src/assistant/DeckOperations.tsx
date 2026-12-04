import { useEffect, useState, type CSSProperties } from 'react';
import { Activity, CalendarClock } from 'lucide-react';
import { readCalendar, type Appointment } from './calendarSnapshot';
import { readReminders, type Reminder } from './missionModel';
import { describeActivity, describeNextUp, parseOperationsInbox, type ActivityRead } from './deckOperationsModel';
import { ownerWorkspaceFetch } from './ownerWorkspace';

type ScheduleRead = {
  reminders: Reminder[] | null;
  appointments: Appointment[] | null;
  calendarFailed: boolean;
  now: number;
};

function useDeckSchedule(ownerPaired: boolean, active: boolean, refreshKey: number) {
  const [schedule, setSchedule] = useState<ScheduleRead>();
  useEffect(() => {
    if (!active) return;
    const read = () => {
      let reminders: Reminder[] | null = null;
      let appointments: Appointment[] | null = null;
      let calendarFailed = false;
      try { reminders = readReminders(window.localStorage); } catch { /* Distinct unavailable state. */ }
      if (ownerPaired) {
        try { appointments = readCalendar(window.localStorage)?.events ?? null; }
        catch { calendarFailed = true; }
      }
      setSchedule({ reminders, appointments, calendarFailed, now: Date.now() });
    };
    const wake = () => { if (!document.hidden) read(); };
    const tick = () => {
      if (!document.hidden) setSchedule(previous => previous ? { ...previous, now: Date.now() } : previous);
    };
    read();
    const timer = window.setInterval(tick, 15_000);
    window.addEventListener('storage', wake);
    window.addEventListener('focus', wake);
    document.addEventListener('visibilitychange', wake);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('storage', wake);
      window.removeEventListener('focus', wake);
      document.removeEventListener('visibilitychange', wake);
    };
  }, [ownerPaired, active, refreshKey]);
  return schedule;
}

function useDeckInbox(ownerPaired: boolean, active: boolean, refreshKey: number): ActivityRead {
  const [read, setRead] = useState<ActivityRead>({ status: 'loading' });
  const local = ownerPaired && window.location.hostname === '127.0.0.1' && window.location.protocol === 'http:';

  useEffect(() => {
    if (!local || !active) return;
    let alive = true;
    let pending: AbortController | undefined;
    async function refresh() {
      if (document.hidden || pending) return;
      const controller = new AbortController();
      pending = controller;
      const timeout = window.setTimeout(() => controller.abort(), 5000);
      try {
        const res = await ownerWorkspaceFetch('/api/private/scheduler', {
          headers: { 'X-ADVIS-Local': 'scheduler-v1' }, signal: controller.signal,
        });
        if (!alive || controller.signal.aborted) return;
        if (res.status === 404) {
          setRead({ status: 'unavailable' });
          return;
        }
        if (!res.ok) throw new Error('Inbox is unavailable.');
        const value = parseOperationsInbox(await res.json());
        if (!value) throw new Error('Invalid scheduler snapshot.');
        if (alive && !controller.signal.aborted) setRead({ status: 'ready', value });
      } catch {
        if (alive && pending === controller) setRead({ status: 'error' });
      } finally {
        window.clearTimeout(timeout);
        if (pending === controller) pending = undefined;
      }
    }
    function onVisibility() {
      if (!document.hidden) void refresh();
      else {
        const current = pending;
        pending = undefined;
        current?.abort();
      }
    }
    void refresh();
    const timer = window.setInterval(() => void refresh(), 30_000);
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      alive = false;
      pending?.abort();
      window.clearInterval(timer);
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [active, local, refreshKey]);
  return local ? read : { status: 'unavailable' };
}

export function DeckOperations({ ownerPaired, active, refreshKey, onOpenMission }: {
  ownerPaired: boolean; active: boolean; refreshKey: number; onOpenMission: (section: string) => void;
}) {
  const schedule = useDeckSchedule(ownerPaired, active, refreshKey);
  const inbox = useDeckInbox(ownerPaired, active, refreshKey);
  const next = schedule
    ? describeNextUp({ ...schedule, ownerPaired })
    : { label: 'Checking your schedule…', section: 'daily', tone: 'calm' } as const;
  const calendarUnavailable = schedule?.calendarFailed && ownerPaired && next.section === 'calendar' && next.tone === 'calm';
  const nextLabel = calendarUnavailable ? 'Calendar snapshot unavailable' : next.label;
  const beacon = describeActivity(inbox, ownerPaired, schedule?.now ?? Date.now());
  return <>
    <button type="button" className="advis-orbit-widget" data-widget="next-up" data-widget-state={next.tone}
      title={'detail' in next ? next.detail : undefined}
      style={'progress' in next ? { '--widget-progress': `${(next.progress ?? 0) * 100}%` } as CSSProperties : undefined}
      onClick={() => onOpenMission(next.section)}>
      <CalendarClock aria-hidden="true" size={19} />
      <span><strong>Next Up</strong><small>{nextLabel}</small></span>
    </button>
    <button type="button" className="advis-orbit-widget" data-widget="activity" data-widget-state={beacon.tone}
      title={beacon.detail} onClick={() => onOpenMission('inbox')}>
      <Activity aria-hidden="true" size={19} />
      <span><strong>Activity Beacon</strong><small>{beacon.label}</small></span>
    </button>
  </>;
}
