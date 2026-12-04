import React from 'react';
import { Home, BrainCircuit, History, FolderOpen, MonitorSmartphone, Settings2, Activity } from 'lucide-react';

export const menuItems = [
  { id: 'home', icon: Home, label: 'Home', mobileLabel: 'Home' },
  { id: 'memory', icon: BrainCircuit, label: 'Memory Core', mobileLabel: 'Memory' },
  { id: 'history', icon: History, label: 'History', mobileLabel: 'History' },
  { id: 'projects', icon: FolderOpen, label: 'Projects', mobileLabel: 'Projects' },
  { id: 'devices', icon: MonitorSmartphone, label: 'Devices', mobileLabel: 'Devices' },
  { id: 'status', icon: Activity, label: 'System status', mobileLabel: 'Status' },
  { id: 'settings', icon: Settings2, label: 'Settings', mobileLabel: 'Settings' },
];

export function Sidebar({ currentView, setView }: { currentView: string, setView: (id: string) => void }) {
  return (
    <aside className="hud-sidebar flex flex-col pointer-events-auto shrink-0 z-10">
      <p className="hud-nav-label" aria-hidden="true">Modules</p>

      <nav aria-label="Primary navigation" className="flex shrink-0 flex-col gap-1.5">
        {menuItems.map(item => {
          const isActive = currentView === item.id;
          return (
            <button
              type="button"
              key={item.id}
              onClick={() => setView(item.id)}
              onFocus={event => event.currentTarget.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'auto' })}
              aria-current={isActive ? 'page' : undefined}
              aria-label={item.label}
              title={item.label}
              className={`hud-nav-button flex min-h-11 items-center gap-3 rounded-lg border px-3 py-2.5 text-left transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300 ${
                isActive ? 'border-cyan-400/30 bg-cyan-400/10 text-[var(--advis-ink)]' : 'border-transparent text-[var(--advis-muted)] hover:border-cyan-400/15 hover:bg-cyan-400/5 hover:text-[var(--advis-ink)]'
              }`}
            >
              <item.icon size={18} aria-hidden="true" className={isActive ? 'shrink-0 text-cyan-300' : 'shrink-0'} />
              <span className="text-sm font-medium">{item.mobileLabel}</span>
            </button>
          );
        })}
      </nav>
    </aside>
  );
}
