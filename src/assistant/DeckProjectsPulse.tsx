import { useEffect, useState, useSyncExternalStore } from 'react';
import { Orbit, Radio } from 'lucide-react';
import { ownerWorkspaceFetch } from './ownerWorkspace';
import { describeBriefing } from './missionModel';
import { isOrbitProject, readPitaraSnapshot, subscribePitaraSnapshot, summarizeOrbitProjects, type OrbitProject } from './deckProjectsPulseModel';

type Props = {
  ownerPaired: boolean;
  active: boolean;
  refreshKey: number;
  activeProjectId: string | null;
  onOpenProjects: (projectId: string | null) => void;
  onOpenMission: (section: string) => void;
};
type ProjectResult = { key: number; state: 'ready' | 'error'; projects: OrbitProject[] };

const observationDate = new Intl.DateTimeFormat(undefined, {
  month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit',
});
const staleAfter = 2 * 60 * 60 * 1000;
const noSnapshot = () => null;

export function DeckProjectsPulse({ ownerPaired, active, refreshKey, activeProjectId, onOpenProjects, onOpenMission }: Props) {
  const [result, setResult] = useState<ProjectResult | null>(null);
  const snapshot = useSyncExternalStore(subscribePitaraSnapshot, readPitaraSnapshot, noSnapshot);
  const [, updateClock] = useState(0);

  useEffect(() => {
    if (!ownerPaired) {
      setResult(null);
      return;
    }
    if (!active) return;
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 5000);
    let mounted = true;
    void (async () => {
      try {
        const response = await ownerWorkspaceFetch('/api/projects', { signal: controller.signal });
        if (!response.ok) throw new Error('Project list unavailable.');
        const rows: unknown = await response.json();
        if (!Array.isArray(rows)) throw new Error('Unexpected project list.');
        if (mounted) setResult({ key: refreshKey, state: 'ready', projects: rows.filter(isOrbitProject) });
      } catch {
        if (mounted) setResult({ key: refreshKey, state: 'error', projects: [] });
      } finally {
        window.clearTimeout(timeout);
      }
    })();
    return () => {
      mounted = false;
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [active, ownerPaired, refreshKey]);

  useEffect(() => {
    if (!active || !snapshot) return;
    const remaining = Date.parse(snapshot.observedAt) + staleAfter + 1 - Date.now();
    if (remaining <= 0) return;
    const timer = window.setTimeout(() => updateClock(value => value + 1), remaining);
    return () => window.clearTimeout(timer);
  }, [active, snapshot]);

  const latestResult = ownerPaired && result?.key === refreshKey ? result : null;
  const orbit = latestResult?.state === 'ready' ? summarizeOrbitProjects(latestResult.projects, activeProjectId) : null;
  const projectLine = !ownerPaired ? 'Owner pairing needed'
    : !latestResult ? 'Checking saved projects…'
    : latestResult.state === 'error' ? 'Projects unavailable'
    : orbit?.project?.name ?? (orbit?.total ? `${orbit.total} saved · none active` : 'No saved projects');
  const context = orbit?.project ? (orbit.selected ? 'Current workspace' : 'Recent active project') : null;
  const pulse = snapshot && describeBriefing(snapshot, Date.now());

  return <>
    <button type="button" className="advis-orbit-widget" data-widget="projects" onClick={() => onOpenProjects(orbit?.project?.id ?? null)}>
      <Orbit size={18} aria-hidden="true" />
      <span>
        <strong>Project Orbit</strong>
        <small title={projectLine}>{projectLine}</small>
        {context && <small>{context}</small>}
      </span>
    </button>
    <button type="button" className="advis-orbit-widget" data-widget="pitara" data-widget-state={pulse?.stale ? 'notice' : undefined} onClick={() => onOpenMission('briefing')}>
      <Radio size={18} aria-hidden="true" />
      <span>
        <strong>Pitara Pulse</strong>
        {snapshot && pulse ? <>
          <small>{snapshot.count.toLocaleString()} {pulse.metric}{snapshot.inquiries !== undefined &&
            ` · ${snapshot.inquiries.toLocaleString()} ${snapshot.inquiries === 1 ? 'inquiry' : 'inquiries'}`}</small>
          <small>Snapshot <time dateTime={snapshot.observedAt}>{observationDate.format(new Date(snapshot.observedAt))}</time>{pulse.stale ? ' · Stale' : ''}</small>
        </> : <small>No imported snapshot</small>}
      </span>
    </button>
  </>;
}
