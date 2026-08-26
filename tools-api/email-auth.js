'use strict';
/* ==========================================================================
   Email domain authentication check: SPF, DKIM, DMARC, MX, DNSSEC.
   All of it is DNS, so it costs nothing and needs no API key.
   ========================================================================== */

const dns = require('dns/promises');
const { Resolver } = require('dns/promises');
const { assertPublicHost } = require('./net');

/* A dedicated resolver with an explicit timeout and retry. The default
   resolver gives up quietly, and a quiet failure here is dangerous: reporting
   "no SPF record" when the query actually timed out tells someone their domain
   is fine to spoof when it may not be. Every lookup below therefore returns a
   status, and "could not check" is never collapsed into "not present". */
function resolver() {
  try { return new Resolver({ timeout: 5000, tries: 2 }); }
  catch (e) { return dns; }
}

/** Run promise-returning tasks with bounded concurrency. Firing 30+ TXT
    queries at once is what triggers resolver timeouts in the first place. */
async function pooled(items, limit, fn) {
  const out = new Array(items.length);
  let i = 0;
  const workers = new Array(Math.min(limit, items.length)).fill(0).map(async () => {
    while (true) {
      const idx = i++;
      if (idx >= items.length) return;
      out[idx] = await fn(items[idx], idx);
    }
  });
  await Promise.all(workers);
  return out;
}

/* Selectors used by the major senders. DKIM has no discovery mechanism, so
   probing the common ones is what every commercial checker actually does. */
const COMMON_SELECTORS = [
  { s: 'google',            who: 'Google Workspace' },
  { s: 'selector1',         who: 'Microsoft 365' },
  { s: 'selector2',         who: 'Microsoft 365' },
  { s: 'k1',                who: 'Mailchimp / Mandrill' },
  { s: 'k2',                who: 'Mailchimp' },
  { s: 's1',                who: 'SendGrid / generic' },
  { s: 's2',                who: 'SendGrid / generic' },
  { s: 'mail',              who: 'generic' },
  { s: 'dkim',              who: 'generic' },
  { s: 'default',           who: 'generic' },
  { s: 'smtp',              who: 'generic' },
  { s: 'zoho',              who: 'Zoho Mail' },
  { s: 'protonmail',        who: 'Proton Mail' },
  { s: 'protonmail2',       who: 'Proton Mail' },
  { s: 'protonmail3',       who: 'Proton Mail' },
  { s: 'fm1',               who: 'Fastmail' },
  { s: 'fm2',               who: 'Fastmail' },
  { s: 'mandrill',          who: 'Mandrill' },
  { s: 'pm',                who: 'Postmark' },
  { s: 'pm-bounces',        who: 'Postmark' },
  { s: 'sig1',              who: 'iCloud / generic' },
  { s: 'litesrv',           who: 'MailerLite' },
  { s: 'mte1',              who: 'Mailtrap' },
  { s: 'hs1',               who: 'HubSpot' },
  { s: 'hs2',               who: 'HubSpot' },
  { s: 'kl',                who: 'Klaviyo' },
  { s: 'sm',                who: 'SparkPost' },
  { s: 'scph0',             who: 'SparkPost' },
  { s: 'amazonses',         who: 'Amazon SES' },
  { s: 'ctct1',             who: 'Constant Contact' },
  { s: 'ctct2',             who: 'Constant Contact' },
  { s: 'zendesk1',          who: 'Zendesk' },
  { s: 'zendesk2',          who: 'Zendesk' }
];

/**
 * TXT lookup that reports *why* it came back empty.
 * status: 'ok' (records found) | 'missing' (authoritative empty answer)
 *       | 'error' (timeout, servfail, refused — we genuinely do not know)
 */
async function txt(name, res) {
  const r = res || resolver();
  try {
    const records = await r.resolveTxt(name);
    const flat = records.map(chunks => chunks.join(''));
    return { status: flat.length ? 'ok' : 'missing', records: flat, error: null };
  } catch (e) {
    if (e.code === 'ENOTFOUND' || e.code === 'ENODATA') {
      return { status: 'missing', records: [], error: null };
    }
    return { status: 'error', records: [], error: e.code || e.message };
  }
}

/** Same contract for non-TXT record types. */
async function lookup(fn) {
  try {
    const v = await fn();
    return { status: (v && v.length) ? 'ok' : 'missing', records: v || [], error: null };
  } catch (e) {
    if (e.code === 'ENOTFOUND' || e.code === 'ENODATA') {
      return { status: 'missing', records: [], error: null };
    }
    return { status: 'error', records: [], error: e.code || e.message };
  }
}

/* ---------- SPF ---------------------------------------------------------- */

function parseSpf(record) {
  const out = { record, mechanisms: [], all: null, lookups: 0, issues: [] };
  const terms = record.trim().split(/\s+/).slice(1);

  terms.forEach(term => {
    const m = term.match(/^([+\-~?]?)(.+)$/);
    if (!m) return;
    const qualifier = m[1] || '+';
    const body = m[2];
    const name = body.split(/[:=]/)[0].toLowerCase();

    if (name === 'all') { out.all = qualifier; return; }
    // Each of these costs a DNS lookup; RFC 7208 caps the total at 10.
    if (['include', 'a', 'mx', 'ptr', 'exists', 'redirect'].indexOf(name) !== -1) out.lookups++;
    if (name === 'ptr') out.issues.push({ level: 'warn', text: 'Uses the deprecated "ptr" mechanism, which many receivers ignore entirely.' });
    out.mechanisms.push({ qualifier, term: body, name });
  });

  if (out.all === null) {
    out.issues.push({ level: 'error', text: 'No "all" mechanism. Without it the policy is open-ended and receivers apply their own default.' });
  } else if (out.all === '+') {
    out.issues.push({ level: 'error', text: '"+all" permits the entire internet to send as this domain. This is the same as having no SPF at all.' });
  } else if (out.all === '?') {
    out.issues.push({ level: 'warn', text: '"?all" is neutral — it asserts nothing, so it gives you no protection.' });
  }

  if (out.lookups > 10) {
    out.issues.push({ level: 'error', text: 'This record needs ' + out.lookups + ' DNS lookups. The limit is 10 — over it, SPF returns permerror and fails for every receiver.' });
  } else if (out.lookups > 8) {
    out.issues.push({ level: 'warn', text: 'Uses ' + out.lookups + ' of the 10 permitted DNS lookups. Adding one more sender could break it.' });
  }
  return out;
}

/* ---------- DMARC --------------------------------------------------------- */

function parseDmarc(record) {
  const tags = {};
  record.split(';').forEach(part => {
    const kv = part.trim().split('=');
    if (kv.length >= 2) tags[kv[0].trim().toLowerCase()] = kv.slice(1).join('=').trim();
  });

  const out = { record, tags, issues: [] };
  const p = (tags.p || '').toLowerCase();

  if (!p) {
    out.issues.push({ level: 'error', text: 'No "p=" policy tag, so this record does nothing.' });
  } else if (p === 'none') {
    out.issues.push({ level: 'warn', text: 'Policy is p=none — monitoring only. Nobody is stopped from spoofing this domain; you only get reports about it.' });
  } else if (p === 'quarantine') {
    out.issues.push({ level: 'info', text: 'Policy is p=quarantine — spoofed mail goes to spam rather than being rejected. A reasonable middle step.' });
  } else if (p === 'reject') {
    out.issues.push({ level: 'ok', text: 'Policy is p=reject — the strongest setting. Spoofed mail is refused outright.' });
  }

  if (!tags.rua) {
    out.issues.push({ level: 'warn', text: 'No "rua=" address, so aggregate reports go nowhere. Without them you are enforcing blind.' });
  }
  if (tags.pct && Number(tags.pct) < 100) {
    out.issues.push({ level: 'warn', text: 'pct=' + tags.pct + ' applies the policy to only ' + tags.pct + '% of mail. Fine while rolling out, a gap if left in place.' });
  }
  if (tags.sp && tags.sp.toLowerCase() === 'none' && p !== 'none') {
    out.issues.push({ level: 'warn', text: 'sp=none exempts subdomains from the policy. Spoofers will simply use one.' });
  }
  return out;
}

/* ---------- the check ------------------------------------------------------ */

async function checkDomain(domain, extraSelectors) {
  await assertPublicHost(domain);
  const d = domain.trim().toLowerCase().replace(/\.$/, '');
  const res = resolver();

  const [mxR, spfR, dmarcR, bimiR, mtaStsR, nsR] = await Promise.all([
    lookup(() => res.resolveMx(d)),
    txt(d, res),
    txt('_dmarc.' + d, res),
    txt('default._bimi.' + d, res),
    txt('_mta-sts.' + d, res),
    lookup(() => res.resolveNs(d))
  ]);

  const lookupErrors = [];
  const noteError = (what, r) => {
    if (r.status === 'error') lookupErrors.push({ what, code: r.error });
  };
  noteError('MX', mxR); noteError('SPF (TXT)', spfR); noteError('DMARC', dmarcR);

  // --- SPF
  const spfRecords = spfR.records.filter(r => /^v=spf1\b/i.test(r.trim()));
  let spf;
  if (spfR.status === 'error') {
    spf = { present: null, unknown: true, issues: [{ level: 'unknown',
      text: 'The SPF lookup failed (' + spfR.error + '), so this could not be checked. ' +
            'That is not the same as having no SPF record — try again in a moment.' }] };
  } else if (spfRecords.length === 0) {
    spf = { present: false, issues: [{ level: 'error',
      text: 'No SPF record found. Receivers cannot tell which servers may send as this domain.' }] };
  } else if (spfRecords.length > 1) {
    spf = Object.assign(parseSpf(spfRecords[0]), { present: true, duplicates: spfRecords.length });
    spf.issues.unshift({ level: 'error', text: 'Found ' + spfRecords.length + ' SPF records. More than ' +
      'one is a permanent error — receivers reject all of them.' });
  } else {
    spf = Object.assign(parseSpf(spfRecords[0]), { present: true });
  }

  // --- DMARC
  const dmarcRecords = dmarcR.records.filter(r => /^v=DMARC1\b/i.test(r.trim()));
  let dmarc;
  if (dmarcR.status === 'error') {
    dmarc = { present: null, unknown: true, tags: {}, issues: [{ level: 'unknown',
      text: 'The DMARC lookup failed (' + dmarcR.error + '), so this could not be checked.' }] };
  } else if (dmarcRecords.length === 0) {
    dmarc = { present: false, tags: {}, issues: [{ level: 'error',
      text: 'No DMARC record at _dmarc.' + d + '. Anyone can spoof this domain and no receiver will act on it.' }] };
  } else if (dmarcRecords.length > 1) {
    dmarc = Object.assign(parseDmarc(dmarcRecords[0]), { present: true, duplicates: dmarcRecords.length });
    dmarc.issues.unshift({ level: 'error', text: 'Multiple DMARC records found. The specification ' +
      'requires exactly one; receivers ignore the lot.' });
  } else {
    dmarc = Object.assign(parseDmarc(dmarcRecords[0]), { present: true });
  }

  // --- DKIM: probe common selectors, throttled so we do not cause our own timeouts
  const selectors = COMMON_SELECTORS.slice();
  (extraSelectors || []).forEach(sel => {
    const clean = String(sel).trim().toLowerCase().replace(/[^a-z0-9._-]/g, '');
    if (clean && !selectors.some(x => x.s === clean)) selectors.push({ s: clean, who: 'custom' });
  });
  const probe = selectors.slice(0, 45);

  // Control probe. Some domains publish a wildcard *._domainkey record — often
  // a deliberate null key, as example.com does — which makes every selector
  // "found" and the whole per-selector result meaningless. Ask for a selector
  // that cannot exist; if it answers, we know to say so rather than report 33
  // phantom keys.
  const controlName = 'ts-probe-' + Math.random().toString(36).slice(2, 10);
  const control = await txt(controlName + '._domainkey.' + d, res);
  const wildcardDkim = control.status === 'ok' &&
    control.records.some(x => /(^|;)\s*(v=DKIM1|k=rsa|p=)/i.test(x));

  let dkimErrors = 0;
  const dkimResults = await pooled(probe, 6, async sel => {
    const r = await txt(sel.s + '._domainkey.' + d, res);
    if (r.status === 'error') { dkimErrors++; return null; }
    const hit = r.records.filter(x => /(^|;)\s*(v=DKIM1|k=rsa|p=)/i.test(x))[0];
    if (!hit) return null;
    const keyMatch = hit.match(/[;\s]p=([A-Za-z0-9+/=]*)/);
    const keyLen = keyMatch ? keyMatch[1].length : 0;
    return {
      selector: sel.s, provider: sel.who, record: hit,
      revoked: !!(keyMatch && keyMatch[1] === ''),
      // Base64 length maps roughly to modulus size: a 1024-bit key is ~216 chars.
      weakKey: keyLen > 0 && keyLen < 250
    };
  });
  const dkim = wildcardDkim ? [] : dkimResults.filter(Boolean);
  // A key with an empty p= is formally revoked — it is not working DKIM.
  const validDkim = dkim.filter(k => !k.revoked);

  const dkimIssues = [];
  if (wildcardDkim) {
    const nullKey = control.records.some(x => /[;\s]p=\s*(;|$)/.test(x));
    dkimIssues.push({ level: nullKey ? 'info' : 'warn', text: nullKey
      ? 'This domain publishes a wildcard DKIM record with a null key (p=), which ' +
        'explicitly revokes every selector. That is a deliberate anti-spoofing setup, ' +
        'not a misconfiguration — but it also means no DKIM signing is in use here.'
      : 'This domain answers every DKIM selector with the same record, so it publishes a ' +
        'wildcard *._domainkey entry. Per-selector results cannot be trusted, and receivers ' +
        'cannot distinguish a real signing key from a fabricated one.' });
  } else if (dkimErrors > probe.length / 2) {
    dkimIssues.push({ level: 'unknown', text: dkimErrors + ' of ' + probe.length + ' DKIM lookups failed, ' +
      'so this result is unreliable. Try again in a moment.' });
  } else if (!dkim.length) {
    dkimIssues.push({ level: 'warn', text: 'No DKIM key found on ' + probe.length + ' common selectors. ' +
      'DKIM has no discovery mechanism, so a key may still exist on a selector unique to your provider — ' +
      'add yours above to check it directly.' });
  }
  dkim.forEach(k => {
    if (k.revoked) dkimIssues.push({ level: 'error', text: 'Selector "' + k.selector + '" has an empty ' +
      'public key, which formally revokes it. Mail signed with it will fail.' });
    if (k.weakKey) dkimIssues.push({ level: 'warn', text: 'Selector "' + k.selector + '" looks like a ' +
      '1024-bit key. 2048-bit is the current norm.' });
  });

  // DNSSEC is deliberately not reported. Node's resolver exposes neither DS/
  // DNSKEY records nor the AD flag, so any answer would be a guess — and a
  // security check that guesses is worse than one that says it did not look.
  const dnssec = { checked: false, reason: 'Not checkable from this resolver' };

  // --- score. Anything we could not check scores as unknown, never as a pass.
  let score = 0, scoreReliable = true;
  if (spf.unknown || dmarc.unknown) scoreReliable = false;
  if (spf.present && spf.all && spf.all !== '+' && spf.all !== '?') score += 30;
  else if (spf.present) score += 12;
  if (validDkim.length) score += 25;
  if (dmarc.present) {
    const pol = ((dmarc.tags && dmarc.tags.p) || '').toLowerCase();
    score += pol === 'reject' ? 35 : pol === 'quarantine' ? 25 : 12;
  }
  if (mxR.records.length) score += 5;
  if (dmarc.tags && dmarc.tags.rua) score += 5;
  score = Math.min(100, score);

  const grade = !scoreReliable ? '?'
    : score >= 90 ? 'A' : score >= 75 ? 'B' : score >= 55 ? 'C' : score >= 35 ? 'D' : 'F';

  return {
    domain: d, checkedAt: new Date().toISOString(),
    score, grade, scoreReliable, lookupErrors,
    mx: (mxR.records || []).slice().sort((a, b) => a.priority - b.priority),
    ns: nsR.records || [],
    spf, dkim, validDkimCount: validDkim.length, wildcardDkim, dkimIssues, dmarc, dnssec,
    bimi: { present: bimiR.records.some(r => /^v=BIMI1/i.test(r)), records: bimiR.records },
    mtaSts: { present: mtaStsR.records.some(r => /^v=STSv1/i.test(r)), records: mtaStsR.records },
    selectorsTried: probe.length
  };
}

/* ---------- DMARC record generator ------------------------------------------ */

function buildDmarc(opts) {
  opts = opts || {};
  const policy = ['none', 'quarantine', 'reject'].indexOf(opts.policy) !== -1 ? opts.policy : 'none';
  const parts = ['v=DMARC1', 'p=' + policy];

  if (opts.subdomainPolicy && ['none', 'quarantine', 'reject'].indexOf(opts.subdomainPolicy) !== -1) {
    parts.push('sp=' + opts.subdomainPolicy);
  }
  const clean = a => String(a || '').trim().replace(/[^\w.@+-]/g, '');
  if (opts.rua) parts.push('rua=mailto:' + clean(opts.rua));
  if (opts.ruf) parts.push('ruf=mailto:' + clean(opts.ruf));
  if (opts.pct !== undefined && Number(opts.pct) >= 0 && Number(opts.pct) < 100) {
    parts.push('pct=' + Math.round(Number(opts.pct)));
  }
  if (opts.adkim === 's' || opts.adkim === 'r') parts.push('adkim=' + opts.adkim);
  if (opts.aspf === 's' || opts.aspf === 'r') parts.push('aspf=' + opts.aspf);
  if (opts.fo) parts.push('fo=' + String(opts.fo).replace(/[^01ds:]/g, ''));

  return { host: '_dmarc.' + String(opts.domain || 'yourdomain.com').trim().toLowerCase(),
           type: 'TXT', value: parts.join('; ') };
}

module.exports = { checkDomain, buildDmarc, parseSpf, parseDmarc, COMMON_SELECTORS };
