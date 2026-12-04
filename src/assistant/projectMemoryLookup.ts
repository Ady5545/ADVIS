import { inspectProjectMemory, projectLabel, type WorkspaceMemoryEntry } from './workspaceMemoryModel';

export const MAX_MEMORY_LOOKUP_QUERY = 120;
export const MAX_MEMORY_LOOKUP_RESULTS = 8;

type MemoryMatch = Pick<WorkspaceMemoryEntry, 'id' | 'subject' | 'wording' | 'sourceLabel' | 'createdAt' | 'updatedAt'>;
const fold = (value: string) => value.normalize('NFKC').toLowerCase();

export function lookupProjectMemory(rows: WorkspaceMemoryEntry[], projectInput: string, query: string, onDate: string):
  { total: number; matches: MemoryMatch[] } {
  if (!query.trim() || query.length > MAX_MEMORY_LOOKUP_QUERY) return { total: 0, matches: [] };
  const project = projectLabel(projectInput);
  const scoped = rows.filter(row => row.project === project);
  // Reject conflicts before matching. An unmatching competing fact still invalidates the matching one.
  const { entries } = inspectProjectMemory(scoped, project, scoped.map(row => row.id), onDate);
  const terms = fold(query).trim().split(/\s+/u);
  const matches = entries.filter(({ subject, wording, sourceLabel }) => {
    const text = fold([subject, wording, sourceLabel].join(' '));
    return terms.every(term => text.includes(term));
  });
  matches.sort((left, right) => right.updatedAt - left.updatedAt || right.createdAt - left.createdAt || left.id.localeCompare(right.id));
  return {
    total: matches.length,
    matches: matches.slice(0, MAX_MEMORY_LOOKUP_RESULTS).map(({ id, subject, wording, sourceLabel, createdAt, updatedAt }) =>
      ({ id, subject, wording, sourceLabel, createdAt, updatedAt })),
  };
}
