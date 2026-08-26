/* ==========================================================================
   Toolshed — UTM building and auditing
   Pure functions, no DOM.
   ========================================================================== */

window.TS = window.TS || {};
TS.utm = {};

TS.utm.KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'utm_id'];

/* Values GA4 recognises as a channel. Anything else lands in "Unassigned",
   which is the single most common reason a campaign "doesn't show up". */
TS.utm.KNOWN_MEDIUMS = ['cpc', 'ppc', 'paid', 'paidsearch', 'paid_search', 'display', 'banner',
  'cpm', 'email', 'social', 'paid_social', 'paidsocial', 'organic_social', 'referral',
  'affiliate', 'organic', 'video', 'audio', 'sms', 'push', 'qr', 'print'];

TS.utm.clean = function (value, opts) {
  opts = opts || {};
  var v = String(value === null || value === undefined ? '' : value).trim();
  if (!v) return '';
  if (opts.lowercase !== false) v = v.toLowerCase();
  v = v.replace(/\s+/g, opts.separator || '-');
  return v;
};

/**
 * Build a tagged URL.
 * Returns { url, warnings }. Warnings are the point: a builder that only
 * concatenates strings lets you ship "Facebook" and "facebook" as two
 * different sources and never tells you.
 */
TS.utm.build = function (base, params, opts) {
  opts = opts || {};
  var warnings = [];
  var raw = String(base || '').trim();

  if (!raw) return { url: '', warnings: [{ level: 'error', text: 'Enter a destination URL.' }] };

  if (!/^https?:\/\//i.test(raw)) {
    if (/^[\w.-]+\.[a-z]{2,}/i.test(raw)) {
      raw = 'https://' + raw;
      warnings.push({ level: 'info', text: 'No protocol given — assumed https://' });
    } else {
      return { url: '', warnings: [{ level: 'error', text: 'That does not look like a valid URL.' }] };
    }
  }

  var url;
  try { url = new URL(raw); }
  catch (e) { return { url: '', warnings: [{ level: 'error', text: 'That URL could not be parsed.' }] }; }

  if (url.protocol === 'http:') {
    warnings.push({ level: 'warn', text: 'This is an http:// link. Most sites redirect to https, ' +
      'and a redirect can strip your tags before analytics sees them.' });
  }

  TS.utm.KEYS.forEach(function (k) {
    if (url.searchParams.has(k)) {
      warnings.push({ level: 'warn', text: 'The URL already had a ' + k + ' — it has been replaced.' });
      url.searchParams.delete(k);
    }
  });

  var applied = {};
  TS.utm.KEYS.forEach(function (k) {
    var rawVal = params[k];
    if (rawVal === undefined || rawVal === null || String(rawVal).trim() === '') return;
    var original = String(rawVal).trim();
    // utm_id is frequently a system identifier where case is meaningful.
    var cleaned = k === 'utm_id'
      ? original.replace(/\s+/g, opts.separator || '-')
      : TS.utm.clean(original, opts);

    if (cleaned !== original) {
      if (/[A-Z]/.test(original) && opts.lowercase !== false) {
        warnings.push({ level: 'info', text: k + ' was lowercased — GA4 treats "' + original +
          '" and "' + cleaned + '" as two different values.' });
      }
      if (/\s/.test(original)) {
        warnings.push({ level: 'info', text: k + ' contained spaces, replaced with "' +
          (opts.separator || '-') + '".' });
      }
    }
    applied[k] = cleaned;
    url.searchParams.set(k, cleaned);
  });

  if (!applied.utm_source && (applied.utm_medium || applied.utm_campaign)) {
    warnings.push({ level: 'error', text: 'utm_source is missing. Without it GA4 files the ' +
      'session under "Unassigned" and the rest of the tags are wasted.' });
  }
  if (!applied.utm_medium && applied.utm_source) {
    warnings.push({ level: 'error', text: 'utm_medium is missing. Source without medium is ' +
      'reported as "(not set)".' });
  }
  if (applied.utm_medium && TS.utm.KNOWN_MEDIUMS.indexOf(applied.utm_medium) === -1) {
    warnings.push({ level: 'warn', text: '"' + applied.utm_medium + '" is not a medium GA4 maps ' +
      'to a default channel — this traffic will show as Unassigned. Common values: cpc, email, ' +
      'social, referral, affiliate, display.' });
  }
  if (applied.utm_term && applied.utm_medium && ['cpc','ppc','paid','paidsearch','paid_search']
      .indexOf(applied.utm_medium) === -1) {
    warnings.push({ level: 'info', text: 'utm_term is normally reserved for paid search keywords.' });
  }

  var out = url.toString();
  if (out.length > 2000) {
    warnings.push({ level: 'warn', text: 'This URL is ' + out.length + ' characters. Some browsers ' +
      'and email clients truncate above about 2,000.' });
  }
  if (url.hash) {
    warnings.push({ level: 'info', text: 'The link has a #fragment. Tags were placed before it, ' +
      'which is correct — but some single-page apps drop query strings on hash routes.' });
  }

  return { url: out, warnings: warnings, applied: applied };
};

/* Read the tags back out of an existing link, for auditing what is already live. */
TS.utm.parse = function (raw) {
  try {
    var url = new URL(String(raw).trim());
    var found = {};
    TS.utm.KEYS.forEach(function (k) {
      if (url.searchParams.has(k)) found[k] = url.searchParams.get(k);
    });
    return { base: url.origin + url.pathname, params: found };
  } catch (e) { return null; }
};

/**
 * Bulk build from parsed CSV rows. Expects a header row naming the columns —
 * "url" plus any of the utm keys, with or without the utm_ prefix.
 */
TS.utm.bulk = function (rows, opts) {
  if (!rows || rows.length < 2) return { links: [], errors: ['Need a header row and at least one data row.'] };

  var header = rows[0].map(function (h) {
    var n = TS.csv.norm(h).replace(/\s+/g, '_');
    if (n === 'url' || n === 'link' || n === 'destination' || n === 'landing_page') return 'url';
    if (TS.utm.KEYS.indexOf(n) !== -1) return n;
    if (TS.utm.KEYS.indexOf('utm_' + n) !== -1) return 'utm_' + n;
    return null;
  });

  if (header.indexOf('url') === -1) {
    return { links: [], errors: ['No "url" column found in the header row.'] };
  }

  var links = [], errors = [];
  for (var i = 1; i < rows.length; i++) {
    var row = rows[i];
    if (!row.some(function (c) { return String(c).trim(); })) continue;
    var base = '', params = {};
    header.forEach(function (field, col) {
      if (!field) return;
      if (field === 'url') base = row[col];
      else params[field] = row[col];
    });
    var built = TS.utm.build(base, params, opts);
    if (!built.url) {
      errors.push('Row ' + (i + 1) + ': ' + (built.warnings[0] ? built.warnings[0].text : 'could not build'));
      continue;
    }
    links.push({ row: i + 1, base: base, url: built.url, warnings: built.warnings });
  }
  return { links: links, errors: errors };
};
