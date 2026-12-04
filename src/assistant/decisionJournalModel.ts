export const JOURNAL_KEY = 'advis.assistant.decisions.v1';
export const MAX_DECISION_LENGTH = 140;
export const MAX_REASONS_LENGTH = 2000;
const MAX_ENTRIES = 100;

type JournalStorage = Pick<Storage, 'getItem' | 'setItem'>;
type DecisionDraft = { decision: string; reasons: string; revisitOn: string };
export type DecisionEntry = {
  id: string;
  decision: string;
  reasons: string;
  revisitOn: string | null;
  createdAt: number;
};

function validRevisitDate(text: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text) || text.startsWith('0000')) return false;
  const date = new Date(text + 'T00:00:00Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === text;
}

function validCreatedAt(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value <= 8.64e15;
}

function isDecisionEntry(value: unknown): value is DecisionEntry {
  if (!value || typeof value !== 'object') return false;
  const row = value as Record<string, unknown>;
  return typeof row.id === 'string' && row.id.length > 0 && row.id.length <= 128 &&
    typeof row.decision === 'string' && row.decision.trim().length > 0 && row.decision.length <= MAX_DECISION_LENGTH &&
    typeof row.reasons === 'string' && row.reasons.trim().length > 0 && row.reasons.length <= MAX_REASONS_LENGTH &&
    (row.revisitOn === null || (typeof row.revisitOn === 'string' && validRevisitDate(row.revisitOn))) &&
    validCreatedAt(row.createdAt);
}

export function makeDecision(draft: DecisionDraft, now: number, id: string): DecisionEntry {
  const decision = draft.decision.trim();
  const reasons = draft.reasons.trim();
  const revisitOn = draft.revisitOn || null;
  if (!decision || decision.length > MAX_DECISION_LENGTH) throw new Error('Enter a decision of up to 140 characters.');
  if (!reasons || reasons.length > MAX_REASONS_LENGTH) throw new Error('Enter why you decided, up to 2,000 characters.');
  if (revisitOn && !validRevisitDate(revisitOn)) throw new Error('Choose a valid revisit date.');
  if (!id || id.length > 128 || !validCreatedAt(now)) throw new Error('Could not create the decision.');
  return { id, decision, reasons, revisitOn, createdAt: now };
}

export function readDecisions(storage: JournalStorage): DecisionEntry[] {
  const raw = storage.getItem(JOURNAL_KEY);
  if (raw === null) return [];
  let entries: unknown;
  try { entries = JSON.parse(raw); } catch { /* Leave the original snapshot intact. */ }
  if (!Array.isArray(entries) || entries.length > MAX_ENTRIES ||
      !entries.every(isDecisionEntry) || new Set(entries.map(entry => entry.id)).size !== entries.length) {
    throw new Error('The saved decision journal could not be read. Existing entries were not changed.');
  }
  return entries.sort((a, b) => b.createdAt - a.createdAt);
}

export function addDecision(storage: JournalStorage, entry: DecisionEntry): DecisionEntry[] {
  const entries = readDecisions(storage);
  if (entries.length >= MAX_ENTRIES) throw new Error('Remove an older decision before adding another.');
  if (!isDecisionEntry(entry) || entries.some(item => item.id === entry.id)) throw new Error('Could not create the decision.');
  const next = [entry, ...entries].sort((a, b) => b.createdAt - a.createdAt);
  storage.setItem(JOURNAL_KEY, JSON.stringify(next));
  return next;
}

export function removeDecision(storage: JournalStorage, id: string): DecisionEntry[] {
  const entries = readDecisions(storage);
  const next = entries.filter(entry => entry.id !== id);
  if (next.length < entries.length) storage.setItem(JOURNAL_KEY, JSON.stringify(next));
  return next;
}
