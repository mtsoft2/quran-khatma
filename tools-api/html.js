'use strict';
/* ==========================================================================
   Minimal HTML scanning.

   Regex, not a real parser — deliberately. Adding cheerio would mean a new
   dependency for what amounts to pulling six tag types out of a document, and
   an audit tool only needs to find the tags, not to build a faithful DOM.
   The known trade-off: content inside <script>/<template> could be misread, so
   those are stripped before scanning.
   ========================================================================== */

function stripNoise(html) {
  return stripComments(html)
    .replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi, ' ')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style\s*>/gi, ' ')
    .replace(/<template\b[^>]*>[\s\S]*?<\/template\s*>/gi, ' ')
    .replace(/<noscript\b[^>]*>[\s\S]*?<\/noscript\s*>/gi, ' ');
}

/* Linear comment removal, for the same reason as stripTags: a page full of
   unterminated "<!--" makes the lazy regex rescan to the end each time. */
function stripComments(input) {
  const s = String(input || '');
  let out = '', i = 0;
  while (i < s.length) {
    const start = s.indexOf('<!--', i);
    if (start === -1) { out += s.slice(i); break; }
    out += s.slice(i, start);
    const end = s.indexOf('-->', start + 4);
    if (end === -1) break;              // unterminated: drop the remainder
    out += ' ';
    i = end + 3;
  }
  return out;
}

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'", '#x27': "'" };

function decode(s) {
  return String(s || '').replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (m, e) => {
    const key = e.toLowerCase();
    if (ENTITIES[key]) return ENTITIES[key];
    if (key[0] === '#') {
      const code = key[1] === 'x' ? parseInt(key.slice(2), 16) : parseInt(key.slice(1), 10);
      if (code > 0 && code < 0x10ffff) { try { return String.fromCodePoint(code); } catch (x) {} }
    }
    return m;
  });
}

/**
 * Strip tags with a linear scan rather than /<[^>]*>/g.
 * That regex is quadratic on input like "<<<<<<..." — at every one of n start
 * positions [^>]* consumes the rest of the string before failing. On a 1 MB
 * fetched page that is enough to pin the event loop, which is a denial of
 * service reachable by anyone who can point the crawler at a page they control.
 */
function stripTags(input) {
  const s = String(input || '');
  let out = '', inTag = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '<') { inTag = true; continue; }
    if (c === '>') { if (inTag) { inTag = false; out += ' '; } continue; }
    if (!inTag) out += c;
  }
  return out;
}

function text(s) {
  return decode(stripTags(s)).replace(/\s+/g, ' ').trim();
}

/** Pull the attributes off a single tag string into a lowercase-keyed object. */
function attrs(tag) {
  // Null-prototype: attribute names come from a remote page, and a literal
  // __proto__ or constructor attribute must be data, never a prototype write.
  const out = Object.create(null);
  const re = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*(?:=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>=`]+)))?/g;
  let m;
  re.lastIndex = 0;
  // skip the tag name itself
  const body = tag.replace(/^<\s*[a-zA-Z0-9-]+/, '');
  while ((m = re.exec(body))) {
    const name = m[1].toLowerCase();
    const value = m[2] !== undefined ? m[2] : m[3] !== undefined ? m[3] : m[4] !== undefined ? m[4] : '';
    if (!(name in out)) out[name] = decode(value);
  }
  return out;
}

function findTags(html, tagName) {
  const re = new RegExp('<' + tagName + '\\b[^>]*>', 'gi');
  return (html.match(re) || []).map(attrs);
}

function scan(html) {
  const clean = stripNoise(html);

  const titleMatch = clean.match(/<title\b[^>]*>([\s\S]*?)<\/title\s*>/i);
  const title = titleMatch ? text(titleMatch[1]) : null;
  const titleCount = (clean.match(/<title\b[^>]*>/gi) || []).length;

  const metas = findTags(clean, 'meta');
  const metaBy = name => {
    const hit = metas.find(m => (m.name || '').toLowerCase() === name);
    return hit ? (hit.content || '').trim() : null;
  };
  const metaProp = prop => {
    const hit = metas.find(m => (m.property || '').toLowerCase() === prop);
    return hit ? (hit.content || '').trim() : null;
  };

  const links = findTags(clean, 'link');
  const canonicalTags = links.filter(l => (l.rel || '').toLowerCase().split(/\s+/).indexOf('canonical') !== -1);

  const h1s = [];
  const h1re = /<h1\b[^>]*>([\s\S]*?)<\/h1\s*>/gi;
  let h;
  while ((h = h1re.exec(clean))) h1s.push(text(h[1]));

  const anchors = [];
  const are = /<a\b[^>]*>/gi;
  let a;
  while ((a = are.exec(clean))) {
    const at = attrs(a[0]);
    if (!at.href) continue;
    anchors.push({
      href: at.href.trim(),
      rel: (at.rel || '').toLowerCase(),
      nofollow: (at.rel || '').toLowerCase().split(/\s+/).indexOf('nofollow') !== -1
    });
  }

  const images = findTags(clean, 'img').map(i => ({
    src: (i.src || i['data-src'] || '').trim(),
    alt: i.alt === undefined ? null : i.alt,
    loading: i.loading || null
  }));

  const htmlTag = (clean.match(/<html\b[^>]*>/i) || [''])[0];
  const lang = htmlTag ? (attrs(htmlTag).lang || null) : null;

  const bodyMatch = clean.match(/<body\b[^>]*>([\s\S]*)<\/body\s*>/i);
  const wordCount = text(bodyMatch ? bodyMatch[1] : clean).split(/\s+/).filter(Boolean).length;

  const robots = (metaBy('robots') || '').toLowerCase();

  return {
    title, titleCount,
    description: metaBy('description'),
    descriptionCount: metas.filter(m => (m.name || '').toLowerCase() === 'description').length,
    robots,
    noindex: /\bnoindex\b/.test(robots),
    nofollowPage: /\bnofollow\b/.test(robots),
    viewport: metaBy('viewport'),
    charset: (metas.find(m => m.charset) || {}).charset || null,
    canonical: canonicalTags.length ? (canonicalTags[0].href || '').trim() : null,
    canonicalCount: canonicalTags.length,
    hreflang: links.filter(l => l.hreflang).map(l => ({ lang: l.hreflang, href: l.href })),
    ogTitle: metaProp('og:title'),
    ogImage: metaProp('og:image'),
    h1s, lang, wordCount, anchors, images
  };
}

/* ---------- robots.txt ----------------------------------------------------- */

function parseRobots(txt, userAgent) {
  const ua = (userAgent || '*').toLowerCase();
  const groups = [];
  let current = null;

  String(txt || '').split(/\r\n|\n|\r/).forEach(raw => {
    const line = raw.replace(/#.*$/, '').trim();
    if (!line) return;
    const idx = line.indexOf(':');
    if (idx === -1) return;
    const field = line.slice(0, idx).trim().toLowerCase();
    const value = line.slice(idx + 1).trim();

    if (field === 'user-agent') {
      if (!current || current.rules.length) { current = { agents: [], rules: [] }; groups.push(current); }
      current.agents.push(value.toLowerCase());
    } else if (current && (field === 'allow' || field === 'disallow')) {
      current.rules.push({ type: field, path: value });
    }
  });

  // Most specific matching group wins; fall back to the wildcard group.
  let chosen = groups.find(g => g.agents.indexOf(ua) !== -1)
            || groups.find(g => g.agents.indexOf('*') !== -1);
  return chosen ? chosen.rules : [];
}

function robotsAllows(rules, path) {
  let best = null;
  rules.forEach(rule => {
    if (rule.path === '' && rule.type === 'disallow') return;   // "Disallow:" means allow all
    const pattern = rule.path;
    if (!matchRobotsPattern(pattern, path)) return;
    const len = pattern.length;
    // Longest match wins; Allow beats Disallow at equal length.
    if (!best || len > best.len || (len === best.len && rule.type === 'allow')) {
      best = { type: rule.type, len };
    }
  });
  return !best || best.type === 'allow';
}

function matchRobotsPattern(pattern, path) {
  if (!pattern) return false;
  const mustEnd = pattern.endsWith('$');
  const p = mustEnd ? pattern.slice(0, -1) : pattern;
  const parts = p.split('*');
  let pos = 0;
  for (let i = 0; i < parts.length; i++) {
    if (parts[i] === '') continue;
    const found = path.indexOf(parts[i], pos);
    if (i === 0 && found !== 0) return false;
    if (found === -1) return false;
    pos = found + parts[i].length;
  }
  if (mustEnd) return pos === path.length;
  return true;
}

module.exports = { scan, attrs, text, decode, stripNoise, stripTags, stripComments,
                   parseRobots, robotsAllows, matchRobotsPattern };
