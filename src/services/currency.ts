import type { Currency, ExchangeRatesState } from '../types/ledger';

export const CURRENCIES: Currency[] = ['CAD', 'CNY', 'USD'];

export const CURRENCY_META: Record<
  Currency,
  { code: Currency; symbol: string; name: string }
> = {
  CAD: { code: 'CAD', symbol: 'C$', name: 'Canadian Dollar' },
  CNY: { code: 'CNY', symbol: '¥', name: 'Chinese Yuan' },
  USD: { code: 'USD', symbol: '$', name: 'US Dollar' },
};

export const DEFAULT_RATES: Record<Currency, number> = {
  CAD: 1,
  CNY: 5.1,
  USD: 0.72,
};

export function getEffectiveRates(
  state: ExchangeRatesState,
): Record<Currency, number> {
  const raw = state.useManualOverride ? state.manualRates : state.liveRates;
  return {
    CAD: 1,
    CNY: raw.CNY > 0 ? raw.CNY : DEFAULT_RATES.CNY,
    USD: raw.USD > 0 ? raw.USD : DEFAULT_RATES.USD,
  };
}

export function convertAmount(
  amount: number,
  from: Currency,
  to: Currency,
  rates: Record<Currency, number>,
): number {
  if (from === to) return amount;
  const fromRate = rates[from] || 1;
  const toRate = rates[to] || 1;
  return (amount / fromRate) * toRate;
}

export interface FormatMoneyOptions {
  compact?: boolean;
  signed?: boolean;
  decimals?: number;
}

export function formatMoney(
  amount: number,
  currency: Currency,
  options: FormatMoneyOptions = {},
): string {
  const { compact = false, signed = false, decimals } = options;
  const symbol = CURRENCY_META[currency].symbol;
  const isNegative = amount < 0;
  const abs = Math.abs(amount);
  const signPrefix = isNegative ? '-' : signed && amount > 0 ? '+' : '';

  if (compact) {
    if (abs >= 1_000_000) {
      return `${signPrefix}${(abs / 1_000_000).toFixed(1)}M`;
    }
    if (abs >= 10_000) {
      return `${signPrefix}${(abs / 1_000).toFixed(1)}k`;
    }
    if (abs >= 1_000) {
      return `${signPrefix}${(abs / 1_000).toFixed(1)}k`;
    }
    if (abs >= 100) {
      return `${signPrefix}${Math.round(abs)}`;
    }
    if (abs >= 10) {
      return `${signPrefix}${Number(abs.toFixed(1))}`;
    }
    return `${signPrefix}${Number(abs.toFixed(2))}`;
  }

  const dp = decimals ?? 2;
  const formatted = abs.toLocaleString('en-US', {
    minimumFractionDigits: dp,
    maximumFractionDigits: dp,
  });
  return `${signPrefix}${symbol}${formatted}`;
}

export async function fetchLiveRates(): Promise<{
  rates: Record<Currency, number>;
  updatedAt: string;
  source: string;
}> {
  try {
    const res = await fetch(
      'https://api.frankfurter.dev/v1/latest?base=CAD&symbols=CNY,USD',
      { cache: 'no-store' },
    );
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = (await res.json()) as {
      rates?: { CNY?: number; USD?: number };
    };
    if (data.rates?.CNY && data.rates?.USD) {
      return {
        rates: {
          CAD: 1,
          CNY: Number(data.rates.CNY.toFixed(4)),
          USD: Number(data.rates.USD.toFixed(4)),
        },
        updatedAt: new Date().toISOString(),
        source: 'Frankfurter (ECB)',
      };
    }
    throw new Error('Incomplete rates payload');
  } catch {
    const fallbackRes = await fetch('https://open.er-api.com/v6/latest/CAD', {
      cache: 'no-store',
    });
    if (!fallbackRes.ok) {
      throw new Error(`Exchange rate fetch failed (${fallbackRes.status})`);
    }
    const fallbackData = (await fallbackRes.json()) as {
      rates?: { CNY?: number; USD?: number };
    };
    if (!fallbackData.rates?.CNY || !fallbackData.rates?.USD) {
      throw new Error('Fallback rates payload incomplete');
    }
    return {
      rates: {
        CAD: 1,
        CNY: Number(fallbackData.rates.CNY.toFixed(4)),
        USD: Number(fallbackData.rates.USD.toFixed(4)),
      },
      updatedAt: new Date().toISOString(),
      source: 'ExchangeRate-API',
    };
  }
}
