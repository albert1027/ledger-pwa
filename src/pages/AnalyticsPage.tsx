import { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowLeft,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Download,
} from 'lucide-react';
import {
  computeCategoryBreakdown,
  computeSubcategoryBreakdown,
  computeSummary,
  computeTimeSeries,
  exportTransactionsToCsv,
  filterByPeriod,
  type CategoryBreakdownItem,
  type FlatSubcategoryBreakdownItem,
} from '../services/analytics';
import { convertAmount, formatMoney } from '../services/currency';
import {
  daysBetweenInclusive,
  formatMonthLabel,
  getCurrentMonthString,
  getCurrentYearString,
  getMonthDateBounds,
  getTodayString,
  shiftMonth,
} from '../services/date';
import type {
  Category,
  Currency,
  PeriodFilter,
  PeriodMode,
  Transaction,
} from '../types/ledger';
import { CategoryIcon } from '../components/CategoryIcon';

interface AnalyticsPageProps {
  transactions: Transaction[];
  categories: Category[];
  displayCurrency: Currency;
  rates: Record<Currency, number>;
  onEditTransaction: (tx: Transaction) => void;
}

type AnalyticsTab = 'expense' | 'income' | 'combined';
type BreakdownLevel = 'category' | 'subcategory';

const SUBCATEGORY_PALETTE = [
  '#10B981',
  '#3B82F6',
  '#F97316',
  '#8B5CF6',
  '#EC4899',
  '#0EA5E9',
  '#F59E0B',
  '#EF4444',
  '#14B8A6',
  '#6366F1',
  '#D946EF',
  '#64748B',
];

interface PieChartDatum {
  id: string;
  name: string;
  total: number;
  percentage: number;
  color: string;
  categoryId?: string;
  parentName?: string;
  count: number;
}

interface PieLabelRenderProps {
  cx?: number;
  cy?: number;
  midAngle?: number;
  outerRadius?: number;
  percent?: number;
  name?: string;
  payload?: PieChartDatum;
}

const RADIAN = Math.PI / 180;

function formatPiePercent(percent: number): string {
  const pct = percent * 100;
  return pct < 10 ? `${pct.toFixed(1)}%` : `${Math.round(pct)}%`;
}

function truncateLabel(name: string, maxLen = 12): string {
  if (name.length <= maxLen) return name;
  return `${name.slice(0, maxLen - 1)}…`;
}

export function AnalyticsPage({
  transactions,
  categories,
  displayCurrency,
  rates,
  onEditTransaction,
}: AnalyticsPageProps) {
  const [subTab, setSubTab] = useState<AnalyticsTab>('expense');
  const [breakdownLevel, setBreakdownLevel] =
    useState<BreakdownLevel>('category');
  const [selectedCategoryId, setSelectedCategoryId] = useState<string | null>(
    null,
  );
  const [filter, setFilter] = useState<PeriodFilter>({
    mode: 'month',
    month: getCurrentMonthString(),
    year: getCurrentYearString(),
    startDate: getMonthDateBounds(getCurrentMonthString()).startDate,
    endDate: getTodayString(),
  });
  const [expandedCategories, setExpandedCategories] = useState<Set<string>>(
    new Set(),
  );
  const [expandedSubkey, setExpandedSubkey] = useState<string | null>(null);

  const periodTransactions = useMemo(
    () => filterByPeriod(transactions, filter),
    [transactions, filter],
  );

  const summary = useMemo(
    () => computeSummary(periodTransactions, displayCurrency, rates),
    [periodTransactions, displayCurrency, rates],
  );

  const expenseBreakdown = useMemo(
    () =>
      computeCategoryBreakdown(
        periodTransactions,
        categories,
        'expense',
        displayCurrency,
        rates,
      ),
    [periodTransactions, categories, displayCurrency, rates],
  );

  const incomeBreakdown = useMemo(
    () =>
      computeCategoryBreakdown(
        periodTransactions,
        categories,
        'income',
        displayCurrency,
        rates,
      ),
    [periodTransactions, categories, displayCurrency, rates],
  );

  const activeCategoryFilter =
    breakdownLevel === 'subcategory' ? selectedCategoryId : null;

  const expenseSubBreakdown = useMemo(
    () =>
      computeSubcategoryBreakdown(
        periodTransactions,
        categories,
        'expense',
        displayCurrency,
        rates,
        subTab === 'expense' ? activeCategoryFilter : null,
      ),
    [
      periodTransactions,
      categories,
      displayCurrency,
      rates,
      subTab,
      activeCategoryFilter,
    ],
  );

  const incomeSubBreakdown = useMemo(
    () =>
      computeSubcategoryBreakdown(
        periodTransactions,
        categories,
        'income',
        displayCurrency,
        rates,
        subTab === 'income' ? activeCategoryFilter : null,
      ),
    [
      periodTransactions,
      categories,
      displayCurrency,
      rates,
      subTab,
      activeCategoryFilter,
    ],
  );

  const trendTransactions = useMemo(() => {
    if (subTab === 'combined' || !activeCategoryFilter) {
      return periodTransactions;
    }
    return periodTransactions.filter(
      (tx) => tx.categoryId === activeCategoryFilter,
    );
  }, [periodTransactions, subTab, activeCategoryFilter]);

  const timeSeries = useMemo(
    () => computeTimeSeries(trendTransactions, filter, displayCurrency, rates),
    [trendTransactions, filter, displayCurrency, rates],
  );

  const periodDaysCount = useMemo(() => {
    if (filter.mode === 'month') {
      return getMonthDateBounds(filter.month).daysInMonth;
    }
    if (filter.mode === 'year') {
      const y = Number(filter.year);
      const isLeap = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
      return isLeap ? 366 : 365;
    }
    if (filter.mode === 'custom') {
      return daysBetweenInclusive(filter.startDate, filter.endDate);
    }
    if (periodTransactions.length === 0) return 1;
    const dates = periodTransactions.map((t) => t.date).sort();
    return daysBetweenInclusive(dates[0], dates[dates.length - 1]);
  }, [filter, periodTransactions]);

  const toggleCategory = (key: string) => {
    setExpandedCategories((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const handleSetMode = (mode: PeriodMode) => {
    setFilter((prev) => ({ ...prev, mode }));
  };

  const handleExportReport = () => {
    const csv = exportTransactionsToCsv(
      periodTransactions,
      categories,
      displayCurrency,
      rates,
    );
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ledger-${filter.mode}-${displayCurrency}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const activeBreakdown: CategoryBreakdownItem[] =
    subTab === 'income' ? incomeBreakdown : expenseBreakdown;

  const activeSubBreakdown: FlatSubcategoryBreakdownItem[] =
    subTab === 'income' ? incomeSubBreakdown : expenseSubBreakdown;

  const selectedCategoryObj = useMemo(
    () =>
      activeCategoryFilter
        ? activeBreakdown.find((c) => c.categoryId === activeCategoryFilter) ??
          null
        : null,
    [activeBreakdown, activeCategoryFilter],
  );

  const activeTotal =
    selectedCategoryObj
      ? selectedCategoryObj.total
      : subTab === 'income'
        ? summary.totalIncome
        : summary.totalExpense;
  const activeCount =
    selectedCategoryObj
      ? selectedCategoryObj.count
      : subTab === 'income'
        ? summary.incomeCount
        : summary.expenseCount;

  const subColorMap = useMemo(() => {
    const map = new Map<string, string>();
    activeSubBreakdown.forEach((sub, idx) => {
      map.set(sub.id, SUBCATEGORY_PALETTE[idx % SUBCATEGORY_PALETTE.length]);
    });
    return map;
  }, [activeSubBreakdown]);

  const pieChartData: PieChartDatum[] = useMemo(() => {
    if (breakdownLevel === 'category') {
      return activeBreakdown.map((cat) => ({
        id: cat.categoryId,
        name: cat.name,
        total: cat.total,
        percentage: cat.percentage,
        color: cat.color,
        categoryId: cat.categoryId,
        count: cat.count,
      }));
    }

    const mapped = activeSubBreakdown.map((sub, idx) => ({
      id: sub.id,
      name: sub.name,
      total: sub.total,
      percentage: sub.percentage,
      color: SUBCATEGORY_PALETTE[idx % SUBCATEGORY_PALETTE.length],
      categoryId: sub.categoryId,
      parentName: sub.categoryName,
      count: sub.count,
    }));

    if (mapped.length <= 8) return mapped;
    const top = mapped.slice(0, 7);
    const rest = mapped.slice(7);
    const otherTotal = rest.reduce((acc, item) => acc + item.total, 0);
    const otherPct = rest.reduce((acc, item) => acc + item.percentage, 0);
    const otherCount = rest.reduce((acc, item) => acc + item.count, 0);
    return [
      ...top,
      {
        id: '__other__',
        name: 'Other',
        total: otherTotal,
        percentage: otherPct,
        color: '#94A3B8',
        count: otherCount,
      },
    ];
  }, [breakdownLevel, activeBreakdown, activeSubBreakdown]);

  const handleDrillIntoCategory = (categoryId: string) => {
    setSelectedCategoryId(categoryId);
    setBreakdownLevel('subcategory');
    setExpandedSubkey(null);
  };

  const renderPieSliceLabel = (props: PieLabelRenderProps) => {
    const { cx = 0, cy = 0, midAngle = 0, outerRadius = 0, percent = 0, name = '', payload } =
      props;
    if (pieChartData.length > 5 && percent < 0.04) {
      return null;
    }

    const angle = -midAngle * RADIAN;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const isRight = cos >= 0;

    const sx = cx + (outerRadius + 2) * cos;
    const sy = cy + (outerRadius + 2) * sin;
    const mx = cx + (outerRadius + 10) * cos;
    const my = cy + (outerRadius + 10) * sin;
    const ex = mx + (isRight ? 8 : -8);
    const ey = my;
    const textX = ex + (isRight ? 3 : -3);
    const textAnchor = isRight ? 'start' : 'end';

    return (
      <g>
        <polyline
          points={`${sx},${sy} ${mx},${my} ${ex},${ey}`}
          stroke={payload?.color ?? '#94A3B8'}
          strokeWidth={1.25}
          fill="none"
          strokeOpacity={0.85}
        />
        <text
          x={textX}
          y={ey - 5}
          textAnchor={textAnchor}
          fill="#0F172A"
          fontSize={10.5}
          fontWeight={600}
          dominantBaseline="central"
        >
          {truncateLabel(String(name), 12)}
        </text>
        <text
          x={textX}
          y={ey + 7}
          textAnchor={textAnchor}
          fill="#64748B"
          fontSize={9.5}
          fontWeight={500}
          dominantBaseline="central"
        >
          {formatPiePercent(percent)}
        </text>
      </g>
    );
  };

  const renderFlatSubcategoryList = (
    items: FlatSubcategoryBreakdownItem[],
    prefix: string,
    usePaletteColors = false,
  ) => {
    if (items.length === 0) {
      return (
        <div className="rounded-2xl border border-dashed border-slate-200 py-10 text-center text-sm text-slate-400">
          No subcategory records in this period.
        </div>
      );
    }

    return (
      <div className="divide-y divide-slate-100">
        {items.map((sub, idx) => {
          const subKey = `${prefix}:flat:${sub.id}`;
          const isOpen = expandedSubkey === subKey;
          const badgeColor = usePaletteColors
            ? subColorMap.get(sub.id) ??
              SUBCATEGORY_PALETTE[idx % SUBCATEGORY_PALETTE.length]
            : sub.color;
          return (
            <div key={subKey} className="py-2.5 first:pt-0 last:pb-0">
              <button
                type="button"
                onClick={() => setExpandedSubkey(isOpen ? null : subKey)}
                className="flex w-full items-center justify-between gap-3 rounded-xl px-1 py-1.5 text-left hover:bg-slate-50"
              >
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  <div
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-white"
                    style={{ backgroundColor: badgeColor }}
                  >
                    <CategoryIcon name={sub.icon} className="h-4 w-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-1.5">
                        <span className="truncate text-sm font-semibold text-slate-900">
                          {sub.name}
                        </span>
                        {!selectedCategoryObj && (
                          <span className="shrink-0 rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-500">
                            {sub.categoryName}
                          </span>
                        )}
                      </div>
                      <span className="shrink-0 text-sm font-semibold text-slate-900 tabular-nums">
                        {formatMoney(sub.total, displayCurrency)}
                      </span>
                    </div>
                    <div className="mt-1.5 flex items-center gap-2">
                      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100">
                        <div
                          className="h-full rounded-full"
                          style={{
                            width: `${Math.min(100, Math.max(2, sub.percentage))}%`,
                            backgroundColor: badgeColor,
                          }}
                        />
                      </div>
                      <span className="w-24 text-right text-[11px] text-slate-500 tabular-nums">
                        {sub.percentage.toFixed(1)}% · {sub.count}
                      </span>
                    </div>
                  </div>
                </div>
                {isOpen ? (
                  <ChevronUp className="h-4 w-4 shrink-0 text-slate-400" />
                ) : (
                  <ChevronDown className="h-4 w-4 shrink-0 text-slate-400" />
                )}
              </button>

              {isOpen && (
                <div className="mt-1.5 ml-12 space-y-1 rounded-xl bg-slate-50 p-2">
                  {sub.transactions.slice(0, 25).map((tx) => (
                    <button
                      key={tx.id}
                      type="button"
                      onClick={() => onEditTransaction(tx)}
                      className="flex w-full items-center justify-between rounded-lg border border-slate-100 bg-white px-2.5 py-1.5 text-left text-xs hover:border-slate-300"
                    >
                      <div className="min-w-0 pr-2">
                        <span className="font-medium text-slate-700 tabular-nums">
                          {tx.date}
                        </span>
                        {tx.note && (
                          <span className="ml-2 text-slate-400">{tx.note}</span>
                        )}
                      </div>
                      <span className="shrink-0 font-semibold text-slate-800 tabular-nums">
                        {formatMoney(
                          convertAmount(
                            tx.amount,
                            tx.currency,
                            displayCurrency,
                            rates,
                          ),
                          displayCurrency,
                        )}
                      </span>
                    </button>
                  ))}
                  {sub.transactions.length > 25 && (
                    <p className="px-2 text-[11px] text-slate-400">
                      Showing latest 25 of {sub.transactions.length} records.
                      Use Ledger tab to view all.
                    </p>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    );
  };

  const renderCategoryBreakdownList = (
    items: CategoryBreakdownItem[],
    prefix: string,
    accentBarClass: string,
  ) => {
    if (items.length === 0) {
      return (
        <div className="rounded-2xl border border-dashed border-slate-200 py-10 text-center text-sm text-slate-400">
          No records in this period.
        </div>
      );
    }

    return (
      <div className="divide-y divide-slate-100">
        {items.map((cat) => {
          const expandKey = `${prefix}:${cat.categoryId}`;
          const isOpen = expandedCategories.has(expandKey);
          return (
            <div key={expandKey} className="py-2.5 first:pt-0 last:pb-0">
              <button
                type="button"
                onClick={() => toggleCategory(expandKey)}
                className="flex w-full items-center justify-between gap-3 rounded-xl px-1 py-1.5 text-left hover:bg-slate-50"
              >
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  <div
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-white"
                    style={{ backgroundColor: cat.color }}
                  >
                    <CategoryIcon name={cat.icon} className="h-4 w-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-sm font-semibold text-slate-900">
                        {cat.name}
                      </span>
                      <span className="text-sm font-semibold text-slate-900 tabular-nums">
                        {formatMoney(cat.total, displayCurrency)}
                      </span>
                    </div>
                    <div className="mt-1.5 flex items-center gap-2">
                      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100">
                        <div
                          className={`h-full rounded-full ${accentBarClass}`}
                          style={{
                            width: `${Math.min(100, Math.max(2, cat.percentage))}%`,
                            backgroundColor: cat.color,
                          }}
                        />
                      </div>
                      <span className="w-20 text-right text-[11px] text-slate-500 tabular-nums">
                        {cat.percentage.toFixed(1)}% · {cat.count}
                      </span>
                    </div>
                  </div>
                </div>
                {isOpen ? (
                  <ChevronUp className="h-4 w-4 shrink-0 text-slate-400" />
                ) : (
                  <ChevronDown className="h-4 w-4 shrink-0 text-slate-400" />
                )}
              </button>

              {isOpen && (
                <div className="mt-1.5 ml-12 space-y-1.5 border-l-2 border-slate-100 pl-3">
                  {cat.subcategories.map((sub) => {
                    const subKey = `${expandKey}:${sub.name}`;
                    const subOpen = expandedSubkey === subKey;
                    return (
                      <div key={subKey}>
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedSubkey(subOpen ? null : subKey)
                          }
                          className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left text-xs hover:bg-slate-50"
                        >
                          <div className="min-w-0 flex-1 pr-2">
                            <div className="flex items-center justify-between">
                              <span className="font-medium text-slate-700">
                                {sub.name}
                              </span>
                              <span className="font-semibold text-slate-800 tabular-nums">
                                {formatMoney(sub.total, displayCurrency)}
                              </span>
                            </div>
                            <div className="mt-1 flex items-center gap-2">
                              <div className="h-1 flex-1 overflow-hidden rounded-full bg-slate-100">
                                <div
                                  className="h-full rounded-full bg-slate-400"
                                  style={{
                                    width: `${Math.min(100, Math.max(3, sub.percentageOfCategory))}%`,
                                  }}
                                />
                              </div>
                              <span className="text-[11px] text-slate-400 tabular-nums">
                                {sub.percentageOfCategory.toFixed(0)}% of cat ·{' '}
                                {sub.count}
                              </span>
                            </div>
                          </div>
                        </button>

                        {subOpen && (
                          <div className="mt-1 space-y-1 rounded-xl bg-slate-50 p-2">
                            {sub.transactions.slice(0, 25).map((tx) => (
                              <button
                                key={tx.id}
                                type="button"
                                onClick={() => onEditTransaction(tx)}
                                className="flex w-full items-center justify-between rounded-lg bg-white px-2.5 py-1.5 text-left text-xs border border-slate-100 hover:border-slate-300"
                              >
                                <div className="min-w-0 pr-2">
                                  <span className="font-medium text-slate-700 tabular-nums">
                                    {tx.date}
                                  </span>
                                  {tx.note && (
                                    <span className="ml-2 text-slate-400">
                                      {tx.note}
                                    </span>
                                  )}
                                </div>
                                <span className="shrink-0 font-semibold text-slate-800 tabular-nums">
                                  {formatMoney(
                                    convertAmount(
                                      tx.amount,
                                      tx.currency,
                                      displayCurrency,
                                      rates,
                                    ),
                                    displayCurrency,
                                  )}
                                </span>
                              </button>
                            ))}
                            {sub.transactions.length > 25 && (
                              <p className="px-2 text-[11px] text-slate-400">
                                Showing latest 25 of {sub.transactions.length}{' '}
                                records. Use Ledger tab to view all.
                              </p>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>
    );
  };

  return (
    <div className="space-y-4">
      {/* Period Controls Card */}
      <div className="rounded-2xl border border-slate-200/80 bg-white p-3.5 shadow-2xs space-y-3">
        <div className="grid grid-cols-4 gap-1 rounded-xl bg-slate-100 p-1">
          {(['month', 'year', 'all', 'custom'] as PeriodMode[]).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => handleSetMode(m)}
              className={`rounded-lg py-1.5 text-xs font-semibold capitalize transition-colors ${
                filter.mode === m
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              {m === 'all' ? 'All Time' : m}
            </button>
          ))}
        </div>

        {filter.mode === 'month' && (
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={() =>
                setFilter((f) => ({ ...f, month: shiftMonth(f.month, -1) }))
              }
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="text-sm font-semibold text-slate-900">
              {formatMonthLabel(filter.month)}
            </span>
            <button
              type="button"
              onClick={() =>
                setFilter((f) => ({ ...f, month: shiftMonth(f.month, 1) }))
              }
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        )}

        {filter.mode === 'year' && (
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={() =>
                setFilter((f) => ({
                  ...f,
                  year: String(Number(f.year) - 1),
                }))
              }
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="text-sm font-semibold text-slate-900">
              {filter.year}
            </span>
            <button
              type="button"
              onClick={() =>
                setFilter((f) => ({
                  ...f,
                  year: String(Number(f.year) + 1),
                }))
              }
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        )}

        {filter.mode === 'custom' && (
          <div className="grid grid-cols-2 gap-2">
            <label className="block">
              <span className="mb-1 block text-[11px] font-medium text-slate-500">
                From
              </span>
              <input
                type="date"
                value={filter.startDate}
                onChange={(e) =>
                  setFilter((f) => ({ ...f, startDate: e.target.value }))
                }
                className="w-full rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs text-slate-900"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-[11px] font-medium text-slate-500">
                To
              </span>
              <input
                type="date"
                value={filter.endDate}
                onChange={(e) =>
                  setFilter((f) => ({ ...f, endDate: e.target.value }))
                }
                className="w-full rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs text-slate-900"
              />
            </label>
          </div>
        )}

        {/* Sub-tabs: Expense / Income / Combined */}
        <div className="grid grid-cols-3 gap-1.5 pt-1">
          {(
            [
              { id: 'expense', label: 'Expense' },
              { id: 'income', label: 'Income' },
              { id: 'combined', label: 'Combined' },
            ] as { id: AnalyticsTab; label: string }[]
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setSubTab(t.id);
                setSelectedCategoryId(null);
                setExpandedSubkey(null);
              }}
              className={`rounded-xl py-2 text-xs font-semibold transition-colors ${
                subTab === t.id
                  ? 'bg-slate-900 text-white'
                  : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Breakdown Level Switcher: Categories vs Subcategories */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5">
          <span className="text-[11px] font-medium text-slate-500">
            Group statistics by
          </span>
          <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => {
                setBreakdownLevel('category');
                setSelectedCategoryId(null);
                setExpandedSubkey(null);
              }}
              className={`rounded-lg px-3 py-1 text-xs font-semibold transition-colors ${
                breakdownLevel === 'category'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              Categories
            </button>
            <button
              type="button"
              onClick={() => {
                setBreakdownLevel('subcategory');
                setExpandedSubkey(null);
              }}
              className={`rounded-lg px-3 py-1 text-xs font-semibold transition-colors ${
                breakdownLevel === 'subcategory'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              Subcategories
            </button>
          </div>
        </div>

        {/* Category Filter Chips in Subcategories mode */}
        {subTab !== 'combined' &&
          breakdownLevel === 'subcategory' &&
          activeBreakdown.length > 0 && (
            <div className="flex gap-1.5 overflow-x-auto pb-0.5">
              <button
                type="button"
                onClick={() => {
                  setSelectedCategoryId(null);
                  setExpandedSubkey(null);
                }}
                className={`shrink-0 rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
                  selectedCategoryId === null
                    ? 'bg-slate-900 text-white'
                    : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                All Categories
              </button>
              {activeBreakdown.map((cat) => {
                const isSelected = selectedCategoryId === cat.categoryId;
                return (
                  <button
                    key={cat.categoryId}
                    type="button"
                    onClick={() => {
                      setSelectedCategoryId(
                        isSelected ? null : cat.categoryId,
                      );
                      setExpandedSubkey(null);
                    }}
                    className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
                      isSelected
                        ? 'bg-slate-900 text-white'
                        : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{ backgroundColor: cat.color }}
                    />
                    {cat.name}
                  </button>
                );
              })}
            </div>
          )}
      </div>

      {subTab !== 'combined' ? (
        <>
          {/* Expense or Income Metric Strip */}
          <div className="grid grid-cols-3 gap-2.5">
            <div className="rounded-2xl border border-slate-200/80 bg-white p-3.5 shadow-2xs">
              <div className="truncate text-[11px] font-medium uppercase tracking-wider text-slate-400">
                {selectedCategoryObj
                  ? selectedCategoryObj.name
                  : `Total ${subTab}`}
              </div>
              <div
                className={`mt-1 text-base font-bold tabular-nums sm:text-lg ${
                  subTab === 'income' ? 'text-emerald-600' : 'text-rose-600'
                }`}
              >
                {formatMoney(activeTotal, displayCurrency)}
              </div>
            </div>
            <div className="rounded-2xl border border-slate-200/80 bg-white p-3.5 shadow-2xs">
              <div className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
                Daily Avg
              </div>
              <div className="mt-1 text-base font-bold text-slate-900 tabular-nums sm:text-lg">
                {formatMoney(activeTotal / periodDaysCount, displayCurrency)}
              </div>
            </div>
            <div className="rounded-2xl border border-slate-200/80 bg-white p-3.5 shadow-2xs">
              <div className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
                Records
              </div>
              <div className="mt-1 text-base font-bold text-slate-900 tabular-nums sm:text-lg">
                {activeCount}
              </div>
            </div>
          </div>

          {/* Charts Grid: Donut with Labels + Trend */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">
                    {breakdownLevel === 'category'
                      ? 'Category Share'
                      : selectedCategoryObj
                        ? `${selectedCategoryObj.name} · Subcategories`
                        : 'Subcategory Share'}
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    {breakdownLevel === 'category'
                      ? 'Tap a slice or label to view its subcategories'
                      : 'Showing subcategory breakdown for the selected scope'}
                  </p>
                </div>
                {selectedCategoryObj && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedCategoryId(null);
                      setBreakdownLevel('category');
                    }}
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-50"
                  >
                    <ArrowLeft className="h-3 w-3" /> All
                  </button>
                )}
              </div>
              {pieChartData.length === 0 ? (
                <div className="flex h-64 items-center justify-center text-sm text-slate-400">
                  No data for chart
                </div>
              ) : (
                <>
                  <div className="mt-1 h-64 sm:h-72">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart
                        margin={{ top: 12, right: 12, bottom: 12, left: 12 }}
                      >
                        <Pie
                          data={pieChartData}
                          dataKey="total"
                          nameKey="name"
                          cx="50%"
                          cy="50%"
                          innerRadius={36}
                          outerRadius={60}
                          paddingAngle={2}
                          labelLine={false}
                          label={renderPieSliceLabel}
                          onClick={(entry: PieChartDatum) => {
                            if (
                              breakdownLevel === 'category' &&
                              entry?.categoryId
                            ) {
                              handleDrillIntoCategory(entry.categoryId);
                            } else if (
                              breakdownLevel === 'subcategory' &&
                              entry?.id &&
                              entry.id !== '__other__'
                            ) {
                              const subKey = `${subTab}:flat:${entry.id}`;
                              setExpandedSubkey((prev) =>
                                prev === subKey ? null : subKey,
                              );
                            }
                          }}
                          className="cursor-pointer outline-none"
                        >
                          {pieChartData.map((entry) => (
                            <Cell key={entry.id} fill={entry.color} />
                          ))}
                        </Pie>
                        <Tooltip
                          formatter={(
                            value: number,
                            _name: string,
                            item: { payload?: PieChartDatum },
                          ) => {
                            const pct = item?.payload?.percentage;
                            const suffix =
                              typeof pct === 'number'
                                ? ` (${pct.toFixed(1)}%)`
                                : '';
                            return `${formatMoney(value, displayCurrency)}${suffix}`;
                          }}
                        />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>

                  {/* Interactive Legend with full names & percentages */}
                  <div className="mt-2 flex flex-wrap gap-1.5 border-t border-slate-100 pt-2.5">
                    {pieChartData.map((entry) => (
                      <button
                        key={entry.id}
                        type="button"
                        onClick={() => {
                          if (
                            breakdownLevel === 'category' &&
                            entry.categoryId
                          ) {
                            handleDrillIntoCategory(entry.categoryId);
                          } else if (
                            breakdownLevel === 'subcategory' &&
                            entry.id !== '__other__'
                          ) {
                            const subKey = `${subTab}:flat:${entry.id}`;
                            setExpandedSubkey((prev) =>
                              prev === subKey ? null : subKey,
                            );
                          }
                        }}
                        className="inline-flex items-center gap-1.5 rounded-full border border-slate-200/80 bg-slate-50/70 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:border-slate-300 hover:bg-slate-100"
                      >
                        <span
                          className="h-2 w-2 shrink-0 rounded-full"
                          style={{ backgroundColor: entry.color }}
                        />
                        <span className="max-w-[130px] truncate">
                          {entry.name}
                        </span>
                        <span className="text-slate-400 tabular-nums">
                          {entry.percentage.toFixed(1)}%
                        </span>
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>

            <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs">
              <h3 className="text-sm font-semibold text-slate-900">
                {selectedCategoryObj
                  ? `${selectedCategoryObj.name} Trend`
                  : subTab === 'income'
                    ? 'Income Trend'
                    : 'Expense Trend'}
              </h3>
              {timeSeries.length === 0 ? (
                <div className="flex h-64 items-center justify-center text-sm text-slate-400">
                  No data for chart
                </div>
              ) : (
                <div className="mt-2 h-64 sm:h-72">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={timeSeries}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#F1F5F9" />
                      <XAxis
                        dataKey="label"
                        tick={{ fontSize: 11, fill: '#64748B' }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <YAxis
                        tick={{ fontSize: 11, fill: '#64748B' }}
                        axisLine={false}
                        tickLine={false}
                        width={48}
                      />
                      <Tooltip
                        formatter={(value: number) =>
                          formatMoney(value, displayCurrency)
                        }
                      />
                      <Bar
                        dataKey={subTab}
                        fill={
                          selectedCategoryObj
                            ? selectedCategoryObj.color
                            : subTab === 'income'
                              ? '#10B981'
                              : '#EF4444'
                        }
                        radius={[4, 4, 0, 0]}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>
          </div>

          {/* Drill-down Category or Flat Subcategory List */}
          <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs">
            <div className="mb-3 flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  {breakdownLevel === 'category'
                    ? 'Category & Subcategory Breakdown'
                    : selectedCategoryObj
                      ? `${selectedCategoryObj.name} Subcategories`
                      : 'All Subcategories Breakdown'}
                </h3>
                <p className="text-xs text-slate-500">
                  {breakdownLevel === 'category'
                    ? 'Tap any category to expand its subcategories'
                    : 'Tap any subcategory to inspect its transactions'}
                </p>
              </div>
              <button
                type="button"
                onClick={handleExportReport}
                className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <Download className="h-3.5 w-3.5" /> CSV
              </button>
            </div>
            {breakdownLevel === 'category'
              ? renderCategoryBreakdownList(
                  activeBreakdown,
                  subTab,
                  subTab === 'income' ? 'bg-emerald-500' : 'bg-rose-500',
                )
              : renderFlatSubcategoryList(activeSubBreakdown, subTab, true)}
          </div>
        </>
      ) : (
        /* Combined Income & Expense Statistics */
        <>
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <div className="rounded-2xl border border-slate-200/80 bg-white p-3.5 shadow-2xs">
              <div className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
                Total Income
              </div>
              <div className="mt-1 text-base font-bold text-emerald-600 tabular-nums sm:text-lg">
                {formatMoney(summary.totalIncome, displayCurrency)}
              </div>
            </div>
            <div className="rounded-2xl border border-slate-200/80 bg-white p-3.5 shadow-2xs">
              <div className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
                Total Expense
              </div>
              <div className="mt-1 text-base font-bold text-rose-600 tabular-nums sm:text-lg">
                {formatMoney(summary.totalExpense, displayCurrency)}
              </div>
            </div>
            <div className="rounded-2xl border border-slate-200/80 bg-white p-3.5 shadow-2xs">
              <div className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
                Net Balance
              </div>
              <div
                className={`mt-1 text-base font-bold tabular-nums sm:text-lg ${
                  summary.net >= 0 ? 'text-slate-900' : 'text-rose-600'
                }`}
              >
                {formatMoney(summary.net, displayCurrency, { signed: true })}
              </div>
            </div>
            <div className="rounded-2xl border border-slate-200/80 bg-white p-3.5 shadow-2xs">
              <div className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
                Savings Rate
              </div>
              <div className="mt-1 text-base font-bold text-slate-900 tabular-nums sm:text-lg">
                {summary.savingsRate === null
                  ? '—'
                  : `${summary.savingsRate.toFixed(1)}%`}
              </div>
            </div>
          </div>

          {/* Combined Composed Chart */}
          <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs">
            <div className="mb-2 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">
                Income vs Expense & Net Cashflow
              </h3>
              <button
                type="button"
                onClick={handleExportReport}
                className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <Download className="h-3.5 w-3.5" /> Export CSV
              </button>
            </div>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={timeSeries}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#F1F5F9" />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 11, fill: '#64748B' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fontSize: 11, fill: '#64748B' }}
                    axisLine={false}
                    tickLine={false}
                    width={52}
                  />
                  <Tooltip
                    formatter={(value: number) =>
                      formatMoney(value, displayCurrency)
                    }
                  />
                  <Bar
                    dataKey="income"
                    name="Income"
                    fill="#10B981"
                    radius={[3, 3, 0, 0]}
                  />
                  <Bar
                    dataKey="expense"
                    name="Expense"
                    fill="#EF4444"
                    radius={[3, 3, 0, 0]}
                  />
                  <Line
                    type="monotone"
                    dataKey="net"
                    name="Net"
                    stroke="#4F46E5"
                    strokeWidth={2}
                    dot={{ r: 2.5 }}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Period Summary Table */}
          <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs">
            <h3 className="mb-3 text-sm font-semibold text-slate-900">
              Combined Period Table
            </h3>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-[11px] uppercase tracking-wider text-slate-400">
                    <th className="py-2 pr-3 font-semibold">Period</th>
                    <th className="py-2 px-2 text-right font-semibold">Income</th>
                    <th className="py-2 px-2 text-right font-semibold">Expense</th>
                    <th className="py-2 px-2 text-right font-semibold">Net</th>
                    <th className="py-2 pl-2 text-right font-semibold">Savings</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 tabular-nums">
                  {timeSeries
                    .filter((pt) => pt.income > 0 || pt.expense > 0)
                    .map((pt) => (
                      <tr key={pt.key} className="hover:bg-slate-50/70">
                        <td className="py-2 pr-3 font-medium text-slate-800">
                          {pt.key}
                        </td>
                        <td className="py-2 px-2 text-right text-emerald-600">
                          {formatMoney(pt.income, displayCurrency)}
                        </td>
                        <td className="py-2 px-2 text-right text-rose-600">
                          {formatMoney(pt.expense, displayCurrency)}
                        </td>
                        <td
                          className={`py-2 px-2 text-right font-semibold ${
                            pt.net >= 0 ? 'text-slate-900' : 'text-rose-600'
                          }`}
                        >
                          {formatMoney(pt.net, displayCurrency, { signed: true })}
                        </td>
                        <td className="py-2 pl-2 text-right text-slate-500">
                          {pt.savingsRate === null
                            ? '—'
                            : `${pt.savingsRate.toFixed(1)}%`}
                        </td>
                      </tr>
                    ))}
                </tbody>
                <tfoot>
                  <tr className="border-t-2 border-slate-200 font-bold tabular-nums">
                    <td className="py-2.5 pr-3 text-slate-900">Total</td>
                    <td className="py-2.5 px-2 text-right text-emerald-600">
                      {formatMoney(summary.totalIncome, displayCurrency)}
                    </td>
                    <td className="py-2.5 px-2 text-right text-rose-600">
                      {formatMoney(summary.totalExpense, displayCurrency)}
                    </td>
                    <td
                      className={`py-2.5 px-2 text-right ${
                        summary.net >= 0 ? 'text-slate-900' : 'text-rose-600'
                      }`}
                    >
                      {formatMoney(summary.net, displayCurrency, {
                        signed: true,
                      })}
                    </td>
                    <td className="py-2.5 pl-2 text-right text-slate-700">
                      {summary.savingsRate === null
                        ? '—'
                        : `${summary.savingsRate.toFixed(1)}%`}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>

          {/* Unified Income + Expense Category or Subcategory Breakdown */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs">
              <h3 className="mb-3 text-sm font-semibold text-emerald-700">
                {breakdownLevel === 'category'
                  ? `Income Categories (${formatMoney(summary.totalIncome, displayCurrency)})`
                  : `Income Subcategories (${formatMoney(summary.totalIncome, displayCurrency)})`}
              </h3>
              {breakdownLevel === 'category'
                ? renderCategoryBreakdownList(
                    incomeBreakdown,
                    'comb-in',
                    'bg-emerald-500',
                  )
                : renderFlatSubcategoryList(incomeSubBreakdown, 'comb-in')}
            </div>

            <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs">
              <h3 className="mb-3 text-sm font-semibold text-rose-700">
                {breakdownLevel === 'category'
                  ? `Expense Categories (${formatMoney(summary.totalExpense, displayCurrency)})`
                  : `Expense Subcategories (${formatMoney(summary.totalExpense, displayCurrency)})`}
              </h3>
              {breakdownLevel === 'category'
                ? renderCategoryBreakdownList(
                    expenseBreakdown,
                    'comb-out',
                    'bg-rose-500',
                  )
                : renderFlatSubcategoryList(expenseSubBreakdown, 'comb-out')}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
