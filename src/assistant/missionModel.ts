export const REMINDER_KEY = 'advis.assistant.reminders.v1';
const MAX_HORIZON = 366 * 24 * 60 * 60 * 1000;

export type Repeat = 'daily' | 'weekdays' | 'monthly' | { everyDays: number };
export type Reminder = {
  id: string; title: string; dueAt: number; handledAt: number | null;
  repeat?: Repeat; anchorAt?: number; request?: string;
};
export type Briefing = {
  site: 'admissionpitara.com';
  source: string;
  metric: 'unique_visitors' | 'sessions';
  windowStart: string;
  windowEnd: string;
  observedAt: string;
  count: number;
  comparisonCount: number | null;
  inquiries?: number;
  topPages?: Array<{ path: string; views: number }>;
};

type StorageReader = Pick<Storage, 'getItem' | 'setItem'>;
const object = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const count = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
const stamp = (value: unknown): value is string => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(value) &&
  /(?:Z|[+-]\d{2}:\d{2})$/.test(value) && Number.isFinite(Date.parse(value));

function validRepeat(value: unknown): value is Repeat {
  return value === 'daily' || value === 'weekdays' || value === 'monthly' ||
    (object(value) && count(value.everyDays) && value.everyDays >= 1 && value.everyDays <= 365);
}

export function createReminder(title: string, dueAt: number, now: number, id: string, repeat?: Repeat, request?: string): Reminder {
  const clean = title.trim();
  if (!clean || clean.length > 140) throw new Error('Enter a reminder between 1 and 140 characters.');
  if (!Number.isSafeInteger(dueAt) || dueAt <= now || dueAt - now > MAX_HORIZON) {
    throw new Error('Choose a future time within the next year.');
  }
  if (repeat !== undefined && !validRepeat(repeat)) throw new Error('Enter a repeat interval from 1 to 365 days.');
  if (repeat === 'weekdays' && [0, 6].includes(new Date(dueAt).getDay())) {
    throw new Error('Choose a weekday for the first occurrence.');
  }
  return { id, title: clean, dueAt, handledAt: null,
    ...(repeat === undefined ? {} : { repeat, anchorAt: dueAt }),
    ...(request ? { request: request.slice(0, 240) } : {}) };
}

const DAY = 86_400_000;
const calendarDay = (d: Date) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY;

function nextOccurrence(anchorAt: number, repeat: Repeat, after: number): number {
  const a = new Date(anchorAt);
  const now = new Date(after);
  if (repeat === 'monthly') {
    let month = Math.max(1, (now.getFullYear() - a.getFullYear()) * 12 + now.getMonth() - a.getMonth());
    const at = (n: number) => new Date(a.getFullYear(), a.getMonth() + n,
      Math.min(a.getDate(), new Date(a.getFullYear(), a.getMonth() + n + 1, 0).getDate()), a.getHours(), a.getMinutes()).getTime();
    return at(month) > after ? at(month) : at(month + 1);
  }
  const interval = typeof repeat === 'object' ? repeat.everyDays : 1;
  let offset = Math.max(interval, Math.floor((calendarDay(now) - calendarDay(a)) / interval) * interval);
  for (;;) {
    const next = new Date(a.getFullYear(), a.getMonth(), a.getDate() + offset, a.getHours(), a.getMinutes());
    if (!Number.isFinite(next.getTime())) throw new Error('Could not calculate the next reminder date.');
    if (next.getTime() > after && (repeat !== 'weekdays' || ![0, 6].includes(next.getDay()))) return next.getTime();
    offset += interval;
  }
}

export function completeReminder(item: Reminder, now: number): Reminder {
  if (item.handledAt !== null) return item;
  if (!item.repeat || item.anchorAt === undefined) return { ...item, handledAt: now };
  return { ...item, dueAt: nextOccurrence(item.anchorAt, item.repeat, Math.max(now, item.dueAt)) };
}

export function snoozeReminder(item: Reminder, now: number, minutes: number): Reminder {
  if (item.handledAt !== null || item.dueAt > now) throw new Error('Only a pending reminder that is due can be snoozed.');
  if (!Number.isSafeInteger(minutes) || minutes < 1 || minutes > 1440) throw new Error('Choose a snooze between 1 and 1440 minutes.');
  return { ...item, dueAt: now + minutes * 60_000 };
}

export function toLocalInput(time: number): string {
  const d = new Date(time);
  const parts = [d.getFullYear(), d.getMonth() + 1, d.getDate(), d.getHours(), d.getMinutes()].map(n => String(n).padStart(2, '0'));
  return parts.slice(0, 3).join('-') + 'T' + parts.slice(3).join(':');
}

export function parseLocalTime(input: string): number {
  const time = new Date(input).getTime();
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(input) || !Number.isFinite(time) || toLocalInput(time) !== input) {
    throw new Error('Choose a valid local date and time.');
  }
  const currentOffset = new Date(time).getTimezoneOffset();
  for (const other of [time - DAY, time + DAY]) {
    const delta = (new Date(other).getTimezoneOffset() - currentOffset) * 60_000;
    if (delta && toLocalInput(time + delta) === input) throw new Error('This local time occurs twice during the clock change. Choose a different time.');
  }
  return time;
}

export const isReminderRequest = (text: string) => /^\s*(?:remind me\b|\/remind(?=\s|$))/i.test(text);

export type ReminderProposal = { title: string; due: string; note?: string };
export function proposeReminder(text: string, now: number): ReminderProposal {
  const body = text.trim().replace(/^(?:remind me\b|\/remind(?=\s|$))\s*/i, '').slice(0, 240);
  const clean = (title: string) => title.trim().replace(/^to\s+/i, '').slice(0, 140);
  const missing = (title: string): ReminderProposal => ({ title: clean(title), due: '', note: 'Choose a date and time below, then confirm the reminder.' });
  const relativeAfter = /^(.+?)\s+in\s+(\d{1,5})\s+(minutes?|hours?|days?)\.?$/i.exec(body);
  const relativeBefore = /^in\s+(\d{1,5})\s+(minutes?|hours?|days?)\s+to\s+(.+)$/i.exec(body);
  const relative = relativeAfter || (relativeBefore && ['', relativeBefore[3], relativeBefore[1], relativeBefore[2]]);
  if (relative) {
    const n = Number(relative[2]);
    const unit = relative[3].toLowerCase()[0];
    const time = new Date(now);
    if (unit === 'd') time.setDate(time.getDate() + n);
    else time.setTime(now + n * (unit === 'h' ? 3600_000 : 60_000));
    if (time.getSeconds() || time.getMilliseconds()) time.setMinutes(time.getMinutes() + 1, 0, 0);
    const stamp = time.getTime();
    if (stamp > now && stamp - now <= MAX_HORIZON) {
      const value = toLocalInput(stamp);
      try { parseLocalTime(value); return { title: clean(relative[1]), due: value }; }
      catch { return missing(relative[1]); }
    }
    return missing(relative[1]);
  }
  const clock = '(\\d{1,2}(?::\\d{2})?|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\\s*(am|pm)?';
  const before = new RegExp('^(today|tomorrow|\\d{4}-\\d{2}-\\d{2}) at ' + clock + '(?:\\s+to\\s+(.+))?$', 'i').exec(body);
  const after = new RegExp('^(.+?)\\s+(today|tomorrow|\\d{4}-\\d{2}-\\d{2}) at ' + clock + '$', 'i').exec(body);
  if (before || after) {
    const [day, raw, period, title] = before ? before.slice(1) : [after![2], after![3], after![4], after![1]];
    const [hours, minutes = '0'] = raw.toLowerCase().split(':');
    let h = /^\d+$/.test(hours) ? Number(hours) : 'one two three four five six seven eight nine ten eleven twelve'.split(' ').indexOf(hours) + 1;
    if (h <= 12 && h > 0 && !period && !/^0\d:/.test(raw)) return { title: clean(title || ''), due: '', note: 'Choose AM or PM in the time field before saving.' };
    if (h > 23 || Number(minutes) > 59 || (period && (h < 1 || h > 12))) return missing(title || '');
    if (period) h = h % 12 + (period.toLowerCase() === 'pm' ? 12 : 0);
    const d = new Date(now);
    // Build the requested wall-clock time before asking Date to interpret it.
    d.setHours(12, 0, 0, 0);
    if (day.toLowerCase() === 'tomorrow') d.setDate(d.getDate() + 1);
    const datePrefix = /^\d/.test(day) ? day + 'T' : toLocalInput(d.getTime()).slice(0, 11);
    const value = datePrefix + String(h).padStart(2, '0') + ':' + minutes.padStart(2, '0');
    try { const stamp = parseLocalTime(value); if (stamp > now && stamp - now <= MAX_HORIZON) return { title: clean(title || ''), due: value }; }
    catch { /* require an explicit corrected local time */ }
    return missing(title || '');
  }
  return missing(body);
}

export function readReminders(storage: StorageReader): Reminder[] {
  const raw = storage.getItem(REMINDER_KEY);
  if (raw === null) return [];
  const rows: unknown = JSON.parse(raw);
  if (!Array.isArray(rows)) throw new Error('Invalid browser storage.');
  return rows.filter((row): row is Reminder => object(row) && typeof row.id === 'string' &&
    typeof row.title === 'string' && row.title.length > 0 && row.title.length <= 140 &&
    count(row.dueAt) && row.dueAt <= 8.64e15 && (row.handledAt === null || count(row.handledAt)) &&
    (row.repeat === undefined || (validRepeat(row.repeat) && count(row.anchorAt) && row.anchorAt <= 8.64e15)) &&
    (row.request === undefined || (typeof row.request === 'string' && row.request.length <= 240))).slice(0, 100);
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
  const { inquiries, topPages } = value;
  if (inquiries !== undefined && !count(inquiries)) throw new Error('Inquiries must be a non-negative whole number.');
  const pages: NonNullable<Briefing['topPages']> = [];
  if (topPages !== undefined) {
    if (!Array.isArray(topPages) || topPages.length > 5) throw new Error('Include up to five public pages.');
    const seen = new Set<string>();
    for (const row of topPages) {
      if (!object(row) || typeof row.path !== 'string' || row.path.length > 120 ||
          !/^\/(?:[a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9_-]+)*\/?)?$/.test(row.path) || !count(row.views)) {
        throw new Error('Top pages need a public site path without a query and a whole-number view count.');
      }
      const path = row.path.replace(/\/$/, '') || '/';
      if (seen.has(path)) throw new Error('List each top page once.');
      seen.add(path);
      pages.push({ path, views: row.views });
    }
    pages.sort((a, b) => b.views - a.views);
  }
  return { site, source: source.trim(), metric, windowStart, windowEnd, observedAt, count: value.count,
    comparisonCount: comparisonCount ?? null, ...(inquiries !== undefined ? { inquiries } : {}),
    ...(topPages !== undefined ? { topPages: pages } : {}) };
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
