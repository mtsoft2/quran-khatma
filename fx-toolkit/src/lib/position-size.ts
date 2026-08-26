/**
 * Position sizing maths.
 *
 * Pure functions, no DOM and no network, so the same module runs in the browser
 * and in tests. All monetary results are expressed in the account currency.
 */

import {
  RETAIL_LEVERAGE_CAP,
  type Instrument,
} from './instruments.ts';

export type PositionSizeInput = {
  instrument: Instrument;
  accountCurrency: string;
  /** Account equity, in the account currency. */
  balance: number;
  /** Percentage of equity to risk on this trade, e.g. 1 for 1%. */
  riskPercent: number;
  entryPrice: number;
  stopPrice: number;
  /**
   * Units of account currency per 1 unit of the instrument's quote currency.
   * Resolve with `resolveQuoteToAccount` rather than setting this by hand.
   */
  quoteToAccount: number;
  /** Leverage the broker actually offers. Used for the margin figure. */
  leverage: number;
};

export type PositionSizeResult = {
  /** Account currency at risk if the stop is hit. */
  riskAmount: number;
  /** Distance from entry to stop, in pips. */
  stopPips: number;
  /** Value of one pip on a 1.00 lot position, in the account currency. */
  pipValuePerLot: number;
  /** Position size in standard lots. */
  lots: number;
  /** Position size in units of the base instrument. */
  units: number;
  /** Full contract value, in the account currency. */
  notional: number;
  /** Margin the position consumes at the chosen leverage. */
  margin: number;
  /** notional / balance — the leverage this trade actually uses. */
  effectiveLeverage: number;
  /** UK/EEA retail cap for this asset class. */
  retailLeverageCap: number;
  /** Margin this position would need at the retail cap. */
  marginAtRetailCap: number;
  /** True when the position exceeds what a UK/EEA retail account could open. */
  exceedsRetailCap: boolean;
  /** True when margin exceeds available equity at the chosen leverage. */
  exceedsBalance: boolean;
  warnings: string[];
};

export class PositionSizeError extends Error {}

/**
 * Work out how much of the account currency one unit of the quote currency is
 * worth.
 *
 * Two of the three cases need no input from the user:
 *   - the quote currency IS the account currency  -> 1
 *   - the base currency is the account currency   -> 1 / price
 * Anything else is a cross and needs a rate supplied.
 *
 * @returns the conversion rate, or `null` when the user must provide one.
 */
export function resolveQuoteToAccount(
  instrument: Instrument,
  accountCurrency: string,
  price: number,
): number | null {
  if (instrument.quote === accountCurrency) return 1;
  if (instrument.base === accountCurrency) {
    if (!(price > 0)) return null;
    return 1 / price;
  }
  return null;
}

export function calculatePositionSize(input: PositionSizeInput): PositionSizeResult {
  const {
    instrument, balance, riskPercent, entryPrice, stopPrice,
    quoteToAccount, leverage,
  } = input;

  if (!(balance > 0)) throw new PositionSizeError('Account balance must be greater than zero.');
  if (!(riskPercent > 0)) throw new PositionSizeError('Risk must be greater than zero.');
  if (riskPercent > 100) throw new PositionSizeError('Risk cannot exceed 100% of the account.');
  if (!(entryPrice > 0)) throw new PositionSizeError('Entry price must be greater than zero.');
  if (!(stopPrice > 0)) throw new PositionSizeError('Stop-loss price must be greater than zero.');
  if (entryPrice === stopPrice) throw new PositionSizeError('Entry and stop-loss cannot be the same price.');
  if (!(quoteToAccount > 0)) throw new PositionSizeError('Conversion rate must be greater than zero.');
  if (!(leverage > 0)) throw new PositionSizeError('Leverage must be greater than zero.');

  const riskAmount = balance * (riskPercent / 100);
  const stopDistance = Math.abs(entryPrice - stopPrice);
  const stopPips = stopDistance / instrument.pipSize;

  // Loss per unit held, converted into the account currency.
  const lossPerUnit = stopDistance * quoteToAccount;
  const units = riskAmount / lossPerUnit;
  const lots = units / instrument.contractSize;

  const pipValuePerLot = instrument.pipSize * instrument.contractSize * quoteToAccount;
  const notional = units * entryPrice * quoteToAccount;
  const margin = notional / leverage;
  const effectiveLeverage = notional / balance;

  const retailLeverageCap = RETAIL_LEVERAGE_CAP[instrument.assetClass];
  const marginAtRetailCap = notional / retailLeverageCap;
  const exceedsRetailCap = effectiveLeverage > retailLeverageCap;
  const exceedsBalance = margin > balance;

  const warnings: string[] = [];
  if (riskPercent > 5) {
    warnings.push(
      `Risking ${riskPercent}% of the account on one trade is unusually high. Most risk frameworks stay at or below 2%.`,
    );
  }
  if (leverage > retailLeverageCap) {
    warnings.push(
      `${leverage}:1 is above the ${retailLeverageCap}:1 retail cap for this asset class in the UK and EEA. That leverage is only available to professional clients, or through a broker outside those jurisdictions.`,
    );
  }
  if (exceedsRetailCap) {
    warnings.push(
      `This position needs ${effectiveLeverage.toFixed(1)}:1 leverage, above the ${retailLeverageCap}:1 retail cap. A UK or EEA retail account could not open it at this size — you would need a wider stop, a smaller risk percentage, or more equity.`,
    );
  }
  if (exceedsBalance) {
    warnings.push('Required margin exceeds the account balance, so this position cannot be opened.');
  }
  if (stopPips < 5) {
    warnings.push(
      `A ${stopPips.toFixed(1)}-pip stop is very tight. Spread and slippage alone may take it out.`,
    );
  }

  return {
    riskAmount, stopPips, pipValuePerLot, lots, units, notional, margin,
    effectiveLeverage, retailLeverageCap, marginAtRetailCap, exceedsRetailCap,
    exceedsBalance, warnings,
  };
}
