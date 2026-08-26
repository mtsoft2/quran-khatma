/**
 * Proprietary-firm evaluation simulator.
 *
 * Evaluations are usually presented as a profit target. In practice the binding
 * constraints are the two loss limits, and whether you hit the target before you
 * trip one of them is a probabilistic question — so this runs the account
 * forward many times rather than computing a single "expected" path.
 *
 * It deliberately does not project profits from a funded account. The output is
 * a pass probability and what the attempts are expected to cost, both of which
 * follow from the user's own assumptions.
 */

export type DrawdownType = 'static' | 'trailing';

export type PhaseRules = {
  /** Profit target as a percentage of the starting balance. */
  targetPct: number;
  /** Maximum days allowed. 0 means unlimited. */
  maxDays: number;
  /** Minimum days on which at least one trade must be placed. */
  minTradingDays: number;
};

export type ChallengeRules = {
  accountSize: number;
  phases: PhaseRules[];
  /** Daily loss limit as a percentage of the starting balance. */
  maxDailyLossPct: number;
  /** Overall drawdown limit as a percentage. */
  maxDrawdownPct: number;
  drawdownType: DrawdownType;
  /** Cost of one attempt. */
  fee: number;
};

export type TraderModel = {
  winRatePct: number;
  /** Risk per trade as a percentage of the starting balance. */
  riskPerTradePct: number;
  /** Reward-to-risk ratio on winning trades. */
  rewardRisk: number;
  tradesPerDay: number;
};

export type FailureReason = 'daily-loss' | 'max-drawdown' | 'time-limit';

export type PhaseOutcome = {
  passed: boolean;
  reason: FailureReason | null;
  days: number;
};

export type SimulationResult = {
  trials: number;
  /** Probability of clearing each phase, given the previous one was cleared. */
  phasePassRates: number[];
  /** Probability of clearing every phase in a single attempt. */
  overallPassRate: number;
  failures: Record<FailureReason, number>;
  /** Median days to clear all phases, across successful attempts. */
  medianDaysToPass: number | null;
  /** 1 / overallPassRate — attempts expected before one succeeds. */
  expectedAttempts: number | null;
  /** fee x expectedAttempts. */
  expectedCostToPass: number | null;
};

export class PropFirmError extends Error {}

/** Deterministic generator so a given seed always yields the same result. */
export function makeRandom(seed: number): () => number {
  let state = (seed >>> 0) || 1;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0x1_0000_0000;
  };
}

/** Hard cap on simulated days when a phase has no time limit. */
const UNLIMITED_DAY_CAP = 400;

function runPhase(
  rules: ChallengeRules,
  phase: PhaseRules,
  trader: TraderModel,
  random: () => number,
): PhaseOutcome {
  const start = rules.accountSize;
  const riskAmount = start * (trader.riskPerTradePct / 100);
  const winAmount = riskAmount * trader.rewardRisk;
  const target = start * (1 + phase.targetPct / 100);
  const dailyLossLimit = start * (rules.maxDailyLossPct / 100);
  const winProbability = trader.winRatePct / 100;

  let balance = start;
  let peak = start;
  const dayCap = phase.maxDays > 0 ? phase.maxDays : UNLIMITED_DAY_CAP;

  for (let day = 1; day <= dayCap; day++) {
    const dayStart = balance;

    for (let t = 0; t < trader.tradesPerDay; t++) {
      balance += random() < winProbability ? winAmount : -riskAmount;
      if (balance > peak) peak = balance;

      // Daily loss is checked continuously — most firms breach intraday.
      if (dayStart - balance >= dailyLossLimit) {
        return { passed: false, reason: 'daily-loss', days: day };
      }

      const floor =
        rules.drawdownType === 'static'
          ? start * (1 - rules.maxDrawdownPct / 100)
          : peak * (1 - rules.maxDrawdownPct / 100);
      if (balance <= floor) {
        return { passed: false, reason: 'max-drawdown', days: day };
      }

      // The target only counts once the minimum trading days are served.
      if (balance >= target && day >= phase.minTradingDays) {
        return { passed: true, reason: null, days: day };
      }
    }
  }

  return { passed: false, reason: 'time-limit', days: dayCap };
}

function validate(rules: ChallengeRules, trader: TraderModel): void {
  if (!(rules.accountSize > 0)) throw new PropFirmError('Account size must be greater than zero.');
  if (rules.phases.length === 0) throw new PropFirmError('Add at least one phase.');
  if (!(rules.maxDailyLossPct > 0)) throw new PropFirmError('Daily loss limit must be greater than zero.');
  if (!(rules.maxDrawdownPct > 0)) throw new PropFirmError('Maximum drawdown must be greater than zero.');
  if (rules.fee < 0) throw new PropFirmError('Fee cannot be negative.');
  if (!(trader.riskPerTradePct > 0)) throw new PropFirmError('Risk per trade must be greater than zero.');
  if (trader.winRatePct < 0 || trader.winRatePct > 100) {
    throw new PropFirmError('Win rate must be between 0 and 100 percent.');
  }
  if (!(trader.rewardRisk > 0)) throw new PropFirmError('Reward-to-risk must be greater than zero.');
  if (!(trader.tradesPerDay >= 1)) throw new PropFirmError('Trades per day must be at least 1.');
  for (const phase of rules.phases) {
    if (!(phase.targetPct > 0)) throw new PropFirmError('Each phase needs a profit target above zero.');
  }
}

export function simulate(
  rules: ChallengeRules,
  trader: TraderModel,
  trials = 5000,
  seed = 12345,
): SimulationResult {
  validate(rules, trader);

  const random = makeRandom(seed);
  const phaseWins = new Array(rules.phases.length).fill(0);
  const phaseAttempts = new Array(rules.phases.length).fill(0);
  const failures: Record<FailureReason, number> = {
    'daily-loss': 0, 'max-drawdown': 0, 'time-limit': 0,
  };
  const daysToPass: number[] = [];
  let overallWins = 0;

  for (let trial = 0; trial < trials; trial++) {
    let totalDays = 0;
    let cleared = true;

    for (let p = 0; p < rules.phases.length; p++) {
      phaseAttempts[p]++;
      const outcome = runPhase(rules, rules.phases[p]!, trader, random);
      totalDays += outcome.days;

      if (outcome.passed) {
        phaseWins[p]++;
      } else {
        failures[outcome.reason!]++;
        cleared = false;
        break;
      }
    }

    if (cleared) {
      overallWins++;
      daysToPass.push(totalDays);
    }
  }

  const overallPassRate = overallWins / trials;
  daysToPass.sort((a, b) => a - b);

  return {
    trials,
    phasePassRates: phaseWins.map((wins, i) =>
      phaseAttempts[i] > 0 ? wins / phaseAttempts[i] : 0,
    ),
    overallPassRate,
    failures,
    medianDaysToPass:
      daysToPass.length > 0 ? daysToPass[Math.floor(daysToPass.length / 2)]! : null,
    expectedAttempts: overallPassRate > 0 ? 1 / overallPassRate : null,
    expectedCostToPass: overallPassRate > 0 ? rules.fee / overallPassRate : null,
  };
}

/** The rule limits expressed as balances, which is how you actually watch them. */
export function ruleLevels(rules: ChallengeRules) {
  const start = rules.accountSize;
  return {
    dailyLossFloor: start - start * (rules.maxDailyLossPct / 100),
    staticDrawdownFloor: start * (1 - rules.maxDrawdownPct / 100),
    phaseTargets: rules.phases.map((p) => start * (1 + p.targetPct / 100)),
  };
}

/**
 * Expected value per trade, in account currency. Negative means the trader model
 * loses money on average, in which case no evaluation is passable except by luck.
 */
export function edgePerTrade(rules: ChallengeRules, trader: TraderModel): number {
  const risk = rules.accountSize * (trader.riskPerTradePct / 100);
  const p = trader.winRatePct / 100;
  return p * risk * trader.rewardRisk - (1 - p) * risk;
}

/** Presets matching the shapes most firms sell. Percentages, not firm names. */
export const PRESETS = {
  'two-phase': {
    label: 'Two phase (8% / 5%)',
    phases: [
      { targetPct: 8, maxDays: 0, minTradingDays: 3 },
      { targetPct: 5, maxDays: 0, minTradingDays: 3 },
    ],
    maxDailyLossPct: 5,
    maxDrawdownPct: 10,
    drawdownType: 'static' as DrawdownType,
  },
  'one-phase': {
    label: 'One phase (10%, trailing)',
    phases: [{ targetPct: 10, maxDays: 0, minTradingDays: 5 }],
    maxDailyLossPct: 5,
    maxDrawdownPct: 6,
    drawdownType: 'trailing' as DrawdownType,
  },
  'time-limited': {
    label: 'Two phase, 30 / 60 day limits',
    phases: [
      { targetPct: 8, maxDays: 30, minTradingDays: 5 },
      { targetPct: 5, maxDays: 60, minTradingDays: 5 },
    ],
    maxDailyLossPct: 5,
    maxDrawdownPct: 10,
    drawdownType: 'static' as DrawdownType,
  },
} as const;
