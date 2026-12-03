import Dexie, { type Table } from 'dexie';
import { DEFAULT_CATEGORIES } from '../data/defaultCategories';
import type {
  Category,
  Currency,
  ExchangeRatesState,
  GitHubSyncConfig,
  LedgerBackupPayload,
  Transaction,
} from '../types/ledger';

export interface SettingRow {
  key: string;
  value: unknown;
}

class PersonalLedgerDB extends Dexie {
  transactions!: Table<Transaction, string>;
  categories!: Table<Category, string>;
  settings!: Table<SettingRow, string>;

  constructor() {
    super('PersonalLedgerDB');
    this.version(1).stores({
      transactions: 'id, date, type, categoryId, currency, updatedAt',
      categories: 'id, type, order',
      settings: 'key',
    });
  }
}

export const db = new PersonalLedgerDB();

export const SETTING_KEYS = {
  DISPLAY_CURRENCY: 'displayCurrency',
  ENTRY_CURRENCY: 'entryCurrency',
  EXCHANGE_RATES: 'exchangeRates',
  GITHUB_SYNC: 'githubSync',
  LAST_SYNCED_AT: 'lastSyncedAt',
  DIRTY_SINCE_SYNC: 'dirtySinceSync',
} as const;

export const DEFAULT_EXCHANGE_RATES_STATE: ExchangeRatesState = {
  base: 'CAD',
  liveRates: { CAD: 1, CNY: 5.1, USD: 0.72 },
  liveUpdatedAt: null,
  useManualOverride: false,
  manualRates: { CAD: 1, CNY: 5.1, USD: 0.72 },
};

export const DEFAULT_GITHUB_SYNC_CONFIG: GitHubSyncConfig = {
  owner: 'albert1027',
  repo: 'ledger-data',
  branch: 'main',
  path: 'ledger-data.json',
  token: '',
  autoSync: true,
};

export async function ensureSeeded(): Promise<void> {
  const count = await db.categories.count();
  if (count === 0) {
    await db.categories.bulkPut(DEFAULT_CATEGORIES);
  }
}

export async function getSetting<T>(key: string, fallback: T): Promise<T> {
  const row = await db.settings.get(key);
  if (!row || row.value === undefined) return fallback;
  return row.value as T;
}

export async function setSetting<T>(key: string, value: T): Promise<void> {
  await db.settings.put({ key, value });
}

export async function upsertTransaction(tx: Transaction): Promise<void> {
  await db.transactions.put(tx);
  await setSetting(SETTING_KEYS.DIRTY_SINCE_SYNC, true);
}

export async function softDeleteTransaction(id: string): Promise<void> {
  const existing = await db.transactions.get(id);
  if (!existing) return;
  await db.transactions.put({
    ...existing,
    deleted: true,
    updatedAt: new Date().toISOString(),
  });
  await setSetting(SETTING_KEYS.DIRTY_SINCE_SYNC, true);
}

export async function saveCategories(categories: Category[]): Promise<void> {
  await db.transaction('rw', db.categories, db.settings, async () => {
    await db.categories.clear();
    await db.categories.bulkPut(categories);
    await db.settings.put({ key: SETTING_KEYS.DIRTY_SINCE_SYNC, value: true });
  });
}

export async function addSubcategoryToCategory(
  categoryId: string,
  subcategory: string,
): Promise<void> {
  const trimmed = subcategory.trim();
  if (!trimmed) return;
  const cat = await db.categories.get(categoryId);
  if (!cat) return;
  if (!cat.subcategories.includes(trimmed)) {
    await db.categories.put({
      ...cat,
      subcategories: [...cat.subcategories, trimmed],
      updatedAt: new Date().toISOString(),
    });
    await setSetting(SETTING_KEYS.DIRTY_SINCE_SYNC, true);
  }
}

export async function buildBackupPayload(): Promise<LedgerBackupPayload> {
  const [categories, transactions] = await Promise.all([
    db.categories.orderBy('order').toArray(),
    db.transactions.toArray(),
  ]);
  return {
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    categories,
    transactions,
  };
}

export async function bulkImportBackup(
  payload: LedgerBackupPayload,
  mode: 'merge' | 'replace',
  markDirty = true,
): Promise<{ importedTransactions: number; importedCategories: number }> {
  const incomingCategories = Array.isArray(payload.categories)
    ? payload.categories
    : [];
  const incomingTransactions = Array.isArray(payload.transactions)
    ? payload.transactions
    : [];

  await db.transaction('rw', db.categories, db.transactions, db.settings, async () => {
    if (mode === 'replace') {
      await db.transactions.clear();
      if (incomingCategories.length > 0) {
        await db.categories.clear();
        await db.categories.bulkPut(incomingCategories);
      } else {
        await db.categories.clear();
        await db.categories.bulkPut(DEFAULT_CATEGORIES);
      }
      if (incomingTransactions.length > 0) {
        await db.transactions.bulkPut(incomingTransactions);
      }
    } else {
      if (incomingCategories.length > 0) {
        await db.categories.bulkPut(incomingCategories);
      }
      if (incomingTransactions.length > 0) {
        await db.transactions.bulkPut(incomingTransactions);
      }
    }
    if (markDirty) {
      await db.settings.put({ key: SETTING_KEYS.DIRTY_SINCE_SYNC, value: true });
    }
  });

  return {
    importedTransactions: incomingTransactions.length,
    importedCategories: incomingCategories.length,
  };
}

export async function clearAllLocalData(): Promise<void> {
  await db.transaction('rw', db.transactions, db.categories, db.settings, async () => {
    await db.transactions.clear();
    await db.categories.clear();
    await db.categories.bulkPut(DEFAULT_CATEGORIES);
    await db.settings.put({ key: SETTING_KEYS.DIRTY_SINCE_SYNC, value: false });
  });
}

export async function getInitialPreferences(): Promise<{
  displayCurrency: Currency;
  entryCurrency: Currency;
  exchangeRates: ExchangeRatesState;
  githubSync: GitHubSyncConfig;
  lastSyncedAt: string | null;
  dirtySinceSync: boolean;
}> {
  const [
    displayCurrency,
    entryCurrency,
    exchangeRates,
    githubSync,
    lastSyncedAt,
    dirtySinceSync,
  ] = await Promise.all([
    getSetting<Currency>(SETTING_KEYS.DISPLAY_CURRENCY, 'CAD'),
    getSetting<Currency>(SETTING_KEYS.ENTRY_CURRENCY, 'CAD'),
    getSetting<ExchangeRatesState>(
      SETTING_KEYS.EXCHANGE_RATES,
      DEFAULT_EXCHANGE_RATES_STATE,
    ),
    getSetting<GitHubSyncConfig>(
      SETTING_KEYS.GITHUB_SYNC,
      DEFAULT_GITHUB_SYNC_CONFIG,
    ),
    getSetting<string | null>(SETTING_KEYS.LAST_SYNCED_AT, null),
    getSetting<boolean>(SETTING_KEYS.DIRTY_SINCE_SYNC, false),
  ]);

  return {
    displayCurrency,
    entryCurrency,
    exchangeRates,
    githubSync,
    lastSyncedAt,
    dirtySinceSync,
  };
}
