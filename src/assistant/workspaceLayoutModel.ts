export type WorkspaceLayout = { showSidePanels: boolean; showConversation: boolean };
export const DEFAULT_WORKSPACE_LAYOUT: Readonly<WorkspaceLayout> = Object.freeze({
  showSidePanels: true,
  showConversation: true,
});
const KEY_PREFIX = 'advis.assistant.workspace-layout.v1:';
type LayoutStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export function layoutStorageKey(workspaceId: string) {
  return /^[A-Za-z0-9:_-]{1,100}$/.test(workspaceId) ? KEY_PREFIX + workspaceId : null;
}

function checkedLayout(value: unknown): WorkspaceLayout | null {
  if (typeof value !== 'object' || value === null || !('showSidePanels' in value) || !('showConversation' in value) ||
      typeof value.showSidePanels !== 'boolean' || typeof value.showConversation !== 'boolean') return null;
  return { showSidePanels: value.showSidePanels, showConversation: value.showConversation };
}

export function readWorkspaceLayout(storage: LayoutStorage, workspaceId: string): WorkspaceLayout {
  const key = layoutStorageKey(workspaceId);
  if (!key) return { ...DEFAULT_WORKSPACE_LAYOUT };
  const raw = storage.getItem(key);
  if (raw === null) return { ...DEFAULT_WORKSPACE_LAYOUT };
  let layout: WorkspaceLayout | null;
  try { layout = checkedLayout(JSON.parse(raw)); }
  catch { layout = null; }
  if (!layout) throw new Error('The saved workspace layout could not be read.');
  return layout;
}

export function writeWorkspaceLayout(storage: LayoutStorage, workspaceId: string, value: WorkspaceLayout) {
  const key = layoutStorageKey(workspaceId);
  if (!key) throw new Error('This workspace cannot save a layout.');
  const layout = checkedLayout(value);
  if (!layout) throw new Error('The workspace layout is invalid.');
  storage.setItem(key, JSON.stringify(layout));
}

export function resetWorkspaceLayout(storage: LayoutStorage, workspaceId: string) {
  const key = layoutStorageKey(workspaceId);
  if (!key) throw new Error('This workspace cannot save a layout.');
  storage.removeItem(key);
}
