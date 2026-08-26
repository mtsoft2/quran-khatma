/** Normalised shape every statement format is reduced to. */
export type Trade = {
  ticket: string;
  symbol: string;
  side: 'buy' | 'sell';
  /** Position size in lots. */
  volume: number;
  openTime: Date | null;
  closeTime: Date | null;
  openPrice: number;
  closePrice: number;
  /** Broker commission. Negative when charged. */
  commission: number;
  /** Overnight financing. Negative when charged. */
  swap: number;
  /** Price P&L, excluding commission and swap. */
  profit: number;
};

export type StatementFormat = 'mt4' | 'mt5' | 'ctrader-csv' | 'generic-csv';

export type ParsedStatement = {
  format: StatementFormat;
  trades: Trade[];
  /** Account currency if the statement declares one. */
  currency: string | null;
  /**
   * Opening balance, taken from the first deposit or balance row. Needed to
   * express drawdown as a share of equity rather than of cumulative profit.
   */
  openingBalance: number | null;
  /** Rows that looked like trades but could not be parsed. */
  skipped: number;
};

export class StatementParseError extends Error {}
