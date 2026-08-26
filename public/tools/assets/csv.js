/* ==========================================================================
   Toolshed — delimited-file parsing
   --------------------------------------------------------------------------
   Built for the messy reality of ad-platform exports, not for clean CSV:
     - Google Ads prepends 2-3 title/date rows before the real header
     - and appends "Total: ..." summary rows at the bottom
     - separators may be comma, tab or semicolon depending on locale
     - numbers arrive as "1,234.56", "1.234,56", "$1,234.56" or "--"
     - column names differ across Google / Microsoft / Meta
   ========================================================================== */

window.TS = window.TS || {};
TS.csv = {};

/* ---------- delimiter sniffing ---------------------------------------- */

TS.csv.sniffDelimiter = function (text) {
  const candidates = ['\t', ',', ';', '|'];
  const lines = text.split(/\r\n|\n|\r/).filter(function (l) { return l.trim(); }).slice(0, 12);
  let best = ',', bestScore = -1;

  candidates.forEach(function (d) {
    const counts = lines.map(function (l) { return TS.csv._countOutsideQuotes(l, d); });
    const nonZero = counts.filter(function (c) { return c > 0; });
    if (!nonZero.length) return;
    // Prefer the delimiter that appears often AND consistently across rows.
    const max = Math.max.apply(null, nonZero);
    const consistent = nonZero.filter(function (c) { return c === max; }).length;
    const score = max * consistent;
    if (score > bestScore) { bestScore = score; best = d; }
  });
  return best;
};

TS.csv._countOutsideQuotes = function (line, delim) {
  let n = 0, inQ = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '"') {
      if (inQ && line[i + 1] === '"') { i++; continue; }
      inQ = !inQ;
    } else if (c === delim && !inQ) n++;
  }
  return n;
};

/* ---------- RFC4180-ish parser ----------------------------------------- */

TS.csv.parse = function (text, delim) {
  if (text.charCodeAt(0) === 0xFEFF) text = text.slice(1);
  delim = delim || TS.csv.sniffDelimiter(text);

  const rows = [];
  let row = [], field = '', inQ = false, i = 0;
  const n = text.length;

  while (i < n) {
    const c = text[i];
    if (inQ) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i += 2; continue; }
        inQ = false; i++; continue;
      }
      field += c; i++; continue;
    }
    if (c === '"' && field === '') { inQ = true; i++; continue; }
    if (c === delim) { row.push(field); field = ''; i++; continue; }
    if (c === '\r') {
      if (text[i + 1] === '\n') i++;
      row.push(field); rows.push(row); row = []; field = ''; i++; continue;
    }
    if (c === '\n') { row.push(field); rows.push(row); row = []; field = ''; i++; continue; }
    field += c; i++;
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }

  return { rows: rows, delimiter: delim };
};

/* ---------- header detection ------------------------------------------- */

/* Words that identify a genuine header row in an ad-platform export. */
TS.csv.HEADER_HINTS = [
  'search term', 'searchterm', 'query', 'keyword', 'campaign', 'ad group', 'adgroup',
  'ad set', 'impressions', 'impr', 'clicks', 'cost', 'spend', 'conversions', 'conv',
  'ctr', 'cpc', 'url', 'match type', 'results', 'reach'
];

TS.csv.norm = function (s) {
  return String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
};

/**
 * Find the row index that is really the header. Google Ads exports start with
 * a report-title row and a date-range row; blindly taking row 0 breaks
 * everything downstream.
 */
TS.csv.findHeaderRow = function (rows) {
  const limit = Math.min(rows.length, 15);
  let best = 0, bestScore = -1;

  for (let r = 0; r < limit; r++) {
    const cells = rows[r];
    if (!cells || cells.length < 2) continue;
    const filled = cells.filter(function (c) { return String(c).trim(); }).length;
    if (filled < 2) continue;

    let hits = 0;
    cells.forEach(function (c) {
      const nc = TS.csv.norm(c);
      if (!nc) return;
      if (TS.csv.HEADER_HINTS.some(function (h) { return nc === h || nc.indexOf(h) !== -1; })) hits++;
    });
    // Header cells are text, not numbers — penalise rows that are mostly numeric.
    const numeric = cells.filter(function (c) { return /^[\s$€£¥]*[\d.,]+%?\s*$/.test(String(c)) && String(c).trim(); }).length;
    const score = hits * 3 + filled - numeric * 2;
    if (score > bestScore) { bestScore = score; best = r; }
  }
  return bestScore > 0 ? best : 0;
};

/* Rows Google appends at the bottom: "Total: all search terms", etc. */
TS.csv.isTotalRow = function (cells) {
  const first = TS.csv.norm(cells[0]);
  if (!first) return false;
  return /^total\b/.test(first) || /^grand total\b/.test(first) || first === 'totals';
};

/* ---------- number parsing --------------------------------------------- */

/**
 * Parse a number out of an ad-platform cell.
 * Returns null for blanks and for Google's "--" placeholder, so "no data"
 * stays distinguishable from a genuine zero.
 */
TS.csv.num = function (v) {
  if (v === null || v === undefined) return null;
  let s = String(v).trim();
  if (!s || s === '--' || s === '—' || s === '-' || s === 'N/A' || s === 'n/a') return null;

  const negative = /^\(.*\)$/.test(s) || /^-/.test(s);
  s = s.replace(/[()]/g, '').replace(/%/g, '');
  s = s.replace(/[^\d.,\-]/g, '');   // strip currency symbols, spaces, NBSP
  s = s.replace(/-/g, '');
  if (!s) return null;

  const lastDot = s.lastIndexOf('.');
  const lastCom = s.lastIndexOf(',');

  if (lastDot !== -1 && lastCom !== -1) {
    // Both present: whichever comes last is the decimal separator.
    if (lastDot > lastCom) s = s.replace(/,/g, '');
    else                   s = s.replace(/\./g, '').replace(',', '.');
  } else if (lastCom !== -1) {
    const after = s.length - lastCom - 1;
    const occurrences = (s.match(/,/g) || []).length;
    // "1,234" -> thousands.  "1,23" -> European decimal.
    if (occurrences > 1 || after === 3) s = s.replace(/,/g, '');
    else s = s.replace(',', '.');
  } else if (lastDot !== -1) {
    const after = s.length - lastDot - 1;
    const occurrences = (s.match(/\./g) || []).length;
    if (occurrences > 1 || (after === 3 && lastDot > 0 && /^\d{1,3}$/.test(s.slice(0, lastDot)))) {
      s = s.replace(/\./g, '');
    }
  }

  const nOut = parseFloat(s);
  if (isNaN(nOut)) return null;
  return negative ? -nOut : nOut;
};

/* ---------- column mapping ---------------------------------------------- */

/* Ordered synonym lists. Exact match wins over "contains". */
TS.csv.FIELDS = {
  searchTerm:  ['search term', 'search terms', 'searchterm', 'search query', 'customer search term',
                'query', 'search keyword', 'keyword', 'term'],
  campaign:    ['campaign', 'campaign name'],
  adGroup:     ['ad group', 'adgroup', 'ad group name', 'ad set name', 'ad set', 'adset name'],
  matchType:   ['match type', 'search term match type', 'keyword match type'],
  status:      ['added excluded', 'added or excluded', 'added excluded status', 'status'],
  impressions: ['impressions', 'impr', 'impr ', 'impressions total', 'impressions delivered'],
  clicks:      ['clicks', 'link clicks', 'clicks all'],
  cost:        ['cost', 'spend', 'amount spent', 'amount spent usd', 'total spend', 'cost usd'],
  conversions: ['conversions', 'conv', 'conversions all', 'all conv', 'all conversions',
                'results', 'total conversions'],
  convValue:   ['conv value', 'conversion value', 'total conv value', 'all conv value',
                'revenue', 'conversion value all', 'purchase conversion value']
};

/**
 * Map header cells onto our field names.
 * Returns { field: columnIndex }. Unmatched fields are simply absent, and the
 * UI exposes a manual override for every one of them.
 */
TS.csv.mapColumns = function (header) {
  const normed = header.map(TS.csv.norm);
  const used = {};
  const map = {};

  Object.keys(TS.csv.FIELDS).forEach(function (field) {
    const syns = TS.csv.FIELDS[field];
    // pass 1: exact match
    for (let s = 0; s < syns.length; s++) {
      for (let i = 0; i < normed.length; i++) {
        if (used[i]) continue;
        if (normed[i] === syns[s]) { map[field] = i; used[i] = true; return; }
      }
    }
    // pass 2: startsWith / contains
    for (let s = 0; s < syns.length; s++) {
      for (let i = 0; i < normed.length; i++) {
        if (used[i] || !normed[i]) continue;
        if (normed[i].indexOf(syns[s]) === 0 || normed[i].indexOf(syns[s]) !== -1) {
          map[field] = i; used[i] = true; return;
        }
      }
    }
  });
  return map;
};

/* Guess the currency from a header like "Cost (USD)" or a value like "€12.30". */
TS.csv.detectCurrency = function (header, sampleValues) {
  const joined = header.join(' ');
  const code = joined.match(/\b(USD|EUR|GBP|CAD|AUD|INR|JPY|BRL|MXN|SEK|CHF|AED|SAR|ZAR|NZD|PLN|TRY)\b/i);
  if (code) return code[1].toUpperCase();

  const symbols = { '$': 'USD', '€': 'EUR', '£': 'GBP', '¥': 'JPY', '₹': 'INR', '₺': 'TRY', 'R$': 'BRL' };
  const text = (sampleValues || []).join(' ');
  const keys = Object.keys(symbols);
  for (let i = 0; i < keys.length; i++) {
    if (text.indexOf(keys[i]) !== -1) return symbols[keys[i]];
  }
  return 'USD';
};

/* ---------- writing CSV back out ---------------------------------------- */

TS.csv.escape = function (v) {
  const s = v === null || v === undefined ? '' : String(v);
  return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
};

TS.csv.stringify = function (rows) {
  return rows.map(function (r) { return r.map(TS.csv.escape).join(','); }).join('\r\n');
};
