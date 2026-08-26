import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseStatement, parseNumber, parseDate } from '../src/lib/statement/parse.ts';
import { analyse, netOf } from '../src/lib/statement/metrics.ts';
import { StatementParseError } from '../src/lib/statement/types.ts';

const near = (a: number, b: number, tol = 1e-6) =>
  assert.ok(Math.abs(a - b) < tol, `expected ${b}, got ${a}`);

// An MT4 statement: two Time columns, two Price columns, a balance row that
// must be ignored, and space-grouped thousands.
const MT4 = `<html><body><table>
<tr><td>Ticket</td><td>Open Time</td><td>Type</td><td>Size</td><td>Item</td><td>Price</td>
    <td>S/L</td><td>T/P</td><td>Close Time</td><td>Price</td><td>Commission</td>
    <td>Taxes</td><td>Swap</td><td>Profit</td></tr>
<tr><td>101</td><td>2024.03.04 08:15:00</td><td>buy</td><td>0.50</td><td>eurusd</td><td>1.08500</td>
    <td>1.08000</td><td>1.09500</td><td>2024.03.04 11:45:00</td><td>1.09000</td><td>-3.50</td>
    <td>0.00</td><td>-1.20</td><td>250.00</td></tr>
<tr><td>102</td><td>2024.03.05 13:00:00</td><td>sell</td><td>1.00</td><td>gbpusd</td><td>1.27000</td>
    <td>1.27500</td><td>1.26000</td><td>2024.03.05 15:30:00</td><td>1.27400</td><td>-7.00</td>
    <td>0.00</td><td>-2.30</td><td>-400.00</td></tr>
<tr><td>103</td><td>2024.03.06 09:00:00</td><td>buy</td><td>2.00</td><td>eurusd</td><td>1.08800</td>
    <td>0</td><td>0</td><td>2024.03.08 17:00:00</td><td>1.09400</td><td>-14.00</td>
    <td>0.00</td><td>-18.50</td><td>1 200.00</td></tr>
<tr><td>104</td><td>2024.03.01 00:00:00</td><td>balance</td><td></td><td></td><td></td>
    <td></td><td></td><td></td><td></td><td></td><td></td><td></td><td>10000.00</td></tr>
</table></body></html>`;

test('parses an MT4 statement and ignores balance rows', () => {
  const parsed = parseStatement(MT4);
  assert.equal(parsed.format, 'mt4');
  assert.equal(parsed.trades.length, 3, 'the balance row must not become a trade');

  const [first] = parsed.trades;
  assert.equal(first!.ticket, '101');
  assert.equal(first!.symbol, 'eurusd');
  assert.equal(first!.side, 'buy');
  near(first!.volume, 0.5);
  near(first!.openPrice, 1.085);
  near(first!.closePrice, 1.09);
  near(first!.commission, -3.5);
  near(first!.swap, -1.2);
  near(first!.profit, 250);
  assert.equal(first!.openTime?.toISOString(), '2024-03-04T08:15:00.000Z');
  assert.equal(first!.closeTime?.toISOString(), '2024-03-04T11:45:00.000Z');
});

test('the two Time and Price columns map to open and close respectively', () => {
  const { trades } = parseStatement(MT4);
  const third = trades[2]!;
  near(third.openPrice, 1.088);
  near(third.closePrice, 1.094);
  assert.ok(third.closeTime! > third.openTime!);
  near(third.profit, 1200, 1e-9); // "1 200.00" with a space separator
});

test('computes cost drag from the trader own history', () => {
  const m = analyse(parseStatement(MT4).trades);

  assert.equal(m.tradeCount, 3);
  near(m.grossProfit, 1450);   // 250 + 1200
  near(m.grossLoss, 400);
  near(m.profitBeforeCosts, 1050);
  near(m.totalCommission, -24.5);
  near(m.totalSwap, -22);
  near(m.totalCosts, 46.5);
  near(m.netProfit, 1003.5);   // 1050 - 46.5

  // The headline: costs as a share of gross winnings.
  near(m.costDragPct!, (46.5 / 1450) * 100);
  near(m.costShareOfEdgePct!, (46.5 / 1050) * 100);
});

test('wins and losses are judged after costs, not before', () => {
  // Price P&L is +2 but commission and swap take it to -3 overall.
  const trades = parseStatement(`<table>
    <tr><td>Ticket</td><td>Type</td><td>Size</td><td>Item</td><td>Commission</td><td>Swap</td><td>Profit</td></tr>
    <tr><td>1</td><td>buy</td><td>0.1</td><td>EURUSD</td><td>-3.00</td><td>-2.00</td><td>2.00</td></tr>
  </table>`).trades;

  near(netOf(trades[0]!), -3);
  const m = analyse(trades);
  assert.equal(m.wins, 0);
  assert.equal(m.losses, 1);
});

test('parses an MT5 report', () => {
  const mt5 = `<html><title>Trade Report</title><body>
  <table><tr><td>Positions</td></tr>
  <tr><td>Time</td><td>Position</td><td>Symbol</td><td>Type</td><td>Volume</td><td>Price</td>
      <td>S/L</td><td>T/P</td><td>Time</td><td>Price</td><td>Commission</td><td>Swap</td><td>Profit</td></tr>
  <tr><td>2024.05.02 07:00:00</td><td>55501</td><td>XAUUSD</td><td>buy</td><td>0.10</td><td>2310.50</td>
      <td>0.00</td><td>0.00</td><td>2024.05.02 09:20:00</td><td>2325.00</td><td>-2.00</td><td>0.00</td><td>145.00</td></tr>
  </table></body></html>`;
  const parsed = parseStatement(mt5);
  assert.equal(parsed.format, 'mt5');
  assert.equal(parsed.trades.length, 1);
  assert.equal(parsed.trades[0]!.symbol, 'XAUUSD');
  near(parsed.trades[0]!.profit, 145);
});

test('parses a CSV export with reordered columns', () => {
  const csv = [
    'Symbol,Direction,Volume,Entry time,Exit time,Entry price,Exit price,Commission,Swap,Net profit',
    'EURUSD,Long,0.25,2024-06-03 10:00:00,2024-06-03 12:00:00,1.0900,1.0925,-1.25,0,62.50',
    'USDJPY,Short,0.50,2024-06-04 01:00:00,2024-06-04 03:30:00,157.20,157.60,-2.50,-0.80,-133.00',
  ].join('\n');

  const parsed = parseStatement(csv);
  assert.equal(parsed.trades.length, 2);
  assert.equal(parsed.trades[0]!.side, 'buy');
  assert.equal(parsed.trades[1]!.side, 'sell');
  near(parsed.trades[1]!.profit, -133);
});

test('handles semicolon CSV with comma decimals', () => {
  const csv = [
    'Symbol;Type;Size;Profit;Commission;Swap',
    'EURUSD;buy;0,10;125,50;-1,20;0',
  ].join('\n');
  const { trades } = parseStatement(csv);
  near(trades[0]!.volume, 0.1);
  near(trades[0]!.profit, 125.5);
  near(trades[0]!.commission, -1.2);
});

test('drawdown tracks the worst peak-to-trough run of net equity', () => {
  const rows = [
    'Symbol,Type,Size,Profit,Commission,Swap,Close Time',
    'A,buy,1,100,0,0,2024-01-01 10:00:00',
    'A,buy,1,-40,0,0,2024-01-02 10:00:00',
    'A,buy,1,-30,0,0,2024-01-03 10:00:00',
    'A,buy,1,90,0,0,2024-01-04 10:00:00',
  ].join('\n');
  const m = analyse(parseStatement(rows).trades);
  // Cumulative profit runs 100 -> 60 -> 30 -> 120; worst decline is 70.
  near(m.maxDrawdown, 70);
  near(m.netProfit, 120);
  // No opening balance in this CSV, so no percentage is offered.
  assert.equal(m.maxDrawdownPct, null);
});

test('drawdown percentage uses equity, not cumulative profit', () => {
  const rows = [
    'Symbol,Type,Size,Profit,Commission,Swap,Close Time',
    'x,balance,0,10000,0,0,2024-01-01 00:00:00',
    'A,buy,1,100,0,0,2024-01-01 10:00:00',
    'A,buy,1,-40,0,0,2024-01-02 10:00:00',
    'A,buy,1,-30,0,0,2024-01-03 10:00:00',
    'A,buy,1,90,0,0,2024-01-04 10:00:00',
  ].join('\n');
  const parsed = parseStatement(rows);
  assert.equal(parsed.openingBalance, 10_000);
  assert.equal(parsed.trades.length, 4, 'the balance row is not a trade');

  const m = analyse(parsed.trades, parsed.openingBalance);
  near(m.maxDrawdown, 70);
  // 70 against a peak equity of 10,100 - not 70% of cumulative profit.
  near(m.maxDrawdownPct!, (70 / 10_100) * 100);
  assert.ok(m.maxDrawdownPct! < 1, 'an ordinary dip must not read as a 70% drawdown');
});

test('groups by symbol, session hour, weekday and direction', () => {
  const m = analyse(parseStatement(MT4).trades);

  const eurusd = m.bySymbol.find((b) => b.key === 'eurusd')!;
  assert.equal(eurusd.trades, 2);
  near(eurusd.netProfit, 250 - 3.5 - 1.2 + 1200 - 14 - 18.5);

  assert.deepEqual(m.byHour.map((b) => b.key), ['08', '09', '13']);
  assert.deepEqual(m.byWeekday.map((b) => b.key), ['Monday', 'Tuesday', 'Wednesday']);

  const long = m.bySide.find((b) => b.key === 'Long')!;
  const short = m.bySide.find((b) => b.key === 'Short')!;
  assert.equal(long.trades, 2);
  assert.equal(short.trades, 1);
});

test('number parsing survives broker formatting quirks', () => {
  near(parseNumber('1 234.56')!, 1234.56);
  near(parseNumber('1,234.56')!, 1234.56);
  near(parseNumber('1.234,56')!, 1234.56);
  near(parseNumber('125,50')!, 125.5);
  near(parseNumber('(45.00)')!, -45);
  near(parseNumber('-3.50')!, -3.5);
  near(parseNumber('$1,200.00')!, 1200);
  assert.equal(parseNumber(''), null);
  assert.equal(parseNumber('n/a'), null);
});

test('date parsing covers MetaTrader, ISO and day-first', () => {
  assert.equal(parseDate('2024.03.04 08:15:00')?.toISOString(), '2024-03-04T08:15:00.000Z');
  assert.equal(parseDate('2024-03-04 08:15')?.toISOString(), '2024-03-04T08:15:00.000Z');
  assert.equal(parseDate('04/03/2024 08:15:00')?.toISOString(), '2024-03-04T08:15:00.000Z');
  assert.equal(parseDate(''), null);
});

test('rejects files that are not statements, with a usable message', () => {
  assert.throws(() => parseStatement(''), StatementParseError);
  assert.throws(() => parseStatement('just some prose about trading'), StatementParseError);
  assert.throws(
    () => parseStatement('<table><tr><td>Date</td><td>Note</td></tr><tr><td>x</td><td>y</td></tr></table>'),
    StatementParseError,
  );
});

test('detects the account currency when the statement declares it', () => {
  const parsed = parseStatement(`<table>
    <tr><td>Currency: GBP</td></tr>
    <tr><td>Ticket</td><td>Type</td><td>Size</td><td>Item</td><td>Profit</td></tr>
    <tr><td>1</td><td>buy</td><td>0.1</td><td>EURUSD</td><td>10</td></tr>
  </table>`);
  assert.equal(parsed.currency, 'GBP');
});

test('the bundled sample statement parses and produces sane metrics', async () => {
  const { SAMPLE_STATEMENT } = await import('../src/lib/statement/sample.ts');
  const parsed = parseStatement(SAMPLE_STATEMENT);

  assert.equal(parsed.currency, 'USD');
  assert.equal(parsed.trades.length, 84, 'the balance row is excluded');
  assert.equal(parsed.skipped, 0);

  const m = analyse(parsed.trades);
  assert.ok(m.winRate > 20 && m.winRate < 70, `implausible win rate: ${m.winRate}`);
  assert.ok(m.totalCosts > 0, 'the sample account should have paid costs');
  assert.ok(m.costDragPct !== null && m.costDragPct > 0);
  assert.ok(m.bySymbol.length === 4);
  assert.ok(m.byHour.length > 0 && m.byWeekday.length > 0);
  // Weekends are skipped when generating, so no Saturday or Sunday buckets.
  assert.ok(!m.byWeekday.some((b) => b.key === 'Saturday' || b.key === 'Sunday'));
  // Deterministic generator: the same numbers every run.
  const again = analyse(parseStatement(SAMPLE_STATEMENT).trades);
  assert.equal(m.netProfit, again.netProfit);
});

test('the sample statement reports drawdown against its declared opening balance', async () => {
  const { SAMPLE_STATEMENT } = await import('../src/lib/statement/sample.ts');
  const parsed = parseStatement(SAMPLE_STATEMENT);
  assert.equal(parsed.openingBalance, 25_000);

  const m = analyse(parsed.trades, parsed.openingBalance);
  assert.ok(m.maxDrawdownPct !== null);
  assert.ok(
    m.maxDrawdownPct! < 25,
    `a modest dip on a 25k account should not read as ${m.maxDrawdownPct}%`,
  );
});
