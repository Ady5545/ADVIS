export const PIN_KEY = 'advis.assistant.command-pins.v1';
export const COMMANDS = [
  { id: 'center', label: 'Command Center', keywords: 'home dashboard overview' },
  { id: 'guide', label: 'Jarvis Guide', keywords: 'walkthrough tutorial teach show steps pointer' },
  { id: 'devices', label: 'My devices', keywords: 'laptop desktop agent network' },
  { id: 'reminders', label: 'Reminders', keywords: 'todo snooze repeat' },
  { id: 'timers', label: 'Timers and stopwatch', keywords: 'countdown clock time' },
  { id: 'inbox', label: 'Scheduled inbox', keywords: 'scheduler jobs routines receipts quiet hours pause activity timeline' },
  { id: 'daily', label: 'Daily briefing', keywords: 'morning nightly wrap up offline brief' },
  { id: 'calendar', label: 'Calendar & Connections', keywords: 'appointments agenda conflicts import ics' },
  { id: 'research', label: 'Research Desk', keywords: 'wikipedia public sources encyclopedia lookup' },
  { id: 'intelligence', label: 'Intelligence Desk', keywords: 'local model ollama answer ask write draft file text csv sources' },
  { id: 'templates', label: 'Prompt templates', keywords: 'saved reusable instructions' },
  { id: 'decisions', label: 'Decision journal', keywords: 'notes history reasons' },
  { id: 'briefing', label: 'Admission Pitara briefing', keywords: 'traffic analytics report' },
  { id: 'settings', label: 'Settings', keywords: 'preferences configure' },
] as const;
export type CommandId = typeof COMMANDS[number]['id'];
type PinStorage = Pick<Storage, 'getItem' | 'setItem'>;
const isCommandId = (value: unknown): value is CommandId => COMMANDS.some(command => command.id === value);
const normalize = (text: string) => text.toLowerCase().trim();

export function readPins(storage: PinStorage): CommandId[] {
  const raw = storage.getItem(PIN_KEY);
  if (raw === null) return [];
  let value: unknown;
  try { value = JSON.parse(raw); }
  catch { throw new Error('Saved command pins could not be read.'); }
  if (!Array.isArray(value)) throw new Error('Saved command pins could not be read.');
  return [...new Set(value.filter(isCommandId))];
}

export function togglePin(storage: PinStorage, id: CommandId): CommandId[] {
  if (!isCommandId(id)) throw new Error('Unknown command.');
  const previous = readPins(storage);
  const next = previous.includes(id) ? previous.filter(pinned => pinned !== id) : [...previous, id];
  storage.setItem(PIN_KEY, JSON.stringify(next));
  return next;
}

export function searchCommands(query: string, pins: readonly CommandId[]) {
  const terms = normalize(query).split(/\s+/).filter(Boolean);
  const priorities = new Map(pins.map((id, index) => [id, index]));
  return COMMANDS.filter(command => {
    const words = normalize(command.label + ' ' + command.keywords);
    return terms.every(term => words.includes(term));
  }).sort((left, right) => (priorities.get(left.id) ?? COMMANDS.length) - (priorities.get(right.id) ?? COMMANDS.length));
}
