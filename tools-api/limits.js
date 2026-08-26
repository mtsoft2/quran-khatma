'use strict';
/* ==========================================================================
   In-memory rate limiting and response caching.

   Deliberately not Redis: these endpoints are a free lead magnet on a single
   small instance. Per-process state is the right size of solution, and it
   resets harmlessly on redeploy.
   ========================================================================== */

/* ---------- rate limiting ------------------------------------------------ */

const buckets = new Map();          // ip -> [timestamps]
const WINDOW_MS = 60 * 1000;
let lastSweep = Date.now();

function sweep(now) {
  if (now - lastSweep < 5 * 60 * 1000) return;
  lastSweep = now;
  for (const [ip, hits] of buckets) {
    const live = hits.filter(t => now - t < WINDOW_MS);
    if (live.length) buckets.set(ip, live); else buckets.delete(ip);
  }
}

function clientIp(req) {
  // Render and most PaaS front ends set x-forwarded-for. Take the first entry,
  // which is the original client, and fall back to the socket address.
  const xff = req.headers['x-forwarded-for'];
  if (xff) return String(xff).split(',')[0].trim();
  return (req.socket && req.socket.remoteAddress) || 'unknown';
}

/**
 * Express middleware factory. `cost` lets an expensive endpoint (the crawler)
 * consume more of the same per-minute budget than a cheap one (a DNS lookup).
 */
function rateLimit(perMinute, cost) {
  cost = cost || 1;
  return function (req, res, next) {
    const now = Date.now();
    sweep(now);
    const ip = clientIp(req);
    const hits = (buckets.get(ip) || []).filter(t => now - t < WINDOW_MS);

    if (hits.length + cost > perMinute) {
      const oldest = hits[0] || now;
      const retry = Math.max(1, Math.ceil((WINDOW_MS - (now - oldest)) / 1000));
      res.set('Retry-After', String(retry));
      return res.status(429).json({
        error: 'Rate limit reached. This is a free tool on a small server — ' +
               'try again in ' + retry + ' second' + (retry === 1 ? '' : 's') + '.',
        retryAfter: retry
      });
    }

    for (let i = 0; i < cost; i++) hits.push(now);
    buckets.set(ip, hits);
    next();
  };
}

/* ---------- response cache ------------------------------------------------ */

const cache = new Map();            // key -> { value, expires }
const MAX_ENTRIES = 500;

function cacheGet(key) {
  const hit = cache.get(key);
  if (!hit) return null;
  if (Date.now() > hit.expires) { cache.delete(key); return null; }
  // refresh recency for the crude LRU eviction below
  cache.delete(key);
  cache.set(key, hit);
  return hit.value;
}

function cacheSet(key, value, ttlMs) {
  if (cache.size >= MAX_ENTRIES) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(key, { value, expires: Date.now() + (ttlMs || 300000) });
}

function cacheStats() {
  return { entries: cache.size, rateLimitedIps: buckets.size };
}

module.exports = { rateLimit, clientIp, cacheGet, cacheSet, cacheStats };
