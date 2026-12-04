import { Home, BrainCircuit, History, FolderOpen, MonitorSmartphone, Settings2, Activity } from 'lucide-react';

export const menuItems = [
  { id: 'home', icon: Home, label: 'Home' },
  { id: 'memory', icon: BrainCircuit, label: 'Memory core' },
  { id: 'history', icon: History, label: 'History' },
  { id: 'projects', icon: FolderOpen, label: 'Projects' },
  { id: 'devices', icon: MonitorSmartphone, label: 'Devices' },
  { id: 'status', icon: Activity, label: 'System status' },
  { id: 'settings', icon: Settings2, label: 'Settings' },
];

export function AdvisWordmark() {
  return <div className="advis-brand">
    <span className="advis-brand-symbol" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none">
      <path d="M12 3.5 21 12l-9 8.5L3 12 12 3.5Z" stroke="currentColor" strokeWidth="1.4" />
      <path d="m8 14 4-7 4 7M8.8 12.5h6.4" stroke="currentColor" strokeWidth="1.35" strokeLinecap="square" />
    </svg></span>
    <span><strong>ADVIS</strong><small>Personal console</small></span>
  </div>;
}

export function Sidebar({ currentView, setView }: { currentView: string, setView: (id: string) => void }) {
  return <nav className="advis-sidebar" aria-label="Main navigation">
    <AdvisWordmark />
    <div className="advis-navigation">
      {menuItems.map(item => <button type="button" key={item.id} onClick={() => setView(item.id)}
        aria-current={currentView === item.id ? 'page' : undefined} className="advis-nav-item">
        <item.icon size={17} aria-hidden="true" /><span>{item.label}</span>
      </button>)}
    </div>
  </nav>;
}
