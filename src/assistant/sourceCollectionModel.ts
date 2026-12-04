export const SOURCE_COLLECTIONS_KEY = 'advis.assistant.source-collections.v1';
export const MAX_SOURCE_LABEL = 80;
export const MAX_SOURCE_TITLE = 160;
export const MAX_SOURCE_URL = 2048;
export const MAX_SOURCE_NOTES = 1000;
const MAX_SOURCES = 100;

type SourceStorage = Pick<Storage, 'getItem' | 'setItem'>;
type SourceDraft = { project: string; collection: string; url: string; title: string; notes: string };
export type SavedSource = SourceDraft & { id: string };

function safeUrl(value: string): string | null {
  if (value.length > MAX_SOURCE_URL || !/^https?:\/\//i.test(value)) return null;
  try {
    const url = new URL(value);
    return (url.protocol === 'http:' || url.protocol === 'https:') && !url.username && !url.password &&
      url.href.length <= MAX_SOURCE_URL ? url.href : null;
  } catch { return null; }
}

const nonempty = (value: unknown, max: number): value is string =>
  typeof value === 'string' && value.length <= max && !!value.trim();

function isSource(value: unknown): value is SavedSource {
  if (!value || typeof value !== 'object') return false;
  const entry = value as Record<string, unknown>;
  return nonempty(entry.id, 128) && nonempty(entry.project, MAX_SOURCE_LABEL) &&
    nonempty(entry.collection, MAX_SOURCE_LABEL) && nonempty(entry.title, MAX_SOURCE_TITLE) &&
    typeof entry.notes === 'string' && entry.notes.length <= MAX_SOURCE_NOTES &&
    typeof entry.url === 'string' && safeUrl(entry.url) === entry.url;
}

export function makeSource(draft: SourceDraft, id: string): SavedSource {
  const project = draft.project.trim();
  const collection = draft.collection.trim();
  const title = draft.title.trim();
  const notes = draft.notes.trim();
  const url = safeUrl(draft.url.trim());
  if (!nonempty(project, MAX_SOURCE_LABEL)) throw new Error('Enter a project label of up to 80 characters.');
  if (!nonempty(collection, MAX_SOURCE_LABEL)) throw new Error('Enter a collection name of up to 80 characters.');
  if (!nonempty(title, MAX_SOURCE_TITLE)) throw new Error('Enter a source title of up to 160 characters.');
  if (!url) throw new Error('Enter a full HTTP or HTTPS URL without sign-in credentials.');
  if (notes.length > MAX_SOURCE_NOTES) throw new Error('Limit notes to 1,000 characters.');
  if (!nonempty(id, 128)) throw new Error('Could not create a source ID.');
  return { id, project, collection, title, url, notes };
}

export function readSources(storage: SourceStorage): SavedSource[] {
  const raw = storage.getItem(SOURCE_COLLECTIONS_KEY);
  if (raw === null) return [];
  let rows: unknown;
  try { rows = JSON.parse(raw); } catch { /* Retain the original storage. */ }
  if (!Array.isArray(rows) || rows.length > MAX_SOURCES || !rows.every(isSource) ||
      new Set(rows.map(row => row.id)).size !== rows.length) {
    throw new Error('Saved sources could not be read. Existing sources were not changed.');
  }
  return rows;
}

export function addSource(storage: SourceStorage, entry: SavedSource): SavedSource[] {
  if (!isSource(entry)) throw new Error('Invalid saved source.');
  const rows = readSources(storage);
  if (rows.length >= MAX_SOURCES) throw new Error('Remove an older source before adding another (100 maximum).');
  if (rows.some(row => row.id === entry.id)) throw new Error('This source ID already exists.');
  const next = [entry, ...rows];
  storage.setItem(SOURCE_COLLECTIONS_KEY, JSON.stringify(next));
  return next;
}

export function removeSource(storage: SourceStorage, id: string): SavedSource[] {
  const rows = readSources(storage);
  const next = rows.filter(row => row.id !== id);
  if (next.length !== rows.length) storage.setItem(SOURCE_COLLECTIONS_KEY, JSON.stringify(next));
  return next;
}

type Collection = { name: string; sources: SavedSource[] };
const labelKey = (label: string) => label.trim().toLowerCase();

export function groupSources(sources: SavedSource[], project = '', query = '') {
  const filterProject = labelKey(project);
  const filterText = labelKey(query);
  const projects = new Map<string, { project: string; collections: Map<string, Collection> }>();
  for (const source of sources) {
    const projectKey = labelKey(source.project);
    if ((filterProject && filterProject !== projectKey) ||
        (filterText && ![source.title, source.url, source.notes, source.collection].some(value => labelKey(value).includes(filterText)))) continue;
    const projectGroup = projects.get(projectKey) ?? { project: source.project, collections: new Map<string, Collection>() };
    const collectionKey = labelKey(source.collection);
    const collection = projectGroup.collections.get(collectionKey) ?? { name: source.collection, sources: [] };
    collection.sources.push(source);
    projectGroup.collections.set(collectionKey, collection);
    projects.set(projectKey, projectGroup);
  }
  return [...projects.values()].sort((a, b) => a.project.localeCompare(b.project)).map(group => ({
    project: group.project,
    collections: [...group.collections.values()].sort((a, b) => a.name.localeCompare(b.name)),
  }));
}
