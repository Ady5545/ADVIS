import type { Reminder } from './missionModel';
import type { DecisionEntry } from './decisionJournalModel';

type BriefReminder = Pick<Reminder, 'title' | 'dueAt' | 'handledAt'>;
type BriefDecision = Pick<DecisionEntry, 'decision' | 'revisitOn'>;

export function buildDailyBrief(now: number, reminders: BriefReminder[] | null, decisions: BriefDecision[] | null) {
  const date = new Date(now);
  const year = date.getFullYear(), month = date.getMonth(), day = date.getDate();
  const start = new Date(year, month, day).getTime();
  const tomorrow = new Date(year, month, day + 1).getTime();
  const afterTomorrow = new Date(year, month, day + 2).getTime();
  const calendarDate = [year, month + 1, day].map(part => String(part).padStart(2, '0')).join('-');
  const pending = (reminders ?? []).filter(item => item.handledAt === null).sort((a, b) => a.dueAt - b.dueAt);
  return {
    unavailable: [...(reminders === null ? ['Reminders'] : []), ...(decisions === null ? ['Decision journal'] : [])],
    overdue: pending.filter(item => item.dueAt <= now),
    today: pending.filter(item => item.dueAt > now && item.dueAt < tomorrow),
    tomorrow: pending.filter(item => item.dueAt >= tomorrow && item.dueAt < afterTomorrow),
    completed: (reminders ?? []).filter(item => item.handledAt !== null && item.handledAt >= start && item.handledAt <= now),
    revisits: (decisions ?? []).filter(item => item.revisitOn !== null && item.revisitOn <= calendarDate)
      .sort((a, b) => a.revisitOn!.localeCompare(b.revisitOn!)),
  };
}
