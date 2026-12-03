import type {
  Category,
  Currency,
  PeriodFilter,
  Transaction,
  TransactionType,
} from '../types/ledger';
import { convertAmount } from './currency';
import { daysBetweenInclusive, getMonthDateBounds } from './date';

export interface PeriodSummary {
  totalIncome: number;
  totalExpense: number;
  net: number;
  savingsRate: number | null; // percentage 0-100 (can be negative)
  incomeCount: number;
  expenseCount: number;
  totalCount: number;
}

export interface SubcategoryBreakdownItem {
  name: string;
  total: number;
  percentageOfCategory: number;
  percentageOfTotal: number;
  count: number;
  transactions: Transaction[];
}

export interface CategoryBreakdownItem {
  categoryId: string;
  name: string;
  color: string;
  icon: string;
  total: number;
  percentage: number;
  count: number;
  subcategories: SubcategoryBreakdownItem[];
}

export interface FlatSubcategoryBreakdownItem {
  id: string;
  categoryId: string;
  categoryName: string;
  name: string;
  color: string;
  icon: string;
  total: number;
  percentage: number;
  percentageOfCategory: number;
  count: number;
  transactions: Transaction[];
}

export interface TimeSeriesPoint {
  key: string;
  label: string;
  income: number;
  expense: number;
  net: number;
  savingsRate: number | null;
}

export interface DailyCalendarTotals {
  income: number;
  expense: number;
  count: number;
}

const MONTH_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

export function getActiveTransactions(transactions: Transaction[]): Transaction[] {
  return transactions.filter((tx) => !tx.deleted);
}

export function filterByPeriod(
  transactions: Transaction[],
  filter: PeriodFilter,
): Transaction[] {
  const active = getActiveTransactions(transactions);
  if (filter.mode === 'all') return active;
  if (filter.mode === 'month') {
    return active.filter((tx) => tx.date.startsWith(filter.month));
  }
  if (filter.mode === 'year') {
    return active.filter((tx) => tx.date.startsWith(filter.year));
  }
  const start = filter.startDate || '0000-01-01';
  const end = filter.endDate || '9999-12-31';
  return active.filter((tx) => tx.date >= start && tx.date <= end);
}

export function computeSummary(
  transactions: Transaction[],
  displayCurrency: Currency,
  rates: Record<Currency, number>,
): PeriodSummary {
  let totalIncome = 0;
  let totalExpense = 0;
  let incomeCount = 0;
  let expenseCount = 0;

  for (const tx of transactions) {
    if (tx.deleted) continue;
    const val = convertAmount(tx.amount, tx.currency, displayCurrency, rates);
    if (tx.type === 'income') {
      totalIncome += val;
      incomeCount++;
    } else {
      totalExpense += val;
      expenseCount++;
    }
  }

  const net = totalIncome - totalExpense;
  const savingsRate =
    totalIncome > 0 ? ((totalIncome - totalExpense) / totalIncome) * 100 : null;

  return {
    totalIncome,
    totalExpense,
    net,
    savingsRate,
    incomeCount,
    expenseCount,
    totalCount: incomeCount + expenseCount,
  };
}

export function computeCategoryBreakdown(
  transactions: Transaction[],
  categories: Category[],
  type: TransactionType,
  displayCurrency: Currency,
  rates: Record<Currency, number>,
): CategoryBreakdownItem[] {
  const catMap = new Map<string, Category>();
  for (const c of categories) {
    catMap.set(c.id, c);
  }

  const filtered = transactions.filter(
    (tx) => !tx.deleted && tx.type === type,
  );

  let grandTotal = 0;
  const grouped = new Map<
    string,
    {
      total: number;
      count: number;
      subMap: Map<string, { total: number; count: number; transactions: Transaction[] }>;
    }
  >();

  for (const tx of filtered) {
    const val = convertAmount(tx.amount, tx.currency, displayCurrency, rates);
    grandTotal += val;

    let catEntry = grouped.get(tx.categoryId);
    if (!catEntry) {
      catEntry = { total: 0, count: 0, subMap: new Map() };
      grouped.set(tx.categoryId, catEntry);
    }
    catEntry.total += val;
    catEntry.count += 1;

    const subName = tx.subcategory?.trim() || 'Uncategorized';
    let subEntry = catEntry.subMap.get(subName);
    if (!subEntry) {
      subEntry = { total: 0, count: 0, transactions: [] };
      catEntry.subMap.set(subName, subEntry);
    }
    subEntry.total += val;
    subEntry.count += 1;
    subEntry.transactions.push(tx);
  }

  const items: CategoryBreakdownItem[] = [];
  for (const [categoryId, data] of grouped.entries()) {
    const cat = catMap.get(categoryId);
    const subcategories: SubcategoryBreakdownItem[] = Array.from(
      data.subMap.entries(),
    )
      .map(([name, s]) => ({
        name,
        total: s.total,
        percentageOfCategory: data.total > 0 ? (s.total / data.total) * 100 : 0,
        percentageOfTotal: grandTotal > 0 ? (s.total / grandTotal) * 100 : 0,
        count: s.count,
        transactions: [...s.transactions].sort((a, b) =>
          b.date.localeCompare(a.date),
        ),
      }))
      .sort((a, b) => b.total - a.total);

    items.push({
      categoryId,
      name: cat?.name ?? categoryId,
      color: cat?.color ?? '#64748B',
      icon: cat?.icon ?? 'Receipt',
      total: data.total,
      percentage: grandTotal > 0 ? (data.total / grandTotal) * 100 : 0,
      count: data.count,
      subcategories,
    });
  }

  return items.sort((a, b) => b.total - a.total);
}

export function computeSubcategoryBreakdown(
  transactions: Transaction[],
  categories: Category[],
  type: TransactionType,
  displayCurrency: Currency,
  rates: Record<Currency, number>,
  categoryIdFilter?: string | null,
): FlatSubcategoryBreakdownItem[] {
  const parentBreakdown = computeCategoryBreakdown(
    transactions,
    categories,
    type,
    displayCurrency,
    rates,
  );
  const filteredParents = categoryIdFilter
    ? parentBreakdown.filter((cat) => cat.categoryId === categoryIdFilter)
    : parentBreakdown;

  const flat: FlatSubcategoryBreakdownItem[] = [];
  for (const cat of filteredParents) {
    for (const sub of cat.subcategories) {
      flat.push({
        id: `${cat.categoryId}::${sub.name}`,
        categoryId: cat.categoryId,
        categoryName: cat.name,
        name: sub.name,
        color: cat.color,
        icon: cat.icon,
        total: sub.total,
        percentage: categoryIdFilter
          ? sub.percentageOfCategory
          : sub.percentageOfTotal,
        percentageOfCategory: sub.percentageOfCategory,
        count: sub.count,
        transactions: sub.transactions,
      });
    }
  }

  return flat.sort((a, b) => b.total - a.total);
}

export function computeTimeSeries(
  transactions: Transaction[],
  filter: PeriodFilter,
  displayCurrency: Currency,
  rates: Record<Currency, number>,
): TimeSeriesPoint[] {
  const active = getActiveTransactions(transactions);

  let granularity: 'day' | 'month' | 'year' = 'month';
  if (filter.mode === 'month') {
    granularity = 'day';
  } else if (filter.mode === 'year') {
    granularity = 'month';
  } else if (filter.mode === 'all') {
    granularity = 'year';
  } else {
    const days = daysBetweenInclusive(filter.startDate, filter.endDate);
    granularity = days <= 45 ? 'day' : days <= 730 ? 'month' : 'year';
  }

  const buckets = new Map<string, { income: number; expense: number }>();

  // Pre-seed continuous axis for month and year views
  if (filter.mode === 'month') {
    const { daysInMonth } = getMonthDateBounds(filter.month);
    for (let d = 1; d <= daysInMonth; d++) {
      const key = `${filter.month}-${String(d).padStart(2, '0')}`;
      buckets.set(key, { income: 0, expense: 0 });
    }
  } else if (filter.mode === 'year') {
    for (let m = 1; m <= 12; m++) {
      const key = `${filter.year}-${String(m).padStart(2, '0')}`;
      buckets.set(key, { income: 0, expense: 0 });
    }
  }

  for (const tx of active) {
    const key =
      granularity === 'day'
        ? tx.date
        : granularity === 'month'
          ? tx.date.slice(0, 7)
          : tx.date.slice(0, 4);

    let b = buckets.get(key);
    if (!b) {
      b = { income: 0, expense: 0 };
      buckets.set(key, b);
    }
    const val = convertAmount(tx.amount, tx.currency, displayCurrency, rates);
    if (tx.type === 'income') {
      b.income += val;
    } else {
      b.expense += val;
    }
  }

  return Array.from(buckets.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([key, b]) => {
      let label = key;
      if (granularity === 'day') {
        label = String(Number(key.slice(8, 10)));
      } else if (granularity === 'month') {
        const mIdx = Number(key.slice(5, 7)) - 1;
        const mName = MONTH_SHORT[mIdx] ?? key;
        label = filter.mode === 'year' ? mName : `${mName} ${key.slice(2, 4)}`;
      }
      const net = b.income - b.expense;
      const savingsRate =
        b.income > 0 ? ((b.income - b.expense) / b.income) * 100 : null;
      return {
        key,
        label,
        income: Number(b.income.toFixed(2)),
        expense: Number(b.expense.toFixed(2)),
        net: Number(net.toFixed(2)),
        savingsRate,
      };
    });
}

export function computeDailyCalendarTotals(
  transactions: Transaction[],
  monthStr: string,
  displayCurrency: Currency,
  rates: Record<Currency, number>,
): Record<string, DailyCalendarTotals> {
  const result: Record<string, DailyCalendarTotals> = {};
  for (const tx of transactions) {
    if (tx.deleted || !tx.date.startsWith(monthStr)) continue;
    let entry = result[tx.date];
    if (!entry) {
      entry = { income: 0, expense: 0, count: 0 };
      result[tx.date] = entry;
    }
    const val = convertAmount(tx.amount, tx.currency, displayCurrency, rates);
    if (tx.type === 'income') {
      entry.income += val;
    } else {
      entry.expense += val;
    }
    entry.count += 1;
  }
  return result;
}

function escapeCsvField(val: string): string {
  if (val.includes(',') || val.includes('"') || val.includes('\n')) {
    return `"${val.replace(/"/g, '""')}"`;
  }
  return val;
}

export function exportTransactionsToCsv(
  transactions: Transaction[],
  categories: Category[],
  displayCurrency: Currency,
  rates: Record<Currency, number>,
): string {
  const catMap = new Map(categories.map((c) => [c.id, c.name]));
  const header = [
    'Date',
    'Type',
    'Category',
    'Subcategory',
    'OriginalAmount',
    'OriginalCurrency',
    `ConvertedAmount(${displayCurrency})`,
    'Note',
    'ID',
  ].join(',');

  const sorted = getActiveTransactions(transactions).sort((a, b) =>
    b.date.localeCompare(a.date),
  );

  const lines = sorted.map((tx) => {
    const converted = convertAmount(
      tx.amount,
      tx.currency,
      displayCurrency,
      rates,
    ).toFixed(2);
    return [
      escapeCsvField(tx.date),
      escapeCsvField(tx.type),
      escapeCsvField(catMap.get(tx.categoryId) ?? tx.categoryId),
      escapeCsvField(tx.subcategory),
      tx.amount.toFixed(2),
      tx.currency,
      converted,
      escapeCsvField(tx.note ?? ''),
      escapeCsvField(tx.id),
    ].join(',');
  });

  return [header, ...lines].join('\n');
}
