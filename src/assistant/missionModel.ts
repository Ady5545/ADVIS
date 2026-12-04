export const REMINDER_KEY = 'advis.assistant.reminders.v1';
const MAX_HORIZON = 366 * 24 * 60 * 60 * 1000;

export type Reminder = { id: string; title: string; dueAt: number; handledAt: number | null };
export type Briefing = {
  site: 'admissionpitara.com';
  source: string;
  metric: 'unique_visitors' | 'sessions';
  windowStart: string;
  windowEnd: string;
  observedAt: string;
  count: number;
  comparisonCount: number | null;
};

type StorageReader = Pick<Storage, 'getItem' | 'setItem'>;
const object = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const count = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
const stamp = (value: unknown): value is string => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(value) &&
  /(?:Z|[+-]\d{2}:\d{2})$/.test(value) && Number.isFinite(Date.parse(value));

export function createReminder(title: string, dueAt: number, now: number, id: string): Reminder {
  const clean = title.trim();
  if (!clean || clean.length > 140) throw new Error('Enter a reminder between 1 and 140 characters.');
  if (!Number.isSafeInteger(dueAt) || dueAt <= now || dueAt - now > MAX_HORIZON) {
    throw new Error('Choose a future time within the next year.');
  }
  return { id, title: clean, dueAt, handledAt: null };
}

export function readReminders(storage: StorageReader): Reminder[] {
  const raw = storage.getItem(REMINDER_KEY);
  if (raw === null) return [];
  const rows: unknown = JSON.parse(raw);
  if (!Array.isArray(rows)) throw new Error('Invalid browser storage.');
  return rows.filter((row): row is Reminder => object(row) && typeof row.id === 'string' &&
    typeof row.title === 'string' && row.title.length > 0 && row.title.length <= 140 &&
    count(row.dueAt) && (row.handledAt === null || count(row.handledAt))).slice(0, 100);
}

export function writeReminders(storage: StorageReader, items: Reminder[]) {
  if (items.length > 100) throw new Error('Remove an old reminder before adding another.');
  storage.setItem(REMINDER_KEY, JSON.stringify(items));
}

export function dueReminders(items: Reminder[], now: number) {
  return items.filter(item => item.handledAt === null && item.dueAt <= now).sort((a, b) => a.dueAt - b.dueAt);
}

export function parseBriefing(raw: string, now = Date.now()): Briefing {
  if (raw.length > 32000) throw new Error('This aggregate report must be smaller than 32 kB.');
  let value: unknown;
  try { value = JSON.parse(raw); }
  catch { throw new Error('The report must be valid JSON.'); }
  if (!object(value)) throw new Error('The report must be a JSON object.');
  const { site, source, metric, windowStart, windowEnd, observedAt, comparisonCount } = value;
  if (site !== 'admissionpitara.com' || typeof source !== 'string' || !source.trim() || source.trim().length > 80 ||
      (metric !== 'unique_visitors' && metric !== 'sessions') || !count(value.count) ||
      (comparisonCount !== undefined && comparisonCount !== null && !count(comparisonCount)) ||
      !stamp(windowStart) || !stamp(windowEnd) || !stamp(observedAt)) {
    throw new Error('The report needs the Admission Pitara site, source, metric, count and dated window.');
  }
  if (Date.parse(windowStart) >= Date.parse(windowEnd) || Date.parse(windowEnd) > Date.parse(observedAt) ||
      Date.parse(observedAt) > now + 5 * 60 * 1000) {
    throw new Error('Check the reporting window and observation time.');
  }
  return { site, source: source.trim(), metric, windowStart, windowEnd, observedAt, count: value.count, comparisonCount: comparisonCount ?? null };
}

export function describeBriefing(brief: Briefing, now: number) {
  const metric = brief.metric === 'sessions' ? 'sessions' : 'unique visitors';
  let comparison = '';
  if (brief.comparisonCount !== null) {
    const change = brief.count - brief.comparisonCount;
    comparison = change === 0 ? ' Unchanged from the supplied comparison.' :
      ' ' + Math.abs(change).toLocaleString() + (change > 0 ? ' more' : ' fewer') + ' than the supplied comparison.';
  }
  const stale = now - Date.parse(brief.observedAt) > 2 * 60 * 60 * 1000;
  return { metric, comparison: comparison.trim(), stale,
    spoken: 'The imported Admission Pitara report recorded ' + brief.count.toLocaleString() + ' ' + metric + '.' +
      comparison + (stale ? ' This report is more than two hours old.' : '') };
}

/** Navigation only: a typed or transcribed shortcut never executes an external action. */
export function routeMissionIntent(text: string): 'command-center' | 'devices' | null {
  const words = text.trim().toLowerCase().replace(/[.!?]+$/, '').replace(/\s+/g, ' ');
  if (/^(?:\/devices|(?:show|open|list)(?: my| the)? devices)$/.test(words)) return 'devices';
  if (/^(?:\/briefing|\/reminders|\/command-center|(?:show|open)(?: my| the)? reminders|open command center|(?:show|open)(?: the)? admission pitara (?:briefing|traffic))$/.test(words)) {
    return 'command-center';
  }
  return null;
}
