import { useRef, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Eye,
  EyeOff,
  FolderUp,
  Github,
  Plus,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import { AVAILABLE_ICON_NAMES, CategoryIcon } from '../components/CategoryIcon';
import { CURRENCIES } from '../services/currency';
import { testGitHubConnection } from '../services/githubSync';
import type {
  Category,
  Currency,
  ExchangeRatesState,
  GitHubSyncConfig,
  LedgerBackupPayload,
  TransactionType,
} from '../types/ledger';

interface SettingsPageProps {
  categories: Category[];
  displayCurrency: Currency;
  entryCurrency: Currency;
  exchangeRates: ExchangeRatesState;
  githubConfig: GitHubSyncConfig;
  lastSyncedAt: string | null;
  dirtySinceSync: boolean;
  syncing: boolean;
  syncMessage: string | null;
  onChangeDisplayCurrency: (c: Currency) => void;
  onChangeEntryCurrency: (c: Currency) => void;
  onUpdateExchangeRates: (next: ExchangeRatesState) => Promise<void>;
  onRefreshLiveRates: () => Promise<void>;
  onSaveGitHubConfig: (cfg: GitHubSyncConfig) => Promise<void>;
  onSyncNow: (cfgOverride?: GitHubSyncConfig) => Promise<void>;
  onSaveCategories: (categories: Category[]) => Promise<void>;
  onImportBackup: (
    payload: LedgerBackupPayload,
    mode: 'merge' | 'replace',
  ) => Promise<{ importedTransactions: number; importedCategories: number }>;
  onExportJson: () => Promise<void>;
  onExportCsv: () => void;
  onClearLocalData: () => Promise<void>;
}

const COLOR_SWATCHES = [
  '#10B981',
  '#F97316',
  '#3B82F6',
  '#6366F1',
  '#8B5CF6',
  '#EC4899',
  '#0EA5E9',
  '#F59E0B',
  '#EF4444',
  '#14B8A6',
  '#64748B',
];

export function SettingsPage({
  categories,
  displayCurrency,
  entryCurrency,
  exchangeRates,
  githubConfig,
  lastSyncedAt,
  dirtySinceSync,
  syncing,
  syncMessage,
  onChangeDisplayCurrency,
  onChangeEntryCurrency,
  onUpdateExchangeRates,
  onRefreshLiveRates,
  onSaveGitHubConfig,
  onSyncNow,
  onSaveCategories,
  onImportBackup,
  onExportJson,
  onExportCsv,
  onClearLocalData,
}: SettingsPageProps) {
  const [ghDraft, setGhDraft] = useState<GitHubSyncConfig>(githubConfig);
  const [showToken, setShowToken] = useState(false);
  const [testingGh, setTestingGh] = useState(false);
  const [ghFeedback, setGhFeedback] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);

  const [refreshingRates, setRefreshingRates] = useState(false);
  const [rateFeedback, setRateFeedback] = useState<string | null>(null);
  const [manualCny, setManualCny] = useState(
    String(exchangeRates.manualRates.CNY),
  );
  const [manualUsd, setManualUsd] = useState(
    String(exchangeRates.manualRates.USD),
  );

  const [catType, setCatType] = useState<TransactionType>('expense');
  const [newCatName, setNewCatName] = useState('');
  const [newCatIcon, setNewCatIcon] = useState('Receipt');
  const [newCatColor, setNewCatColor] = useState('#10B981');
  const [subInputs, setSubInputs] = useState<Record<string, string>>({});

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [importMode, setImportMode] = useState<'merge' | 'replace'>('merge');
  const [dataFeedback, setDataFeedback] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);

  const handleSaveGh = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSaveGitHubConfig(ghDraft);
    if (
      ghDraft.autoSync &&
      ghDraft.owner.trim() &&
      ghDraft.repo.trim() &&
      ghDraft.token.trim()
    ) {
      setGhFeedback({
        ok: true,
        text: 'Configuration saved locally. Syncing with GitHub...',
      });
      await onSyncNow(ghDraft);
    } else {
      setGhFeedback({
        ok: true,
        text: 'GitHub sync configuration saved locally.',
      });
    }
  };

  const handleTestGh = async () => {
    setTestingGh(true);
    setGhFeedback(null);
    try {
      await onSaveGitHubConfig(ghDraft);
      const res = await testGitHubConnection(ghDraft);
      setGhFeedback({ ok: res.ok, text: res.message });
    } catch (err) {
      setGhFeedback({
        ok: false,
        text: err instanceof Error ? err.message : 'Connection test failed.',
      });
    } finally {
      setTestingGh(false);
    }
  };

  const handleRefreshRatesClick = async () => {
    setRefreshingRates(true);
    setRateFeedback(null);
    try {
      await onRefreshLiveRates();
      setRateFeedback('Live rates updated.');
    } catch (err) {
      setRateFeedback(
        err instanceof Error ? err.message : 'Failed to fetch live rates.',
      );
    } finally {
      setRefreshingRates(false);
    }
  };

  const handleSaveManualRates = async () => {
    const cny = Number(manualCny);
    const usd = Number(manualUsd);
    if (!Number.isFinite(cny) || cny <= 0 || !Number.isFinite(usd) || usd <= 0) {
      setRateFeedback('Please enter valid positive numbers.');
      return;
    }
    await onUpdateExchangeRates({
      ...exchangeRates,
      manualRates: { CAD: 1, CNY: cny, USD: usd },
    });
    setRateFeedback('Manual rates saved.');
  };

  const filteredCats = categories
    .filter((c) => c.type === catType)
    .sort((a, b) => a.order - b.order);

  const handleAddCategory = async () => {
    const trimmed = newCatName.trim();
    if (!trimmed) return;
    const slug = `${catType}-${trimmed.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${Date.now().toString(36)}`;
    const nextCat: Category = {
      id: slug,
      type: catType,
      name: trimmed,
      icon: newCatIcon,
      color: newCatColor,
      subcategories: ['General'],
      order: filteredCats.length + 1,
      updatedAt: new Date().toISOString(),
    };
    await onSaveCategories([...categories, nextCat]);
    setNewCatName('');
  };

  const handleDeleteCategory = async (id: string) => {
    await onSaveCategories(categories.filter((c) => c.id !== id));
  };

  const handleAddSub = async (catId: string) => {
    const val = (subInputs[catId] ?? '').trim();
    if (!val) return;
    const next = categories.map((c) =>
      c.id === catId && !c.subcategories.includes(val)
        ? {
            ...c,
            subcategories: [...c.subcategories, val],
            updatedAt: new Date().toISOString(),
          }
        : c,
    );
    await onSaveCategories(next);
    setSubInputs((prev) => ({ ...prev, [catId]: '' }));
  };

  const handleRemoveSub = async (catId: string, sub: string) => {
    const next = categories.map((c) => {
      if (c.id !== catId) return c;
      const remaining = c.subcategories.filter((s) => s !== sub);
      return {
        ...c,
        subcategories: remaining.length > 0 ? remaining : ['General'],
        updatedAt: new Date().toISOString(),
      };
    });
    await onSaveCategories(next);
  };

  const handleFileImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setDataFeedback(null);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as LedgerBackupPayload;
      if (!Array.isArray(parsed.transactions)) {
        throw new Error('Invalid backup JSON: missing transactions array.');
      }
      const res = await onImportBackup(parsed, importMode);
      setDataFeedback(
        `Imported ${res.importedTransactions} transactions and ${res.importedCategories} categories (${importMode}).`,
      );
    } catch (err) {
      setDataFeedback(
        err instanceof Error ? err.message : 'Failed to import JSON file.',
      );
    } finally {
      e.target.value = '';
    }
  };

  return (
    <div className="space-y-5 pb-4">
      {/* 1. Private GitHub Sync */}
      <section className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs space-y-3.5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-900 text-white">
              <Github className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                GitHub Private Repo Sync
              </h2>
              <p className="text-xs text-slate-500">
                Token stays only in this browser&apos;s local IndexedDB.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void onSyncNow()}
            disabled={syncing}
            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
            {syncing ? 'Syncing...' : 'Sync Now'}
          </button>
        </div>

        <div className="rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-600 flex flex-wrap items-center justify-between gap-2">
          <span>
            Last synced:{' '}
            <strong>
              {lastSyncedAt
                ? new Date(lastSyncedAt).toLocaleString()
                : 'Never'}
            </strong>
          </span>
          <span
            className={`font-semibold ${
              dirtySinceSync ? 'text-amber-600' : 'text-emerald-600'
            }`}
          >
            {dirtySinceSync ? 'Pending local edits' : 'Up to date'}
          </span>
        </div>

        {syncMessage && (
          <p className="rounded-xl bg-slate-100 px-3 py-2 text-xs text-slate-700">
            {syncMessage}
          </p>
        )}

        <form onSubmit={handleSaveGh} className="space-y-3">
          <div className="grid grid-cols-2 gap-2.5">
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-slate-500">
                GitHub Owner
              </span>
              <input
                type="text"
                value={ghDraft.owner}
                onChange={(e) =>
                  setGhDraft((d) => ({ ...d, owner: e.target.value }))
                }
                placeholder="albert1027"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-900"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-slate-500">
                Private Repo Name
              </span>
              <input
                type="text"
                value={ghDraft.repo}
                onChange={(e) =>
                  setGhDraft((d) => ({ ...d, repo: e.target.value }))
                }
                placeholder="ledger-data"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-900"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-slate-500">
                Branch
              </span>
              <input
                type="text"
                value={ghDraft.branch}
                onChange={(e) =>
                  setGhDraft((d) => ({ ...d, branch: e.target.value }))
                }
                placeholder="main"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-900"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-slate-500">
                Data File Path
              </span>
              <input
                type="text"
                value={ghDraft.path}
                onChange={(e) =>
                  setGhDraft((d) => ({ ...d, path: e.target.value }))
                }
                placeholder="ledger-data.json"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-900"
              />
            </label>
          </div>

          <label className="block">
            <span className="mb-1 block text-xs font-medium text-slate-500">
              Fine-Grained Personal Access Token (Contents: Read & Write)
            </span>
            <div className="relative">
              <input
                type={showToken ? 'text' : 'password'}
                value={ghDraft.token}
                onChange={(e) =>
                  setGhDraft((d) => ({ ...d, token: e.target.value }))
                }
                placeholder="github_pat_..."
                className="w-full rounded-xl border border-slate-200 py-2 pl-3 pr-9 text-xs text-slate-900"
              />
              <button
                type="button"
                onClick={() => setShowToken((s) => !s)}
                aria-label="Toggle token visibility"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
              >
                {showToken ? (
                  <EyeOff className="h-4 w-4" />
                ) : (
                  <Eye className="h-4 w-4" />
                )}
              </button>
            </div>
          </label>

          <label className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50 px-3 py-2">
            <span className="text-xs font-medium text-slate-700">
              Auto-sync across devices (on launch, foreground &amp; edits)
            </span>
            <input
              type="checkbox"
              checked={ghDraft.autoSync}
              onChange={(e) =>
                setGhDraft((d) => ({ ...d, autoSync: e.target.checked }))
              }
              className="h-4 w-4 accent-slate-900"
            />
          </label>

          <div className="flex flex-wrap gap-2">
            <button
              type="submit"
              className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
            >
              Save Settings
            </button>
            <button
              type="button"
              onClick={() => void handleTestGh()}
              disabled={testingGh}
              className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              {testingGh ? 'Testing...' : 'Test Connection'}
            </button>
          </div>

          {ghFeedback && (
            <p
              className={`rounded-xl px-3 py-2 text-xs font-medium ${
                ghFeedback.ok
                  ? 'bg-emerald-50 text-emerald-700'
                  : 'bg-rose-50 text-rose-600'
              }`}
            >
              {ghFeedback.text}
            </p>
          )}
        </form>
      </section>

      {/* 2. Currency & Exchange Rates */}
      <section className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs space-y-3.5">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Currency & Exchange Rates
            </h2>
            <p className="text-xs text-slate-500">
              Base 1 CAD · Cached locally for offline conversion
            </p>
          </div>
          <button
            type="button"
            onClick={() => void handleRefreshRatesClick()}
            disabled={refreshingRates}
            className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${refreshingRates ? 'animate-spin' : ''}`}
            />
            Refresh Live
          </button>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <span className="mb-1 block text-xs font-medium text-slate-500">
              Display Currency
            </span>
            <div className="grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1">
              {CURRENCIES.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => onChangeDisplayCurrency(c)}
                  className={`rounded-lg py-1.5 text-xs font-semibold ${
                    displayCurrency === c
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-500'
                  }`}
                >
                  {c}
                </button>
              ))}
            </div>
          </div>
          <div>
            <span className="mb-1 block text-xs font-medium text-slate-500">
              Default Entry Currency
            </span>
            <div className="grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1">
              {CURRENCIES.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => onChangeEntryCurrency(c)}
                  className={`rounded-lg py-1.5 text-xs font-semibold ${
                    entryCurrency === c
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-500'
                  }`}
                >
                  {c}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="rounded-xl bg-slate-50 p-3 text-xs text-slate-600 space-y-1 tabular-nums">
          <div>
            Live Rates: <strong>1 CAD = {exchangeRates.liveRates.CNY} CNY</strong>{' '}
            · <strong>1 CAD = {exchangeRates.liveRates.USD} USD</strong>
          </div>
          <div className="text-[11px] text-slate-400">
            Updated:{' '}
            {exchangeRates.liveUpdatedAt
              ? new Date(exchangeRates.liveUpdatedAt).toLocaleString()
              : 'Default offline fallback'}
          </div>
        </div>

        <label className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50 px-3 py-2">
          <span className="text-xs font-medium text-slate-700">
            Use Manual Override Rates
          </span>
          <input
            type="checkbox"
            checked={exchangeRates.useManualOverride}
            onChange={(e) =>
              void onUpdateExchangeRates({
                ...exchangeRates,
                useManualOverride: e.target.checked,
              })
            }
            className="h-4 w-4 accent-slate-900"
          />
        </label>

        {exchangeRates.useManualOverride && (
          <div className="grid grid-cols-3 gap-2 items-end">
            <label className="block">
              <span className="mb-1 block text-[11px] font-medium text-slate-500">
                1 CAD = CNY
              </span>
              <input
                type="number"
                step="0.0001"
                value={manualCny}
                onChange={(e) => setManualCny(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs tabular-nums"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-[11px] font-medium text-slate-500">
                1 CAD = USD
              </span>
              <input
                type="number"
                step="0.0001"
                value={manualUsd}
                onChange={(e) => setManualUsd(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs tabular-nums"
              />
            </label>
            <button
              type="button"
              onClick={() => void handleSaveManualRates()}
              className="rounded-xl bg-slate-900 py-2 text-xs font-semibold text-white hover:bg-slate-800"
            >
              Apply
            </button>
          </div>
        )}

        {rateFeedback && (
          <p className="text-xs font-medium text-emerald-600">{rateFeedback}</p>
        )}
      </section>

      {/* 3. Categories & Subcategories Manager */}
      <section className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs space-y-3.5">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Categories & Subcategories
            </h2>
            <p className="text-xs text-slate-500">
              Customize parent categories and granular subcategories
            </p>
          </div>
          <div className="grid grid-cols-2 rounded-xl bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => setCatType('expense')}
              className={`rounded-lg px-3 py-1 text-xs font-semibold ${
                catType === 'expense'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-500'
              }`}
            >
              Expense
            </button>
            <button
              type="button"
              onClick={() => setCatType('income')}
              className={`rounded-lg px-3 py-1 text-xs font-semibold ${
                catType === 'income'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-500'
              }`}
            >
              Income
            </button>
          </div>
        </div>

        <div className="space-y-2.5">
          {filteredCats.map((cat) => (
            <div
              key={cat.id}
              className="rounded-xl border border-slate-200/70 bg-slate-50/50 p-3 space-y-2"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div
                    className="flex h-7 w-7 items-center justify-center rounded-lg text-white"
                    style={{ backgroundColor: cat.color }}
                  >
                    <CategoryIcon name={cat.icon} className="h-3.5 w-3.5" />
                  </div>
                  <span className="text-xs font-semibold text-slate-900">
                    {cat.name}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => void handleDeleteCategory(cat.id)}
                  title="Delete category"
                  className="text-slate-400 hover:text-rose-600"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {cat.subcategories.map((sub) => (
                  <span
                    key={sub}
                    className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-2.5 py-0.5 text-[11px] font-medium text-slate-600"
                  >
                    {sub}
                    <button
                      type="button"
                      onClick={() => void handleRemoveSub(cat.id, sub)}
                      aria-label={`Remove ${sub}`}
                      className="text-slate-400 hover:text-rose-500"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                ))}
              </div>

              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  placeholder="Add subcategory..."
                  value={subInputs[cat.id] ?? ''}
                  onChange={(e) =>
                    setSubInputs((prev) => ({
                      ...prev,
                      [cat.id]: e.target.value,
                    }))
                  }
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      void handleAddSub(cat.id);
                    }
                  }}
                  className="flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs outline-none"
                />
                <button
                  type="button"
                  onClick={() => void handleAddSub(cat.id)}
                  className="rounded-lg bg-slate-800 px-2.5 py-1 text-xs font-semibold text-white"
                >
                  Add
                </button>
              </div>
            </div>
          ))}
        </div>

        {/* Add New Category */}
        <div className="rounded-xl border border-dashed border-slate-200 p-3 space-y-2.5">
          <span className="block text-xs font-semibold text-slate-700">
            Add New {catType === 'expense' ? 'Expense' : 'Income'} Category
          </span>
          <div className="flex flex-wrap gap-2">
            <input
              type="text"
              placeholder="Category name"
              value={newCatName}
              onChange={(e) => setNewCatName(e.target.value)}
              className="flex-1 min-w-[140px] rounded-xl border border-slate-200 px-3 py-1.5 text-xs"
            />
            <select
              value={newCatIcon}
              onChange={(e) => setNewCatIcon(e.target.value)}
              className="rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs"
            >
              {AVAILABLE_ICON_NAMES.map((ic) => (
                <option key={ic} value={ic}>
                  {ic}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => void handleAddCategory()}
              className="inline-flex items-center gap-1 rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white"
            >
              <Plus className="h-3.5 w-3.5" /> Create
            </button>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {COLOR_SWATCHES.map((col) => (
              <button
                key={col}
                type="button"
                onClick={() => setNewCatColor(col)}
                className={`h-5 w-5 rounded-full border-2 ${
                  newCatColor === col ? 'border-slate-900 scale-110' : 'border-white'
                }`}
                style={{ backgroundColor: col }}
              />
            ))}
          </div>
        </div>
      </section>

      {/* 4. Data Management */}
      <section className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs space-y-3.5">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">
            Data Backup & Migration Import
          </h2>
          <p className="text-xs text-slate-500">
            Import your migrated Pixiu JSON (`migrated_ledger.json`) or export
            backups anytime.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="grid grid-cols-2 rounded-xl bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => setImportMode('merge')}
              className={`rounded-lg px-3 py-1 text-xs font-semibold ${
                importMode === 'merge'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-500'
              }`}
            >
              Merge
            </button>
            <button
              type="button"
              onClick={() => setImportMode('replace')}
              className={`rounded-lg px-3 py-1 text-xs font-semibold ${
                importMode === 'replace'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-500'
              }`}
            >
              Replace All
            </button>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={(e) => void handleFileImport(e)}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
          >
            <FolderUp className="h-3.5 w-3.5" /> Import JSON Backup
          </button>
        </div>

        {dataFeedback && (
          <div className="flex items-center gap-1.5 rounded-xl bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-700">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{dataFeedback}</span>
          </div>
        )}

        <div className="flex flex-wrap gap-2 pt-1">
          <button
            type="button"
            onClick={() => void onExportJson()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Download className="h-3.5 w-3.5" /> Export JSON
          </button>
          <button
            type="button"
            onClick={onExportCsv}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Download className="h-3.5 w-3.5" /> Export CSV
          </button>
          <button
            type="button"
            onClick={() => {
              if (!confirmClear) {
                setConfirmClear(true);
                return;
              }
              void onClearLocalData().then(() => {
                setConfirmClear(false);
                setDataFeedback('Local transactions cleared.');
              });
            }}
            className={`ml-auto inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold ${
              confirmClear
                ? 'bg-rose-600 text-white'
                : 'border border-rose-200 bg-rose-50 text-rose-600'
            }`}
          >
            <Trash2 className="h-3.5 w-3.5" />
            {confirmClear ? 'Confirm Clear All' : 'Clear Local Data'}
          </button>
        </div>
      </section>
    </div>
  );
}
