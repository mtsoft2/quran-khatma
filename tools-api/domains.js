'use strict';
/* ==========================================================================
   Domain availability via RDAP.

   RDAP is the ICANN-mandated successor to WHOIS: a JSON API, free, no key,
   no account. A 404 from the registry's RDAP service means the name is
   unregistered; a 200 means it is taken and usually carries the registrar and
   creation date with it.

   The honest limitation, surfaced to the user rather than hidden: RDAP is
   mandatory for gTLDs but optional for country-code TLDs, and a good number
   of ccTLDs (.de and .co.uk among them) do not run it. Those come back as
   "can't check" rather than a guess.
   ========================================================================== */

const { safeFetch } = require('./net');

const BOOTSTRAP_URL = 'https://data.iana.org/rdap/dns.json';
const BOOTSTRAP_TTL = 24 * 60 * 60 * 1000;

let bootstrap = { map: null, fetchedAt: 0, loading: null };

/* Fallback for when IANA's bootstrap file is unreachable. Covers the TLDs
   that account for the overwhelming majority of what anyone actually checks. */
const FALLBACK = {
  com: 'https://rdap.verisign.com/com/v1/',
  net: 'https://rdap.verisign.com/net/v1/',
  org: 'https://rdap.publicinterestregistry.org/rdap/',
  info: 'https://rdap.identitydigital.services/rdap/',
  biz: 'https://rdap.nic.biz/',
  io: 'https://rdap.identitydigital.services/rdap/',
  co: 'https://rdap.nic.co/',
  ai: 'https://rdap.identitydigital.services/rdap/',
  app: 'https://www.registry.google/rdap/',
  dev: 'https://www.registry.google/rdap/',
  xyz: 'https://rdap.centralnic.com/xyz/'
};

async function loadBootstrap() {
  const now = Date.now();
  if (bootstrap.map && now - bootstrap.fetchedAt < BOOTSTRAP_TTL) return bootstrap.map;
  if (bootstrap.loading) return bootstrap.loading;

  bootstrap.loading = (async () => {
    try {
      const res = await safeFetch(BOOTSTRAP_URL, { timeout: 7000, maxBytes: 1024 * 1024 });
      const data = JSON.parse(res.body);
      const map = Object.create(null);
      (data.services || []).forEach(entry => {
        const tlds = entry[0] || [], urls = entry[1] || [];
        if (!urls.length) return;
        const url = urls.find(u => u.indexOf('https://') === 0) || urls[0];
        tlds.forEach(t => { map[String(t).toLowerCase()] = url.replace(/\/?$/, '/'); });
      });
      bootstrap.map = map;
      bootstrap.fetchedAt = Date.now();
      return map;
    } catch (e) {
      // Don't cache a failure for 24h — retry on the next request.
      bootstrap.map = bootstrap.map || Object.assign(Object.create(null), FALLBACK);
      bootstrap.fetchedAt = Date.now() - (BOOTSTRAP_TTL - 60000);
      return bootstrap.map;
    } finally {
      bootstrap.loading = null;
    }
  })();
  return bootstrap.loading;
}

function normaliseName(raw) {
  return String(raw || '')
    .trim().toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/^www\./, '')
    .split('/')[0]
    .split('.')[0]                       // "acme.com" typed into the name box
    .replace(/[^a-z0-9-]/g, '')
    .replace(/^-+|-+$/g, '');
}

function normaliseTld(raw) {
  return String(raw || '').trim().toLowerCase().replace(/^\.+/, '').replace(/[^a-z0-9.-]/g, '');
}

/* `fetchImpl` is injectable so the RDAP response handling can be unit tested
   without reaching a live registry. */
async function checkOne(name, tld, fetchImpl) {
  const doFetch = fetchImpl || safeFetch;
  const domain = name + '.' + tld;
  const map = fetchImpl ? Object.assign(Object.create(null), FALLBACK) : await loadBootstrap();
  const base = map[tld] || FALLBACK[tld];

  if (!base) {
    return {
      domain, name, tld, status: 'unsupported',
      note: '.' + tld + ' does not publish an RDAP service, so availability cannot be checked ' +
            'automatically. Check it with a registrar directly.'
    };
  }

  let res;
  try {
    res = await doFetch(base + 'domain/' + encodeURIComponent(domain), {
      timeout: 7000, maxBytes: 256 * 1024,
      headers: { Accept: 'application/rdap+json, application/json' }
    });
  } catch (e) {
    return { domain, name, tld, status: 'error', note: 'Lookup failed: ' + (e.message || 'network error') };
  }

  if (res.status === 404) return { domain, name, tld, status: 'available' };

  if (res.status === 429) {
    return { domain, name, tld, status: 'error',
             note: 'The registry rate limited this lookup. Try a smaller batch in a moment.' };
  }

  if (res.status !== 200) {
    return { domain, name, tld, status: 'unknown',
             note: 'Registry returned HTTP ' + res.status + '.' };
  }

  let data;
  try { data = JSON.parse(res.body); }
  catch (e) { return { domain, name, tld, status: 'unknown', note: 'Registry returned an unreadable response.' }; }

  const events = data.events || [];
  const ev = t => {
    const e = events.find(x => (x.eventAction || '').toLowerCase() === t);
    return e ? e.eventDate : null;
  };

  let registrar = null;
  (data.entities || []).forEach(ent => {
    const roles = ent.roles || [];
    if (roles.indexOf('registrar') === -1) return;
    const vcard = ent.vcardArray && ent.vcardArray[1];
    if (Array.isArray(vcard)) {
      const fn = vcard.find(f => f[0] === 'fn');
      if (fn && fn[3]) registrar = fn[3];
    }
    if (!registrar && ent.handle) registrar = 'IANA #' + ent.handle;
  });

  return {
    domain, name, tld, status: 'registered',
    registrar,
    created: ev('registration'),
    expires: ev('expiration'),
    updated: ev('last changed'),
    // A domain in a pending-delete or redemption state is about to become free.
    statuses: data.status || []
  };
}

/** Bounded-concurrency map, so registries are not hammered in parallel. */
async function pooled(items, limit, fn) {
  const out = new Array(items.length);
  let i = 0;
  await Promise.all(new Array(Math.min(limit, items.length)).fill(0).map(async () => {
    while (true) {
      const idx = i++;
      if (idx >= items.length) return;
      out[idx] = await fn(items[idx]);
    }
  }));
  return out;
}

const MAX_COMBINATIONS = 60;

async function checkMany(rawNames, rawTlds, store, fetchImpl) {
  const names = [...new Set(rawNames.map(normaliseName).filter(Boolean))].slice(0, 20);
  const tlds = [...new Set(rawTlds.map(normaliseTld).filter(Boolean))].slice(0, 10);

  if (!names.length) return { results: [], error: 'No valid names given.' };
  if (!tlds.length) return { results: [], error: 'No valid TLDs given.' };

  const pairs = [];
  names.forEach(n => tlds.forEach(t => pairs.push({ name: n, tld: t })));
  const truncated = pairs.length > MAX_COMBINATIONS;
  const work = pairs.slice(0, MAX_COMBINATIONS);

  const results = await pooled(work, 5, async pair => {
    const key = 'rdap:' + pair.name + '.' + pair.tld;
    if (store && store.cacheGet) {
      const hit = store.cacheGet(key);
      if (hit) return Object.assign({}, hit, { cached: true });
    }
    const r = await checkOne(pair.name, pair.tld, fetchImpl);
    // Only cache definitive answers; errors should be retried.
    if (store && store.cacheSet && (r.status === 'available' || r.status === 'registered')) {
      store.cacheSet(key, r, 15 * 60 * 1000);
    }
    return r;
  });

  const summary = { available: 0, registered: 0, unsupported: 0, error: 0, unknown: 0 };
  results.forEach(r => { summary[r.status] = (summary[r.status] || 0) + 1; });

  return {
    results, summary, names, tlds,
    checked: work.length,
    truncated,
    truncatedNote: truncated
      ? 'Checked the first ' + MAX_COMBINATIONS + ' of ' + pairs.length + ' combinations. ' +
        'Reduce the number of names or TLDs to cover the rest.'
      : null
  };
}

module.exports = { checkMany, checkOne, normaliseName, normaliseTld, loadBootstrap };
