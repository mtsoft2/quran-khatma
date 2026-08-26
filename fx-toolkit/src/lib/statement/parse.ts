/**
 * Statement parsing.
 *
 * MT4, MT5 and cTrader all export a table of closed trades with broadly the same
 * columns under different names, so rather than one parser per vendor there is a
 * single header-driven mapper. It locates the header row, maps known column
 * aliases to fields, and reads everything after it. That tolerates the column
 * reordering and extra columns different brokers add to the same nominal format.
 */

import { extractTableRows } from './html.ts';
import {
  StatementParseError,
  type ParsedStatement,
  type StatementFormat,
  type Trade,
} from './types.ts';

/** Column aliases, lowercased. Order within each list is not significant. */
const ALIASES = {
  ticket: ['ticket', 'position', 'deal', 'order', 'order id', 'position id', 'id', 'deal id'],
  symbol: ['item', 'symbol', 'instrument', 'pair'],
  side: ['type', 'side', 'direction', 'action'],
  volume: ['size', 'volume', 'lots', 'quantity', 'closing quantity', 'amount'],
  openTime: ['open time', 'opening time', 'entry time', 'time'],
  closeTime: ['close time', 'closing time', 'exit time'],
  openPrice: ['open price', 'opening price', 'entry price', 'price'],
  closePrice: ['close price', 'closing price', 'exit price'],
  commission: ['commission', 'commissions', 'comm', 'fee', 'fees'],
  swap: ['swap', 'swaps', 'rollover', 'storage', 'interest'],
  profit: ['profit', 'net profit', 'gross profit', 'p/l', 'pnl', 'p&l', 'result'],
} as const;

type Field = keyof typeof ALIASES;
type ColumnMap = Partial<Record<Field, number>>;

/** Rows whose side column is one of these are cash movements, not trades. */
const NON_TRADE_SIDES = new Set([
  'balance', 'credit', 'deposit', 'withdrawal', 'transfer', 'correction',
  'commission', 'bonus', 'rebate',
]);

/**
 * Parse a number as MetaTrader and friends write it: spaces or commas as
 * thousands separators, parentheses or a leading minus for negatives.
 */
export function parseNumber(raw: string): number | null {
  if (!raw) return null;
  const negative = /^\(.*\)$/.test(raw.trim());
  const cleaned = raw
    .replace(/[()]/g, '')
    .replace(/[\s  ]/g, '')
    .replace(/[^0-9.,+-]/g, '');
  if (!cleaned) return null;

  // Decide which separator is decimal by looking at which appears last.
  const lastComma = cleaned.lastIndexOf(',');
  const lastDot = cleaned.lastIndexOf('.');
  let normalised = cleaned;
  if (lastComma > -1 && lastDot > -1) {
    normalised = lastComma > lastDot
      ? cleaned.replace(/\./g, '').replace(',', '.')
      : cleaned.replace(/,/g, '');
  } else if (lastComma > -1) {
    // A lone comma is a decimal separator unless it groups three digits.
    normalised = /,\d{3}$/.test(cleaned) ? cleaned.replace(/,/g, '') : cleaned.replace(',', '.');
  }

  const value = Number(normalised);
  if (!Number.isFinite(value)) return null;
  return negative ? -Math.abs(value) : value;
}

/** MetaTrader writes `2024.01.15 09:30:00`; others use ISO or slashes. */
export function parseDate(raw: string): Date | null {
  if (!raw) return null;
  const text = raw.trim();
  const match = text.match(
    /^(\d{4})[.\-/](\d{1,2})[.\-/](\d{1,2})[ T]+(\d{1,2}):(\d{2})(?::(\d{2}))?/,
  );
  if (match) {
    const [, y, mo, d, h, mi, s] = match;
    return new Date(Date.UTC(+y!, +mo! - 1, +d!, +h!, +mi!, +(s ?? 0)));
  }
  // Day-first, as some European exports use.
  const dayFirst = text.match(
    /^(\d{1,2})[.\-/](\d{1,2})[.\-/](\d{4})[ T]+(\d{1,2}):(\d{2})(?::(\d{2}))?/,
  );
  if (dayFirst) {
    const [, d, mo, y, h, mi, s] = dayFirst;
    return new Date(Date.UTC(+y!, +mo! - 1, +d!, +h!, +mi!, +(s ?? 0)));
  }
  const fallback = new Date(text);
  return Number.isNaN(fallback.getTime()) ? null : fallback;
}

/**
 * Match a header row to fields.
 *
 * MT4 and MT5 both emit two columns called "Time" and two called "Price" — the
 * first pair belongs to the open, the second to the close. So a repeated alias
 * is assigned to openTime/openPrice first and closeTime/closePrice second.
 */
function mapColumns(header: string[]): ColumnMap {
  const map: ColumnMap = {};
  const normalised = header.map((h) => h.toLowerCase().replace(/\s+/g, ' ').trim());

  const claim = (field: Field, index: number) => {
    if (map[field] === undefined) map[field] = index;
  };

  normalised.forEach((label, index) => {
    if (!label) return;
    for (const field of Object.keys(ALIASES) as Field[]) {
      if ((ALIASES[field] as readonly string[]).includes(label)) {
        // A bare repeated "time"/"price" fills the close slot once open is taken.
        if (field === 'openTime' && map.openTime !== undefined && label === 'time') {
          claim('closeTime', index);
        } else if (field === 'openPrice' && map.openPrice !== undefined && label === 'price') {
          claim('closePrice', index);
        } else {
          claim(field, index);
        }
        return;
      }
    }
  });

  return map;
}

/** A header row is one that yields enough fields to reconstruct a trade. */
function isUsableHeader(map: ColumnMap): boolean {
  return (
    map.symbol !== undefined &&
    map.side !== undefined &&
    map.profit !== undefined &&
    map.volume !== undefined
  );
}

function normaliseSide(raw: string): 'buy' | 'sell' | null {
  const text = raw.toLowerCase().trim();
  if (NON_TRADE_SIDES.has(text)) return null;
  if (text.startsWith('buy') || text === 'long' || text === 'b') return 'buy';
  if (text.startsWith('sell') || text === 'short' || text === 's') return 'sell';
  return null;
}

/** Turn a table — from HTML or CSV — into trades. */
export function parseRows(
  rows: string[][],
): { trades: Trade[]; skipped: number; openingBalance: number | null } {
  let map: ColumnMap | null = null;
  let headerIndex = -1;

  for (let i = 0; i < rows.length; i++) {
    const candidate = mapColumns(rows[i]!);
    if (isUsableHeader(candidate)) {
      map = candidate;
      headerIndex = i;
      break;
    }
  }

  if (!map) {
    throw new StatementParseError(
      'Could not find a table of trades. Export a detailed statement or history report and upload that file.',
    );
  }

  const at = (row: string[], field: Field): string =>
    map![field] === undefined ? '' : (row[map![field]!] ?? '');

  const trades: Trade[] = [];
  let skipped = 0;
  let openingBalance: number | null = null;

  for (let i = headerIndex + 1; i < rows.length; i++) {
    const row = rows[i]!;
    if (row.length < 4) continue;

    const rawSide = at(row, 'side').toLowerCase().trim();
    const side = normaliseSide(rawSide);
    if (side === null) {
      // The opening deposit is the first balance row, and it is what makes a
      // drawdown percentage meaningful.
      if (openingBalance === null && (rawSide === 'balance' || rawSide === 'deposit')) {
        const amount = parseNumber(at(row, 'profit'));
        if (amount !== null && amount > 0) openingBalance = amount;
      }
      continue; // balance entries, summary rows, repeated headers
    }

    const symbol = at(row, 'symbol').trim();
    const volume = parseNumber(at(row, 'volume'));
    const profit = parseNumber(at(row, 'profit'));

    if (!symbol || volume === null || profit === null) {
      skipped++;
      continue;
    }

    trades.push({
      ticket: at(row, 'ticket') || String(i),
      symbol,
      side,
      volume,
      openTime: parseDate(at(row, 'openTime')),
      closeTime: parseDate(at(row, 'closeTime')),
      openPrice: parseNumber(at(row, 'openPrice')) ?? 0,
      closePrice: parseNumber(at(row, 'closePrice')) ?? 0,
      commission: parseNumber(at(row, 'commission')) ?? 0,
      swap: parseNumber(at(row, 'swap')) ?? 0,
      profit,
    });
  }

  return { trades, skipped, openingBalance };
}

/** Split one CSV line, honouring quoted fields. */
function splitCsvLine(line: string, delimiter: string): string[] {
  const cells: string[] = [];
  let current = '';
  let quoted = false;

  for (let i = 0; i < line.length; i++) {
    const char = line[i]!;
    if (quoted) {
      if (char === '"') {
        if (line[i + 1] === '"') { current += '"'; i++; }
        else quoted = false;
      } else current += char;
    } else if (char === '"') {
      quoted = true;
    } else if (char === delimiter) {
      cells.push(current.trim());
      current = '';
    } else {
      current += char;
    }
  }
  cells.push(current.trim());
  return cells;
}

function detectDelimiter(sample: string): string {
  const counts = [',', ';', '\t'].map((d) => ({
    d, n: (sample.match(new RegExp(d === '\t' ? '\\t' : d, 'g')) ?? []).length,
  }));
  counts.sort((a, b) => b.n - a.n);
  return counts[0]!.n > 0 ? counts[0]!.d : ',';
}

function csvToRows(text: string): string[][] {
  const lines = text.split(/\r?\n/).filter((l) => l.trim() !== '');
  if (lines.length === 0) return [];
  const delimiter = detectDelimiter(lines.slice(0, 5).join('\n'));
  return lines.map((line) => splitCsvLine(line, delimiter));
}

function detectFormat(text: string, isHtml: boolean): StatementFormat {
  const head = text.slice(0, 4000).toLowerCase();
  if (isHtml) {
    // MT5 reports label the section "Positions" and the id column "Position".
    if (head.includes('>positions<') || head.includes('trade report')) return 'mt5';
    return 'mt4';
  }
  if (head.includes('ctrader') || head.includes('closing deal')) return 'ctrader-csv';
  return 'generic-csv';
}

/** Account currency, when the statement states it. */
function detectCurrency(text: string): string | null {
  const match = text.match(/currency\s*[:<>\s|,]*([A-Z]{3})\b/i);
  return match ? match[1]!.toUpperCase() : null;
}

export function parseStatement(text: string): ParsedStatement {
  if (!text.trim()) throw new StatementParseError('That file is empty.');

  const isHtml = /<\s*(table|html|tr)\b/i.test(text.slice(0, 6000));
  const rows = isHtml ? extractTableRows(text) : csvToRows(text);

  if (rows.length === 0) {
    throw new StatementParseError('No table rows found in that file.');
  }

  const { trades, skipped, openingBalance } = parseRows(rows);
  if (trades.length === 0) {
    throw new StatementParseError(
      'Found a table but no closed trades in it. Make sure the export covers a period with closed positions.',
    );
  }

  return {
    format: detectFormat(text, isHtml),
    trades,
    currency: detectCurrency(text),
    openingBalance,
    skipped,
  };
}
