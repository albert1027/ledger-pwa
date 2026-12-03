import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import {
  computeDailyCalendarTotals,
  computeSummary,
  getActiveTransactions,
} from '../services/analytics';
import { convertAmount, formatMoney } from '../services/currency';
import {
  formatMonthLabel,
  formatMonthString,
  formatShortDate,
  getMonthGridDays,
  getTodayString,
  parseMonthString,
  shiftMonth,
} from '../services/date';
import type { Category, Currency, Transaction } from '../types/ledger';
import { CategoryIcon } from '../components/CategoryIcon';

interface CalendarPageProps {
  transactions: Transaction[];
  categories: Category[];
  displayCurrency: Currency;
  rates: Record<Currency, number>;
  currentMonth: string;
  selectedDate: string;
  onChangeMonth: (month: string) => void;
  onSelectDateAndOpenModal: (date: string) => void;
  onSelectDateOnly: (date: string) => void;
  onEditTransaction: (tx: Transaction) => void;
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = [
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

export function CalendarPage({
  transactions,
  categories,
  displayCurrency,
  rates,
  currentMonth,
  selectedDate,
  onChangeMonth,
  onSelectDateAndOpenModal,
  onSelectDateOnly,
  onEditTransaction,
}: CalendarPageProps) {
  const [pickerOpen, setPickerOpen] = useState(false);
  const today = getTodayString();

  const { year, month } = parseMonthString(currentMonth);
  const [pickerYear, setPickerYear] = useState(year);

  const gridDays = useMemo(() => getMonthGridDays(year, month), [year, month]);

  const monthTransactions = useMemo(
    () =>
      getActiveTransactions(transactions).filter((tx) =>
        tx.date.startsWith(currentMonth),
      ),
    [transactions, currentMonth],
  );

  const monthSummary = useMemo(
    () => computeSummary(monthTransactions, displayCurrency, rates),
    [monthTransactions, displayCurrency, rates],
  );

  const dailyTotals = useMemo(
    () =>
      computeDailyCalendarTotals(
        transactions,
        currentMonth,
        displayCurrency,
        rates,
      ),
    [transactions, currentMonth, displayCurrency, rates],
  );

  const selectedDayTransactions = useMemo(
    () =>
      getActiveTransactions(transactions)
        .filter((tx) => tx.date === selectedDate)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [transactions, selectedDate],
  );

  const selectedDaySummary = useMemo(
    () => computeSummary(selectedDayTransactions, displayCurrency, rates),
    [selectedDayTransactions, displayCurrency, rates],
  );

  const categoryMap = useMemo(
    () => new Map(categories.map((c) => [c.id, c])),
    [categories],
  );

  const handleJumpToday = () => {
    onChangeMonth(today.slice(0, 7));
    onSelectDateOnly(today);
    setPickerOpen(false);
  };

  return (
    <div className="space-y-4 lg:grid lg:grid-cols-12 lg:gap-6 lg:space-y-0">
      {/* Left / Main Column: Month Bar + Summary + Calendar Grid */}
      <div className="space-y-3 lg:col-span-7">
        {/* Month Navigation Card */}
        <div className="relative rounded-2xl border border-slate-200/80 bg-white p-3.5 shadow-2xs">
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={() => onChangeMonth(shiftMonth(currentMonth, -1))}
              aria-label="Previous month"
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 active:scale-95"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setPickerYear(year);
                  setPickerOpen((v) => !v);
                }}
                className="rounded-xl px-3 py-1.5 text-base font-semibold text-slate-900 hover:bg-slate-100"
              >
                {formatMonthLabel(currentMonth)}
              </button>
              {currentMonth !== today.slice(0, 7) && (
                <button
                  type="button"
                  onClick={handleJumpToday}
                  className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-200"
                >
                  Today
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => onChangeMonth(shiftMonth(currentMonth, 1))}
              aria-label="Next month"
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 active:scale-95"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          {/* Month/Year Quick Jump Popover */}
          {pickerOpen && (
            <div className="mt-3 rounded-2xl border border-slate-200 bg-slate-50 p-3">
              <div className="mb-2 flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => setPickerYear((y) => y - 1)}
                  className="rounded-lg bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 border border-slate-200"
                >
                  {pickerYear - 1}
                </button>
                <span className="text-sm font-bold text-slate-900">
                  {pickerYear}
                </span>
                <button
                  type="button"
                  onClick={() => setPickerYear((y) => y + 1)}
                  className="rounded-lg bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 border border-slate-200"
                >
                  {pickerYear + 1}
                </button>
              </div>
              <div className="grid grid-cols-4 gap-1.5">
                {MONTHS.map((mLabel, idx) => {
                  const target = formatMonthString(pickerYear, idx + 1);
                  const active = target === currentMonth;
                  return (
                    <button
                      key={mLabel}
                      type="button"
                      onClick={() => {
                        onChangeMonth(target);
                        setPickerOpen(false);
                      }}
                      className={`rounded-lg py-1.5 text-xs font-medium ${
                        active
                          ? 'bg-slate-900 text-white'
                          : 'bg-white text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      {mLabel}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Monthly Summary Strip */}
          <div className="mt-3 grid grid-cols-3 divide-x divide-slate-100 rounded-xl bg-slate-50/90 py-2.5">
            <div className="px-2 text-center">
              <div className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
                Income
              </div>
              <div className="mt-0.5 text-sm font-semibold text-emerald-600 tabular-nums">
                {formatMoney(monthSummary.totalIncome, displayCurrency)}
              </div>
            </div>
            <div className="px-2 text-center">
              <div className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
                Expense
              </div>
              <div className="mt-0.5 text-sm font-semibold text-rose-600 tabular-nums">
                {formatMoney(monthSummary.totalExpense, displayCurrency)}
              </div>
            </div>
            <div className="px-2 text-center">
              <div className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
                Net
              </div>
              <div
                className={`mt-0.5 text-sm font-semibold tabular-nums ${
                  monthSummary.net >= 0 ? 'text-slate-900' : 'text-rose-600'
                }`}
              >
                {formatMoney(monthSummary.net, displayCurrency, { signed: true })}
              </div>
            </div>
          </div>
        </div>

        {/* 7-Column Calendar Grid */}
        <div className="rounded-2xl border border-slate-200/80 bg-white p-2.5 shadow-2xs sm:p-3.5">
          <div className="mb-1.5 grid grid-cols-7 text-center">
            {WEEKDAYS.map((wd) => (
              <div
                key={wd}
                className="py-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400"
              >
                {wd}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1">
            {gridDays.map((cell) => {
              const totals = cell.inCurrentMonth ? dailyTotals[cell.date] : undefined;
              const isSelected = cell.date === selectedDate;
              const isToday = cell.date === today;

              return (
                <button
                  key={cell.date}
                  type="button"
                  onClick={() => {
                    if (!cell.inCurrentMonth) {
                      onChangeMonth(cell.date.slice(0, 7));
                    }
                    onSelectDateAndOpenModal(cell.date);
                  }}
                  className={`flex min-h-[58px] flex-col items-center justify-start rounded-xl border p-1 transition-all active:scale-[0.97] sm:min-h-[68px] sm:p-1.5 ${
                    isSelected
                      ? 'border-slate-900 bg-slate-900/5 ring-1 ring-slate-900'
                      : isToday
                        ? 'border-emerald-300 bg-emerald-50/50'
                        : cell.inCurrentMonth
                          ? 'border-slate-100 bg-white hover:border-slate-300'
                          : 'border-transparent bg-slate-50/40 text-slate-300'
                  }`}
                >
                  <span
                    className={`flex h-5 w-5 items-center justify-center rounded-full text-xs font-semibold tabular-nums ${
                      isToday
                        ? 'bg-emerald-600 text-white'
                        : cell.inCurrentMonth
                          ? 'text-slate-800'
                          : 'text-slate-300'
                    }`}
                  >
                    {cell.dayNumber}
                  </span>

                  {totals && (
                    <div className="mt-0.5 flex w-full flex-col items-center gap-0.5 overflow-hidden">
                      {totals.income > 0 && (
                        <span className="max-w-full truncate text-[10px] font-semibold leading-tight text-emerald-600 tabular-nums">
                          +{formatMoney(totals.income, displayCurrency, { compact: true })}
                        </span>
                      )}
                      {totals.expense > 0 && (
                        <span className="max-w-full truncate text-[10px] font-semibold leading-tight text-rose-600 tabular-nums">
                          -{formatMoney(totals.expense, displayCurrency, { compact: true })}
                        </span>
                      )}
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Right / Bottom Column: Selected Day Detail */}
      <div className="lg:col-span-5">
        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                {formatShortDate(selectedDate)}
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
                {selectedDayTransactions.length === 0
                  ? 'No records on this date'
                  : `In ${formatMoney(selectedDaySummary.totalIncome, displayCurrency)} · Out ${formatMoney(selectedDaySummary.totalExpense, displayCurrency)}`}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onSelectDateAndOpenModal(selectedDate)}
              className="inline-flex items-center gap-1 rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 active:scale-95"
            >
              <Plus className="h-3.5 w-3.5 text-emerald-400" /> Add
            </button>
          </div>

          {selectedDayTransactions.length === 0 ? (
            <button
              type="button"
              onClick={() => onSelectDateAndOpenModal(selectedDate)}
              className="mt-3 flex w-full flex-col items-center justify-center rounded-2xl border border-dashed border-slate-200 py-8 text-center transition-colors hover:border-slate-300 hover:bg-slate-50"
            >
              <span className="text-sm font-medium text-slate-500">
                Tap any date or here to log a transaction
              </span>
              <span className="mt-1 text-xs text-slate-400">
                Multi-currency (CAD / CNY / USD) supported
              </span>
            </button>
          ) : (
            <div className="mt-3 space-y-2">
              {selectedDayTransactions.map((tx) => {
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
                    className="flex w-full items-center justify-between rounded-2xl border border-slate-100 bg-slate-50/70 p-3 text-left transition-colors hover:bg-slate-100"
                  >
                    <div className="flex items-center gap-3 min-w-0">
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
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-sm font-medium text-slate-900">
                            {cat?.name ?? tx.categoryId}
                          </span>
                          <span className="rounded-md border border-slate-200/80 bg-white px-1.5 py-0.5 text-[11px] font-medium text-slate-500">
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
          )}
        </div>
      </div>
    </div>
  );
}
