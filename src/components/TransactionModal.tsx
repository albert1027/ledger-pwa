import { useEffect, useMemo, useState } from 'react';
import { Check, Plus, Trash2, X } from 'lucide-react';
import {
  CURRENCIES,
  CURRENCY_META,
  convertAmount,
  formatMoney,
} from '../services/currency';
import { formatShortDate } from '../services/date';
import type {
  Category,
  Currency,
  Transaction,
  TransactionType,
} from '../types/ledger';
import { CategoryIcon } from './CategoryIcon';

export interface TransactionModalInitial {
  mode: 'add' | 'edit';
  date: string;
  transaction?: Transaction;
  prefill?: {
    type?: TransactionType;
    amount?: number;
    currency?: Currency;
    categoryId?: string;
    subcategory?: string;
    note?: string;
  };
}

interface TransactionModalProps {
  open: boolean;
  initial: TransactionModalInitial | null;
  categories: Category[];
  dayTransactions: Transaction[];
  displayCurrency: Currency;
  defaultEntryCurrency: Currency;
  rates: Record<Currency, number>;
  onClose: () => void;
  onSave: (tx: Transaction) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onAddSubcategory: (categoryId: string, sub: string) => Promise<void>;
  onEditExisting: (tx: Transaction) => void;
}

function generateTxId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `tx-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

export function TransactionModal({
  open,
  initial,
  categories,
  dayTransactions,
  displayCurrency,
  defaultEntryCurrency,
  rates,
  onClose,
  onSave,
  onDelete,
  onAddSubcategory,
  onEditExisting,
}: TransactionModalProps) {
  const [panelView, setPanelView] = useState<'form' | 'dayList'>('form');
  const [type, setType] = useState<TransactionType>('expense');
  const [amountStr, setAmountStr] = useState('');
  const [currency, setCurrency] = useState<Currency>(defaultEntryCurrency);
  const [date, setDate] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [subcategory, setSubcategory] = useState('');
  const [note, setNote] = useState('');
  const [addingSub, setAddingSub] = useState(false);
  const [newSubName, setNewSubName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const filteredCategories = useMemo(
    () =>
      categories
        .filter((c) => c.type === type)
        .sort((a, b) => a.order - b.order),
    [categories, type],
  );

  const selectedCategory = useMemo(
    () =>
      filteredCategories.find((c) => c.id === categoryId) ??
      filteredCategories[0],
    [filteredCategories, categoryId],
  );

  const categoryMap = useMemo(
    () => new Map(categories.map((c) => [c.id, c])),
    [categories],
  );

  useEffect(() => {
    if (!open || !initial) return;
    setPanelView('form');
    setAddingSub(false);
    setNewSubName('');
    setError(null);
    setConfirmDelete(false);

    if (initial.mode === 'edit' && initial.transaction) {
      const tx = initial.transaction;
      setType(tx.type);
      setAmountStr(String(tx.amount));
      setCurrency(tx.currency);
      setDate(tx.date);
      setCategoryId(tx.categoryId);
      setSubcategory(tx.subcategory);
      setNote(tx.note);
    } else {
      const pre = initial.prefill;
      const targetType: TransactionType = pre?.type ?? 'expense';
      setType(targetType);
      setAmountStr(pre?.amount ? String(pre.amount) : '');
      setCurrency(pre?.currency ?? defaultEntryCurrency);
      setDate(initial.date);
      setNote(pre?.note ?? '');

      const matchingCats = categories
        .filter((c) => c.type === targetType)
        .sort((a, b) => a.order - b.order);
      const preCat = pre?.categoryId
        ? matchingCats.find((c) => c.id === pre.categoryId)
        : undefined;
      const chosenCat = preCat ?? matchingCats[0];
      setCategoryId(chosenCat?.id ?? '');
      setSubcategory(
        pre?.subcategory ?? chosenCat?.subcategories[0] ?? 'General',
      );
    }
  }, [open, initial, categories, defaultEntryCurrency]);

  // Keep categoryId & subcategory valid when switching Expense <-> Income
  const handleSwitchType = (nextType: TransactionType) => {
    setType(nextType);
    const nextCats = categories
      .filter((c) => c.type === nextType)
      .sort((a, b) => a.order - b.order);
    const first = nextCats[0];
    if (first) {
      setCategoryId(first.id);
      setSubcategory(first.subcategories[0] ?? 'General');
    }
  };

  const handleSelectCategory = (cat: Category) => {
    setCategoryId(cat.id);
    if (!cat.subcategories.includes(subcategory)) {
      setSubcategory(cat.subcategories[0] ?? 'General');
    }
    setAddingSub(false);
  };

  const handleCreateSubcategory = async () => {
    const trimmed = newSubName.trim();
    if (!trimmed || !selectedCategory) return;
    await onAddSubcategory(selectedCategory.id, trimmed);
    setSubcategory(trimmed);
    setNewSubName('');
    setAddingSub(false);
  };

  if (!open || !initial) return null;

  const parsedAmount = Number(amountStr);
  const showConvertedPreview =
    Number.isFinite(parsedAmount) &&
    parsedAmount > 0 &&
    currency !== displayCurrency;
  const convertedPreview = showConvertedPreview
    ? convertAmount(parsedAmount, currency, displayCurrency, rates)
    : 0;

  const isEdit = initial.mode === 'edit' && Boolean(initial.transaction);
  const showDaySwitch = !isEdit && dayTransactions.length > 0;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setError('Please enter a valid positive amount.');
      return;
    }
    if (!date) {
      setError('Please select a date.');
      return;
    }
    if (!selectedCategory) {
      setError('Please select a category.');
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const now = new Date().toISOString();
      const tx: Transaction = {
        id: isEdit && initial.transaction ? initial.transaction.id : generateTxId(),
        date,
        type,
        amount: Math.round(parsedAmount * 100) / 100,
        currency,
        categoryId: selectedCategory.id,
        subcategory: subcategory.trim() || selectedCategory.subcategories[0] || 'General',
        note: note.trim(),
        createdAt:
          isEdit && initial.transaction ? initial.transaction.createdAt : now,
        updatedAt: now,
        deleted: false,
      };
      await onSave(tx);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save record.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteClick = async () => {
    if (!isEdit || !initial.transaction) return;
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    setSaving(true);
    try {
      await onDelete(initial.transaction.id);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/40 backdrop-blur-xs sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="flex max-h-[92vh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl sm:rounded-3xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              {isEdit ? 'Edit Record' : 'New Record'}
            </h2>
            <p className="text-xs text-slate-500">{formatShortDate(date || initial.date)}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-100 text-slate-500 hover:bg-slate-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Toggle between Add Entry & Existing Day Records when tapping a non-empty calendar date */}
        {showDaySwitch && (
          <div className="border-b border-slate-100 px-5 py-2">
            <div className="grid grid-cols-2 rounded-xl bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => setPanelView('form')}
                className={`rounded-lg py-1.5 text-xs font-semibold transition-colors ${
                  panelView === 'form'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-500'
                }`}
              >
                Add Entry
              </button>
              <button
                type="button"
                onClick={() => setPanelView('dayList')}
                className={`rounded-lg py-1.5 text-xs font-semibold transition-colors ${
                  panelView === 'dayList'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-500'
                }`}
              >
                Day&apos;s Records ({dayTransactions.length})
              </button>
            </div>
          </div>
        )}

        {panelView === 'dayList' ? (
          <div className="flex-1 overflow-y-auto p-4 space-y-2">
            {dayTransactions.map((tx) => {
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
                  onClick={() => onEditExisting(tx)}
                  className="flex w-full items-center justify-between rounded-2xl border border-slate-100 bg-slate-50/70 p-3 text-left transition-colors hover:bg-slate-100"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-white"
                      style={{ backgroundColor: cat?.color ?? '#64748B' }}
                    >
                      <CategoryIcon name={cat?.icon ?? 'Receipt'} className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-sm font-medium text-slate-900">
                          {cat?.name ?? tx.categoryId}
                        </span>
                        <span className="rounded-md bg-white px-1.5 py-0.5 text-[11px] font-medium text-slate-500 border border-slate-200/70">
                          {tx.subcategory}
                        </span>
                      </div>
                      {tx.note && (
                        <p className="truncate text-xs text-slate-500 mt-0.5">
                          {tx.note}
                        </p>
                      )}
                    </div>
                  </div>
                  <div className="text-right shrink-0 ml-2">
                    <div
                      className={`text-sm font-semibold tabular-nums ${
                        tx.type === 'income' ? 'text-emerald-600' : 'text-rose-600'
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
        ) : (
          <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
            {/* Expense / Income Segmented Switch */}
            <div className="grid grid-cols-2 rounded-xl bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => handleSwitchType('expense')}
                className={`rounded-lg py-2 text-xs font-semibold transition-colors ${
                  type === 'expense'
                    ? 'bg-rose-500 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Expense
              </button>
              <button
                type="button"
                onClick={() => handleSwitchType('income')}
                className={`rounded-lg py-2 text-xs font-semibold transition-colors ${
                  type === 'income'
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Income
              </button>
            </div>

            {/* Amount + Currency */}
            <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xl font-semibold text-slate-400">
                  {CURRENCY_META[currency].symbol}
                </span>
                <input
                  type="number"
                  inputMode="decimal"
                  step="0.01"
                  min="0"
                  placeholder="0.00"
                  autoFocus
                  value={amountStr}
                  onChange={(e) => setAmountStr(e.target.value)}
                  className="w-full bg-transparent text-3xl font-bold tracking-tight text-slate-900 tabular-nums outline-none placeholder:text-slate-300"
                />
                <div className="flex shrink-0 items-center gap-1 rounded-xl bg-white p-1 border border-slate-200">
                  {CURRENCIES.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setCurrency(c)}
                      className={`rounded-lg px-2 py-1 text-xs font-semibold transition-colors ${
                        currency === c
                          ? 'bg-slate-900 text-white'
                          : 'text-slate-500 hover:text-slate-800'
                      }`}
                    >
                      {c}
                    </button>
                  ))}
                </div>
              </div>
              {showConvertedPreview && (
                <p className="mt-1.5 text-xs text-slate-500 tabular-nums">
                  ≈ {formatMoney(convertedPreview, displayCurrency)} in {displayCurrency}
                </p>
              )}
            </div>

            {/* Date & Note */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="block">
                <span className="mb-1 block text-xs font-medium text-slate-500">
                  Date
                </span>
                <input
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-slate-400"
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-xs font-medium text-slate-500">
                  Note (optional)
                </span>
                <input
                  type="text"
                  placeholder="Merchant, item, memo..."
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-slate-400"
                />
              </label>
            </div>

            {/* Parent Category Grid */}
            <div>
              <span className="mb-2 block text-xs font-medium text-slate-500">
                Category
              </span>
              <div className="grid grid-cols-4 gap-2 sm:grid-cols-5">
                {filteredCategories.map((cat) => {
                  const active = selectedCategory?.id === cat.id;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => handleSelectCategory(cat)}
                      className={`flex flex-col items-center gap-1 rounded-xl border p-2 text-center transition-all ${
                        active
                          ? 'border-slate-900 bg-slate-900/5 ring-1 ring-slate-900'
                          : 'border-slate-200/80 bg-white hover:border-slate-300'
                      }`}
                    >
                      <div
                        className="flex h-8 w-8 items-center justify-center rounded-lg text-white"
                        style={{ backgroundColor: cat.color }}
                      >
                        <CategoryIcon name={cat.icon} className="h-4 w-4" />
                      </div>
                      <span className="line-clamp-2 text-[11px] font-medium leading-tight text-slate-700">
                        {cat.name}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Subcategory Pill Strip */}
            {selectedCategory && (
              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <span className="text-xs font-medium text-slate-500">
                    Subcategory ({selectedCategory.name})
                  </span>
                  {!addingSub && (
                    <button
                      type="button"
                      onClick={() => setAddingSub(true)}
                      className="inline-flex items-center gap-1 text-xs font-medium text-emerald-600 hover:text-emerald-700"
                    >
                      <Plus className="h-3.5 w-3.5" /> Add
                    </button>
                  )}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {selectedCategory.subcategories.map((sub) => {
                    const active = sub === subcategory;
                    return (
                      <button
                        key={sub}
                        type="button"
                        onClick={() => setSubcategory(sub)}
                        className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                          active
                            ? 'bg-slate-900 text-white'
                            : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                        }`}
                      >
                        {sub}
                      </button>
                    );
                  })}
                </div>
                {addingSub && (
                  <div className="mt-2 flex items-center gap-2">
                    <input
                      type="text"
                      placeholder="New subcategory name..."
                      value={newSubName}
                      onChange={(e) => setNewSubName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          void handleCreateSubcategory();
                        }
                      }}
                      className="flex-1 rounded-xl border border-slate-200 px-3 py-1.5 text-xs outline-none focus:border-slate-400"
                    />
                    <button
                      type="button"
                      onClick={() => void handleCreateSubcategory()}
                      className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                    >
                      <Check className="h-3.5 w-3.5" /> Save
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAddingSub(false);
                        setNewSubName('');
                      }}
                      className="rounded-xl bg-slate-100 px-2.5 py-1.5 text-xs text-slate-600"
                    >
                      Cancel
                    </button>
                  </div>
                )}
              </div>
            )}

            {error && (
              <p className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium text-rose-600">
                {error}
              </p>
            )}

            {/* Action Buttons */}
            <div className="flex items-center gap-2.5 pt-2 pb-[env(safe-area-inset-bottom)]">
              {isEdit && (
                <button
                  type="button"
                  onClick={() => void handleDeleteClick()}
                  disabled={saving}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-3 text-sm font-semibold transition-colors ${
                    confirmDelete
                      ? 'bg-rose-600 text-white'
                      : 'border border-rose-200 bg-rose-50 text-rose-600 hover:bg-rose-100'
                  }`}
                >
                  <Trash2 className="h-4 w-4" />
                  {confirmDelete ? 'Confirm' : 'Delete'}
                </button>
              )}
              <button
                type="submit"
                disabled={saving}
                className="flex-1 rounded-xl bg-slate-900 py-3 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-slate-800 active:scale-[0.99] disabled:opacity-60"
              >
                {saving ? 'Saving...' : isEdit ? 'Save Changes' : 'Save Record'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
