import React from 'react';
import { ChevronRight } from 'lucide-react';
import { menuItems } from './Sidebar';

export function MobileNav({ currentView, setView }: { currentView: string, setView: (id: string) => void }) {
  return (
    <nav aria-label="Primary navigation" className="hud-mobile-nav lg:hidden absolute inset-x-0 top-0 z-20 border-b border-[var(--advis-line)] bg-[var(--advis-ground)] px-3 py-2 pointer-events-auto">
      <div className="mb-1.5 flex min-h-6 items-center justify-between gap-3">
        <div className="shrink-0 font-mono text-[17px] font-semibold tracking-[0.14em] text-cyan-300">A.D.V.I.S.</div>
        <span aria-hidden="true" className="flex items-center gap-1 text-[11px] text-[var(--advis-muted)] sm:hidden">Swipe to navigate <ChevronRight size={12} /></span>
      </div>
      <div className="flex min-w-0 gap-1.5 overflow-x-auto overscroll-x-contain pb-1.5 [scrollbar-width:thin] [scrollbar-color:var(--advis-line)_transparent] [&::-webkit-scrollbar]:h-1 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-[var(--advis-line)] [&::-webkit-scrollbar-track]:bg-transparent">
        {menuItems.map(item => {
          const isActive = currentView === item.id;
          return (
            <button
              type="button"
              key={item.id}
              onClick={() => setView(item.id)}
              onFocus={event => event.currentTarget.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' })}
              title={item.label}
              aria-label={item.label}
              aria-current={isActive ? 'page' : undefined}
              className={`hud-mobile-route flex min-h-[52px] min-w-[68px] shrink-0 flex-col items-center justify-center gap-1 rounded-lg border px-2 py-1.5 transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-cyan-300 ${
                isActive ? 'border-cyan-400/40 bg-cyan-400/10 text-[var(--advis-ink)]' : 'border-[var(--advis-line)] bg-[var(--advis-surface)] text-[var(--advis-muted)] hover:border-cyan-400/50 hover:text-[var(--advis-ink)]'
              }`}
            >
              <item.icon size={18} aria-hidden="true" className={isActive ? 'text-cyan-300' : ''} />
              <span className="text-[11px] font-medium leading-[14px]">{item.mobileLabel}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
