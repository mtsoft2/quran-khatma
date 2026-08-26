/**
 * A synthetic MT4 statement, so the analyser can be tried without uploading a
 * real one.
 *
 * Generated from a seeded pseudo-random sequence rather than Math.random so the
 * sample is identical on every visit and in tests. The account is deliberately
 * ordinary: a small genuine edge, partly eaten by commission and swap.
 */

/** Deterministic linear congruential generator — same numbers every time. */
function makeRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0x1_0000_0000;
  };
}

type Spec = { symbol: string; pip: number; base: number; decimals: number; perLot: number };

const SYMBOLS: Spec[] = [
  { symbol: 'EURUSD', pip: 0.0001, base: 1.085, decimals: 5, perLot: 10 },
  { symbol: 'GBPUSD', pip: 0.0001, base: 1.268, decimals: 5, perLot: 10 },
  { symbol: 'USDJPY', pip: 0.01, base: 151.4, decimals: 3, perLot: 6.6 },
  { symbol: 'XAUUSD', pip: 0.01, base: 2318.0, decimals: 2, perLot: 1 },
];

function buildStatement(): string {
  const random = makeRandom(20240601);
  const rows: string[] = [];
  let ticket = 480_000;
  // Start on Monday 4 March 2024.
  let day = new Date(Date.UTC(2024, 2, 4, 8, 0, 0));

  for (let i = 0; i < 84; i++) {
    // Advance 0-2 days, skipping weekends.
    day = new Date(day.getTime() + (6 + random() * 40) * 3_600_000);
    while (day.getUTCDay() === 0 || day.getUTCDay() === 6) {
      day = new Date(day.getTime() + 24 * 3_600_000);
    }
    // Cluster entries around the London and New York sessions.
    const hour = random() < 0.6 ? 7 + Math.floor(random() * 4) : 13 + Math.floor(random() * 4);
    const openTime = new Date(
      Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate(), hour,
        Math.floor(random() * 60)),
    );

    const spec = SYMBOLS[Math.floor(random() * SYMBOLS.length)]!;
    const side = random() < 0.52 ? 'buy' : 'sell';
    const volume = Math.round((0.2 + random() * 0.8) * 20) / 20;

    // A modest edge: wins are less frequent but larger than losses.
    const won = random() < 0.44;
    const pips = won ? 18 + random() * 55 : -(12 + random() * 30);
    const profit = pips * spec.perLot * volume * (spec.symbol === 'XAUUSD' ? 10 : 1);

    const openPrice = spec.base * (1 + (random() - 0.5) * 0.02);
    const direction = side === 'buy' ? 1 : -1;
    const closePrice = openPrice + direction * pips * spec.pip;

    const holdHours = 1 + random() * 30;
    const closeTime = new Date(openTime.getTime() + holdHours * 3_600_000);

    const commission = -Math.round(volume * 7 * 100) / 100;
    // Swap only accrues if the position was held past the daily rollover.
    const swap = holdHours > 14 ? -Math.round(volume * (2 + random() * 6) * 100) / 100 : 0;

    const fmt = (d: Date) =>
      `${d.getUTCFullYear()}.${String(d.getUTCMonth() + 1).padStart(2, '0')}.` +
      `${String(d.getUTCDate()).padStart(2, '0')} ` +
      `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}:00`;

    rows.push(
      `<tr><td>${ticket++}</td><td>${fmt(openTime)}</td><td>${side}</td>` +
      `<td>${volume.toFixed(2)}</td><td>${spec.symbol}</td>` +
      `<td>${openPrice.toFixed(spec.decimals)}</td><td>0.00000</td><td>0.00000</td>` +
      `<td>${fmt(closeTime)}</td><td>${closePrice.toFixed(spec.decimals)}</td>` +
      `<td>${commission.toFixed(2)}</td><td>0.00</td><td>${swap.toFixed(2)}</td>` +
      `<td>${profit.toFixed(2)}</td></tr>`,
    );
  }

  return `<html><head><title>Statement</title></head><body>
<table>
<tr><td>Account: 5140233</td><td>Name: Sample Account</td><td>Currency: USD</td></tr>
<tr><td>Ticket</td><td>Open Time</td><td>Type</td><td>Size</td><td>Item</td><td>Price</td>
    <td>S/L</td><td>T/P</td><td>Close Time</td><td>Price</td><td>Commission</td>
    <td>Taxes</td><td>Swap</td><td>Profit</td></tr>
<tr><td>479999</td><td>2024.03.01 00:00:00</td><td>balance</td><td></td><td></td><td></td>
    <td></td><td></td><td></td><td></td><td></td><td></td><td></td><td>25000.00</td></tr>
${rows.join('\n')}
</table></body></html>`;
}

export const SAMPLE_STATEMENT: string = buildStatement();
