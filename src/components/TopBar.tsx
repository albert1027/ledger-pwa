import { RefreshCw } from 'lucide-react';
import { CURRENCIES } from '../services/currency';
import type { Currency } from '../types/ledger';

export type SyncStatus = 'idle' | 'syncing' | 'synced' | 'dirty' | 'error' | 'unconfigured';

interface TopBarProps {
  title: string;
  displayCurrency: Currency;
  onChangeDisplayCurrency: (currency: Currency) => void;
  syncStatus: SyncStatus;
  onSyncClick: () => void;
}

export function TopBar({
  title,
  displayCurrency,
  onChangeDisplayCurrency,
  syncStatus,
  onSyncClick,
}: TopBarProps) {
  const dotClass =
    syncStatus === 'synced'
      ? 'bg-emerald-500'
      : syncStatus === 'dirty'
        ? 'bg-amber-500'
        : syncStatus === 'error'
          ? 'bg-rose-500'
          : 'bg-slate-300';

  const syncTitle =
    syncStatus === 'unconfigured'
      ? 'Configure GitHub Sync in Settings'
      : syncStatus === 'syncing'
        ? 'Syncing with GitHub...'
        : syncStatus === 'dirty'
          ? 'Local changes pending sync — tap to sync'
          : syncStatus === 'error'
            ? 'Last sync failed — tap to retry'
            : 'Synced with GitHub — tap to sync now';

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/90 backdrop-blur-md pt-[env(safe-area-inset-top)]">
      <div className="mx-auto flex h-14 max-w-5xl items-center justify-between px-4">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-900 text-xs font-bold text-emerald-400">
            L
          </div>
          <h1 className="text-base font-semibold tracking-tight text-slate-900">
            {title}
          </h1>
        </div>

        <div className="flex items-center gap-2">
          <div
            className="flex items-center rounded-full bg-slate-100 p-0.5"
            role="group"
            aria-label="Display currency"
          >
            {CURRENCIES.map((c) => {
              const active = c === displayCurrency;
              return (
                <button
                  key={c}
                  type="button"
                  onClick={() => onChangeDisplayCurrency(c)}
                  className={`rounded-full px-2.5 py-1 text-xs font-semibold transition-colors ${
                    active
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  {c}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={onSyncClick}
            title={syncTitle}
            aria-label={syncTitle}
            disabled={syncStatus === 'syncing'}
            className="relative flex h-8 w-8 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-50 active:scale-95 disabled:opacity-60"
          >
            <RefreshCw
              className={`h-4 w-4 ${syncStatus === 'syncing' ? 'animate-spin text-emerald-600' : ''}`}
            />
            <span
              className={`absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full border-2 border-white ${dotClass}`}
            />
          </button>
        </div>
      </div>
    </header>
  );
}
