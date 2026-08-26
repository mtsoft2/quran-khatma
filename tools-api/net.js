'use strict';
/* ==========================================================================
   Shared network guards for the Toolshed API.

   Every endpoint here takes a hostname or URL from an anonymous visitor and
   makes a request with the server's own network position. Without guards that
   is a straightforward SSRF: someone asks the crawler for
   http://169.254.169.254/ and gets the cloud metadata endpoint back.

   So: resolve first, reject anything that isn't a public unicast address,
   follow redirects manually re-checking every hop, cap the response size, and
   time everything out.
   ========================================================================== */

const dns = require('dns/promises');
const net = require('net');

const MAX_REDIRECTS = 5;
const DEFAULT_TIMEOUT = 8000;
const DEFAULT_MAX_BYTES = 2 * 1024 * 1024;

/* Hostnames that should never be resolved, regardless of what they point at. */
const BLOCKED_HOSTNAMES = [
  'localhost', 'metadata.google.internal', 'metadata', 'instance-data',
  'metadata.goog'
];
const BLOCKED_SUFFIXES = ['.localhost', '.local', '.internal', '.localdomain', '.home.arpa'];

function ip4ToInt(ip) {
  const p = ip.split('.').map(Number);
  return ((p[0] << 24) >>> 0) + (p[1] << 16) + (p[2] << 8) + p[3];
}

function isPrivateIPv4(ip) {
  const n = ip4ToInt(ip);
  const inRange = (base, bits) => (n >>> (32 - bits)) === (ip4ToInt(base) >>> (32 - bits));
  return inRange('0.0.0.0', 8)        // "this network"
      || inRange('10.0.0.0', 8)       // RFC1918
      || inRange('100.64.0.0', 10)    // CGNAT
      || inRange('127.0.0.0', 8)      // loopback
      || inRange('169.254.0.0', 16)   // link-local — cloud metadata lives here
      || inRange('172.16.0.0', 12)    // RFC1918
      || inRange('192.0.0.0', 24)     // IETF protocol assignments
      || inRange('192.0.2.0', 24)     // TEST-NET-1
      || inRange('192.168.0.0', 16)   // RFC1918
      || inRange('198.18.0.0', 15)    // benchmarking
      || inRange('198.51.100.0', 24)  // TEST-NET-2
      || inRange('203.0.113.0', 24)   // TEST-NET-3
      || inRange('224.0.0.0', 4)      // multicast
      || inRange('240.0.0.0', 4);     // reserved / broadcast
}

function isPrivateIPv6(ip) {
  const a = ip.toLowerCase();
  if (a === '::' || a === '::1') return true;
  // IPv4-mapped and IPv4-compatible forms smuggle v4 addresses through v6.
  const mapped = a.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/) || a.match(/^::(\d+\.\d+\.\d+\.\d+)$/);
  if (mapped) return isPrivateIPv4(mapped[1]);
  if (/^f[cd][0-9a-f]{2}:/.test(a)) return true;                 // fc00::/7 unique local
  if (/^fe[89ab][0-9a-f]:/.test(a)) return true;                 // fe80::/10 link-local
  if (/^ff[0-9a-f]{2}:/.test(a)) return true;                    // multicast
  if (/^2001:0?db8:/.test(a)) return true;                       // documentation
  return false;
}

function isPrivateAddress(ip) {
  const v = net.isIP(ip);
  if (v === 4) return isPrivateIPv4(ip);
  if (v === 6) return isPrivateIPv6(ip);
  return true; // not an IP at all — refuse rather than guess
}

class BlockedHostError extends Error {
  constructor(msg) { super(msg); this.name = 'BlockedHostError'; this.status = 400; }
}

function normaliseHostname(host) {
  let h = String(host || '').trim().toLowerCase();
  h = h.replace(/\.$/, '');            // trailing root dot
  h = h.replace(/^\[|\]$/g, '');       // bracketed IPv6
  return h;
}

/**
 * Throws unless `hostname` is a public, resolvable host.
 * Returns the resolved addresses so callers can log or reuse them.
 */
async function assertPublicHost(hostname) {
  const host = normaliseHostname(hostname);
  if (!host) throw new BlockedHostError('No hostname given.');
  if (host.length > 253) throw new BlockedHostError('Hostname is too long.');

  if (BLOCKED_HOSTNAMES.indexOf(host) !== -1) {
    throw new BlockedHostError('That hostname is not allowed.');
  }
  if (BLOCKED_SUFFIXES.some(s => host.endsWith(s))) {
    throw new BlockedHostError('Internal hostnames are not allowed.');
  }

  // A literal IP needs no resolution, just a range check.
  if (net.isIP(host)) {
    if (isPrivateAddress(host)) throw new BlockedHostError('That IP range is not allowed.');
    return [host];
  }

  if (!/^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/i.test(host)) {
    throw new BlockedHostError('That does not look like a valid hostname.');
  }

  let addresses = [];
  try {
    const results = await Promise.allSettled([dns.resolve4(host), dns.resolve6(host)]);
    results.forEach(r => { if (r.status === 'fulfilled') addresses = addresses.concat(r.value); });
  } catch (e) { /* fall through to the empty check below */ }

  if (!addresses.length) throw new BlockedHostError('That hostname does not resolve.');

  const bad = addresses.filter(isPrivateAddress);
  if (bad.length) {
    throw new BlockedHostError('That hostname resolves to a private address, which is not allowed.');
  }
  return addresses;
}

/** Validate a user-supplied URL and return the parsed object. */
async function assertPublicUrl(raw) {
  let url;
  try { url = new URL(String(raw).trim()); }
  catch (e) { throw new BlockedHostError('That URL could not be parsed.'); }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new BlockedHostError('Only http:// and https:// URLs are supported.');
  }
  if (url.username || url.password) {
    throw new BlockedHostError('URLs with embedded credentials are not allowed.');
  }
  await assertPublicHost(url.hostname);
  return url;
}

/**
 * fetch() with the guards applied at every redirect hop.
 * Returns { url, status, headers, body, bytes, truncated, redirects }.
 */
async function safeFetch(rawUrl, opts) {
  opts = opts || {};
  const timeout = opts.timeout || DEFAULT_TIMEOUT;
  const maxBytes = opts.maxBytes || DEFAULT_MAX_BYTES;
  const method = opts.method || 'GET';
  const chain = [];

  let current = await assertPublicUrl(rawUrl);

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeout);
    let res;
    try {
      res = await fetch(current.toString(), {
        method,
        redirect: 'manual',
        signal: controller.signal,
        headers: Object.assign({
          'User-Agent': 'ToolshedBot/1.0 (+https://example.com/tools; free SEO audit tool)',
          'Accept': 'text/html,application/xhtml+xml,*/*;q=0.8',
          'Accept-Language': 'en'
        }, opts.headers || {})
      });
    } catch (e) {
      clearTimeout(timer);
      const msg = e.name === 'AbortError'
        ? 'Timed out after ' + timeout + 'ms'
        : (e.cause && e.cause.code) || e.message || 'Request failed';
      const err = new Error(msg);
      err.status = 504;
      err.chain = chain;
      throw err;
    }
    clearTimeout(timer);

    const status = res.status;
    const location = res.headers.get('location');

    if (status >= 300 && status < 400 && location) {
      chain.push({ url: current.toString(), status, location });
      if (hop === MAX_REDIRECTS) {
        return { url: current.toString(), status, headers: headerMap(res), body: '',
                 bytes: 0, truncated: false, redirects: chain, tooManyRedirects: true };
      }
      let next;
      try { next = new URL(location, current); }
      catch (e) { throw new BlockedHostError('Redirect target could not be parsed.'); }
      // Re-validate: a public URL is free to redirect somewhere private.
      current = await assertPublicUrl(next.toString());
      continue;
    }

    const read = opts.method === 'HEAD'
      ? { text: '', bytes: 0, truncated: false }
      : await readCapped(res, maxBytes);

    return {
      url: current.toString(), status, headers: headerMap(res),
      body: read.text, bytes: read.bytes, truncated: read.truncated,
      redirects: chain, contentType: res.headers.get('content-type') || ''
    };
  }
}

function headerMap(res) {
  const out = Object.create(null);
  res.headers.forEach((v, k) => { out[k.toLowerCase()] = v; });
  return out;
}

/** Read a response body but stop at maxBytes rather than buffering a 4GB file. */
async function readCapped(res, maxBytes) {
  if (!res.body) return { text: '', bytes: 0, truncated: false };
  const reader = res.body.getReader();
  const chunks = [];
  let bytes = 0, truncated = false;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    bytes += value.length;
    if (bytes > maxBytes) {
      chunks.push(value.subarray(0, value.length - (bytes - maxBytes)));
      truncated = true;
      try { await reader.cancel(); } catch (e) {}
      bytes = maxBytes;
      break;
    }
    chunks.push(value);
  }
  const buf = Buffer.concat(chunks.map(c => Buffer.from(c)));
  return { text: buf.toString('utf8'), bytes, truncated };
}

module.exports = {
  assertPublicHost, assertPublicUrl, safeFetch, isPrivateAddress,
  BlockedHostError, normaliseHostname
};
