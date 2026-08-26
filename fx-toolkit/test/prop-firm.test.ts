import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  simulate, ruleLevels, edgePerTrade, makeRandom, PropFirmError, PRESETS,
  type ChallengeRules, type TraderModel,
} from '../src/lib/prop-firm.ts';

const rules = (over: Partial<ChallengeRules> = {}): ChallengeRules => ({
  accountSize: 100_000,
  phases: [{ targetPct: 8, maxDays: 0, minTradingDays: 3 }],
  maxDailyLossPct: 5,
  maxDrawdownPct: 10,
  drawdownType: 'static',
  fee: 500,
  ...over,
});

const trader = (over: Partial<TraderModel> = {}): TraderModel => ({
  winRatePct: 50,
  riskPerTradePct: 1,
  rewardRisk: 2,
  tradesPerDay: 3,
  ...over,
});

test('the simulation is deterministic for a given seed', () => {
  const a = simulate(rules(), trader(), 2000, 42);
  const b = simulate(rules(), trader(), 2000, 42);
  assert.equal(a.overallPassRate, b.overallPassRate);
  assert.notEqual(simulate(rules(), trader(), 2000, 43).overallPassRate, a.overallPassRate);
});

test('a strong edge passes far more often than a negative one', () => {
  const good = simulate(rules(), trader({ winRatePct: 60, rewardRisk: 2 }), 3000, 7);
  const bad = simulate(rules(), trader({ winRatePct: 25, rewardRisk: 1 }), 3000, 7);
  assert.ok(good.overallPassRate > bad.overallPassRate);
  assert.ok(good.overallPassRate > 0.5, `expected a good edge to usually pass, got ${good.overallPassRate}`);
  assert.ok(bad.overallPassRate < 0.05, `expected a losing model to rarely pass, got ${bad.overallPassRate}`);
});

test('adding a second phase can only reduce the overall pass rate', () => {
  const one = simulate(rules(), trader({ winRatePct: 55 }), 3000, 11);
  const two = simulate(
    rules({ phases: [
      { targetPct: 8, maxDays: 0, minTradingDays: 3 },
      { targetPct: 5, maxDays: 0, minTradingDays: 3 },
    ] }),
    trader({ winRatePct: 55 }), 3000, 11,
  );
  assert.ok(two.overallPassRate <= one.overallPassRate);
  assert.equal(two.phasePassRates.length, 2);
});

test('a tighter daily loss limit fails more accounts on daily loss', () => {
  const loose = simulate(rules({ maxDailyLossPct: 8 }), trader(), 3000, 5);
  const tight = simulate(rules({ maxDailyLossPct: 2 }), trader(), 3000, 5);
  assert.ok(tight.failures['daily-loss'] > loose.failures['daily-loss']);
  assert.ok(tight.overallPassRate < loose.overallPassRate);
});

test('trailing drawdown is harder to survive than static at the same percentage', () => {
  const staticDd = simulate(rules({ drawdownType: 'static' }), trader({ winRatePct: 55 }), 3000, 9);
  const trailing = simulate(rules({ drawdownType: 'trailing' }), trader({ winRatePct: 55 }), 3000, 9);
  assert.ok(
    trailing.overallPassRate <= staticDd.overallPassRate,
    `trailing ${trailing.overallPassRate} should not beat static ${staticDd.overallPassRate}`,
  );
});

test('a day limit produces time-limit failures that unlimited time does not', () => {
  const limited = simulate(
    rules({ phases: [{ targetPct: 8, maxDays: 5, minTradingDays: 1 }] }),
    trader({ winRatePct: 50 }), 2000, 3,
  );
  const unlimited = simulate(
    rules({ phases: [{ targetPct: 8, maxDays: 0, minTradingDays: 1 }] }),
    trader({ winRatePct: 50 }), 2000, 3,
  );
  assert.ok(limited.failures['time-limit'] > 0);
  assert.ok(limited.failures['time-limit'] > unlimited.failures['time-limit']);
});

test('minimum trading days delays a pass that the target alone would allow', () => {
  // A huge edge would clear 8% on day one but for the minimum-days rule.
  const t = trader({ winRatePct: 100, riskPerTradePct: 3, rewardRisk: 3, tradesPerDay: 3 });
  const noMin = simulate(rules({ phases: [{ targetPct: 8, maxDays: 0, minTradingDays: 1 }] }), t, 200, 1);
  const withMin = simulate(rules({ phases: [{ targetPct: 8, maxDays: 0, minTradingDays: 10 }] }), t, 200, 1);
  assert.equal(noMin.medianDaysToPass, 1);
  assert.equal(withMin.medianDaysToPass, 10);
});

test('expected cost to pass is the fee divided by the pass rate', () => {
  const result = simulate(rules({ fee: 500 }), trader({ winRatePct: 55 }), 3000, 13);
  assert.ok(result.overallPassRate > 0);
  const expected = 500 / result.overallPassRate;
  assert.ok(Math.abs(result.expectedCostToPass! - expected) < 1e-9);
  assert.ok(Math.abs(result.expectedAttempts! - 1 / result.overallPassRate) < 1e-9);
});

test('an unpassable model reports no expected cost rather than infinity', () => {
  const result = simulate(
    rules({ phases: [{ targetPct: 50, maxDays: 2, minTradingDays: 1 }] }),
    trader({ winRatePct: 1, rewardRisk: 0.5 }), 500, 2,
  );
  assert.equal(result.overallPassRate, 0);
  assert.equal(result.expectedCostToPass, null);
  assert.equal(result.expectedAttempts, null);
  assert.equal(result.medianDaysToPass, null);
});

test('rule levels convert percentages into the balances you actually watch', () => {
  const levels = ruleLevels(rules({ accountSize: 50_000, maxDailyLossPct: 4, maxDrawdownPct: 8 }));
  assert.equal(levels.dailyLossFloor, 48_000);
  assert.equal(levels.staticDrawdownFloor, 46_000);
  assert.equal(levels.phaseTargets[0], 54_000);
});

test('edge per trade is positive only when the model actually has an edge', () => {
  assert.ok(edgePerTrade(rules(), trader({ winRatePct: 50, rewardRisk: 2 })) > 0);
  assert.ok(edgePerTrade(rules(), trader({ winRatePct: 40, rewardRisk: 1 })) < 0);
  // 33.4% at 2R is just above break-even.
  assert.ok(edgePerTrade(rules(), trader({ winRatePct: 33.4, rewardRisk: 2 })) > 0);
});

test('rejects impossible configurations', () => {
  assert.throws(() => simulate(rules({ accountSize: 0 }), trader()), PropFirmError);
  assert.throws(() => simulate(rules({ phases: [] }), trader()), PropFirmError);
  assert.throws(() => simulate(rules(), trader({ winRatePct: 150 })), PropFirmError);
  assert.throws(() => simulate(rules(), trader({ riskPerTradePct: 0 })), PropFirmError);
  assert.throws(() => simulate(rules({ maxDrawdownPct: 0 }), trader()), PropFirmError);
});

test('every preset is runnable', () => {
  for (const preset of Object.values(PRESETS)) {
    const result = simulate(
      { accountSize: 100_000, fee: 500, phases: [...preset.phases],
        maxDailyLossPct: preset.maxDailyLossPct, maxDrawdownPct: preset.maxDrawdownPct,
        drawdownType: preset.drawdownType },
      trader({ winRatePct: 52 }), 1000, 21,
    );
    assert.ok(result.overallPassRate >= 0 && result.overallPassRate <= 1);
    assert.equal(result.phasePassRates.length, preset.phases.length);
  }
});

test('the seeded generator stays inside [0, 1)', () => {
  const random = makeRandom(99);
  for (let i = 0; i < 10_000; i++) {
    const value = random();
    assert.ok(value >= 0 && value < 1);
  }
});
