import { useEffect, useState } from 'react';
import {
  DEFAULT_WORKSPACE_LAYOUT, layoutStorageKey, readWorkspaceLayout, resetWorkspaceLayout, writeWorkspaceLayout,
  type WorkspaceLayout,
} from './workspaceLayoutModel';

type SharedLayoutControls = {
  layout: WorkspaceLayout;
  setLayout: (next: WorkspaceLayout) => void;
  resetLayout: () => void;
  persistent: boolean;
  error: string;
};
type SavedView = {
  workspaceId: string;
  ephemeral: boolean;
  layout: WorkspaceLayout;
  persistent: boolean;
  error: string;
};
const defaultSnapshot = (workspaceId: string, ephemeral: boolean): SavedView => ({
  workspaceId, ephemeral,
  layout: { ...DEFAULT_WORKSPACE_LAYOUT },
  persistent: false,
  error: '',
});

export function useWorkspaceLayout(workspaceId: string, ephemeral: boolean): SharedLayoutControls {
  // Ephemeral scopes never read or write storage, or reuse the saved workspace's layout.
  const key = ephemeral ? null : layoutStorageKey(workspaceId);
  const [view, setView] = useState(() => defaultSnapshot(workspaceId, ephemeral));
  const current = view.workspaceId === workspaceId && view.ephemeral === ephemeral
    ? view : defaultSnapshot(workspaceId, ephemeral);

  useEffect(() => {
    if (!key) {
      setView(defaultSnapshot(workspaceId, ephemeral));
      return;
    }
    const sync = () => {
      try {
        const layout = readWorkspaceLayout(window.localStorage, workspaceId);
        setView({ workspaceId, ephemeral, layout, persistent: true, error: '' });
      } catch {
        setView({ ...defaultSnapshot(workspaceId, ephemeral), error: 'Could not read the saved layout.' });
      }
    };
    const onStorage = (event: StorageEvent) => {
      if (event.key === key || event.key === null) sync();
    };
    sync();
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [workspaceId, ephemeral, key]);

  function change(layout: WorkspaceLayout, reset: boolean) {
    const next = { ...defaultSnapshot(workspaceId, ephemeral), layout };
    if (key) {
      try {
        if (reset) resetWorkspaceLayout(window.localStorage, workspaceId);
        else writeWorkspaceLayout(window.localStorage, workspaceId, layout);
        next.persistent = true;
      } catch {
        next.error = reset ? 'Could not clear the saved layout.' : 'Could not save the layout.';
      }
    }
    setView(next);
  }

  return {
    layout: current.layout,
    setLayout: next => change(next, false),
    resetLayout: () => change({ ...DEFAULT_WORKSPACE_LAYOUT }, true),
    persistent: current.persistent,
    error: current.error,
  };
}

export function WorkspaceLayoutSettings({ workspaceLabel, layout, setLayout, resetLayout, persistent, error }:
  SharedLayoutControls & { workspaceLabel: string }) {
  const options: { key: keyof WorkspaceLayout; label: string }[] = [
    { key: 'showSidePanels', label: 'Show Flight Deck widgets' },
    { key: 'showConversation', label: 'Show conversation' },
  ];
  return <section className="min-w-0 rounded-xl border border-slate-700 p-4" aria-label="Workspace layout">
    <h3 className="text-base font-semibold text-cyan-100">Workspace layout</h3>
    <p className="mt-1 break-words text-sm text-slate-300">
      {workspaceLabel}. {persistent ? 'Changes save in this browser.' : 'Changes are temporary.'}
    </p>
    <fieldset className="my-3 grid gap-2">
      <legend className="sr-only">Visible panels</legend>
      {options.map(({ key, label }) => <label className="flex min-h-10 items-center gap-3 text-sm text-slate-100" key={key}>
        <input type="checkbox" className="h-5 w-5 shrink-0 accent-cyan-400 focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-300"
          checked={layout[key]} onChange={event => setLayout({ ...layout, [key]: event.target.checked })} />
        {label}
      </label>)}
    </fieldset>
    <p className="mb-3 text-xs text-slate-300">The composer and navigation stay visible.</p>
    {error && <p role="status" className="mb-2 text-sm text-amber-200">{error}</p>}
    <button type="button" onClick={resetLayout} disabled={layout.showSidePanels && layout.showConversation && !error}
      className="min-h-10 rounded-lg border border-cyan-400/40 bg-cyan-950/30 px-3 py-2 text-sm text-cyan-100 hover:bg-cyan-900/60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-300 disabled:opacity-50">Reset layout</button>
  </section>;
}
