import {
  BarChart3,
  CalendarDays,
  ListOrdered,
  Plus,
  Settings,
} from 'lucide-react';

export type AppTab = 'calendar' | 'analytics' | 'ledger' | 'settings';

interface BottomNavProps {
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
  onAddClick: () => void;
}

export function BottomNav({
  activeTab,
  onSelectTab,
  onAddClick,
}: BottomNavProps) {
  const navBtnClass = (tab: AppTab) =>
    `flex flex-col items-center justify-center gap-0.5 py-1.5 text-[11px] font-medium transition-colors ${
      activeTab === tab
        ? 'text-slate-900'
        : 'text-slate-400 hover:text-slate-600'
    }`;

  return (
    <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200/80 bg-white/95 backdrop-blur-md pb-[env(safe-area-inset-bottom)]">
      <div className="mx-auto grid h-16 max-w-5xl grid-cols-5 items-center px-2">
        <button
          type="button"
          onClick={() => onSelectTab('calendar')}
          className={navBtnClass('calendar')}
        >
          <CalendarDays className="h-5 w-5" />
          <span>Calendar</span>
        </button>

        <button
          type="button"
          onClick={() => onSelectTab('analytics')}
          className={navBtnClass('analytics')}
        >
          <BarChart3 className="h-5 w-5" />
          <span>Analytics</span>
        </button>

        <div className="flex justify-center">
          <button
            type="button"
            onClick={onAddClick}
            aria-label="Add transaction"
            className="flex h-12 w-12 -translate-y-2 items-center justify-center rounded-2xl bg-slate-900 text-white shadow-lg shadow-slate-900/20 transition-transform hover:bg-slate-800 active:scale-95"
          >
            <Plus className="h-6 w-6 text-emerald-400" strokeWidth={2.5} />
          </button>
        </div>

        <button
          type="button"
          onClick={() => onSelectTab('ledger')}
          className={navBtnClass('ledger')}
        >
          <ListOrdered className="h-5 w-5" />
          <span>Ledger</span>
        </button>

        <button
          type="button"
          onClick={() => onSelectTab('settings')}
          className={navBtnClass('settings')}
        >
          <Settings className="h-5 w-5" />
          <span>Settings</span>
        </button>
      </div>
    </nav>
  );
}
