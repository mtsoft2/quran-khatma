import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findInstrument } from '../src/lib/instruments.ts';
import {
  calculatePositionSize,
  resolveQuoteToAccount,
  PositionSizeError,
} from '../src/lib/position-size.ts';

const near = (actual: number, expected: number, tolerance = 1e-6) =>
  assert.ok(
    Math.abs(actual - expected) < tolerance,
    `expected ${expected}, got ${actual}`,
  );

test('EUR/USD in a USD account sizes to the textbook 0.2 lots', () => {
  const instrument = findInstrument('EURUSD')!;
  const r = calculatePositionSize({
    instrument, accountCurrency: 'USD', balance: 10_000, riskPercent: 1,
    entryPrice: 1.1, stopPrice: 1.095, quoteToAccount: 1, leverage: 30,
  });
  near(r.stopPips, 50);
  near(r.pipValuePerLot, 10);
  near(r.lots, 0.2);
  near(r.riskAmount, 100);
  // 0.2 lots x $10/pip x 50 pips = the $100 risked
  near(r.lots * r.pipValuePerLot * r.stopPips, 100, 1e-9);
});

test('USD/JPY converts the quote currency back into the account currency', () => {
  const instrument = findInstrument('USDJPY')!;
  const quoteToAccount = resolveQuoteToAccount(instrument, 'USD', 150)!;
  near(quoteToAccount, 1 / 150);
  const r = calculatePositionSize({
    instrument, accountCurrency: 'USD', balance: 10_000, riskPercent: 1,
    entryPrice: 150, stopPrice: 149.5, quoteToAccount, leverage: 30,
  });
  near(r.stopPips, 50, 1e-9);
  near(r.pipValuePerLot, 1000 / 150, 1e-9); // ~$6.67 per pip per lot
  near(r.lots, 0.3, 1e-9);
  near(r.lots * r.pipValuePerLot * r.stopPips, 100, 1e-9);
});

test('base-currency accounts derive the rate from the price', () => {
  const instrument = findInstrument('EURUSD')!;
  near(resolveQuoteToAccount(instrument, 'EUR', 1.1)!, 1 / 1.1);
  // A cross with neither leg matching the account needs a user-supplied rate.
  assert.equal(resolveQuoteToAccount(findInstrument('GBPJPY')!, 'USD', 190), null);
});

test('AUD/USD is a non-major under ESMA, so it caps at 20:1', () => {
  assert.equal(findInstrument('AUDUSD')!.assetClass, 'fx-minor');
  assert.equal(findInstrument('EURUSD')!.assetClass, 'fx-major');
  const r = calculatePositionSize({
    instrument: findInstrument('AUDUSD')!, accountCurrency: 'USD', balance: 10_000,
    riskPercent: 1, entryPrice: 0.65, stopPrice: 0.645, quoteToAccount: 1, leverage: 20,
  });
  assert.equal(r.retailLeverageCap, 20);
});

test('flags a position a UK or EEA retail account could not open', () => {
  // A 2-pip stop forces an enormous position for the same 1% risk.
  const r = calculatePositionSize({
    instrument: findInstrument('EURUSD')!, accountCurrency: 'USD', balance: 10_000,
    riskPercent: 1, entryPrice: 1.1, stopPrice: 1.0998, quoteToAccount: 1, leverage: 30,
  });
  assert.ok(r.effectiveLeverage > 30);
  assert.ok(r.exceedsRetailCap);
  assert.ok(r.warnings.some((w) => w.includes('retail cap')));
});

test('gold uses a 100oz contract and a 20:1 cap', () => {
  const instrument = findInstrument('XAUUSD')!;
  assert.equal(instrument.contractSize, 100);
  const r = calculatePositionSize({
    instrument, accountCurrency: 'USD', balance: 25_000, riskPercent: 1,
    entryPrice: 2400, stopPrice: 2380, quoteToAccount: 1, leverage: 20,
  });
  assert.equal(r.retailLeverageCap, 20);
  near(r.riskAmount, 250);
  // 20 dollars of stop distance across N ounces must equal the risk
  near(r.units * 20, 250, 1e-9);
});

test('rejects impossible inputs', () => {
  const instrument = findInstrument('EURUSD')!;
  const base = {
    instrument, accountCurrency: 'USD', balance: 10_000, riskPercent: 1,
    entryPrice: 1.1, stopPrice: 1.095, quoteToAccount: 1, leverage: 30,
  };
  assert.throws(() => calculatePositionSize({ ...base, balance: 0 }), PositionSizeError);
  assert.throws(() => calculatePositionSize({ ...base, riskPercent: 0 }), PositionSizeError);
  assert.throws(() => calculatePositionSize({ ...base, stopPrice: 1.1 }), PositionSizeError);
  assert.throws(() => calculatePositionSize({ ...base, riskPercent: 101 }), PositionSizeError);
});
