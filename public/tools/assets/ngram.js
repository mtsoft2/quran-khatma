/* ==========================================================================
   Toolshed — n-gram wasted-spend engine
   --------------------------------------------------------------------------
   Pure functions, no DOM. Everything here runs in the visitor's browser;
   no search term ever leaves the machine.
   ========================================================================== */

window.TS = window.TS || {};
TS.ngram = {};

/* Negating a lone stopword ("for", "my", "best") wrecks an account, so these
   are never offered as one-word negatives by default. */
TS.ngram.STOPWORDS = {};
('a an and are as at be but by for from how i in is it my me of on or our that the their there ' +
 'this to us was we what when where which who will with you your do does did can could should ' +
 'would have has had not no if then than so its it s'
).split(' ').forEach(function (w) { TS.ngram.STOPWORDS[w] = true; });

TS.ngram.tokenize = function (term) {
  return String(term || '')
    .toLowerCase()
    .replace(/[’']/g, '')            // don't split "men's" into two tokens
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
};

/**
 * Build n-gram aggregates from normalised rows.
 *
 * rows: [{ term, impressions, clicks, cost, conversions, convValue, excluded }]
 * opts: { sizes:[1,2,3], minImpressions, includeStopwordUnigrams, skipExcluded }
 */
TS.ngram.build = function (rows, opts) {
  opts = opts || {};
  const sizes = opts.sizes || [1, 2, 3];
  const minImpr = opts.minImpressions || 0;
  const skipExcluded = opts.skipExcluded !== false;

  const totals = { impressions: 0, clicks: 0, cost: 0, conversions: 0, convValue: 0, terms: 0, skipped: 0 };
  const bag = Object.create(null);

  for (let r = 0; r < rows.length; r++) {
    const row = rows[r];
    if (skipExcluded && row.excluded) { totals.skipped++; continue; }
    if (minImpr && (row.impressions || 0) < minImpr) { totals.skipped++; continue; }

    const tokens = TS.ngram.tokenize(row.term);
    if (!tokens.length) { totals.skipped++; continue; }

    totals.terms++;
    totals.impressions += row.impressions || 0;
    totals.clicks      += row.clicks || 0;
    totals.cost        += row.cost || 0;
    totals.conversions += row.conversions || 0;
    totals.convValue   += row.convValue || 0;

    // A gram repeated inside one search term must only absorb that term's
    // metrics once, otherwise "crm crm software" double-counts its own cost.
    const seen = Object.create(null);

    for (let s = 0; s < sizes.length; s++) {
      const n = sizes[s];
      if (tokens.length < n) continue;
      for (let i = 0; i + n <= tokens.length; i++) {
        const key = tokens.slice(i, i + n).join(' ');
        if (seen[key]) continue;
        seen[key] = true;

        let g = bag[key];
        if (!g) {
          g = bag[key] = {
            gram: key, n: n,
            impressions: 0, clicks: 0, cost: 0, conversions: 0, convValue: 0,
            termCount: 0, rows: []
          };
        }
        g.impressions += row.impressions || 0;
        g.clicks      += row.clicks || 0;
        g.cost        += row.cost || 0;
        g.conversions += row.conversions || 0;
        g.convValue   += row.convValue || 0;
        g.termCount++;
        g.rows.push(r);
      }
    }
  }

  const grams = [];
  const keys = Object.keys(bag);
  for (let k = 0; k < keys.length; k++) {
    const g = bag[keys[k]];

    if (g.n === 1 && !opts.includeStopwordUnigrams && TS.ngram.STOPWORDS[g.gram]) continue;

    g.ctr      = g.impressions ? (g.clicks / g.impressions) * 100 : null;
    g.cpc      = g.clicks ? g.cost / g.clicks : null;
    g.cpa      = g.conversions ? g.cost / g.conversions : null;
    g.convRate = g.clicks ? (g.conversions / g.clicks) * 100 : null;
    g.roas     = g.cost ? g.convValue / g.cost : null;
    g.costShare = totals.cost ? g.cost / totals.cost : 0;
    g.risk = TS.ngram.risk(g);
    grams.push(g);
  }

  return { grams: grams, totals: totals };
};

/**
 * Risk of adding this gram as a negative keyword.
 *   danger  — it has converted; negating it destroys working traffic
 *   caution — it touches a large share of spend, or is a single common word
 *   safe    — zero conversions and narrow reach
 */
TS.ngram.risk = function (g) {
  if (g.conversions > 0) return 'danger';
  if (g.costShare > 0.20) return 'caution';
  if (g.n === 1 && TS.ngram.STOPWORDS[g.gram]) return 'caution';
  return 'safe';
};

/**
 * Pick a sensible "wasted spend" threshold from the data itself.
 * With conversions present, one full account CPA spent on a term that never
 * converted is the standard bar. Without any conversions, fall back to the
 * 75th percentile of gram cost so the list stays short and actionable.
 */
TS.ngram.suggestThreshold = function (result) {
  const t = result.totals;
  if (t.conversions > 0 && t.cost > 0) {
    const cpa = t.cost / t.conversions;
    return Math.max(0.01, Math.round(cpa * 100) / 100);
  }
  const costs = result.grams
    .map(function (g) { return g.cost; })
    .filter(function (c) { return c > 0; })
    .sort(function (a, b) { return a - b; });
  if (!costs.length) return 0;
  return Math.round(costs[Math.floor(costs.length * 0.75)] * 100) / 100;
};

/** Grams that spent at or above the threshold and never converted. */
TS.ngram.wasted = function (result, threshold) {
  return result.grams
    .filter(function (g) { return g.conversions === 0 && g.cost >= threshold; })
    .sort(function (a, b) { return b.cost - a.cost; });
};

/**
 * Real savings for a set of grams.
 * Grams overlap — "free" and "free crm" share search terms — so summing their
 * costs inflates the number. Union the underlying rows instead, then sum once.
 */
TS.ngram.savings = function (grams, rows) {
  const seen = Object.create(null);
  let cost = 0, clicks = 0, impressions = 0, terms = 0;
  for (let i = 0; i < grams.length; i++) {
    const idx = grams[i].rows;
    for (let j = 0; j < idx.length; j++) {
      const r = idx[j];
      if (seen[r]) continue;
      seen[r] = true;
      terms++;
      cost        += rows[r].cost || 0;
      clicks      += rows[r].clicks || 0;
      impressions += rows[r].impressions || 0;
    }
  }
  return { cost: cost, clicks: clicks, impressions: impressions, terms: terms };
};

/**
 * Reduce a prioritised list of grams to the smallest set that covers the same
 * search terms.
 *
 * Without this, "free", "free crm", "free crm software" and "crm software"
 * all get offered separately — 55 negatives that block the same 18 queries.
 * Walking the list cost-first and dropping any gram whose search terms are
 * already covered leaves the short, broad list a human would have written.
 */
TS.ngram.selectNonRedundant = function (grams) {
  const covered = Object.create(null);
  const chosen = [];
  for (let i = 0; i < grams.length; i++) {
    const g = grams[i];
    let addsSomething = false;
    for (let j = 0; j < g.rows.length; j++) {
      if (!covered[g.rows[j]]) { addsSomething = true; break; }
    }
    if (!addsSomething) continue;
    chosen.push(g);
    for (let k = 0; k < g.rows.length; k++) covered[g.rows[k]] = true;
  }
  return chosen;
};

/* ---------- export formats ---------------------------------------------- */

TS.ngram.formatNegatives = function (grams, matchType) {
  return grams.map(function (g) {
    if (matchType === 'exact')  return '[' + g.gram + ']';
    if (matchType === 'broad')  return g.gram;
    return '"' + g.gram + '"';                       // phrase is the safe default
  }).join('\n');
};

/**
 * Google Ads Editor import format for campaign-level negatives.
 * Editor accepts a Campaign column plus Keyword / Match Type; leaving Campaign
 * blank lets the user fill it in, or paste per-campaign.
 */
TS.ngram.editorCsv = function (grams, matchType, campaign) {
  const mt = matchType === 'exact' ? 'Exact' : matchType === 'broad' ? 'Broad' : 'Phrase';
  const rows = [['Campaign', 'Keyword', 'Match Type', 'Keyword Status',
                 'Cost', 'Clicks', 'Impressions', 'Conversions']];
  grams.forEach(function (g) {
    rows.push([
      campaign || '', g.gram, mt, 'Negative',
      g.cost.toFixed(2), g.clicks, g.impressions, g.conversions
    ]);
  });
  return TS.csv.stringify(rows);
};

TS.ngram.fullCsv = function (grams) {
  const rows = [['N-gram', 'Words', 'Search terms', 'Impressions', 'Clicks', 'CTR %',
                 'Cost', 'CPC', 'Conversions', 'CPA', 'Conv. value', 'ROAS',
                 '% of spend', 'Risk']];
  grams.forEach(function (g) {
    rows.push([
      g.gram, g.n, g.termCount, g.impressions, g.clicks,
      g.ctr === null ? '' : g.ctr.toFixed(2),
      g.cost.toFixed(2),
      g.cpc === null ? '' : g.cpc.toFixed(2),
      g.conversions,
      g.cpa === null ? '' : g.cpa.toFixed(2),
      g.convValue.toFixed(2),
      g.roas === null ? '' : g.roas.toFixed(2),
      (g.costShare * 100).toFixed(2),
      g.risk
    ]);
  });
  return TS.csv.stringify(rows);
};
