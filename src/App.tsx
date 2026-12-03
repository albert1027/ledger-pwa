import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { BottomNav, type AppTab } from './components/BottomNav';
import { TopBar, type SyncStatus } from './components/TopBar';
import {
  TransactionModal,
  type TransactionModalInitial,
} from './components/TransactionModal';
import {
  DEFAULT_EXCHANGE_RATES_STATE,
  DEFAULT_GITHUB_SYNC_CONFIG,
  SETTING_KEYS,
  addSubcategoryToCategory,
  buildBackupPayload,
  bulkImportBackup,
  clearAllLocalData,
  db,
  ensureSeeded,
  getInitialPreferences,
  saveCategories,
  setSetting,
  softDeleteTransaction,
  upsertTransaction,
} from './db';
import { AnalyticsPage } from './pages/AnalyticsPage';
import { CalendarPage } from './pages/CalendarPage';
import { LedgerPage } from './pages/LedgerPage';
import { SettingsPage } from './pages/SettingsPage';
import { exportTransactionsToCsv } from './services/analytics';
import { fetchLiveRates, getEffectiveRates } from './services/currency';
import { getCurrentMonthString, getTodayString } from './services/date';
import {
  areLedgerPayloadsEqual,
  mergeLedgerData,
  syncWithGitHub,
} from './services/githubSync';
import type {
  Category,
  Currency,
  ExchangeRatesState,
  GitHubSyncConfig,
  LedgerBackupPayload,
  Transaction,
  TransactionType,
} from './types/ledger';

const TAB_TITLES: Record<AppTab, string> = {
  calendar: 'Calendar',
  analytics: 'Analytics',
  ledger: 'Ledger',
  settings: 'Settings',
};

export function App() {
  const [ready, setReady] = useState(false);
  const [activeTab, setActiveTab] = useState<AppTab>('calendar');
  const [currentMonth, setCurrentMonth] = useState(getCurrentMonthString());
  const [selectedDate, setSelectedDate] = useState(getTodayString());

  const [displayCurrency, setDisplayCurrency] = useState<Currency>('CAD');
  const [entryCurrency, setEntryCurrency] = useState<Currency>('CAD');
  const [exchangeRates, setExchangeRates] = useState<ExchangeRatesState>(
    DEFAULT_EXCHANGE_RATES_STATE,
  );
  const [githubConfig, setGithubConfig] = useState<GitHubSyncConfig>(
    DEFAULT_GITHUB_SYNC_CONFIG,
  );
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [dirtySinceSync, setDirtySinceSync] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [syncError, setSyncError] = useState(false);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);

  const githubConfigRef = useRef<GitHubSyncConfig>(DEFAULT_GITHUB_SYNC_CONFIG);
  const dirtySinceSyncRef = useRef(false);
  const syncInFlightRef = useRef(false);
  const pendingSyncRef = useRef(false);
  const lastSyncCheckMsRef = useRef(0);

  githubConfigRef.current = githubConfig;
  dirtySinceSyncRef.current = dirtySinceSync;

  const [modalOpen, setModalOpen] = useState(false);
  const [modalInitial, setModalInitial] =
    useState<TransactionModalInitial | null>(null);

  const transactions =
    useLiveQuery(() => db.transactions.toArray(), [], []) ?? [];
  const categories =
    useLiveQuery(() => db.categories.orderBy('order').toArray(), [], []) ?? [];

  const rates = useMemo(
    () => getEffectiveRates(exchangeRates),
    [exchangeRates],
  );

  const refreshLiveRates = useCallback(async () => {
    const res = await fetchLiveRates();
    setExchangeRates((prev) => {
      const next: ExchangeRatesState = {
        ...prev,
        liveRates: res.rates,
        liveUpdatedAt: res.updatedAt,
      };
      void setSetting(SETTING_KEYS.EXCHANGE_RATES, next);
      return next;
    });
  }, []);

  // Initialize DB, preferences, live rates (if stale > 12h), and iOS Shortcuts URL quick-add
  useEffect(() => {
    let cancelled = false;
    (async () => {
      await ensureSeeded();
      const prefs = await getInitialPreferences();
      if (cancelled) return;

      setDisplayCurrency(prefs.displayCurrency);
      setEntryCurrency(prefs.entryCurrency);
      setExchangeRates(prefs.exchangeRates);
      setGithubConfig(prefs.githubSync);
      setLastSyncedAt(prefs.lastSyncedAt);
      setDirtySinceSync(prefs.dirtySinceSync);
      setReady(true);

      // Refresh live exchange rates in background if stale (> 12 hours)
      const lastRateTime = prefs.exchangeRates.liveUpdatedAt
        ? Date.parse(prefs.exchangeRates.liveUpdatedAt)
        : 0;
      if (Date.now() - lastRateTime > 12 * 3600 * 1000) {
        fetchLiveRates()
          .then((res) => {
            if (cancelled) return;
            const next: ExchangeRatesState = {
              ...prefs.exchangeRates,
              liveRates: res.rates,
              liveUpdatedAt: res.updatedAt,
            };
            setExchangeRates(next);
            void setSetting(SETTING_KEYS.EXCHANGE_RATES, next);
          })
          .catch(() => {
            // Keep cached/default rates quietly when offline
          });
      }

      // Check URL Shortcut parameters: ?add=1&amount=12.5&currency=CAD&note=Coffee
      const params = new URLSearchParams(window.location.search);
      if (params.get('add') === '1') {
        const amt = Number(params.get('amount') || '');
        const curParam = params.get('currency')?.toUpperCase();
        const cur: Currency | undefined =
          curParam === 'CAD' || curParam === 'CNY' || curParam === 'USD'
            ? curParam
            : undefined;
        const typeParam = params.get('type');
        const txType: TransactionType | undefined =
          typeParam === 'income' || typeParam === 'expense'
            ? typeParam
            : undefined;
        const dateParam = params.get('date');
        const targetDate =
          dateParam && /^\d{4}-\d{2}-\d{2}$/.test(dateParam)
            ? dateParam
            : getTodayString();

        setSelectedDate(targetDate);
        setCurrentMonth(targetDate.slice(0, 7));
        setModalInitial({
          mode: 'add',
          date: targetDate,
          prefill: {
            type: txType,
            amount: Number.isFinite(amt) && amt > 0 ? amt : undefined,
            currency: cur,
            categoryId: params.get('category') || undefined,
            subcategory: params.get('subcategory') || undefined,
            note: params.get('note') || undefined,
          },
        });
        setModalOpen(true);
        window.history.replaceState({}, '', window.location.pathname);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  const performSync = useCallback(
    async (
      cfgOverride?: GitHubSyncConfig,
      options?: { silent?: boolean },
    ) => {
      const cfg = cfgOverride ?? githubConfigRef.current;
      if (!cfg.owner.trim() || !cfg.repo.trim() || !cfg.token.trim()) {
        if (!options?.silent) {
          setActiveTab('settings');
          setSyncMessage(
            'Enter your private repo details and token to enable sync.',
          );
        }
        return;
      }

      if (syncInFlightRef.current) {
        pendingSyncRef.current = true;
        return;
      }

      syncInFlightRef.current = true;
      setSyncing(true);
      setSyncError(false);

      let keepSyncing = false;
      try {
        const localSnapshot = await buildBackupPayload();
        const result = await syncWithGitHub(cfg, localSnapshot);
        const latestLocal = await buildBackupPayload();

        if (!areLedgerPayloadsEqual(localSnapshot, latestLocal)) {
          // Preserve edits made while sync request was in flight and queue a push
          const safeMerged = mergeLedgerData(latestLocal, result.mergedPayload);
          await bulkImportBackup(safeMerged, 'replace', true);
          setDirtySinceSync(true);
          pendingSyncRef.current = true;
        } else {
          if (result.pulledChanges) {
            await bulkImportBackup(result.mergedPayload, 'replace', false);
          }
          await setSetting(SETTING_KEYS.LAST_SYNCED_AT, result.syncedAt);
          await setSetting(SETTING_KEYS.DIRTY_SINCE_SYNC, false);
          setLastSyncedAt(result.syncedAt);
          setDirtySinceSync(false);
          lastSyncCheckMsRef.current = Date.now();

          if (result.createdRemote) {
            setSyncMessage(
              `Created ${cfg.path} with ${result.totalTransactions} records.`,
            );
          } else if (result.pushedChanges && result.pulledChanges) {
            setSyncMessage(
              `Merged & synced ${result.totalTransactions} records with ${cfg.owner}/${cfg.repo}.`,
            );
          } else if (result.pushedChanges) {
            setSyncMessage(
              `Pushed ${result.totalTransactions} records to ${cfg.owner}/${cfg.repo}.`,
            );
          } else if (result.pulledChanges) {
            setSyncMessage(
              `Pulled latest changes (${result.totalTransactions} records) from ${cfg.owner}/${cfg.repo}.`,
            );
          } else {
            setSyncMessage(
              `Already up to date (${result.totalTransactions} records).`,
            );
          }
        }
      } catch (err) {
        setSyncError(true);
        setSyncMessage(
          err instanceof Error ? err.message : 'GitHub sync failed.',
        );
      } finally {
        syncInFlightRef.current = false;
        if (pendingSyncRef.current) {
          pendingSyncRef.current = false;
          keepSyncing = true;
          void performSync(githubConfigRef.current, { silent: true });
        }
        if (!keepSyncing) {
          setSyncing(false);
        }
      }
    },
    [],
  );

  const triggerAutoSync = useCallback(
    (cfgOverride?: GitHubSyncConfig) => {
      const cfg = cfgOverride ?? githubConfigRef.current;
      if (
        cfg.autoSync &&
        cfg.owner.trim() &&
        cfg.repo.trim() &&
        cfg.token.trim() &&
        navigator.onLine
      ) {
        void performSync(cfg, { silent: true });
      }
    },
    [performSync],
  );

  // Automatic cross-device sync (mobile <-> desktop):
  // on startup, returning to foreground, coming back online, and periodic visible polling
  useEffect(() => {
    if (!ready) return;
    if (
      !githubConfig.autoSync ||
      !githubConfig.owner.trim() ||
      !githubConfig.repo.trim() ||
      !githubConfig.token.trim()
    ) {
      return;
    }

    const maybePullLatest = (minIntervalMs: number) => {
      if (!navigator.onLine || syncInFlightRef.current) return;
      const now = Date.now();
      if (
        dirtySinceSyncRef.current ||
        now - lastSyncCheckMsRef.current >= minIntervalMs
      ) {
        void performSync(githubConfigRef.current, { silent: true });
      }
    };

    // Sync immediately once ready / when config becomes active
    maybePullLatest(15_000);

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        maybePullLatest(15_000);
      }
    };
    const handleFocus = () => {
      maybePullLatest(15_000);
    };
    const handleOnline = () => {
      maybePullLatest(0);
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('focus', handleFocus);
    window.addEventListener('online', handleOnline);
    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        maybePullLatest(55_000);
      }
    }, 60_000);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('focus', handleFocus);
      window.removeEventListener('online', handleOnline);
      window.clearInterval(intervalId);
    };
  }, [
    ready,
    githubConfig.autoSync,
    githubConfig.owner,
    githubConfig.repo,
    githubConfig.branch,
    githubConfig.path,
    githubConfig.token,
    performSync,
  ]);

  const handleChangeDisplayCurrency = (c: Currency) => {
    setDisplayCurrency(c);
    void setSetting(SETTING_KEYS.DISPLAY_CURRENCY, c);
  };

  const handleChangeEntryCurrency = (c: Currency) => {
    setEntryCurrency(c);
    void setSetting(SETTING_KEYS.ENTRY_CURRENCY, c);
  };

  const handleSaveTransaction = async (tx: Transaction) => {
    await upsertTransaction(tx);
    setDirtySinceSync(true);
    setSelectedDate(tx.date);
    setCurrentMonth(tx.date.slice(0, 7));
    triggerAutoSync();
  };

  const handleDeleteTransaction = async (id: string) => {
    await softDeleteTransaction(id);
    setDirtySinceSync(true);
    triggerAutoSync();
  };

  const handleOpenAddForDate = (date: string) => {
    setSelectedDate(date);
    setModalInitial({ mode: 'add', date });
    setModalOpen(true);
  };

  const handleOpenEdit = (tx: Transaction) => {
    setModalInitial({ mode: 'edit', date: tx.date, transaction: tx });
    setModalOpen(true);
  };

  const dayTransactionsForModal = useMemo(() => {
    const targetDate = modalInitial?.date ?? selectedDate;
    return transactions
      .filter((tx) => !tx.deleted && tx.date === targetDate)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [transactions, modalInitial, selectedDate]);

  const syncStatus: SyncStatus = syncing
    ? 'syncing'
    : !githubConfig.token.trim()
      ? 'unconfigured'
      : syncError
        ? 'error'
        : dirtySinceSync
          ? 'dirty'
          : 'synced';

  if (!ready) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-400">
        Loading Ledger...
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 pb-24">
      <TopBar
        title={TAB_TITLES[activeTab]}
        displayCurrency={displayCurrency}
        onChangeDisplayCurrency={handleChangeDisplayCurrency}
        syncStatus={syncStatus}
        onSyncClick={() => void performSync()}
      />

      <main className="mx-auto max-w-5xl px-3.5 py-4 sm:px-5">
        {activeTab === 'calendar' && (
          <CalendarPage
            transactions={transactions}
            categories={categories}
            displayCurrency={displayCurrency}
            rates={rates}
            currentMonth={currentMonth}
            selectedDate={selectedDate}
            onChangeMonth={setCurrentMonth}
            onSelectDateAndOpenModal={handleOpenAddForDate}
            onSelectDateOnly={setSelectedDate}
            onEditTransaction={handleOpenEdit}
          />
        )}

        {activeTab === 'analytics' && (
          <AnalyticsPage
            transactions={transactions}
            categories={categories}
            displayCurrency={displayCurrency}
            rates={rates}
            onEditTransaction={handleOpenEdit}
          />
        )}

        {activeTab === 'ledger' && (
          <LedgerPage
            transactions={transactions}
            categories={categories}
            displayCurrency={displayCurrency}
            rates={rates}
            onEditTransaction={handleOpenEdit}
          />
        )}

        {activeTab === 'settings' && (
          <SettingsPage
            categories={categories}
            displayCurrency={displayCurrency}
            entryCurrency={entryCurrency}
            exchangeRates={exchangeRates}
            githubConfig={githubConfig}
            lastSyncedAt={lastSyncedAt}
            dirtySinceSync={dirtySinceSync}
            syncing={syncing}
            syncMessage={syncMessage}
            onChangeDisplayCurrency={handleChangeDisplayCurrency}
            onChangeEntryCurrency={handleChangeEntryCurrency}
            onUpdateExchangeRates={async (next) => {
              setExchangeRates(next);
              await setSetting(SETTING_KEYS.EXCHANGE_RATES, next);
            }}
            onRefreshLiveRates={refreshLiveRates}
            onSaveGitHubConfig={async (cfg) => {
              githubConfigRef.current = cfg;
              setGithubConfig(cfg);
              await setSetting(SETTING_KEYS.GITHUB_SYNC, cfg);
            }}
            onSyncNow={(cfgOverride) => performSync(cfgOverride)}
            onSaveCategories={async (cats: Category[]) => {
              await saveCategories(cats);
              setDirtySinceSync(true);
              triggerAutoSync();
            }}
            onImportBackup={async (
              payload: LedgerBackupPayload,
              mode: 'merge' | 'replace',
            ) => {
              const res = await bulkImportBackup(payload, mode);
              setDirtySinceSync(true);
              triggerAutoSync();
              return res;
            }}
            onExportJson={async () => {
              const payload = await buildBackupPayload();
              const blob = new Blob([JSON.stringify(payload, null, 2)], {
                type: 'application/json',
              });
              const url = URL.createObjectURL(blob);
              const a = document.createElement('a');
              a.href = url;
              a.download = `ledger-backup-${getTodayString()}.json`;
              a.click();
              URL.revokeObjectURL(url);
            }}
            onExportCsv={() => {
              const csv = exportTransactionsToCsv(
                transactions,
                categories,
                displayCurrency,
                rates,
              );
              const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
              const url = URL.createObjectURL(blob);
              const a = document.createElement('a');
              a.href = url;
              a.download = `ledger-all-${getTodayString()}.csv`;
              a.click();
              URL.revokeObjectURL(url);
            }}
            onClearLocalData={async () => {
              await clearAllLocalData();
              setDirtySinceSync(false);
            }}
          />
        )}
      </main>

      <BottomNav
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onAddClick={() => handleOpenAddForDate(getTodayString())}
      />

      <TransactionModal
        open={modalOpen}
        initial={modalInitial}
        categories={categories}
        dayTransactions={dayTransactionsForModal}
        displayCurrency={displayCurrency}
        defaultEntryCurrency={entryCurrency}
        rates={rates}
        onClose={() => setModalOpen(false)}
        onSave={handleSaveTransaction}
        onDelete={handleDeleteTransaction}
        onAddSubcategory={async (catId, sub) => {
          await addSubcategoryToCategory(catId, sub);
          setDirtySinceSync(true);
          triggerAutoSync();
        }}
        onEditExisting={(tx) => handleOpenEdit(tx)}
      />
    </div>
  );
}

export default App;
