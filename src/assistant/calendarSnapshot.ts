import { wallToInstant } from './schedulerClock.mjs';

export type Appointment = { title: string; start: number; end: number; allDay: boolean };
export type CalendarSnapshot = { importedAt: number; omitted: number; events: Appointment[] };
const key = 'advis.assistant.calendar-snapshot.v1';
const limit = 400;

function parseTime(line: string): { ms: number; allDay: boolean } {
  const colon = line.indexOf(':');
  const head = line.slice(0, colon);
  const match = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})(Z)?)?$/.exec(line.slice(colon + 1));
  if (!match) throw new Error('Unsupported event time');
  const [, y, m, d, h = '00', min = '00', s = '00', utc] = match;
  const ms = Date.UTC(+y, +m - 1, +d, +h, +min, +s);
  const date = new Date(ms);
  const day = y + '-' + m + '-' + d;
  if (!date.toISOString().startsWith(day + 'T' + h + ':' + min + ':' + s)) throw new Error('Invalid event time');
  if (!match[4]) return { ms, allDay: true };
  const zone = /;TZID="?([A-Za-z][A-Za-z0-9_+/-]{0,79})"?(?:;|$)/i.exec(head)?.[1];
  // Floating or custom VTIMEZONE dates are ambiguous on this device: omit them.
  if (!utc && !zone) throw new Error('Event has no explicit time zone');
  return { ms: utc ? ms : wallToInstant(ms, zone!), allDay: false };
}

export function parseCalendar(text: string, now: number): CalendarSnapshot {
  if (text.length > 256_000) throw new Error('Choose an .ics export smaller than 256 kB.');
  const lines = text.replace(/^\uFEFF/, '').replace(/\r?\n[ \t]/g, '').trim().split(/\r?\n/);
  if (lines[0]?.toUpperCase() !== 'BEGIN:VCALENDAR' || lines[lines.length - 1]?.toUpperCase() !== 'END:VCALENDAR') {
    throw new Error('This is not a calendar (.ics) export.');
  }
  let fields: string[] | null = null;
  let nested = 0, omitted = 0, count = 0;
  const events: Appointment[] = [];
  for (const line of lines) {
    if (line.toUpperCase() === 'BEGIN:VEVENT') {
      if (fields) throw new Error('Nested calendar events are invalid.');
      if (++count > limit) throw new Error('Export up to 400 calendar entries at a time.');
      fields = []; nested = 0;
    } else if (fields && line.toUpperCase() === 'END:VEVENT') {
      if (nested !== 0) throw new Error('Malformed calendar event.');
      try {
        if (fields.some(x => /^(RRULE|RDATE|EXDATE|RECURRENCE-ID)[;:]|^STATUS:CANCELLED$/i.test(x))) throw new Error('Unsupported event');
        const starts = fields.filter(x => /^DTSTART[;:]/i.test(x));
        const ends = fields.filter(x => /^DTEND[;:]/i.test(x));
        if (starts.length !== 1 || ends.length > 1 || fields.some(x => /^DURATION[;:]/i.test(x))) throw new Error('Unsupported event bounds');
        const start = parseTime(starts[0]);
        const end = ends[0] ? parseTime(ends[0]) : { ...start, ms: start.ms + (start.allDay ? 86_400_000 : 0) };
        if (end.ms < start.ms || end.allDay !== start.allDay) throw new Error('Invalid event range');
        const desc = fields.find(x => /^SUMMARY[;:]/i.test(x));
        const title = desc?.slice(desc.indexOf(':') + 1).replace(/\\[nN]/g, ' ').replace(/\\([,;\\])/g, '$1').trim().slice(0, 140) || 'Untitled appointment';
        events.push({ title, start: start.ms, end: end.ms, allDay: start.allDay });
      } catch { omitted++; }
      fields = null;
    } else if (fields) {
      if (/^BEGIN:/i.test(line)) nested++;
      else if (/^END:/i.test(line)) nested--;
      else if (!nested) fields.push(line);
    }
  }
  if (fields) throw new Error('Calendar export contains an unfinished event.');
  if (!events.length && omitted) throw new Error('No supported appointments found. Export individual events with explicit time zones.');
  return { importedAt: now, events, omitted };
}

export function readCalendar(storage: Pick<Storage, 'getItem'>): CalendarSnapshot | null {
  const raw = storage.getItem(key);
  if (!raw) return null;
  const result = JSON.parse(raw) as CalendarSnapshot;
  if (!result || !Number.isSafeInteger(result.importedAt) || !Number.isSafeInteger(result.omitted) ||
      !Array.isArray(result.events) || result.events.length > limit ||
      result.events.some(e => !e || typeof e.title !== 'string' || !Number.isSafeInteger(e.start) ||
        !Number.isSafeInteger(e.end) || Math.abs(e.start) > 8.64e15 || Math.abs(e.end) > 8.64e15 ||
        e.end < e.start || typeof e.allDay !== 'boolean')) throw new Error('Calendar snapshot is unavailable.');
  return result;
}

export function saveCalendar(storage: Pick<Storage, 'setItem' | 'removeItem'>, value: CalendarSnapshot | null) {
  if (value) storage.setItem(key, JSON.stringify(value));
  else storage.removeItem(key);
}

export function calendarDay(snapshot: CalendarSnapshot, now: number) {
  const d = new Date(now);
  const y = d.getFullYear(), m = d.getMonth(), day = d.getDate();
  const start = new Date(y, m, day).getTime(), end = new Date(y, m, day + 1).getTime();
  const dateKey = Date.UTC(y, m, day);
  const rows = snapshot.events.filter(e => e.allDay ? e.start <= dateKey && e.end > dateKey :
    e.start < end && (e.start >= start || e.end > start));
  const timed = rows.filter(e => !e.allDay).sort((a, b) => a.start - b.start);
  const overlap = new Set<Appointment>();
  for (let i = 0; i < timed.length; i++) for (let j = i + 1; j < timed.length && timed[j].start < timed[i].end; j++) {
    if (timed[j].end > timed[j].start && timed[i].end > timed[i].start) {
      overlap.add(timed[i]); overlap.add(timed[j]);
    }
  }
  return { rows: [...rows.filter(e => e.allDay), ...timed], overlap };
}
