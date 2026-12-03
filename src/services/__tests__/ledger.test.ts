import { describe, expect, it } from 'vitest';
import { DEFAULT_CATEGORIES } from '../../data/defaultCategories';
import type {
  ExchangeRatesState,
  LedgerBackupPayload,
  Transaction,
} from '../../types/ledger';
import {
  computeCategoryBreakdown,
  computeSubcategoryBreakdown,
  computeSummary,
  computeTimeSeries,
} from '../analytics';
import { convertAmount, formatMoney, getEffectiveRates } from '../currency';
import {
  areLedgerPayloadsEqual,
  base64ToUtf8,
  mergeLedgerData,
  utf8ToBase64,
} from '../githubSync';

const RATES = { CAD: 1, CNY: 5.0, USD: 0.7 };

describe('Currency conversion & formatting', () => {
  it('converts between CAD, CNY, and USD accurately', () => {
    expect(convertAmount(100, 'CAD', 'CNY', RATES)).toBeCloseTo(500, 6);
    expect(convertAmount(500, 'CNY', 'CAD', RATES)).toBeCloseTo(100, 6);
    expect(convertAmount(500, 'CNY', 'USD', RATES)).toBeCloseTo(70, 6);
    expect(convertAmount(70, 'USD', 'CNY', RATES)).toBeCloseTo(500, 6);
  });

  it('uses manual override rates when enabled', () => {
    const state: ExchangeRatesState = {
      base: 'CAD',
      liveRates: { CAD: 1, CNY: 5.1, USD: 0.72 },
      liveUpdatedAt: '2026-12-01T00:00:00Z',
      useManualOverride: true,
      manualRates: { CAD: 1, CNY: 5.25, USD: 0.75 },
    };
    expect(getEffectiveRates(state)).toEqual({ CAD: 1, CNY: 5.25, USD: 0.75 });
  });

  it('formats standard and compact amounts cleanly', () => {
    expect(formatMoney(1234.5, 'CAD')).toBe('C$1,234.50');
    expect(formatMoney(-42.5, 'USD')).toBe('-US$42.50'.replace('US$', '$'));
    expect(formatMoney(1250, 'CAD', { compact: true })).toBe('1.3k');
  });
});

describe('Analytics aggregation', () => {
  const sampleTx: Transaction[] = [
    {
      id: 't1',
      date: '2026-12-01',
      type: 'expense',
      amount: 100,
      currency: 'CAD',
      categoryId: 'groceries',
      subcategory: 'Grocery',
      note: 'Costco',
      createdAt: '2026-12-01T10:00:00Z',
      updatedAt: '2026-12-01T10:00:00Z',
    },
    {
      id: 't2',
      date: '2026-12-02',
      type: 'expense',
      amount: 500,
      currency: 'CNY', // = 100 CAD at rate 5.0
      categoryId: 'groceries',
      subcategory: 'Beverages',
      note: 'Tea',
      createdAt: '2026-12-02T10:00:00Z',
      updatedAt: '2026-12-02T10:00:00Z',
    },
    {
      id: 't3',
      date: '2026-12-02',
      type: 'income',
      amount: 1000,
      currency: 'CAD',
      categoryId: 'salary',
      subcategory: 'Wages',
      note: 'Paycheck',
      createdAt: '2026-12-02T11:00:00Z',
      updatedAt: '2026-12-02T11:00:00Z',
    },
    {
      id: 't4-deleted',
      date: '2026-12-02',
      type: 'expense',
      amount: 9999,
      currency: 'CAD',
      categoryId: 'dining',
      subcategory: 'Restaurants',
      note: 'Deleted',
      createdAt: '2026-12-02T12:00:00Z',
      updatedAt: '2026-12-02T12:05:00Z',
      deleted: true,
    },
  ];

  it('ignores tombstoned records and computes net & savings rate', () => {
    const summary = computeSummary(sampleTx, 'CAD', RATES);
    expect(summary.totalIncome).toBeCloseTo(1000, 6);
    expect(summary.totalExpense).toBeCloseTo(200, 6);
    expect(summary.net).toBeCloseTo(800, 6);
    expect(summary.savingsRate).toBeCloseTo(80, 6);
    expect(summary.totalCount).toBe(3);
  });

  it('computes parent and subcategory breakdowns summing to exact totals', () => {
    const breakdown = computeCategoryBreakdown(
      sampleTx,
      DEFAULT_CATEGORIES,
      'expense',
      'CAD',
      RATES,
    );
    expect(breakdown).toHaveLength(1);
    expect(breakdown[0].name).toBe('Groceries');
    expect(breakdown[0].total).toBeCloseTo(200, 6);
    expect(breakdown[0].subcategories).toHaveLength(2);
    const subSum = breakdown[0].subcategories.reduce((acc, s) => acc + s.total, 0);
    expect(subSum).toBeCloseTo(breakdown[0].total, 6);
  });

  it('computes flat subcategory breakdown globally and filtered by parent category', () => {
    const extended: Transaction[] = [
      ...sampleTx,
      {
        id: 't5',
        date: '2026-12-03',
        type: 'expense',
        amount: 200,
        currency: 'CAD',
        categoryId: 'dining',
        subcategory: 'Restaurants',
        note: 'Dinner',
        createdAt: '2026-12-03T18:00:00Z',
        updatedAt: '2026-12-03T18:00:00Z',
      },
    ];
    const allSubs = computeSubcategoryBreakdown(
      extended,
      DEFAULT_CATEGORIES,
      'expense',
      'CAD',
      RATES,
    );
    expect(allSubs).toHaveLength(3);
    expect(allSubs[0].name).toBe('Restaurants');
    expect(allSubs[0].percentage).toBeCloseTo(50, 6);
    const totalPct = allSubs.reduce((acc, s) => acc + s.percentage, 0);
    expect(totalPct).toBeCloseTo(100, 6);

    const groceriesSubs = computeSubcategoryBreakdown(
      extended,
      DEFAULT_CATEGORIES,
      'expense',
      'CAD',
      RATES,
      'groceries',
    );
    expect(groceriesSubs).toHaveLength(2);
    expect(groceriesSubs[0].percentage).toBeCloseTo(50, 6);
    expect(groceriesSubs[1].percentage).toBeCloseTo(50, 6);
  });

  it('builds continuous monthly time series with daily granularity', () => {
    const series = computeTimeSeries(
      sampleTx,
      {
        mode: 'month',
        month: '2026-12',
        year: '2026',
        startDate: '2026-12-01',
        endDate: '2026-12-31',
      },
      'CAD',
      RATES,
    );
    expect(series).toHaveLength(31);
    expect(series[0].expense).toBe(100);
    expect(series[1].income).toBe(1000);
    expect(series[1].expense).toBe(100);
    expect(series[1].net).toBe(900);
  });
});

describe('GitHub sync UTF-8 Base64 & LWW merge', () => {
  it('round-trips UTF-8 Chinese notes and GitHub line-wrapped base64', () => {
    const original = JSON.stringify({
      notes: ['咖啡', '超市购物', '房租水电', 'Costco ☕'],
    });
    const encoded = utf8ToBase64(original);
    // Simulate GitHub Contents API 60-char line wrapping
    const wrapped = encoded.replace(/(.{60})/g, '$1\n');
    expect(base64ToUtf8(wrapped)).toBe(original);
  });

  it('compares ledger payloads canonically ignoring exportedAt and order', () => {
    const p1: LedgerBackupPayload = {
      schemaVersion: 1,
      exportedAt: '2026-12-02T10:00:00Z',
      categories: [DEFAULT_CATEGORIES[0], DEFAULT_CATEGORIES[1]],
      transactions: [
        {
          id: 'tx-2',
          date: '2026-12-02',
          type: 'expense',
          amount: 15,
          currency: 'CAD',
          categoryId: 'dining',
          subcategory: 'Restaurants',
          note: 'Lunch',
          createdAt: '2026-12-02T12:00:00Z',
          updatedAt: '2026-12-02T12:00:00Z',
        },
        {
          id: 'tx-1',
          date: '2026-12-01',
          type: 'expense',
          amount: 40,
          currency: 'CAD',
          categoryId: 'groceries',
          subcategory: 'Grocery',
          note: '',
          createdAt: '2026-12-01T12:00:00Z',
          updatedAt: '2026-12-01T12:00:00Z',
        },
      ],
    };
    const p2: LedgerBackupPayload = {
      schemaVersion: 1,
      exportedAt: '2026-12-02T23:59:59Z',
      categories: [DEFAULT_CATEGORIES[1], DEFAULT_CATEGORIES[0]],
      transactions: [...p1.transactions].reverse(),
    };
    expect(areLedgerPayloadsEqual(p1, p2)).toBe(true);

    const p3: LedgerBackupPayload = {
      ...p2,
      transactions: [
        p2.transactions[0],
        { ...p2.transactions[1], amount: 42 },
      ],
    };
    expect(areLedgerPayloadsEqual(p1, p3)).toBe(false);
  });

  it('merges transactions by LWW updatedAt and preserves tombstones & subcategories', () => {
    const local: LedgerBackupPayload = {
      schemaVersion: 1,
      exportedAt: '2026-12-02T12:00:00Z',
      categories: [
        {
          ...DEFAULT_CATEGORIES[0],
          subcategories: [...DEFAULT_CATEGORIES[0].subcategories, 'Organic'],
          updatedAt: '2026-12-02T12:00:00Z',
        },
      ],
      transactions: [
        {
          id: 'a',
          date: '2026-12-01',
          type: 'expense',
          amount: 25,
          currency: 'CAD',
          categoryId: 'groceries',
          subcategory: 'Grocery',
          note: 'local newer',
          createdAt: '2026-12-01T10:00:00Z',
          updatedAt: '2026-12-02T12:00:00Z',
        },
        {
          id: 'b',
          date: '2026-12-01',
          type: 'expense',
          amount: 10,
          currency: 'CAD',
          categoryId: 'dining',
          subcategory: 'Restaurants',
          note: 'deleted locally',
          createdAt: '2026-12-01T10:00:00Z',
          updatedAt: '2026-12-02T13:00:00Z',
          deleted: true,
        },
      ],
    };

    const remote: LedgerBackupPayload = {
      schemaVersion: 1,
      exportedAt: '2026-12-02T11:00:00Z',
      categories: [
        {
          ...DEFAULT_CATEGORIES[0],
          subcategories: [...DEFAULT_CATEGORIES[0].subcategories, 'Bakery'],
          updatedAt: '2026-12-02T11:00:00Z',
        },
      ],
      transactions: [
        {
          id: 'a',
          date: '2026-12-01',
          type: 'expense',
          amount: 20,
          currency: 'CAD',
          categoryId: 'groceries',
          subcategory: 'Grocery',
          note: 'remote older',
          createdAt: '2026-12-01T10:00:00Z',
          updatedAt: '2026-12-01T10:00:00Z',
        },
        {
          id: 'b',
          date: '2026-12-01',
          type: 'expense',
          amount: 10,
          currency: 'CAD',
          categoryId: 'dining',
          subcategory: 'Restaurants',
          note: 'still active remotely',
          createdAt: '2026-12-01T10:00:00Z',
          updatedAt: '2026-12-01T10:00:00Z',
        },
        {
          id: 'c',
          date: '2026-12-02',
          type: 'income',
          amount: 50,
          currency: 'CAD',
          categoryId: 'resale',
          subcategory: 'Items Sold',
          note: 'from phone',
          createdAt: '2026-12-02T09:00:00Z',
          updatedAt: '2026-12-02T09:00:00Z',
        },
      ],
    };

    const merged = mergeLedgerData(local, remote);
    const byId = new Map(merged.transactions.map((t) => [t.id, t]));
    expect(byId.get('a')?.amount).toBe(25);
    expect(byId.get('a')?.note).toBe('local newer');
    expect(byId.get('b')?.deleted).toBe(true);
    expect(byId.get('c')?.amount).toBe(50);

    const mergedGroceries = merged.categories.find((c) => c.id === 'groceries');
    expect(mergedGroceries?.subcategories).toContain('Organic');
    expect(mergedGroceries?.subcategories).toContain('Bakery');
  });
});
