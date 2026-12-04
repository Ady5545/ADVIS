// Convert between a UTC-like calendar value and an instant in a named zone.
// Never use the current host zone for a saved recurrence.
const DAY = 86_400_000;
const formats = new Map();
function zoneFormat(zone) {
  if (typeof zone !== 'string' || !/^[A-Za-z][A-Za-z0-9_+/-]{0,79}$/.test(zone)) throw new Error('Invalid time zone');
  if (!formats.has(zone)) {
    const format = new Intl.DateTimeFormat('en-GB', {
      timeZone: zone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit',
    });
    if (formats.size >= 128) formats.clear();
    formats.set(zone, format);
  }
  return formats.get(zone);
}
function wallTime(instant, zone) {
  const p = Object.fromEntries(zoneFormat(zone).formatToParts(instant).map(({ type, value }) => [type, Number(value)]));
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
}
function wallToInstant(wall, zone) {
  const offsets = new Set([-DAY, 0, DAY].map(delta => wallTime(wall + delta, zone) - (wall + delta)));
  const options = [...offsets].map(offset => wall - offset);
  const exact = options.filter(instant => wallTime(instant, zone) === wall);
  if (exact.length) return Math.min(...exact); // First of two overlapping times.
  const forward = options.filter(instant => wallTime(instant, zone) > wall);
  if (!forward.length) throw new Error('Could not resolve wall time');
  return Math.min(...forward); // Shift forward across the daylight-saving gap.
}
function zoneOK(zone) {
  try { zoneFormat(zone); return true; } catch { return false; }
}
function validRepeat(rule) {
  return Boolean(rule && zoneOK(rule.zone) && Number.isSafeInteger(rule.anchor) &&
    rule.anchor >= Date.UTC(2000, 0, 1) && rule.anchor < Date.UTC(9998, 0, 1) &&
    (['daily', 'weekdays', 'monthly'].includes(rule.frequency) ||
     (rule.frequency === 'interval' && Number.isInteger(rule.days) && rule.days >= 2 && rule.days <= 365)));
}
function nextOccurrence(rule, after) {
  const anchor = wallTime(rule.anchor, rule.zone);
  const local = wallTime(after, rule.zone);
  let candidate;
  if (rule.frequency === 'monthly') {
    const a = new Date(anchor), now = new Date(local);
    for (let i = Math.max(0, (now.getUTCFullYear() - a.getUTCFullYear()) * 12 + now.getUTCMonth() - a.getUTCMonth()); ; i++) {
      const month = a.getUTCMonth() + i, year = a.getUTCFullYear();
      const day = Math.min(a.getUTCDate(), new Date(Date.UTC(year, month + 1, 0)).getUTCDate());
      candidate = wallToInstant(Date.UTC(year, month, day, a.getUTCHours(), a.getUTCMinutes(), a.getUTCSeconds()), rule.zone);
      if (candidate > after) return candidate;
    }
  }
  const step = rule.frequency === 'interval' ? rule.days * DAY : DAY;
  let next = anchor + Math.max(0, Math.floor((local - anchor) / step)) * step;
  while (true) {
    const weekday = new Date(next).getUTCDay();
    if (rule.frequency !== 'weekdays' || (weekday !== 0 && weekday !== 6)) {
      candidate = wallToInstant(next, rule.zone);
      if (candidate > after) return candidate;
    }
    next += step;
  }
}
export { validRepeat, nextOccurrence, zoneOK, wallTime, wallToInstant };
