import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Activity, ArrowUpRight, BrainCircuit, ChevronDown, FolderOpen, History, Settings2, X } from 'lucide-react';
import type { ChatMessage } from './App';
import type { ProjectContext } from './MemoryTypes';
import { coreStatusText, type CoreStatus } from './useCoreStatus';
import { ownerWorkspaceFetch } from './assistant/ownerWorkspace';
import { handleWorkspaceSheetKey, useWorkspaceSheetFocus } from './assistant/useWorkspaceSheetFocus';
import './assistant/workspaceSurfaceMotion.css';

type HistoryItem = { id: string; title: string; updatedAt: number; messageCount: number };
type WorkspaceView = 'memory' | 'history' | 'projects' | 'status' | 'settings';
const viewInfo = {
  memory: { title: 'Memory core', icon: BrainCircuit, detail: 'Context in this conversation and your saved workspace knowledge.' },
  history: { title: 'History', icon: History, detail: 'Choose a saved conversation to reopen it.' },
  projects: { title: 'Projects', icon: FolderOpen, detail: 'Browse project context saved to this owner workspace.' },
  status: { title: 'System status', icon: Activity, detail: 'Signals available to this browser. Not a full system diagnostic.' },
  settings: { title: 'Settings', icon: Settings2, detail: 'Fine-tune projection, voice, and security controls.' },
} satisfies Record<WorkspaceView, { title: string; icon: typeof X; detail: string }>;

type ViewProps = {
  ownerPaired: boolean;
  currentView: string;
  initialProjectId?: string | null;
  setView: (id: string) => void;
  messages: ChatMessage[];
  onOpenConversation?: (id: string) => void;
  onNewConversation?: () => void;
  onOpenWorkspaceMemory?: () => void;
  coreStatus?: CoreStatus;
  hologramIntensity?: number;
  setHologramIntensity?: (val: number) => void;
  soundEnabled?: boolean;
  setSoundEnabled?: (val: boolean) => void;
  themeColor?: string;
  setThemeColor?: (val: string) => void;
  speechRate?: number;
  setSpeechRate?: (val: number) => void;
  strictSecurity?: boolean;
  setStrictSecurity?: (val: boolean) => void;
  triggerBarnDoor?: () => void;
  triggerCleanSlate?: () => void;
  cvEnabled?: boolean;
  setCvEnabled?: (val: boolean) => void;
};

function displayDate(time: number) {
  const date = new Date(time);
  return Number.isFinite(date.valueOf()) && time > 0 ? date.toLocaleString() : 'Date unavailable';
}

function objectRow(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}
function isHistoryItem(value: unknown): value is HistoryItem {
  return objectRow(value) && typeof value.id === 'string' && typeof value.title === 'string'
    && typeof value.updatedAt === 'number' && typeof value.messageCount === 'number';
}
function isProject(value: unknown): value is ProjectContext {
  return objectRow(value) && typeof value.id === 'string' && typeof value.name === 'string'
    && typeof value.description === 'string' && typeof value.status === 'string'
    && typeof value.updatedAt === 'number' && Array.isArray(value.tags) && value.tags.every(tag => typeof tag === 'string');
}
function useOwnerIndex<T>(url: string, valid: (item: unknown) => item is T) {
  const [result, setResult] = useState<{ state: 'loading' | 'ready' | 'error'; items: T[] }>({ state: 'loading', items: [] });
  useEffect(() => {
    const controller = new AbortController();
    const load = async () => {
      try {
        const response = await ownerWorkspaceFetch(url, { signal: controller.signal });
        if (!response.ok) throw new Error('Index unavailable');
        const items: unknown = await response.json();
        if (!Array.isArray(items)) throw new Error('Unexpected index format');
        if (!controller.signal.aborted) setResult({ state: 'ready', items: items.filter(valid) });
      } catch {
        if (!controller.signal.aborted) setResult({ state: 'error', items: [] });
      }
    };
    void load();
    return () => controller.abort();
  }, [url, valid]);
  return result;
}

function Empty({ children }: { children: ReactNode }) {
  return <div className="advis-workspace-empty">{children}</div>;
}

function HistorySurface({ onOpen, onNew }: { onOpen?: (id: string) => void; onNew?: () => void }) {
  const { state, items } = useOwnerIndex('/api/history?mode=list', isHistoryItem);
  return <div className="advis-workspace-stack">
    <div className="advis-workspace-toolbar">
      <h3>Conversation archive</h3>
      {onNew && <button type="button" className="advis-workspace-button" onClick={onNew}>New chat</button>}
    </div>
    {state === 'loading' ? <p role="status">Loading saved conversations…</p> :
      state === 'error' ? <Empty>Could not load saved conversations. Close this tab and try again.</Empty> :
      !items.length ? <Empty>No saved conversations yet.</Empty> :
      <ul className="advis-workspace-list" aria-label="Saved conversations">
        {items.map(item => <li key={item.id}>
          <button type="button" className="advis-workspace-row" disabled={!onOpen} onClick={() => onOpen?.(item.id)}>
            <span><strong>{item.title}</strong><small>{displayDate(item.updatedAt)}</small></span>
            <span className="advis-workspace-trail">{item.messageCount} messages <ArrowUpRight size={15} aria-hidden="true" /></span>
          </button>
        </li>)}
      </ul>}
  </div>;
}

function ProjectSurface({ initialProjectId }: { initialProjectId?: string | null }) {
  const { state, items } = useOwnerIndex('/api/projects', isProject);
  const [expanded, setExpanded] = useState<string | null>(initialProjectId ?? null);
  const prefix = useId();
  if (state === 'loading') return <p role="status">Loading saved projects…</p>;
  if (state === 'error') return <Empty>Could not load projects. Close this tab and try again.</Empty>;
  if (!items.length) return <Empty>No projects are saved in this owner workspace.</Empty>;
  return <ul className="advis-workspace-list" aria-label="Saved projects">
    {items.map((item, index) => {
      const open = expanded === item.id;
      const detail = prefix + '-' + index;
      return <li key={item.id} className="advis-workspace-expandable" data-expanded={open}>
        <button type="button" className="advis-workspace-row" aria-expanded={open} aria-controls={detail}
          onClick={() => setExpanded(current => current === item.id ? null : item.id)}>
          <span><strong>{item.name}</strong><small>{displayDate(item.updatedAt)}</small></span>
          <span className="advis-workspace-trail">{item.status?.toLowerCase() || 'Status unavailable'} <ChevronDown size={16} aria-hidden="true" /></span>
        </button>
        <div id={detail} className="advis-workspace-disclosure" inert={!open} aria-hidden={!open}>
          <div><div className="advis-workspace-detail">
            <p>{item.description || 'No description was saved.'}</p>
            {!!item.tags?.length && <ul className="advis-workspace-tags" aria-label="Tags">{item.tags.map((tag, i) => <li key={i}>{tag}</li>)}</ul>}
          </div></div>
        </div>
      </li>;
    })}
  </ul>;
}

function MemorySurface({ messages, onOpen }: { messages: ChatMessage[]; onOpen?: () => void }) {
  return <div className="advis-workspace-stack">
    {onOpen && <div className="advis-workspace-toolbar">
      <h3>Saved workspace memory</h3>
      <button type="button" className="advis-workspace-button" onClick={onOpen}>Open memory editor <ArrowUpRight size={15} aria-hidden="true" /></button>
    </div>}
    <section className="advis-workspace-card" aria-labelledby="advis-memory-thread">
      <h3 id="advis-memory-thread">Recent conversation context</h3>
      <p className="advis-workspace-note">Preview of this chat only. These turns are not saved memory entries.</p>
      {messages.length ? <ul className="advis-workspace-list advis-memory-preview">
        {messages.slice(-5).reverse().map((item, i) => <li key={messages.length - i}>
          <div><strong>{item.role === 'user' ? 'You' : 'ADVIS'}</strong><small>{displayDate(item.timestamp)}</small></div>
          <p>{item.content.length > 160 ? item.content.slice(0, 160) + '…' : item.content}</p>
        </li>)}
      </ul> : <Empty>No turns in this conversation yet.</Empty>}
    </section>
  </div>;
}

interface BrowserSignals {
  online: boolean; latency: number | null; cores: number | null; memory: number | null; heap: number | null;
}
function readBrowserSignals(): BrowserSignals {
  const browser = navigator as Navigator & { deviceMemory?: number; connection?: EventTarget & { rtt?: number } };
  const valid = (value: unknown) => typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null;
  const heap = (performance as Performance & { memory?: { usedJSHeapSize: number; jsHeapSizeLimit: number } }).memory;
  const used = heap?.usedJSHeapSize;
  const limit = valid(heap?.jsHeapSizeLimit);
  return { online: browser.onLine, latency: valid(browser.connection?.rtt), cores: valid(browser.hardwareConcurrency),
    memory: valid(browser.deviceMemory),
    heap: typeof used === 'number' && Number.isFinite(used) && used >= 0 && limit
      ? Math.round(Math.min(1, used / limit) * 100) : null };
}

function StatusSurface({ model }: { model?: CoreStatus }) {
  const [signals, setSignals] = useState(readBrowserSignals);
  const [battery, setBattery] = useState<{ percent: number; charging: boolean } | null>(null);
  const [microphone, setMicrophone] = useState<PermissionState | null>(null);
  useEffect(() => {
    const update = () => setSignals(readBrowserSignals());
    const connection = (navigator as Navigator & { connection?: EventTarget }).connection;
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    connection?.addEventListener('change', update);
    type Battery = EventTarget & { level: number; charging: boolean };
    const browser = navigator as Navigator & { getBattery?: () => Promise<Battery> };
    let stopped = false;
    let device: Battery | undefined;
    let permission: PermissionStatus | undefined;
    const readMic = () => setMicrophone(permission?.state ?? null);
    navigator.permissions?.query({ name: 'microphone' as PermissionName }).then(value => {
      if (stopped) return;
      permission = value;
      readMic();
      permission.addEventListener('change', readMic);
    }).catch(() => { /* Unsupported permission queries remain unavailable. */ });
    const read = () => {
      const level = device?.level;
      if (typeof level === 'number' && Number.isFinite(level) && level >= 0 && level <= 1) setBattery({ percent: Math.round(level * 100), charging: device?.charging === true });
      else setBattery(null);
    };
    browser.getBattery?.().then(value => {
      if (stopped) return;
      device = value;
      read();
      device.addEventListener('levelchange', read);
      device.addEventListener('chargingchange', read);
    }).catch(() => { /* Unsupported battery telemetry stays unavailable. */ });
    return () => {
      stopped = true;
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
      connection?.removeEventListener('change', update);
      device?.removeEventListener('levelchange', read);
      device?.removeEventListener('chargingchange', read);
      permission?.removeEventListener('change', readMic);
    };
  }, []);
  return <dl className="advis-workspace-metrics">
    <div className="advis-workspace-card"><dt>Browser connection</dt>
      <dd className="advis-workspace-signal" data-online={signals.online}><i aria-hidden="true" />{signals.online ? 'Online' : 'Offline'}</dd></div>
    <div className="advis-workspace-card"><dt>Assistant model</dt><dd>{model ? coreStatusText[model] : 'Status unavailable'}</dd></div>
    <div className="advis-workspace-card"><dt>Estimated connection latency</dt><dd>{signals.latency === null ? 'Unavailable' : signals.latency + ' ms'}</dd></div>
    <div className="advis-workspace-card"><dt>Battery</dt><dd>{battery === null ? 'Unavailable' : battery.percent + '%' + (battery.charging ? ' · Charging' : '')}</dd></div>
    <div className="advis-workspace-card"><dt>Microphone permission</dt><dd>{microphone === 'granted' ? 'Allowed' : microphone === 'denied' ? 'Denied' : microphone === 'prompt' ? 'Not requested' : 'Unavailable'}</dd></div>
    <div className="advis-workspace-card"><dt>Browser heap usage</dt><dd>{signals.heap === null ? 'Unavailable' : signals.heap + '%'}</dd></div>
    <div className="advis-workspace-card"><dt>Logical processors</dt><dd>{signals.cores ?? 'Unavailable'}</dd></div>
    <div className="advis-workspace-card"><dt>Approximate device memory</dt><dd>{signals.memory === null ? 'Unavailable' : signals.memory + ' GB'}</dd></div>
  </dl>;
}

function Setting({ label, detail, children }: { label: string; detail: string; children: (labelId: string, detailId: string) => ReactNode }) {
  const id = useId();
  return <div className="advis-workspace-setting">
    <div><strong id={id + '-label'}>{label}</strong><p id={id + '-detail'}>{detail}</p></div>
    <div className="advis-workspace-setting-control">{children(id + '-label', id + '-detail')}</div>
  </div>;
}

function SettingSwitch({ checked, onChange, labelId, detailId }: {
  checked: boolean; onChange?: (checked: boolean) => void; labelId: string; detailId: string;
}) {
  return <button type="button" role="switch" className="advis-workspace-switch" aria-checked={checked}
    aria-labelledby={labelId} aria-describedby={detailId} disabled={!onChange}
    onClick={() => onChange?.(!checked)}><i aria-hidden="true" /></button>;
}

const colorChoices = [
  { hex: '#22d3ee', label: 'Stark Blue' }, { hex: '#fb923c', label: 'Arc Reactor Orange' }, { hex: '#ef4444', label: 'Stealth Red' },
];
function SettingsSurface({
  hologramIntensity = 1, setHologramIntensity, soundEnabled = true, setSoundEnabled,
  themeColor, setThemeColor, speechRate = 1.05, setSpeechRate,
  strictSecurity = false, setStrictSecurity, triggerBarnDoor, triggerCleanSlate, cvEnabled, setCvEnabled,
}: ViewProps) {
  return <div className="advis-workspace-stack">
    <section className="advis-workspace-card advis-workspace-setting-group" aria-label="Projection">
      <h3>Projection</h3>
      <Setting label="Hologram color" detail="Select an ambient color for the console.">{(labelId, detailId) =>
        <div className="advis-workspace-swatches" role="group" aria-labelledby={labelId} aria-describedby={detailId}>
          {colorChoices.map(({ hex, label }) => <button key={hex} type="button" aria-label={label} title={label}
            className="advis-workspace-swatch" disabled={!setThemeColor} aria-pressed={themeColor === hex}
            onClick={() => setThemeColor?.(hex)}><i aria-hidden="true" style={{ backgroundColor: hex }} /></button>)}
        </div>}
      </Setting>
      <Setting label="Hologram intensity" detail="Adjust projection emission and bloom.">{(labelId, detailId) =>
        <div className="advis-workspace-range"><input type="range" aria-labelledby={labelId} aria-describedby={detailId}
          min="0" max="200" value={Math.round(hologramIntensity * 100)} disabled={!setHologramIntensity}
          onChange={event => setHologramIntensity?.(Number(event.target.value) / 100)} />
          <span aria-hidden="true">{Math.round(hologramIntensity * 100)}%</span></div>}
      </Setting>
    </section>
    <section className="advis-workspace-card advis-workspace-setting-group" aria-label="Voice">
      <h3>Voice</h3>
      <Setting label="Voice feedback" detail="Play spoken responses when supported.">{(labelId, detailId) =>
        <SettingSwitch checked={soundEnabled} onChange={setSoundEnabled} labelId={labelId} detailId={detailId} />}
      </Setting>
      <Setting label="Speech rate" detail="Set the speed of ADVIS voice output.">{(labelId, detailId) =>
        <div className="advis-workspace-range"><input type="range" aria-labelledby={labelId} aria-describedby={detailId}
          min=".8" max="1.2" step=".05" value={speechRate} disabled={!setSpeechRate}
          onChange={event => setSpeechRate?.(Number(event.target.value))} />
          <span aria-hidden="true">{speechRate.toFixed(2)}×</span></div>}
      </Setting>
    </section>
    <section className="advis-workspace-card advis-workspace-setting-group" aria-label="Camera and security">
      <h3>Camera and security</h3>
      <Setting label="Computer vision hand tracking" detail="Use the camera for hand gestures when permitted.">{(labelId, detailId) =>
        <SettingSwitch checked={!!cvEnabled} onChange={setCvEnabled} labelId={labelId} detailId={detailId} />}
      </Setting>
      <Setting label="Strict security mode" detail="Ask for an extra confirmation before sensitive commands.">{(labelId, detailId) =>
        <SettingSwitch checked={strictSecurity} onChange={setStrictSecurity} labelId={labelId} detailId={detailId} />}
      </Setting>
    </section>
    <section className="advis-workspace-card advis-workspace-setting-group advis-workspace-danger" aria-label="Critical protocols">
      <h3>Critical protocols</h3>
      <Setting label="Clean Slate" detail="Remove conversational records.">{() =>
        <button type="button" className="advis-workspace-button" disabled={!triggerCleanSlate} onClick={triggerCleanSlate}>Initiate</button>}
      </Setting>
      <Setting label="Barn Door" detail="Lock down console access.">{() =>
        <button type="button" className="advis-workspace-button" disabled={!triggerBarnDoor} onClick={triggerBarnDoor}>Lockdown</button>}
      </Setting>
    </section>
  </div>;
}

export function ViewModal(props: ViewProps) {
  const { currentView, ownerPaired, setView } = props;
  const supported = Object.prototype.hasOwnProperty.call(viewInfo, currentView);
  const sheetRef = useRef<HTMLElement>(null);
  useWorkspaceSheetFocus(sheetRef, supported);
  if (!supported) return null;
  const view = currentView as WorkspaceView;
  const info = viewInfo[view];
  const close = () => setView('home');
  const ownerRequired = !ownerPaired && (view === 'history' || view === 'memory' || view === 'projects');
  return <div className="advis-workspace-scrim fixed inset-0 z-40 grid place-items-center p-2.5 sm:p-8 pointer-events-auto">
    {ownerRequired ? <section ref={sheetRef} onKeyDown={event => handleWorkspaceSheetKey(event, close)} tabIndex={-1} key="owner-gate" role="dialog" aria-modal="true" aria-labelledby="advis-workspace-gate"
      data-advis-motion-panel="workspace" data-advis-surface="owner-gate" className="advis-sheet advis-workspace-sheet w-full max-w-md">
      <header className="advis-sheet-header advis-workspace-heading">
        <info.icon size={23} aria-hidden="true" />
        <h2 id="advis-workspace-gate">Owner workspace required</h2>
      </header>
      <div className="advis-workspace-body advis-workspace-stack">
        <p>Open the one-time owner setup link from your local ADVIS terminal to access history, memory, or projects.</p>
        <button data-advis-sheet-initial type="button" className="advis-workspace-button justify-self-start" onClick={close}>Back to console</button>
      </div>
    </section> : <section ref={sheetRef} onKeyDown={event => handleWorkspaceSheetKey(event, close)} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="advis-workspace-title"
      data-advis-motion-panel="workspace" data-advis-surface={view}
      className="advis-sheet advis-workspace-sheet w-full max-w-4xl max-h-full flex flex-col overflow-hidden">
      <header className="advis-sheet-header advis-workspace-heading">
        <info.icon size={23} aria-hidden="true" />
        <div><h2 id="advis-workspace-title">{info.title}</h2><p>{info.detail}</p></div>
        <button data-advis-sheet-initial type="button" aria-label={`Close ${view}`} onClick={close} className="advis-icon-button"><X size={20} aria-hidden="true" /></button>
      </header>
      <div key={view} className="advis-workspace-body custom-scrollbar" data-advis-subview={view}>
        {view === 'memory' && <MemorySurface messages={props.messages} onOpen={props.onOpenWorkspaceMemory} />}
        {view === 'history' && <HistorySurface onOpen={props.onOpenConversation} onNew={props.onNewConversation} />}
        {view === 'projects' && <ProjectSurface initialProjectId={props.initialProjectId} />}
        {view === 'status' && <StatusSurface model={props.coreStatus} />}
        {view === 'settings' && <SettingsSurface {...props} />}
      </div>
    </section>}
  </div>;
}
