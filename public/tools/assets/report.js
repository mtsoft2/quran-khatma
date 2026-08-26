/* ==========================================================================
   Toolshed — report data ingest

   Turns whatever CSV an analytics tool exported into one of two shapes:
     timeseries — a date column plus numeric metrics
     breakdown  — a text dimension plus numeric metrics (top pages, queries…)

   Deliberately source-agnostic. GA4, Search Console, Google Ads and Bing all
   export the same two shapes under different column names, so detecting the
   shape works better than maintaining a list of every export format.
   ========================================================================== */

window.TS = window.TS || {};
TS.report = {};

/* Metric names normalised to a display label and a formatter. */
TS.report.METRICS = [
  { keys: ['clicks', 'link clicks', 'total clicks'], label: 'Clicks', fmt: 'num' },
  { keys: ['impressions', 'impr', 'total impressions'], label: 'Impressions', fmt: 'num' },
  { keys: ['sessions', 'total sessions'], label: 'Sessions', fmt: 'num' },
  { keys: ['users', 'total users', 'active users'], label: 'Users', fmt: 'num' },
  { keys: ['new users'], label: 'New users', fmt: 'num' },
  { keys: ['views', 'page views', 'pageviews', 'screen page views'], label: 'Views', fmt: 'num' },
  { keys: ['conversions', 'conv', 'key events', 'goal completions'], label: 'Conversions', fmt: 'num' },
  { keys: ['cost', 'spend', 'amount spent'], label: 'Cost', fmt: 'money' },
  { keys: ['revenue', 'conv value', 'conversion value', 'total revenue', 'purchase revenue'], label: 'Revenue', fmt: 'money' },
  { keys: ['ctr', 'click through rate'], label: 'CTR', fmt: 'pct' },
  { keys: ['position', 'average position', 'avg position'], label: 'Avg. position', fmt: 'dec' },
  { keys: ['bounce rate'], label: 'Bounce rate', fmt: 'pct' },
  { keys: ['engagement rate'], label: 'Engagement rate', fmt: 'pct' },
  { keys: ['average session duration', 'avg session duration'], label: 'Avg. session', fmt: 'dur' }
];

TS.report.DIMENSIONS = [
  { keys: ['query', 'search query', 'queries', 'search term'], label: 'Query' },
  { keys: ['page', 'landing page', 'page path', 'url', 'address', 'page path and screen class'], label: 'Page' },
  { keys: ['country', 'countries'], label: 'Country' },
  { keys: ['device', 'device category'], label: 'Device' },
  { keys: ['source', 'session source', 'source / medium', 'session source / medium'], label: 'Source' },
  { keys: ['campaign', 'session campaign'], label: 'Campaign' },
  { keys: ['channel', 'default channel group', 'session default channel group'], label: 'Channel' },
  { keys: ['keyword', 'search keyword'], label: 'Keyword' }
];

function norm(s) { return TS.csv.norm(s); }

function matchList(header, list) {
  var n = norm(header);
  if (!n) return null;
  for (var i = 0; i < list.length; i++) {
    if (list[i].keys.indexOf(n) !== -1) return list[i];
  }
  for (var j = 0; j < list.length; j++) {
    for (var k = 0; k < list[j].keys.length; k++) {
      if (n.indexOf(list[j].keys[k]) !== -1) return list[j];
    }
  }
  return null;
}

/* ---------- date parsing ------------------------------------------------ */

var MONTHS = { jan:0,feb:1,mar:2,apr:3,may:4,jun:5,jul:6,aug:7,sep:8,oct:9,nov:10,dec:11 };

TS.report.parseDate = function (v) {
  var s = String(v === null || v === undefined ? '' : v).trim();
  if (!s) return null;

  var m = s.match(/^(\d{4})[-/]?(\d{2})[-/]?(\d{2})$/);        // 2026-08-01, 20260801
  if (m) return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));

  m = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);           // 01/08/2026 — assume D/M/Y
  if (m) {
    var a = +m[1], b = +m[2];
    // If the first number cannot be a month, it must be the day.
    if (a > 12) return new Date(Date.UTC(+m[3], b - 1, a));
    if (b > 12) return new Date(Date.UTC(+m[3], a - 1, b));
    return new Date(Date.UTC(+m[3], a - 1, b));                 // ambiguous: M/D/Y
  }

  m = s.match(/^([a-z]{3})[a-z]*\s+(\d{1,2}),?\s+(\d{4})$/i);   // Aug 1, 2026
  if (m && MONTHS[m[1].toLowerCase()] !== undefined) {
    return new Date(Date.UTC(+m[3], MONTHS[m[1].toLowerCase()], +m[2]));
  }

  m = s.match(/^(\d{4})(\d{2})$/);                              // 202608 (monthly)
  if (m) return new Date(Date.UTC(+m[1], +m[2] - 1, 1));

  return null;
};

TS.report.isDateColumn = function (header, samples) {
  var h = norm(header);
  var named = ['date', 'day', 'week', 'month', 'nth day', 'year month', 'date range'].indexOf(h) !== -1
           || h.indexOf('date') !== -1;
  var parsed = samples.filter(function (s) { return TS.report.parseDate(s); }).length;
  return named ? parsed >= Math.max(1, samples.length * 0.4)
               : parsed >= Math.max(2, samples.length * 0.8);
};

/* ---------- ingest -------------------------------------------------------- */

/**
 * Read one delimited file into a dataset descriptor.
 * Returns { kind, name, dimension, metrics, rows, totals, dateRange } or an error.
 */
TS.report.ingest = function (text, filename) {
  var parsed;
  try { parsed = TS.csv.parse(text); }
  catch (e) { return { error: filename + ': could not be parsed as CSV.' }; }

  var rows = parsed.rows.filter(function (r) {
    return r.some(function (c) { return String(c).trim(); });
  });
  if (rows.length < 2) return { error: filename + ': no data rows found.' };

  var h = TS.csv.findHeaderRow(rows);
  var header = rows[h];
  var body = rows.slice(h + 1).filter(function (r) { return !TS.csv.isTotalRow(r); });
  if (!body.length) return { error: filename + ': header found but no data underneath.' };

  var samples = body.slice(0, 12);

  // --- classify each column
  var dateCol = -1, dimCol = -1, dimMeta = null;
  var metricCols = [];

  header.forEach(function (col, i) {
    var vals = samples.map(function (r) { return r[i]; });
    if (dateCol === -1 && TS.report.isDateColumn(col, vals)) { dateCol = i; return; }

    var numeric = vals.filter(function (v) { return TS.csv.num(v) !== null; }).length;
    var isNumeric = numeric >= Math.max(1, vals.length * 0.6);

    if (isNumeric) {
      var meta = matchList(col, TS.report.METRICS);
      metricCols.push({
        index: i,
        label: meta ? meta.label : String(col).trim() || ('Column ' + (i + 1)),
        fmt: meta ? meta.fmt : 'num'
      });
    } else if (dimCol === -1) {
      dimCol = i;
      dimMeta = matchList(col, TS.report.DIMENSIONS);
    }
  });

  if (!metricCols.length) return { error: filename + ': no numeric metric columns found.' };

  var kind = dateCol !== -1 ? 'timeseries' : 'breakdown';
  var out = [];

  body.forEach(function (r) {
    var rec = { metrics: {} };
    if (kind === 'timeseries') {
      var d = TS.report.parseDate(r[dateCol]);
      if (!d) return;
      rec.date = d;
      rec.label = r[dateCol];
    } else {
      var label = dimCol === -1 ? '(all)' : String(r[dimCol] || '').trim();
      if (!label) return;
      rec.label = label;
    }
    metricCols.forEach(function (m) { rec.metrics[m.label] = TS.csv.num(r[m.index]) || 0; });
    out.push(rec);
  });

  if (!out.length) return { error: filename + ': no usable rows after parsing.' };

  if (kind === 'timeseries') out.sort(function (a, b) { return a.date - b.date; });
  else out.sort(function (a, b) {
    return (b.metrics[metricCols[0].label] || 0) - (a.metrics[metricCols[0].label] || 0);
  });

  // --- totals. Rates are averaged; counts are summed. Summing a CTR column
  // and reporting 4,182% is the classic way these reports go wrong.
  var totals = {};
  metricCols.forEach(function (m) {
    var vals = out.map(function (r) { return r.metrics[m.label] || 0; });
    totals[m.label] = (m.fmt === 'pct' || m.fmt === 'dec' || m.fmt === 'dur')
      ? vals.reduce(function (a, b) { return a + b; }, 0) / (vals.length || 1)
      : vals.reduce(function (a, b) { return a + b; }, 0);
  });

  return {
    kind: kind,
    name: filename.replace(/\.[^.]+$/, ''),
    dimension: dimMeta ? dimMeta.label : (dimCol !== -1 ? String(header[dimCol]).trim() : null),
    metrics: metricCols.map(function (m) { return { label: m.label, fmt: m.fmt }; }),
    rows: out,
    totals: totals,
    rowCount: out.length,
    dateRange: kind === 'timeseries'
      ? { from: out[0].date, to: out[out.length - 1].date }
      : null
  };
};

/* ---------- formatting ---------------------------------------------------- */

TS.report.format = function (value, fmt, currency) {
  if (value === null || value === undefined || isNaN(value)) return '—';
  switch (fmt) {
    case 'money': return TS.fmt.money(value, currency || 'USD');
    case 'pct':   return TS.fmt.pct(value > 1 ? value : value * 100, 2);
    case 'dec':   return Number(value).toFixed(1);
    case 'dur':   return Math.floor(value / 60) + 'm ' + Math.round(value % 60) + 's';
    default:      return TS.fmt.num(Math.round(value));
  }
};

TS.report.shortDate = function (d) {
  if (!(d instanceof Date) || isNaN(d)) return '';
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' });
};
TS.report.longDate = function (d) {
  if (!(d instanceof Date) || isNaN(d)) return '';
  return d.toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' });
};
