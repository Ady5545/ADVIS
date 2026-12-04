import { Fingerprint, ScanLine } from 'lucide-react';
import type { SystemState } from './App';

const stateLabels: Record<SystemState, string> = {
  BOOTING: 'Initializing interface', CONNECTING: 'Connecting', ONLINE: 'Awaiting your command',
  ONLINE_ACTIVE: 'Ready for your next command', LISTENING: 'Listening', THINKING: 'Thinking',
  SEARCHING: 'Searching', ANALYZING: 'Analyzing', SPEAKING: 'Speaking',
  OFFLINE: 'Offline', ERROR: 'Attention required',
};

/** Read-only status follows the composer as its content grows. */
export function HomeCoreStatus({ systemState }: { systemState: SystemState }) {
  return <div className="hud-core-caption" data-state={systemState}>
    <p className="hud-core-name"><span /> ADVIS CORE <span /></p>
    <p className="hud-core-state">{stateLabels[systemState]}</p>
  </div>;
}

export function HomeHud({ ownerPaired }: { ownerPaired: boolean }) {
  return <>
    <div className="hud-console-frame" aria-hidden="true"><i /><i /><i /><i /></div>
    <header className="hud-masthead">
      <div className="hud-identity">
        <span className="hud-monogram" aria-hidden="true"><ScanLine size={22} /></span>
        <div><h1>A.D.V.I.S.</h1><p>Ady’s Virtual Intelligence System</p></div>
      </div>
      <span className="hud-interface-label">Spatial operating interface</span>
      <div className="hud-workspace-label"><Fingerprint size={17} aria-hidden="true" />
        <span>{ownerPaired ? 'Local owner workspace' : 'Browser workspace'}</span>
      </div>
    </header>
  </>;
}
