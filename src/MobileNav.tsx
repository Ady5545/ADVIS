import { AdvisWordmark, menuItems } from './Sidebar';

export function MobileNav({ currentView, setView }: { currentView: string, setView: (id: string) => void }) {
  return (
    <nav aria-label="Main navigation" className="advis-mobile-nav">
      <AdvisWordmark />
      <div className="advis-mobile-destinations">
        {menuItems.map(item => (
          <button type="button" key={item.id} onClick={() => setView(item.id)}
            aria-current={currentView === item.id ? 'page' : undefined} className="advis-nav-item">
            <item.icon size={17} aria-hidden="true" /><span>{item.label}</span>
          </button>
        ))}
      </div>
    </nav>
  );
}
