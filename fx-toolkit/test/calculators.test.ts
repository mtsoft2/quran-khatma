import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findInstrument } from '../src/lib/instruments.ts';
import { pipValue, marginRequired, riskOfRuin, CalculatorError } from '../src/lib/calculators.ts';
import { calculatePositionSize } from '../src/lib/position-size.ts';

const near = (a: number, b: number, tol = 1e-6) =>
  assert.ok(Math.abs(a - b) < tol, `expected ${b}, got ${a}`);

test('pip value matches the standard figures', () => {
  near(pipValue(findInstrument('EURUSD')!, 1, 1), 10);
  near(pipValue(findInstrument('EURUSD')!, 0.1, 1), 1);
  near(pipValue(findInstrument('USDJPY')!, 1, 1 / 150), 1000 / 150);
  near(pipValue(findInstrument('XAUUSD')!, 1, 1), 1); // 0.01 x 100oz
});

test('pip value agrees with the position size calculator', () => {
  const instrument = findInstrument('GBPUSD')!;
  const r = calculatePositionSize({
    instrument, accountCurrency: 'USD', balance: 10_000, riskPercent: 1,
    entryPrice: 1.27, stopPrice: 1.265, quoteToAccount: 1, leverage: 30,
  });
  near(pipValue(instrument, 1, 1), r.pipValuePerLot);
});

test('margin is notional divided by leverage', () => {
  const m = marginRequired(findInstrument('EURUSD')!, 1, 1.1, 30, 1);
  near(m.notional, 110_000);
  near(m.margin, 110_000 / 30);
  near(m.marginAtRetailCap, 110_000 / 30);
  assert.equal(m.retailLeverageCap, 30);
  assert.equal(m.aboveRetailCap, false);
});

test('margin flags leverage above the retail cap and shows the cap cost', () => {
  const m = marginRequired(findInstrument('AUDUSD')!, 1, 0.65, 500, 1);
  assert.equal(m.retailLeverageCap, 20, 'AUD/USD is a non-major');
  assert.ok(m.aboveRetailCap);
  near(m.margin, 65_000 / 500);
  near(m.marginAtRetailCap, 65_000 / 20);
});

test('free margin is only reported when equity is supplied', () => {
  assert.equal(marginRequired(findInstrument('EURUSD')!, 1, 1.1, 30, 1).freeMargin, null);
  const withEquity = marginRequired(findInstrument('EURUSD')!, 1, 1.1, 30, 1, 10_000);
  near(withEquity.freeMargin!, 10_000 - 110_000 / 30);
});

test('risk of ruin rises with risk per trade', () => {
  const base = { winRatePct: 50, rewardRisk: 1.5, ruinThresholdPct: 50, trades: 200, seed: 5 };
  const small = riskOfRuin({ ...base, riskPerTradePct: 0.5 });
  const large = riskOfRuin({ ...base, riskPerTradePct: 10 });
  assert.ok(large.probability > small.probability,
    `10% risk (${large.probability}) should ruin more often than 0.5% (${small.probability})`);
});

test('a negative edge is far more likely to ruin than a positive one', () => {
  const base = { riskPerTradePct: 2, ruinThresholdPct: 50, trades: 300, seed: 8 };
  const good = riskOfRuin({ ...base, winRatePct: 55, rewardRisk: 2 });
  const bad = riskOfRuin({ ...base, winRatePct: 35, rewardRisk: 1 });
  assert.ok(good.edgePerTradeR > 0);
  assert.ok(bad.edgePerTradeR < 0);
  assert.ok(bad.probability > good.probability);
  assert.ok(bad.probability > 0.9, `a losing model over 300 trades should almost always ruin`);
});

test('risk of ruin is deterministic for a given seed', () => {
  // Chosen so ruin is common enough that two seeds genuinely disagree; with a
  // strong edge and small risk the probability is 0 under every seed, which
  // would make the seed comparison vacuous.
  const input = {
    winRatePct: 45, rewardRisk: 1.5, riskPerTradePct: 5,
    ruinThresholdPct: 40, trades: 300, seed: 99,
  };
  const first = riskOfRuin(input);
  assert.ok(first.probability > 0.05 && first.probability < 0.95, 'need a non-degenerate regime');
  assert.equal(riskOfRuin(input).probability, first.probability);
  assert.notEqual(riskOfRuin({ ...input, seed: 100 }).probability, first.probability);
});

test('a small risk on a real edge is effectively ruin-proof over a few hundred trades', () => {
  const result = riskOfRuin({
    winRatePct: 48, rewardRisk: 2, riskPerTradePct: 1,
    ruinThresholdPct: 40, trades: 250, seed: 99,
  });
  assert.equal(result.probability, 0);
  assert.ok(result.medianFinalPct > 100, 'the account should typically grow');
});

test('edge per trade in R matches the expectancy formula', () => {
  // 50% at 2R = 0.5*2 - 0.5 = +0.5R
  near(riskOfRuin({
    winRatePct: 50, rewardRisk: 2, riskPerTradePct: 1,
    ruinThresholdPct: 50, trades: 10, trials: 10,
  }).edgePerTradeR, 0.5);
  // 33.33% at 2R is break-even
  near(riskOfRuin({
    winRatePct: 100 / 3, rewardRisk: 2, riskPerTradePct: 1,
    ruinThresholdPct: 50, trades: 10, trials: 10,
  }).edgePerTradeR, 0, 1e-9);
});

test('calculators reject impossible inputs', () => {
  const eurusd = findInstrument('EURUSD')!;
  assert.throws(() => pipValue(eurusd, 0, 1), CalculatorError);
  assert.throws(() => pipValue(eurusd, 1, 0), CalculatorError);
  assert.throws(() => marginRequired(eurusd, 1, 1.1, 0, 1), CalculatorError);
  assert.throws(() => marginRequired(eurusd, 1, 0, 30, 1), CalculatorError);
  const ror = { winRatePct: 50, rewardRisk: 2, riskPerTradePct: 1, ruinThresholdPct: 50, trades: 100 };
  assert.throws(() => riskOfRuin({ ...ror, winRatePct: 101 }), CalculatorError);
  assert.throws(() => riskOfRuin({ ...ror, riskPerTradePct: 0 }), CalculatorError);
  assert.throws(() => riskOfRuin({ ...ror, ruinThresholdPct: 0 }), CalculatorError);
  assert.throws(() => riskOfRuin({ ...ror, trades: 0 }), CalculatorError);
});
