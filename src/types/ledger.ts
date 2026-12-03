export type Currency = 'CAD' | 'CNY' | 'USD';

export type TransactionType = 'expense' | 'income';

export interface Transaction {
  id: string;
  date: string; // Local YYYY-MM-DD
  type: TransactionType;
  amount: number;
  currency: Currency;
  categoryId: string;
  subcategory: string;
  note: string;
  createdAt: string;
  updatedAt: string;
  deleted?: boolean;
}

export interface Category {
  id: string;
  type: TransactionType;
  name: string;
  icon: string;
  color: string;
  subcategories: string[];
  order: number;
  updatedAt?: string;
}

export interface ExchangeRatesState {
  base: 'CAD';
  liveRates: Record<Currency, number>;
  liveUpdatedAt: string | null;
  useManualOverride: boolean;
  manualRates: Record<Currency, number>;
}

export interface GitHubSyncConfig {
  owner: string;
  repo: string;
  branch: string;
  path: string;
  token: string;
  autoSync: boolean;
}

export interface LedgerBackupPayload {
  schemaVersion: 1;
  exportedAt: string;
  categories: Category[];
  transactions: Transaction[];
}

export type PeriodMode = 'month' | 'year' | 'all' | 'custom';

export interface PeriodFilter {
  mode: PeriodMode;
  month: string; // YYYY-MM
  year: string; // YYYY
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
}
