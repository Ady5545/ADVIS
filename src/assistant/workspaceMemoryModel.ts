export const WORKSPACE_MEMORY_KEY = 'advis.assistant.workspace-memory.v1';
export const MAX_PROJECT_LENGTH = 80;
export const MAX_MEMORY_SUBJECT = 120;
export const MAX_MEMORY_WORDING = 2000;
export const MAX_MEMORY_SOURCE = 160;
const MAX_MEMORIES = 200;

type MemoryStorage = Pick<Storage, 'getItem' | 'setItem'>;
export type MemoryKind = 'fact' | 'preference';
export type MemoryDraft = {
  kind: MemoryKind; subject: string; wording: string; sourceLabel: string; expiresOn: string;
};
export type WorkspaceMemoryEntry = Omit<MemoryDraft, 'expiresOn'> & {
  id: string; project: string; originalWording: string; createdAt: number; updatedAt: number; expiresOn: string | null;
};
const validText = (value: unknown, max: number): value is string =>
  typeof value === 'string' && value.trim().length > 0 && value.length <= max;

function validDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000')) return false;
  const date = new Date(value + 'T00:00:00Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function validTimestamp(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value <= 8.64e15;
}

export function projectLabel(value: string): string {
  const project = value.trim();
  if (!validText(project, MAX_PROJECT_LENGTH)) throw new Error('Enter a project label of up to 80 characters.');
  return project;
}

function validMemory(value: unknown): value is WorkspaceMemoryEntry {
  if (!value || typeof value !== 'object') return false;
  const row = value as Record<string, unknown>;
  return validText(row.id, 128) && validText(row.project, MAX_PROJECT_LENGTH) && row.project === row.project.trim() &&
    (row.kind === 'fact' || row.kind === 'preference') && validText(row.subject, MAX_MEMORY_SUBJECT) &&
    validText(row.wording, MAX_MEMORY_WORDING) && validText(row.originalWording, MAX_MEMORY_WORDING) &&
    typeof row.sourceLabel === 'string' && row.sourceLabel.length <= MAX_MEMORY_SOURCE &&
    validTimestamp(row.createdAt) && validTimestamp(row.updatedAt) && row.updatedAt >= row.createdAt &&
    (row.expiresOn === null || (row.kind === 'preference' && validDate(row.expiresOn)));
}

function rowsFromStorage(storage: MemoryStorage): WorkspaceMemoryEntry[] {
  const raw = storage.getItem(WORKSPACE_MEMORY_KEY);
  if (raw === null) return [];
  let rows: unknown;
  try { rows = JSON.parse(raw); } catch { /* Do not overwrite potentially recoverable data. */ }
  if (!Array.isArray(rows) || rows.length > MAX_MEMORIES || !rows.every(validMemory) ||
      new Set(rows.map(row => JSON.stringify([row.project, row.id]))).size !== rows.length) {
    throw new Error('Saved workspace memories could not be read. Existing data was not changed.');
  }
  return rows;
}

export function makeMemory(projectInput: string, draft: MemoryDraft, now: number, id: string, previous?: WorkspaceMemoryEntry): WorkspaceMemoryEntry {
  const project = projectLabel(projectInput);
  const subject = draft.subject.trim();
  const wording = draft.wording;
  const sourceLabel = draft.sourceLabel.trim();
  const expiresOn = draft.kind === 'preference' ? draft.expiresOn || null : null;
  if (!validText(subject, MAX_MEMORY_SUBJECT)) throw new Error('Enter a memory subject of up to 120 characters.');
  if (!validText(wording, MAX_MEMORY_WORDING)) throw new Error('Enter memory wording of up to 2,000 characters.');
  if (sourceLabel.length > MAX_MEMORY_SOURCE) throw new Error('Limit the source label to 160 characters.');
  if (expiresOn !== null && !validDate(expiresOn)) throw new Error('Choose a valid preference expiry date.');
  if (previous && (previous.project !== project || previous.id !== id)) throw new Error('This memory belongs to a different project.');
  const next = {
    id, project, kind: draft.kind, subject, wording, sourceLabel, expiresOn,
    originalWording: previous?.originalWording ?? wording,
    createdAt: previous?.createdAt ?? now,
    updatedAt: Math.max(previous?.updatedAt ?? now, now),
  };
  if (!validMemory(next)) throw new Error('Could not prepare the memory.');
  return next;
}

export function readProjectMemory(storage: MemoryStorage, projectInput: string): WorkspaceMemoryEntry[] {
  const project = projectLabel(projectInput);
  return rowsFromStorage(storage).filter(item => item.project === project);
}

const unchanged = (current: WorkspaceMemoryEntry | undefined, previous: WorkspaceMemoryEntry) =>
  current !== undefined && JSON.stringify(current) === JSON.stringify(previous);

export function saveMemory(storage: MemoryStorage, projectInput: string, entry: WorkspaceMemoryEntry, previous?: WorkspaceMemoryEntry): WorkspaceMemoryEntry[] {
  const project = projectLabel(projectInput);
  if (entry.project !== project || (previous && (previous.project !== project || previous.id !== entry.id))) {
    throw new Error('This memory belongs to a different project.');
  }
  if (!validMemory(entry)) throw new Error('Could not save an invalid memory.');
  const rows = rowsFromStorage(storage);
  const index = rows.findIndex(row => row.project === project && row.id === entry.id);
  if (previous) {
    if (!unchanged(rows[index], previous)) throw new Error('This memory changed in another tab. Open the project again to review it.');
    if (entry.originalWording !== previous.originalWording || entry.createdAt !== previous.createdAt) {
      throw new Error('The original wording and creation date cannot be changed.');
    }
    rows[index] = entry;
  } else {
    if (index >= 0) throw new Error('This memory ID is already used in this project.');
    if (rows.length >= MAX_MEMORIES) throw new Error('Remove an older memory before adding one (200 maximum).');
    rows.unshift(entry);
  }
  storage.setItem(WORKSPACE_MEMORY_KEY, JSON.stringify(rows));
  return rows.filter(item => item.project === project);
}

export function deleteMemory(storage: MemoryStorage, projectInput: string, previous: WorkspaceMemoryEntry): WorkspaceMemoryEntry[] {
  const project = projectLabel(projectInput);
  if (previous.project !== project) throw new Error('This memory belongs to a different project.');
  const rows = rowsFromStorage(storage);
  const index = rows.findIndex(item => item.project === project && item.id === previous.id);
  if (!unchanged(rows[index], previous)) throw new Error('This memory changed in another tab. Open the project again to review it.');
  rows.splice(index, 1);
  storage.setItem(WORKSPACE_MEMORY_KEY, JSON.stringify(rows));
  return rows.filter(item => item.project === project);
}

export function localMemoryDate(now: Date): string {
  return [String(now.getFullYear()).padStart(4, '0'), String(now.getMonth() + 1).padStart(2, '0'), String(now.getDate()).padStart(2, '0')].join('-');
}

export function inspectProjectMemory(rows: WorkspaceMemoryEntry[], projectInput: string, selected: Iterable<string>, onDate: string) {
  const project = projectLabel(projectInput);
  if (!validDate(onDate)) throw new Error('Choose a valid preview date.');
  const scoped = rows.filter(row => row.project === project);
  const expired = scoped.filter(row => row.expiresOn !== null && row.expiresOn < onDate);
  const active = scoped.filter(row => row.expiresOn === null || row.expiresOn >= onDate);
  const groups = new Map<string, WorkspaceMemoryEntry[]>();
  for (const row of active) {
    const subjectKey = JSON.stringify([row.kind, row.subject.trim().replace(/\s+/g, ' ').toLowerCase()]);
    const group = groups.get(subjectKey) ?? [];
    group.push(row);
    groups.set(subjectKey, group);
  }
  const conflicts = [...groups.values()].filter(group => new Set(group.map(item => item.wording.trim())).size > 1);
  const conflictsById = new Set(conflicts.flat().map(item => item.id));
  const selectedIds = new Set(selected);
  return { expired, conflicts, entries: active.filter(item => selectedIds.has(item.id) && !conflictsById.has(item.id)) };
}

export function previewMemory(storage: MemoryStorage, projectInput: string, selected: Iterable<string>, onDate: string) {
  return inspectProjectMemory(readProjectMemory(storage, projectInput), projectInput, selected, onDate);
}

export function exportMemory(storage: MemoryStorage, projectInput: string, now: number): string {
  const project = projectLabel(projectInput);
  return JSON.stringify({ project, exportedAt: new Date(now).toISOString(), entries: readProjectMemory(storage, project) }, null, 2);
}
