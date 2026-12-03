import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { computeSummary, getActiveTransactions } from '../services/analytics';
import { CURRENCIES, convertAmount, formatMoney } from '../services/currency';
import { formatShortDate } from '../services/date';
import type {
  Category,
  Currency,
  Transaction,
  TransactionType,
} from '../types/ledger';
import { CategoryIcon } from '../components/CategoryIcon';

interface LedgerPageProps {
  transactions: Transaction[];
  categories: Category[];
  displayCurrency: Currency;
  rates: Record<Currency, number>;
  onEditTransaction: (tx: Transaction) => void;
}

const PAGE_SIZE = 100;

export function LedgerPage({
  transactions,
  categories,
  displayCurrency,
  rates,
  onEditTransaction,
}: LedgerPageProps) {
  const [query, setQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | TransactionType>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [currencyFilter, setCurrencyFilter] = useState<'all' | Currency>('all');
  const [yearFilter, setYearFilter] = useState<string>('all');
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);

  const activeTransactions = useMemo(
    () => getActiveTransactions(transactions),
    [transactions],
  );

  const years = useMemo(() => {
    const set = new Set<string>();
    for (const tx of activeTransactions) {
      if (tx.date.length >= 4) set.add(tx.date.slice(0, 4));
    }
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [activeTransactions]);

  const categoryMap = useMemo(
    () => new Map(categories.map((c) => [c.id, c])),
    [categories],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return activeTransactions
      .filter((tx) => {
        if (typeFilter !== 'all' && tx.type !== typeFilter) return false;
        if (categoryFilter !== 'all' && tx.categoryId !== categoryFilter) {
          return false;
        }
        if (currencyFilter !== 'all' && tx.currency !== currencyFilter) {
          return false;
        }
        if (yearFilter !== 'all' && !tx.date.startsWith(yearFilter)) {
          return false;
        }
        if (q) {
          const catName = categoryMap.get(tx.categoryId)?.name ?? '';
          const haystack = `${tx.date} ${catName} ${tx.subcategory} ${tx.note} ${tx.amount} ${tx.currency}`.toLowerCase();
          if (!haystack.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) =>
        b.date !== a.date
          ? b.date.localeCompare(a.date)
          : b.createdAt.localeCompare(a.createdAt),
      );
  }, [
    activeTransactions,
    typeFilter,
    categoryFilter,
    currencyFilter,
    yearFilter,
    query,
    categoryMap,
  ]);

  const summary = useMemo(
    () => computeSummary(filtered, displayCurrency, rates),
    [filtered, displayCurrency, rates],
  );

  const visibleSlice = useMemo(
    () => filtered.slice(0, visibleCount),
    [filtered, visibleCount],
  );

  const groupedByDate = useMemo(() => {
    const groups: {
      date: string;
      items: Transaction[];
      income: number;
      expense: number;
    }[] = [];
    const map = new Map<string, (typeof groups)[number]>();

    for (const tx of visibleSlice) {
      let g = map.get(tx.date);
      if (!g) {
        g = { date: tx.date, items: [], income: 0, expense: 0 };
        map.set(tx.date, g);
        groups.push(g);
      }
      g.items.push(tx);
      const val = convertAmount(tx.amount, tx.currency, displayCurrency, rates);
      if (tx.type === 'income') g.income += val;
      else g.expense += val;
    }
    return groups;
  }, [visibleSlice, displayCurrency, rates]);

  return (
    <div className="space-y-4">
      {/* Search & Filters */}
      <div className="rounded-2xl border border-slate-200/80 bg-white p-3.5 shadow-2xs space-y-3">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            placeholder="Search notes, categories, subcategories, amounts..."
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setVisibleCount(PAGE_SIZE);
            }}
            className="w-full rounded-xl border border-slate-200 bg-slate-50/70 py-2 pl-9 pr-3 text-sm text-slate-900 outline-none focus:border-slate-400 focus:bg-white"
          />
        </div>

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <select
            value={typeFilter}
            onChange={(e) => {
              setTypeFilter(e.target.value as 'all' | TransactionType);
              setVisibleCount(PAGE_SIZE);
            }}
            className="rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-700"
          >
            <option value="all">All Types</option>
            <option value="expense">Expense Only</option>
            <option value="income">Income Only</option>
          </select>

          <select
            value={categoryFilter}
            onChange={(e) => {
              setCategoryFilter(e.target.value);
              setVisibleCount(PAGE_SIZE);
            }}
            className="rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-700"
          >
            <option value="all">All Categories</option>
            {categories
              .slice()
              .sort((a, b) => a.type.localeCompare(b.type) || a.order - b.order)
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.type})
                </option>
              ))}
          </select>

          <select
            value={currencyFilter}
            onChange={(e) => {
              setCurrencyFilter(e.target.value as 'all' | Currency);
              setVisibleCount(PAGE_SIZE);
            }}
            className="rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-700"
          >
            <option value="all">All Currencies</option>
            {CURRENCIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          <select
            value={yearFilter}
            onChange={(e) => {
              setYearFilter(e.target.value);
              setVisibleCount(PAGE_SIZE);
            }}
            className="rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-700"
          >
            <option value="all">All Years</option>
            {years.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5 text-xs text-slate-500 tabular-nums">
          <span>{filtered.length} matching records</span>
          <span>
            In{' '}
            <strong className="text-emerald-600">
              {formatMoney(summary.totalIncome, displayCurrency)}
            </strong>{' '}
            · Out{' '}
            <strong className="text-rose-600">
              {formatMoney(summary.totalExpense, displayCurrency)}
            </strong>
          </span>
        </div>
      </div>

      {/* Grouped Transactions */}
      {groupedByDate.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-200 bg-white py-12 text-center text-sm text-slate-400">
          No matching records found.
        </div>
      ) : (
        <div className="space-y-3">
          {groupedByDate.map((group) => (
            <div
              key={group.date}
              className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-2xs"
            >
              <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50/80 px-4 py-2 text-xs">
                <span className="font-semibold text-slate-700">
                  {formatShortDate(group.date)}
                </span>
                <span className="text-slate-500 tabular-nums">
                  {group.income > 0 && (
                    <span className="mr-2 text-emerald-600">
                      +{formatMoney(group.income, displayCurrency)}
                    </span>
                  )}
                  {group.expense > 0 && (
                    <span className="text-rose-600">
                      -{formatMoney(group.expense, displayCurrency)}
                    </span>
                  )}
                </span>
              </div>

              <div className="divide-y divide-slate-100">
                {group.items.map((tx) => {
                  const cat = categoryMap.get(tx.categoryId);
                  const converted = convertAmount(
                    tx.amount,
                    tx.currency,
                    displayCurrency,
                    rates,
                  );
                  return (
                    <button
                      key={tx.id}
                      type="button"
                      onClick={() => onEditTransaction(tx)}
                      className="flex w-full items-center justify-between px-4 py-3 text-left transition-colors hover:bg-slate-50"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <div
                          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-white"
                          style={{ backgroundColor: cat?.color ?? '#64748B' }}
                        >
                          <CategoryIcon
                            name={cat?.icon ?? 'Receipt'}
                            className="h-4 w-4"
                          />
                        </div>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-sm font-medium text-slate-900">
                              {cat?.name ?? tx.categoryId}
                            </span>
                            <span className="rounded-md border border-slate-200/80 bg-slate-50 px-1.5 py-0.5 text-[11px] font-medium text-slate-500">
                              {tx.subcategory}
                            </span>
                          </div>
                          {tx.note && (
                            <p className="mt-0.5 truncate text-xs text-slate-500">
                              {tx.note}
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="ml-2 shrink-0 text-right">
                        <div
                          className={`text-sm font-semibold tabular-nums ${
                            tx.type === 'income'
                              ? 'text-emerald-600'
                              : 'text-rose-600'
                          }`}
                        >
                          {tx.type === 'income' ? '+' : '-'}
                          {formatMoney(tx.amount, tx.currency)}
                        </div>
                        {tx.currency !== displayCurrency && (
                          <div className="text-[11px] text-slate-400 tabular-nums">
                            ≈ {formatMoney(converted, displayCurrency)}
                          </div>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}

          {visibleCount < filtered.length && (
            <button
              type="button"
              onClick={() => setVisibleCount((c) => c + PAGE_SIZE)}
              className="w-full rounded-2xl border border-slate-200 bg-white py-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Load More ({filtered.length - visibleCount} remaining)
            </button>
          )}
        </div>
      )}
    </div>
  );
}
