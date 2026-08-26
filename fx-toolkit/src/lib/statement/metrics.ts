/**
 * Statement analytics.
 *
 * The headline number is cost drag: commission and swap as a share of gross
 * winnings. It is the figure brokers never put in front of you, it is entirely
 * factual, and it is computed from the trader's own history — which is why it is
 * a legitimate reason to consider switching rather than a promotional claim.
 */

import type { Trade } from './types.ts';

export type Bucket = {
  key: string;
  trades: number;
  netProfit: number;
  winRate: number;
};

export type Metrics = {
  tradeCount: number;
  wins: number;
  losses: number;
  breakEven: number;
  winRate: number;

  /** Sum of positive price P&L, before costs. */
  grossProfit: number;
  /** Sum of negative price P&L as a positive number, before costs. */
  grossLoss: number;
  /** grossProfit - grossLoss. What the strategy made before the broker was paid. */
  profitBeforeCosts: number;

  totalCommission: number;
  totalSwap: number;
  /** Positive when the account was charged overall. */
  totalCosts: number;
  /** Costs as a percentage of gross winnings. null when there were no winnings. */
  costDragPct: number | null;
  /** What fraction of profit-before-costs the costs consumed. null if that was <= 0. */
  costShareOfEdgePct: number | null;

  netProfit: number;
  profitFactor: number | null;
  expectancy: number;

  avgWin: number;
  avgLoss: number;
  largestWin: number;
  largestLoss: number;

  /** Worst peak-to-trough decline, in account currency. */
  maxDrawdown: number;
  /**
   * That decline as a share of peak EQUITY. Only available when the statement
   * declares an opening balance — as a share of cumulative profit alone the
   * figure looks alarming and means very little.
   */
  maxDrawdownPct: number | null;

  bySymbol: Bucket[];
  byHour: Bucket[];
  byWeekday: Bucket[];
  bySide: Bucket[];

  avgDurationMinutes: number | null;
  firstTrade: Date | null;
  lastTrade: Date | null;
  totalVolume: number;
};

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** Net result of one trade, after the broker has been paid. */
export const netOf = (t: Trade): number => t.profit + t.commission + t.swap;

function bucket(trades: Trade[], keyOf: (t: Trade) => string | null): Bucket[] {
  const groups = new Map<string, Trade[]>();
  for (const trade of trades) {
    const key = keyOf(trade);
    if (key === null) continue;
    const existing = groups.get(key);
    if (existing) existing.push(trade);
    else groups.set(key, [trade]);
  }

  return [...groups.entries()].map(([key, group]) => {
    const wins = group.filter((t) => netOf(t) > 0).length;
    return {
      key,
      trades: group.length,
      netProfit: group.reduce((sum, t) => sum + netOf(t), 0),
      winRate: (wins / group.length) * 100,
    };
  });
}

/**
 * Worst peak-to-trough decline of the running equity curve.
 *
 * The percentage is taken against peak equity, which needs the opening balance.
 * Without it only the currency amount is reported: a 1,600 drawdown against a
 * 1,900 peak in cumulative profit is 85%, which sounds ruinous and is really a
 * 6% dip on a 25,000 account.
 */
function drawdown(
  ordered: Trade[],
  openingBalance: number | null,
): { maxDrawdown: number; maxDrawdownPct: number | null } {
  const start = openingBalance ?? 0;
  let equity = start;
  let peak = start;
  let maxDrawdown = 0;
  let peakAtWorst = start;

  for (const trade of ordered) {
    equity += netOf(trade);
    if (equity > peak) peak = equity;
    const decline = peak - equity;
    if (decline > maxDrawdown) {
      maxDrawdown = decline;
      peakAtWorst = peak;
    }
  }

  return {
    maxDrawdown,
    maxDrawdownPct:
      openingBalance !== null && peakAtWorst > 0 ? (maxDrawdown / peakAtWorst) * 100 : null,
  };
}

export function analyse(trades: Trade[], openingBalance: number | null = null): Metrics {
  const tradeCount = trades.length;
  const nets = trades.map(netOf);

  const wins = nets.filter((n) => n > 0).length;
  const losses = nets.filter((n) => n < 0).length;
  const breakEven = tradeCount - wins - losses;

  const grossProfit = trades.reduce((s, t) => s + (t.profit > 0 ? t.profit : 0), 0);
  const grossLoss = trades.reduce((s, t) => s + (t.profit < 0 ? -t.profit : 0), 0);
  const profitBeforeCosts = grossProfit - grossLoss;

  const totalCommission = trades.reduce((s, t) => s + t.commission, 0);
  const totalSwap = trades.reduce((s, t) => s + t.swap, 0);
  const totalCosts = -(totalCommission + totalSwap);

  const netProfit = nets.reduce((s, n) => s + n, 0);

  const winningNets = nets.filter((n) => n > 0);
  const losingNets = nets.filter((n) => n < 0);
  const sumWins = winningNets.reduce((s, n) => s + n, 0);
  const sumLosses = losingNets.reduce((s, n) => s + n, 0);

  // Ordered by close time where available, otherwise the order given.
  const ordered = trades.some((t) => t.closeTime)
    ? [...trades].sort(
        (a, b) => (a.closeTime?.getTime() ?? 0) - (b.closeTime?.getTime() ?? 0),
      )
    : trades;

  const durations = trades
    .filter((t) => t.openTime && t.closeTime)
    .map((t) => (t.closeTime!.getTime() - t.openTime!.getTime()) / 60_000)
    .filter((m) => m >= 0);

  const times = ordered.map((t) => t.closeTime ?? t.openTime).filter(Boolean) as Date[];

  return {
    tradeCount,
    wins,
    losses,
    breakEven,
    winRate: tradeCount > 0 ? (wins / tradeCount) * 100 : 0,

    grossProfit,
    grossLoss,
    profitBeforeCosts,

    totalCommission,
    totalSwap,
    totalCosts,
    costDragPct: grossProfit > 0 ? (totalCosts / grossProfit) * 100 : null,
    costShareOfEdgePct: profitBeforeCosts > 0 ? (totalCosts / profitBeforeCosts) * 100 : null,

    netProfit,
    profitFactor: sumLosses < 0 ? sumWins / -sumLosses : null,
    expectancy: tradeCount > 0 ? netProfit / tradeCount : 0,

    avgWin: winningNets.length > 0 ? sumWins / winningNets.length : 0,
    avgLoss: losingNets.length > 0 ? sumLosses / losingNets.length : 0,
    largestWin: winningNets.length > 0 ? Math.max(...winningNets) : 0,
    largestLoss: losingNets.length > 0 ? Math.min(...losingNets) : 0,

    ...drawdown(ordered, openingBalance),

    bySymbol: bucket(trades, (t) => t.symbol).sort((a, b) => b.trades - a.trades),
    byHour: bucket(trades, (t) =>
      t.openTime ? String(t.openTime.getUTCHours()).padStart(2, '0') : null,
    ).sort((a, b) => a.key.localeCompare(b.key)),
    byWeekday: bucket(trades, (t) =>
      t.openTime ? WEEKDAYS[t.openTime.getUTCDay()]! : null,
    ).sort((a, b) => WEEKDAYS.indexOf(a.key) - WEEKDAYS.indexOf(b.key)),
    bySide: bucket(trades, (t) => (t.side === 'buy' ? 'Long' : 'Short')),

    avgDurationMinutes:
      durations.length > 0 ? durations.reduce((s, d) => s + d, 0) / durations.length : null,
    firstTrade: times[0] ?? null,
    lastTrade: times[times.length - 1] ?? null,
    totalVolume: trades.reduce((s, t) => s + t.volume, 0),
  };
}
