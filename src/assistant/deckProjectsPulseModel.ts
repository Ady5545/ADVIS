import type { ProjectContext } from '../MemoryTypes';
import type { Briefing } from './missionModel';

export type OrbitProject = Pick<ProjectContext, 'id' | 'name' | 'status' | 'updatedAt'>;
const projectStatuses = new Set<ProjectContext['status']>(['ACTIVE', 'ARCHIVED', 'COMPLETED', 'PLANNED']);

export function isOrbitProject(value: unknown): value is OrbitProject {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const row = value as Record<string, unknown>;
  return typeof row.id === 'string' && !!row.id.trim() && typeof row.name === 'string' && !!row.name.trim()
    && projectStatuses.has(row.status as OrbitProject['status'])
    && typeof row.updatedAt === 'number' && Number.isFinite(new Date(row.updatedAt).valueOf()) && row.updatedAt >= 0;
}

export function summarizeOrbitProjects(projects: readonly OrbitProject[], activeProjectId: string | null) {
  const selected = activeProjectId ? projects.find(project => project.id === activeProjectId) : undefined;
  const recentActive = projects.reduce<OrbitProject | undefined>(
    (recent, project) => project.status === 'ACTIVE' && (!recent || project.updatedAt > recent.updatedAt) ? project : recent,
    undefined,
  );
  return { project: selected ?? recentActive, selected: Boolean(selected), total: projects.length };
}

// Mirrors the existing imported report for this app instance only; never writes browser storage.
let snapshot: Briefing | null = null;
const subscribers = new Set<() => void>();

export function publishPitaraSnapshot(brief: Briefing) {
  snapshot = brief;
  subscribers.forEach(listener => listener());
}

export function readPitaraSnapshot() {
  return snapshot;
}

export function subscribePitaraSnapshot(listener: () => void) {
  subscribers.add(listener);
  return () => { subscribers.delete(listener); };
}
