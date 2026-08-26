/**
 * Small browser-side helpers shared by the calculator pages.
 *
 * Kept out of the calculation modules so those stay pure and testable in Node.
 */

import type { Instrument } from './instruments.ts';

/** Format in the account currency, falling back when Intl rejects the code. */
export function money(value: number, currency: string, maximumFractionDigits = 2): string {
  try {
    return new Intl.NumberFormat(undefined, {
      style: 'currency', currency, maximumFractionDigits,
    }).format(value);
  } catch {
    return `${value.toFixed(maximumFractionDigits)} ${currency}`;
  }
}

export function num(value: number, dp = 2): string {
  return new Intl.NumberFormat(undefined, {
    minimumFractionDigits: dp, maximumFractionDigits: dp,
  }).format(value);
}

/**
 * Show or hide the manual conversion-rate field depending on whether the rate
 * can be derived from the instrument and account currency, and return the rate
 * to use.
 *
 * @returns the conversion rate, or null when the user still has to supply one.
 */
export function bindInstrumentFields(
  instrument: Instrument,
  accountCurrency: string,
  price: number,
  resolve: (i: Instrument, c: string, p: number) => number | null,
): number | null {
  const row = document.getElementById('rateRow') as HTMLElement | null;
  const hint = document.getElementById('rateHint');
  const input = document.getElementById('quoteToAccount') as HTMLInputElement | null;
  if (!row || !input) return resolve(instrument, accountCurrency, price);

  const derived = resolve(instrument, accountCurrency, price);
  if (derived !== null) {
    row.hidden = true;
    return derived;
  }

  row.hidden = false;
  if (hint) hint.textContent = `— ${accountCurrency} per 1 ${instrument.quote}`;
  const manual = parseFloat(input.value);
  return Number.isFinite(manual) && manual > 0 ? manual : null;
}
