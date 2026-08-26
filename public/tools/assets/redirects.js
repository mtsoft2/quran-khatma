/* ==========================================================================
   Toolshed — redirect map matching engine
   --------------------------------------------------------------------------
   Matches a list of old URLs to their closest equivalent in a new URL set,
   so a site migration doesn't dump every inbound link into a 404.
   Pure functions, no DOM, no network.
   ========================================================================== */

window.TS = window.TS || {};
TS.redirects = {};

/* ---------- input parsing --------------------------------------------- */

/**
 * Accepts whatever the user has to hand: a sitemap.xml, a Screaming Frog CSV
 * export, or a plain list pasted out of a spreadsheet.
 */
TS.redirects.parseUrlList = function (text) {
  if (!text || !text.trim()) return [];
  var out = [];

  // sitemap.xml / urlset
  if (/<loc\s*>/i.test(text)) {
    var re = /<loc\s*>([\s\S]*?)<\/loc\s*>/gi, m;
    while ((m = re.exec(text))) {
      var v = m[1].trim()
        .replace(/&amp;/g, '&').replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
      if (v) out.push(v);
    }
    return TS.redirects.dedupe(out);
  }

  // delimited or plain list — take the first cell that looks like a URL/path
  var delim = text.indexOf('\t') !== -1 ? '\t' : (text.indexOf(',') !== -1 ? ',' : null);
  text.split(/\r\n|\n|\r/).forEach(function (line) {
    if (!line.trim()) return;
    var cell = line;
    if (delim) {
      var parts = TS.csv.parse(line, delim).rows[0] || [line];
      cell = parts.find(function (c) { return /^(https?:\/\/|\/)/i.test(String(c).trim()); }) || parts[0];
    }
    cell = String(cell || '').trim().replace(/^["']|["']$/g, '');
    if (!cell) return;
    if (/^(url|address|old url|new url|source|destination|loc)$/i.test(cell)) return; // header cell
    out.push(cell);
  });
  return TS.redirects.dedupe(out);
};

TS.redirects.dedupe = function (list) {
  var seen = Object.create(null), out = [];
  list.forEach(function (u) {
    var k = u.trim();
    if (!k || seen[k]) return;
    seen[k] = true; out.push(k);
  });
  return out;
};

/* ---------- normalisation ---------------------------------------------- */

TS.redirects.parse = function (raw) {
  var url = String(raw).trim();
  var origin = '', path = url, query = '';
  var m = url.match(/^(https?:\/\/[^/?#]+)(.*)$/i);
  if (m) { origin = m[1]; path = m[2] || '/'; }
  var q = path.indexOf('?');
  if (q !== -1) { query = path.slice(q); path = path.slice(0, q); }
  var h = path.indexOf('#');
  if (h !== -1) path = path.slice(0, h);
  if (!path) path = '/';
  if (path[0] !== '/') path = '/' + path;

  var decoded = path;
  try { decoded = decodeURIComponent(path); } catch (e) {}

  var norm = decoded.toLowerCase();
  if (norm.length > 1) norm = norm.replace(/\/+$/, '') || '/';
  norm = norm.replace(/\/(index|default)\.(html?|php|aspx?)$/, '') || '/';

  return { raw: raw, origin: origin, path: path, query: query, norm: norm };
};

TS.redirects.tokens = function (norm) {
  return norm
    .replace(/\.(html?|php|aspx?|jsp|shtml)$/i, '')
    .split(/[^a-z0-9]+/i)
    .filter(function (t) {
      // Single letters are noise, but a single digit is often the only thing
      // telling /page-1 apart from /page-9, so numbers are always kept.
      return t && (t.length > 1 || /^[0-9]$/.test(t));
    });
};

TS.redirects.lastSegment = function (norm) {
  var parts = norm.split('/').filter(Boolean);
  return (parts[parts.length - 1] || '').replace(/\.(html?|php|aspx?|jsp|shtml)$/i, '');
};

/* ---------- similarity -------------------------------------------------- */

TS.redirects.levenshtein = function (a, b) {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  if (Math.abs(a.length - b.length) > 40) return Math.max(a.length, b.length);

  var prev = new Array(b.length + 1), cur = new Array(b.length + 1), i, j;
  for (j = 0; j <= b.length; j++) prev[j] = j;
  for (i = 1; i <= a.length; i++) {
    cur[0] = i;
    for (j = 1; j <= b.length; j++) {
      cur[j] = Math.min(
        prev[j] + 1,
        cur[j - 1] + 1,
        prev[j - 1] + (a.charCodeAt(i - 1) === b.charCodeAt(j - 1) ? 0 : 1)
      );
    }
    var t = prev; prev = cur; cur = t;
  }
  return prev[b.length];
};

TS.redirects.strSim = function (a, b) {
  if (!a && !b) return 1;
  if (!a || !b) return 0;
  var max = Math.max(a.length, b.length);
  return 1 - TS.redirects.levenshtein(a, b) / max;
};

/* Dice coefficient over path tokens. */
TS.redirects.tokenSim = function (ta, tb) {
  if (!ta.length && !tb.length) return 1;
  if (!ta.length || !tb.length) return 0;
  var counts = Object.create(null), shared = 0;
  ta.forEach(function (t) { counts[t] = (counts[t] || 0) + 1; });
  tb.forEach(function (t) { if (counts[t] > 0) { counts[t]--; shared++; } });
  return (2 * shared) / (ta.length + tb.length);
};

/**
 * Overall similarity of two prepared URL records.
 * Weighted towards the final slug, because that is what actually identifies
 * a page — /blog/my-post and /2024/news/my-post are the same article.
 */
TS.redirects.score = function (a, b) {
  if (a.norm === b.norm) return 1;
  var slug = TS.redirects.strSim(a.slug, b.slug);
  if (a.slug && a.slug === b.slug) slug = 1;
  var tok  = TS.redirects.tokenSim(a.tokens, b.tokens);
  var full = TS.redirects.strSim(a.norm, b.norm);
  return Math.min(0.995, slug * 0.5 + tok * 0.35 + full * 0.15);
};

TS.redirects.confidence = function (s) {
  if (s >= 1)    return 'exact';
  if (s >= 0.75) return 'high';
  if (s >= 0.5)  return 'medium';
  if (s >= 0.25) return 'low';
  return 'none';
};

/* ---------- matching ----------------------------------------------------- */

TS.redirects.prepare = function (raw) {
  var p = TS.redirects.parse(raw);
  p.tokens = TS.redirects.tokens(p.norm);
  p.slug = TS.redirects.lastSegment(p.norm);
  return p;
};

/**
 * Match every old URL against the new set.
 * A token inverted index keeps this near-linear instead of O(n*m): only new
 * URLs sharing at least one path token get scored, capped per old URL.
 */
TS.redirects.match = function (oldRaw, newRaw, opts) {
  opts = opts || {};
  var maxAlternatives = opts.maxAlternatives || 5;
  var candidateCap = opts.candidateCap || 120;

  var olds = oldRaw.map(TS.redirects.prepare);
  var news = newRaw.map(TS.redirects.prepare);

  var byNorm = Object.create(null);
  var index = Object.create(null);
  news.forEach(function (n, i) {
    if (byNorm[n.norm] === undefined) byNorm[n.norm] = i;
    n.tokens.forEach(function (t) {
      (index[t] || (index[t] = [])).push(i);
    });
  });

  return olds.map(function (o) {
    // exact path match short-circuits everything
    if (byNorm[o.norm] !== undefined) {
      var hit = news[byNorm[o.norm]];
      return {
        old: o, target: hit, score: 1, confidence: 'exact',
        alternatives: [{ url: hit, score: 1 }], action: '301'
      };
    }

    // Gather candidates by shared-token overlap, walking the rarest tokens
    // first. Taking the first N hits of a common token like "post" instead
    // would flood the pool with arbitrary pages and bury the real match.
    var buckets = [];
    for (var t = 0; t < o.tokens.length; t++) {
      var bk = index[o.tokens[t]];
      if (bk) buckets.push(bk);
    }
    buckets.sort(function (x, y) { return x.length - y.length; });

    var overlap = Object.create(null), distinct = 0;
    for (var bi = 0; bi < buckets.length; bi++) {
      var bucket = buckets[bi];
      // Once there is a healthy pool from discriminating tokens, stop letting
      // very common ones widen it further.
      if (distinct >= candidateCap && bucket.length > candidateCap) continue;
      for (var b = 0; b < bucket.length; b++) {
        var id = bucket[b];
        if (overlap[id] === undefined) { overlap[id] = 0; distinct++; }
        overlap[id]++;
      }
    }

    var candidates = Object.keys(overlap);
    if (candidates.length > candidateCap) {
      candidates.sort(function (x, y) { return overlap[y] - overlap[x]; });
      candidates = candidates.slice(0, candidateCap);
    }
    candidates = candidates.map(Number);

    // Nothing shares a token — fall back to a bounded scan so short slugs
    // like /p/1 still find something rather than silently returning nothing.
    if (!candidates.length) {
      for (var f = 0; f < Math.min(news.length, candidateCap); f++) candidates.push(f);
    }

    var scored = candidates.map(function (i) {
      return { url: news[i], score: TS.redirects.score(o, news[i]) };
    }).sort(function (x, y) { return y.score - x.score; });

    var best = scored[0];
    var conf = best ? TS.redirects.confidence(best.score) : 'none';
    return {
      old: o,
      target: best && conf !== 'none' ? best.url : null,
      score: best ? best.score : 0,
      confidence: conf,
      alternatives: scored.slice(0, maxAlternatives),
      action: conf === 'none' ? '410' : '301'
    };
  });
};

TS.redirects.summarise = function (matches) {
  var s = { total: matches.length, exact: 0, high: 0, medium: 0, low: 0, none: 0 };
  matches.forEach(function (m) { s[m.confidence]++; });
  s.needsReview = s.medium + s.low;
  s.unmatched = s.none;
  return s;
};

/* ---------- output formats ------------------------------------------------ */

TS.redirects.FORMATS = {
  htaccess: {
    label: 'Apache (.htaccess)', filename: '.htaccess', mime: 'text/plain',
    render: function (rows) {
      var out = ['# Redirect map generated by Toolshed', '# Place inside your site root .htaccess', ''];
      rows.forEach(function (r) {
        if (r.action === 'skip') return;
        if (r.action === '410') { out.push('Redirect 410 ' + r.from); return; }
        out.push('Redirect 301 ' + r.from + ' ' + r.to);
      });
      return out.join('\n');
    }
  },
  nginx: {
    label: 'nginx', filename: 'redirects.conf', mime: 'text/plain',
    render: function (rows) {
      var out = ['# Redirect map generated by Toolshed', '# Include inside your server { } block', ''];
      rows.forEach(function (r) {
        if (r.action === 'skip') return;
        if (r.action === '410') { out.push('location = ' + r.from + ' { return 410; }'); return; }
        out.push('location = ' + r.from + ' { return 301 ' + r.to + '; }');
      });
      return out.join('\n');
    }
  },
  netlify: {
    label: 'Netlify / Cloudflare Pages (_redirects)', filename: '_redirects', mime: 'text/plain',
    render: function (rows) {
      var out = ['# Redirect map generated by Toolshed', ''];
      rows.forEach(function (r) {
        if (r.action === 'skip') return;
        out.push(r.action === '410' ? (r.from + ' /410 410') : (r.from + ' ' + r.to + ' 301!'));
      });
      return out.join('\n');
    }
  },
  nextjs: {
    label: 'Next.js (next.config.js)', filename: 'redirects.js', mime: 'text/javascript',
    render: function (rows) {
      var entries = rows.filter(function (r) { return r.action === '301'; }).map(function (r) {
        return '    { source: ' + JSON.stringify(r.from) +
               ', destination: ' + JSON.stringify(r.to) + ', permanent: true },';
      });
      return '// Redirect map generated by Toolshed\n' +
             'module.exports = {\n  async redirects() {\n    return [\n' +
             entries.join('\n') + '\n    ];\n  },\n};\n';
    }
  },
  csv: {
    label: 'CSV (spreadsheet / Rank Math / Redirection)', filename: 'redirect-map.csv', mime: 'text/csv',
    render: function (rows) {
      var out = [['Source URL', 'Target URL', 'Status', 'Confidence', 'Match score']];
      rows.forEach(function (r) {
        out.push([r.from, r.action === '410' ? '' : r.to, r.action, r.confidence,
                  r.score === null ? '' : r.score.toFixed(3)]);
      });
      return TS.csv.stringify(out);
    }
  }
};

/**
 * Flatten UI state into the plain rows every formatter consumes.
 * `useFullUrl` writes absolute targets, which some hosts require and others
 * choke on — hence the toggle rather than a guess.
 */
TS.redirects.toRows = function (matches, opts) {
  opts = opts || {};
  return matches.map(function (m) {
    var to = null;
    if (m.target) to = opts.useFullUrl && m.target.origin
      ? m.target.origin + m.target.path + m.target.query
      : m.target.path + m.target.query;
    return {
      from: m.old.path + (opts.keepQuery ? m.old.query : ''),
      to: to,
      action: m.action === '301' && !to ? '410' : m.action,
      confidence: m.confidence,
      score: m.score
    };
  });
};
