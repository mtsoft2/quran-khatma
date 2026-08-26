'use strict';
/* ==========================================================================
   Toolshed API router — mounted at /api/tools

   Everything here is stateless, unauthenticated and rate limited. It exists
   only for the three tools that genuinely cannot run in the browser: DNS
   lookups, RDAP queries and fetching pages cross-origin.
   ========================================================================== */

const express = require('express');
const { rateLimit, cacheGet, cacheSet, cacheStats } = require('./limits');
const { BlockedHostError } = require('./net');
const emailAuth = require('./email-auth');
const domains = require('./domains');
const crawler = require('./crawler');

const router = express.Router();

/* Wrap an async handler so a rejected promise becomes a clean JSON error
   instead of an unhandled rejection that takes the whole process down. */
function handler(fn) {
  return function (req, res) {
    Promise.resolve(fn(req, res)).catch(err => {
      const status = err instanceof BlockedHostError ? 400 : (err.status || 500);
      if (status >= 500) console.error('[tools-api]', err);
      res.status(status).json({
        error: status >= 500 ? 'Something went wrong running that check.' : err.message
      });
    });
  };
}

router.get('/health', (req, res) => res.json({ ok: true, cache: cacheStats() }));

/* ---------- email domain authentication -------------------------------- */

router.post('/email-auth', rateLimit(20), handler(async (req, res) => {
  const domain = String((req.body && req.body.domain) || '').trim();
  if (!domain) return res.status(400).json({ error: 'Enter a domain to check.' });

  const selectors = Array.isArray(req.body.selectors)
    ? req.body.selectors.slice(0, 10).map(String) : [];

  const key = 'email:' + domain.toLowerCase() + ':' + selectors.join(',');
  const hit = cacheGet(key);
  if (hit) return res.json(Object.assign({}, hit, { cached: true }));

  const result = await emailAuth.checkDomain(domain, selectors);
  // Short TTL: someone fixing a record wants to re-check and see the change.
  cacheSet(key, result, 120000);
  res.json(result);
}));

router.post('/dmarc-record', handler(async (req, res) => {
  res.json(emailAuth.buildDmarc(req.body || {}));
}));

/* ---------- domain availability ----------------------------------------- */

router.post('/domains', rateLimit(12, 2), handler(async (req, res) => {
  const names = Array.isArray(req.body && req.body.names) ? req.body.names : [];
  const tlds = Array.isArray(req.body && req.body.tlds) ? req.body.tlds : ['com'];
  if (!names.length) return res.status(400).json({ error: 'Enter at least one name to check.' });

  const result = await domains.checkMany(names, tlds, { cacheGet, cacheSet });
  res.json(result);
}));

/* ---------- site crawl ---------------------------------------------------- */

router.post('/crawl', rateLimit(6, 3), handler(async (req, res) => {
  const url = String((req.body && req.body.url) || '').trim();
  if (!url) return res.status(400).json({ error: 'Enter a URL to crawl.' });

  const maxPages = Math.min(Math.max(parseInt(req.body.maxPages, 10) || 25, 1), 50);
  const key = 'crawl:' + url.toLowerCase() + ':' + maxPages;
  const hit = cacheGet(key);
  if (hit) return res.json(Object.assign({}, hit, { cached: true }));

  const result = await crawler.crawl(url, { maxPages });
  cacheSet(key, result, 600000);
  res.json(result);
}));

module.exports = router;
