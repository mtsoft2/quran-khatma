'use strict';
/* ==========================================================================
   Technical SEO crawler.

   Bounded on every axis that could hurt the host: page count, wall clock,
   response size, concurrency, and robots.txt. A free crawler is the most
   abuse-prone thing on a small server, so the limits are hard rather than
   advisory, and a partial result is returned rather than an unbounded one.
   ========================================================================== */

const { safeFetch, assertPublicUrl } = require('./net');
const html = require('./html');

const USER_AGENT = 'ToolshedBot';
const TIME_BUDGET_MS = 25000;
const CONCURRENCY = 4;
const MAX_LINK_CHECKS = 25;
const MAX_BYTES = 1024 * 1024;

function normaliseUrl(u) {
  try {
    const url = new URL(u);
    url.hash = '';
    // Drop the tracking parameters that would otherwise make one page look like ten.
    ['utm_source','utm_medium','utm_campaign','utm_term','utm_content','utm_id',
     'gclid','fbclid','msclkid','mc_cid','mc_eid','_ga'].forEach(p => url.searchParams.delete(p));
    if (url.pathname !== '/' && url.pathname.endsWith('/')) url.pathname = url.pathname.replace(/\/+$/, '');
    url.hostname = url.hostname.toLowerCase();
    return url.toString();
  } catch (e) { return null; }
}

function isCrawlableHref(href) {
  if (!href) return false;
  const h = href.trim();
  if (!h || h.startsWith('#')) return false;
  return !/^(mailto:|tel:|javascript:|data:|sms:|ftp:|file:)/i.test(h);
}

async function crawl(startUrl, opts) {
  opts = opts || {};
  const maxPages = Math.min(opts.maxPages || 25, 50);
  const started = Date.now();
  const timeLeft = () => TIME_BUDGET_MS - (Date.now() - started);

  // `fetchImpl` exists so the queue, robots and link-following logic can be
  // exercised against a synthetic site in tests. The router never passes it,
  // so the SSRF guard below is always active in production.
  const fetchImpl = opts.fetchImpl;
  const doFetch = fetchImpl || safeFetch;

  const start = fetchImpl ? new URL(startUrl) : await assertPublicUrl(startUrl);
  const origin = start.origin;
  const startNorm = normaliseUrl(start.toString());

  // --- robots.txt
  let robotsRules = [], robotsFetched = false;
  try {
    const r = await doFetch(origin + '/robots.txt', { timeout: 6000, maxBytes: 512 * 1024 });
    if (r.status === 200 && r.body) {
      robotsRules = html.parseRobots(r.body, USER_AGENT.toLowerCase());
      robotsFetched = true;
    }
  } catch (e) { /* no robots.txt is the same as no restrictions */ }

  const allowed = u => {
    try { return html.robotsAllows(robotsRules, new URL(u).pathname); }
    catch (e) { return true; }
  };

  if (!allowed(startNorm)) {
    return { error: 'robots.txt on this site disallows crawling that URL.', robotsBlocked: true };
  }

  // --- crawl state
  const queue = [startNorm];
  const queued = new Set([startNorm]);
  const pages = new Map();          // url -> page record
  const externalLinks = new Map();  // url -> Set of pages linking to it
  const inboundCount = new Map();   // internal url -> inbound internal link count
  let budgetHit = false;

  async function visit(url) {
    let res;
    try {
      res = await doFetch(url, { timeout: 9000, maxBytes: MAX_BYTES });
    } catch (e) {
      pages.set(url, { url, status: 0, error: e.message || 'request failed', redirects: [] });
      return;
    }

    const record = {
      url,
      finalUrl: res.url,
      status: res.status,
      redirects: res.redirects || [],
      bytes: res.bytes,
      truncated: res.truncated,
      contentType: res.contentType || ''
    };

    const isHtml = /text\/html|application\/xhtml/i.test(record.contentType);
    if (res.status >= 200 && res.status < 300 && isHtml && res.body) {
      const scanned = html.scan(res.body);
      Object.assign(record, {
        title: scanned.title, titleCount: scanned.titleCount,
        description: scanned.description, descriptionCount: scanned.descriptionCount,
        h1s: scanned.h1s, canonical: scanned.canonical, canonicalCount: scanned.canonicalCount,
        noindex: scanned.noindex, robots: scanned.robots, lang: scanned.lang,
        viewport: scanned.viewport, charset: scanned.charset,
        wordCount: scanned.wordCount,
        imagesMissingAlt: scanned.images.filter(i => i.alt === null).length,
        imageCount: scanned.images.length,
        ogTitle: scanned.ogTitle, ogImage: scanned.ogImage,
        hreflang: scanned.hreflang
      });

      // --- follow links
      const seenOnPage = new Set();
      scanned.anchors.forEach(a => {
        if (!isCrawlableHref(a.href)) return;
        let abs;
        try { abs = normaliseUrl(new URL(a.href, res.url).toString()); }
        catch (e) { return; }
        if (!abs || seenOnPage.has(abs)) return;
        seenOnPage.add(abs);

        const sameOrigin = abs.indexOf(origin + '/') === 0 || abs === origin;
        if (sameOrigin) {
          inboundCount.set(abs, (inboundCount.get(abs) || 0) + 1);
          if (!queued.has(abs) && queued.size < maxPages && allowed(abs)) {
            queued.add(abs);
            queue.push(abs);
          }
        } else {
          if (!externalLinks.has(abs)) externalLinks.set(abs, new Set());
          externalLinks.get(abs).add(url);
        }
      });
    }

    pages.set(url, record);
  }

  // --- worker pool over the queue
  const workers = new Array(CONCURRENCY).fill(0).map(async () => {
    while (true) {
      if (pages.size >= maxPages) return;
      if (timeLeft() < 2000) { budgetHit = true; return; }
      const next = queue.shift();
      if (next === undefined) return;
      if (pages.has(next)) continue;
      await visit(next);
    }
  });
  await Promise.all(workers);

  // --- bounded check of outbound links (external + internal never reached)
  const toCheck = [];
  for (const [ext] of externalLinks) {
    if (toCheck.length >= MAX_LINK_CHECKS) break;
    toCheck.push({ url: ext, external: true });
  }
  for (const [internal] of inboundCount) {
    if (toCheck.length >= MAX_LINK_CHECKS) break;
    if (!pages.has(internal)) toCheck.push({ url: internal, external: false });
  }

  const linkChecks = [];
  if (timeLeft() > 4000 && toCheck.length) {
    let i = 0;
    await Promise.all(new Array(3).fill(0).map(async () => {
      while (true) {
        const idx = i++;
        if (idx >= toCheck.length || timeLeft() < 2500) return;
        const item = toCheck[idx];
        try {
          const r = await doFetch(item.url, { method: 'HEAD', timeout: 6000, maxBytes: 1024 });
          linkChecks.push({ url: item.url, external: item.external, status: r.status,
                            redirects: (r.redirects || []).length,
                            from: item.external ? [...externalLinks.get(item.url)].slice(0, 3) : [] });
        } catch (e) {
          linkChecks.push({ url: item.url, external: item.external, status: 0,
                            error: e.message, from: item.external ? [...(externalLinks.get(item.url) || [])].slice(0, 3) : [] });
        }
      }
    }));
  }

  return buildReport({
    start: startNorm, origin, pages, inboundCount, externalLinks, linkChecks,
    maxPages, budgetHit, robotsFetched, robotsRules,
    elapsedMs: Date.now() - started,
    queueRemaining: queue.length
  });
}

/* ---------- issue analysis --------------------------------------------------- */

function buildReport(ctx) {
  const pages = [...ctx.pages.values()];
  const ok = pages.filter(p => p.status >= 200 && p.status < 300);
  const issues = [];
  const add = (severity, type, message, urls, help) =>
    issues.push({ severity, type, message, count: urls.length, urls: urls.slice(0, 50), help });

  // --- status problems
  const broken = pages.filter(p => p.status >= 400 || p.status === 0);
  if (broken.length) add('error', 'broken-page',
    broken.length + ' page' + (broken.length === 1 ? '' : 's') + ' returned an error status',
    broken.map(p => p.url + ' → ' + (p.status || p.error)),
    'Linked pages that error are dead ends for both users and crawlers. Fix the link or the page.');

  const chains = pages.filter(p => (p.redirects || []).length > 1);
  if (chains.length) add('warn', 'redirect-chain',
    chains.length + ' URL' + (chains.length === 1 ? '' : 's') + ' redirect more than once before resolving',
    chains.map(p => p.url + ' → ' + p.redirects.length + ' hops → ' + p.finalUrl),
    'Each hop loses a little link equity and adds latency. Point the first URL at the final destination.');

  const singleRedirects = pages.filter(p => (p.redirects || []).length === 1);
  if (singleRedirects.length) add('info', 'redirect',
    singleRedirects.length + ' internally linked URL' + (singleRedirects.length === 1 ? '' : 's') + ' redirect',
    singleRedirects.map(p => p.url + ' → ' + p.finalUrl),
    'Update the internal links to point straight at the destination.');

  // --- titles
  const noTitle = ok.filter(p => !p.title);
  if (noTitle.length) add('error', 'missing-title', noTitle.length + ' page' +
    (noTitle.length === 1 ? ' has' : 's have') + ' no title tag', noTitle.map(p => p.url),
    'The title is the single strongest on-page ranking signal and the clickable line in search results.');

  const dupTitles = groupDuplicates(ok, p => p.title);
  if (dupTitles.length) add('warn', 'duplicate-title',
    dupTitles.length + ' title' + (dupTitles.length === 1 ? ' is' : 's are') + ' used on more than one page',
    dupTitles.map(g => '"' + g.value + '" on ' + g.urls.length + ' pages: ' + g.urls.slice(0, 3).join(', ')),
    'Duplicate titles make pages compete with each other and look identical in results.');

  const longTitles = ok.filter(p => p.title && p.title.length > 60);
  if (longTitles.length) add('info', 'long-title',
    longTitles.length + ' title' + (longTitles.length === 1 ? '' : 's') + ' over 60 characters',
    longTitles.map(p => p.url + ' (' + p.title.length + ')'),
    'Google truncates around 580 pixels, roughly 60 characters. The end of a long title is usually lost.');

  const shortTitles = ok.filter(p => p.title && p.title.length < 30);
  if (shortTitles.length) add('info', 'short-title',
    shortTitles.length + ' title' + (shortTitles.length === 1 ? ' is' : 's are') + ' under 30 characters',
    shortTitles.map(p => p.url + ' — "' + p.title + '"'),
    'Short titles usually leave useful, relevant keywords on the table.');

  const multiTitle = ok.filter(p => p.titleCount > 1);
  if (multiTitle.length) add('warn', 'multiple-titles',
    multiTitle.length + ' page' + (multiTitle.length === 1 ? ' has' : 's have') + ' more than one title tag',
    multiTitle.map(p => p.url + ' (' + p.titleCount + ')'),
    'Only the first is used, but the duplicates usually signal a template bug.');

  // --- descriptions
  const noDesc = ok.filter(p => !p.description);
  if (noDesc.length) add('warn', 'missing-description', noDesc.length + ' page' +
    (noDesc.length === 1 ? ' has' : 's have') + ' no meta description', noDesc.map(p => p.url),
    'Google will write one for you from page text, and it is usually worse than one you control.');

  const dupDesc = groupDuplicates(ok, p => p.description);
  if (dupDesc.length) add('warn', 'duplicate-description',
    dupDesc.length + ' meta description' + (dupDesc.length === 1 ? ' is' : 's are') + ' reused across pages',
    dupDesc.map(g => '"' + String(g.value).slice(0, 60) + '…" on ' + g.urls.length + ' pages'),
    'Identical descriptions are a strong signal of templated, low-differentiation pages.');

  const longDesc = ok.filter(p => p.description && p.description.length > 160);
  if (longDesc.length) add('info', 'long-description',
    longDesc.length + ' description' + (longDesc.length === 1 ? '' : 's') + ' over 160 characters',
    longDesc.map(p => p.url + ' (' + p.description.length + ')'),
    'Anything past roughly 160 characters is cut off in results.');

  // --- headings
  const noH1 = ok.filter(p => !p.h1s || !p.h1s.length);
  if (noH1.length) add('warn', 'missing-h1', noH1.length + ' page' +
    (noH1.length === 1 ? ' has' : 's have') + ' no H1', noH1.map(p => p.url),
    'The H1 tells both readers and crawlers what the page is about.');

  const manyH1 = ok.filter(p => p.h1s && p.h1s.length > 1);
  if (manyH1.length) add('info', 'multiple-h1',
    manyH1.length + ' page' + (manyH1.length === 1 ? ' has' : 's have') + ' more than one H1',
    manyH1.map(p => p.url + ' (' + p.h1s.length + ')'),
    'Valid in HTML5, but it usually means the heading hierarchy is decorative rather than structural.');

  // --- canonicals & indexability
  const noCanon = ok.filter(p => !p.canonical);
  if (noCanon.length) add('info', 'missing-canonical',
    noCanon.length + ' page' + (noCanon.length === 1 ? ' has' : 's have') + ' no canonical tag',
    noCanon.map(p => p.url),
    'Without one, any URL variant of the page can be indexed separately.');

  const multiCanon = ok.filter(p => p.canonicalCount > 1);
  if (multiCanon.length) add('error', 'multiple-canonical',
    multiCanon.length + ' page' + (multiCanon.length === 1 ? ' has' : 's have') + ' conflicting canonical tags',
    multiCanon.map(p => p.url + ' (' + p.canonicalCount + ')'),
    'When canonicals conflict, Google ignores all of them and picks its own.');

  const badCanon = ok.filter(p => {
    if (!p.canonical) return false;
    const c = normaliseUrl(safeResolve(p.canonical, p.finalUrl || p.url));
    return c && c !== normaliseUrl(p.finalUrl || p.url);
  });
  if (badCanon.length) add('warn', 'cross-canonical',
    badCanon.length + ' page' + (badCanon.length === 1 ? '' : 's') + ' canonicalise to a different URL',
    badCanon.map(p => p.url + ' → ' + p.canonical),
    'Intentional for duplicates, a serious bug otherwise — it tells Google not to index this page.');

  const noindexed = ok.filter(p => p.noindex);
  if (noindexed.length) add('warn', 'noindex',
    noindexed.length + ' crawled page' + (noindexed.length === 1 ? ' is' : 's are') + ' set to noindex',
    noindexed.map(p => p.url),
    'These will never appear in search. Deliberate for thank-you pages, costly if it is a template mistake.');

  // --- content & accessibility
  const thin = ok.filter(p => p.wordCount !== undefined && p.wordCount < 300);
  if (thin.length) add('info', 'thin-content',
    thin.length + ' page' + (thin.length === 1 ? ' has' : 's have') + ' under 300 words',
    thin.map(p => p.url + ' (' + p.wordCount + ' words)'),
    'Not a penalty in itself, but thin pages rarely rank for anything competitive.');

  const noAlt = ok.filter(p => p.imagesMissingAlt > 0);
  if (noAlt.length) {
    const total = noAlt.reduce((s, p) => s + p.imagesMissingAlt, 0);
    add('warn', 'missing-alt', total + ' image' + (total === 1 ? '' : 's') + ' have no alt attribute across ' +
      noAlt.length + ' page' + (noAlt.length === 1 ? '' : 's'),
      noAlt.map(p => p.url + ' (' + p.imagesMissingAlt + ' of ' + p.imageCount + ')'),
      'An accessibility failure first, and lost image-search context second.');
  }

  const noViewport = ok.filter(p => !p.viewport);
  if (noViewport.length) add('warn', 'missing-viewport',
    noViewport.length + ' page' + (noViewport.length === 1 ? ' has' : 's have') + ' no viewport meta tag',
    noViewport.map(p => p.url),
    'Without it mobile browsers render at desktop width and zoom out. Google indexes mobile-first.');

  const noLang = ok.filter(p => !p.lang);
  if (noLang.length) add('info', 'missing-lang',
    noLang.length + ' page' + (noLang.length === 1 ? ' has' : 's have') + ' no lang attribute on <html>',
    noLang.map(p => p.url),
    'Screen readers use it to choose a voice, and it helps with international targeting.');

  const heavy = ok.filter(p => p.bytes > 500 * 1024);
  if (heavy.length) add('info', 'heavy-page',
    heavy.length + ' HTML document' + (heavy.length === 1 ? ' is' : 's are') + ' over 500 KB',
    heavy.map(p => p.url + ' (' + Math.round(p.bytes / 1024) + ' KB)'),
    'This is the HTML alone, before images or scripts. Large documents slow first paint badly.');

  // --- link checks
  const brokenLinks = ctx.linkChecks.filter(l => l.status >= 400 || l.status === 0);
  if (brokenLinks.length) add('error', 'broken-link',
    brokenLinks.length + ' outbound link' + (brokenLinks.length === 1 ? '' : 's') + ' are broken',
    brokenLinks.map(l => l.url + ' → ' + (l.status || l.error) + (l.from && l.from.length ? ' (from ' + l.from[0] + ')' : '')),
    'Broken links waste crawl budget and are the most visible kind of neglect to a visitor.');

  // --- orphans
  const orphans = ok.filter(p => p.url !== ctx.start && !(ctx.inboundCount.get(p.url) > 0));
  if (orphans.length) add('info', 'orphan-page',
    orphans.length + ' crawled page' + (orphans.length === 1 ? ' has' : 's have') + ' no internal links pointing to it',
    orphans.map(p => p.url),
    'Within this crawl only — a page linked from somewhere not crawled will show up here too.');

  const severityRank = { error: 0, warn: 1, info: 2 };
  issues.sort((a, b) => severityRank[a.severity] - severityRank[b.severity] || b.count - a.count);

  const counts = { error: 0, warn: 0, info: 0 };
  issues.forEach(i => { counts[i.severity] += i.count; });

  // Health score weights errors heavily and is floored at zero.
  const score = Math.max(0, Math.min(100,
    100 - (counts.error * 6) - (counts.warn * 2) - (counts.info * 0.5)));

  return {
    start: ctx.start, origin: ctx.origin,
    crawledAt: new Date().toISOString(),
    elapsedMs: ctx.elapsedMs,
    pagesCrawled: pages.length,
    pagesOk: ok.length,
    maxPages: ctx.maxPages,
    budgetHit: ctx.budgetHit,
    queueRemaining: ctx.queueRemaining,
    robotsFound: ctx.robotsFetched,
    robotsRuleCount: ctx.robotsRules.length,
    externalLinksFound: ctx.externalLinks.size,
    linksChecked: ctx.linkChecks.length,
    score: Math.round(score),
    counts, issues,
    pages: pages.map(p => ({
      url: p.url, status: p.status, title: p.title || null,
      description: p.description || null,
      h1: (p.h1s && p.h1s[0]) || null, h1Count: p.h1s ? p.h1s.length : 0,
      canonical: p.canonical || null, noindex: !!p.noindex,
      words: p.wordCount === undefined ? null : p.wordCount,
      bytes: p.bytes || 0, redirects: (p.redirects || []).length,
      inbound: ctx.inboundCount.get(p.url) || 0,
      imagesMissingAlt: p.imagesMissingAlt || 0
    }))
  };
}

function safeResolve(href, base) {
  try { return new URL(href, base).toString(); } catch (e) { return href; }
}

function groupDuplicates(pages, keyFn) {
  const map = new Map();
  pages.forEach(p => {
    const v = keyFn(p);
    if (!v) return;
    if (!map.has(v)) map.set(v, []);
    map.get(v).push(p.url);
  });
  return [...map.entries()]
    .filter(([, urls]) => urls.length > 1)
    .map(([value, urls]) => ({ value, urls }))
    .sort((a, b) => b.urls.length - a.urls.length);
}

module.exports = { crawl, normaliseUrl, buildReport, groupDuplicates };
