/**
 * The smaller calculators.
 *
 * Each is a pure function over the same instrument data the position sizer uses,
 * so a pip value quoted on one page always agrees with the pip value quoted on
 * another.
 */

import { RETAIL_LEVERAGE_CAP, type Instrument } from './instruments.ts';

export class CalculatorError extends Error {}

/** Value of one pip on a given position, in the account currency. */
export function pipValue(
  instrument: Instrument,
  lots: number,
  quoteToAccount: number,
): number {
  if (!(lots > 0)) throw new CalculatorError('Position size must be greater than zero.');
  if (!(quoteToAccount > 0)) throw new CalculatorError('Conversion rate must be greater than zero.');
  return instrument.pipSize * instrument.contractSize * lots * quoteToAccount;
}

export type MarginResult = {
  notional: number;
  margin: number;
  /** Margin required at the UK/EEA retail cap for this asset class. */
  marginAtRetailCap: number;
  retailLeverageCap: number;
  /** Free margin left from the given equity, at the chosen leverage. */
  freeMargin: number | null;
  /** True when the chosen leverage is above what a retail client may be offered. */
  aboveRetailCap: boolean;
};

export function marginRequired(
  instrument: Instrument,
  lots: number,
  price: number,
  leverage: number,
  quoteToAccount: number,
  equity?: number,
): MarginResult {
  if (!(lots > 0)) throw new CalculatorError('Position size must be greater than zero.');
  if (!(price > 0)) throw new CalculatorError('Price must be greater than zero.');
  if (!(leverage > 0)) throw new CalculatorError('Leverage must be greater than zero.');
  if (!(quoteToAccount > 0)) throw new CalculatorError('Conversion rate must be greater than zero.');

  const notional = lots * instrument.contractSize * price * quoteToAccount;
  const margin = notional / leverage;
  const retailLeverageCap = RETAIL_LEVERAGE_CAP[instrument.assetClass];

  return {
    notional,
    margin,
    marginAtRetailCap: notional / retailLeverageCap,
    retailLeverageCap,
    freeMargin: equity !== undefined && equity > 0 ? equity - margin : null,
    aboveRetailCap: leverage > retailLeverageCap,
  };
}

export type RiskOfRuinInput = {
  winRatePct: number;
  rewardRisk: number;
  /** Risk per trade as a percentage of current equity — fixed fractional. */
  riskPerTradePct: number;
  /** Ruin is defined as equity falling this far below the starting balance. */
  ruinThresholdPct: number;
  trades: number;
  trials?: number;
  seed?: number;
};

export type RiskOfRuinResult = {
  /** Probability of hitting the ruin threshold within the trade horizon. */
  probability: number;
  /** Median ending equity as a percentage of the starting balance. */
  medianFinalPct: number;
  /** Median of the worst drawdown seen in each trial, as a percentage. */
  medianMaxDrawdownPct: number;
  /** Expected value of one trade, as a percentage of equity risked. */
  edgePerTradeR: number;
  trials: number;
};

function makeRandom(seed: number): () => number {
  let state = (seed >>> 0) || 1;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0x1_0000_0000;
  };
}

const median = (values: number[]): number => {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)]!;
};

/**
 * Probability of a losing streak taking the account below a threshold.
 *
 * Uses fixed-fractional sizing on current equity, which is what a percentage
 * risk rule actually does: losses shrink the next position, so the account
 * approaches zero without reaching it. Ruin is therefore defined as a drawdown
 * threshold rather than a zero balance.
 */
export function riskOfRuin(input: RiskOfRuinInput): RiskOfRuinResult {
  const { winRatePct, rewardRisk, riskPerTradePct, ruinThresholdPct, trades } = input;
  const trials = input.trials ?? 5000;

  if (winRatePct < 0 || winRatePct > 100) throw new CalculatorError('Win rate must be between 0 and 100 percent.');
  if (!(rewardRisk > 0)) throw new CalculatorError('Reward-to-risk must be greater than zero.');
  if (!(riskPerTradePct > 0) || riskPerTradePct > 100) throw new CalculatorError('Risk per trade must be between 0 and 100 percent.');
  if (!(ruinThresholdPct > 0) || ruinThresholdPct > 100) throw new CalculatorError('Ruin threshold must be between 0 and 100 percent.');
  if (!(trades >= 1)) throw new CalculatorError('Number of trades must be at least 1.');

  const random = makeRandom(input.seed ?? 4242);
  const winProbability = winRatePct / 100;
  const fraction = riskPerTradePct / 100;
  const ruinLevel = 1 - ruinThresholdPct / 100;

  let ruined = 0;
  const finals: number[] = [];
  const drawdowns: number[] = [];

  for (let trial = 0; trial < trials; trial++) {
    let equity = 1;
    let peak = 1;
    let worstDrawdown = 0;
    let hitRuin = false;

    for (let t = 0; t < trades; t++) {
      equity += random() < winProbability
        ? equity * fraction * rewardRisk
        : -equity * fraction;

      if (equity > peak) peak = equity;
      const decline = (peak - equity) / peak;
      if (decline > worstDrawdown) worstDrawdown = decline;

      if (equity <= ruinLevel) { hitRuin = true; break; }
    }

    if (hitRuin) ruined++;
    finals.push(equity * 100);
    drawdowns.push(worstDrawdown * 100);
  }

  return {
    probability: ruined / trials,
    medianFinalPct: median(finals),
    medianMaxDrawdownPct: median(drawdowns),
    edgePerTradeR: winProbability * rewardRisk - (1 - winProbability),
    trials,
  };
}
