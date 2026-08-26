/* ==========================================================================
   Toolshed — site + affiliate configuration
   --------------------------------------------------------------------------
   HOW TO TURN ON EARNINGS:
   Every entry below ships with an empty `ref`. While `ref` is empty the link
   renders as a plain outbound link — no rel="sponsored", and the FTC
   disclosure banner stays hidden, because nothing on the page is monetised yet.

   The moment you paste your affiliate ID into `ref`, that link automatically
   becomes rel="sponsored nofollow", starts carrying a per-tool sub-ID, and the
   disclosure banner appears on every page that shows it. Honest by default.

   `sub` is the query parameter the program uses for sub-ID / click tracking.
   Set it to null if the program has no sub-ID support. We send
   "<tool>__<placement>" so you can see which specific finding earned the click.
   ========================================================================== */

window.TS = window.TS || {};

TS.brand = {
  name: 'Toolshed',
  tagline: 'Free marketing tools that usually sit behind a paywall.',
  base: '/tools'
};

TS.affiliates = {
  /* ---------- PPC / paid media ---------- */
  optmyzr: {
    name: 'Optmyzr',
    url: 'https://optmyzr.com/',
    ref: '', refParam: 'ref', sub: 'subid',
    payout: 'recurring',
    why: 'Automates the n-gram and wasted-spend analysis you just ran, on a schedule, across every campaign.'
  },
  opteo: {
    name: 'Opteo',
    url: 'https://opteo.com/',
    ref: '', refParam: 'ref', sub: 'subid',
    payout: 'recurring',
    why: 'Pushes negative keywords straight into Google Ads instead of you pasting lists by hand.'
  },
  semrush: {
    name: 'Semrush',
    url: 'https://www.semrush.com/',
    ref: '', refParam: 'ref', sub: 'subid',
    payout: 'one-time',
    why: 'Shows which of these terms competitors are bidding on, and what they pay for them.'
  },

  /* ---------- SEO ---------- */
  ahrefs: {
    name: 'Ahrefs',
    url: 'https://ahrefs.com/',
    ref: '', refParam: 'ref', sub: null,
    payout: 'one-time',
    why: 'Catches redirect chains and lost backlinks after a migration goes live.'
  },
  rankmath: {
    name: 'Rank Math Pro',
    url: 'https://rankmath.com/',
    ref: '', refParam: 'ref', sub: 'subid',
    payout: 'recurring',
    why: 'Imports a redirect map like this one into WordPress in a single upload.'
  },
  linkwhisper: {
    name: 'Link Whisper',
    url: 'https://linkwhisper.com/',
    ref: '', refParam: 'ref', sub: null,
    payout: 'one-time',
    why: 'Finds internal linking gaps automatically once the new URLs are live.'
  },

  /* ---------- hosting (highest one-time payouts in the category) ---------- */
  kinsta: {
    name: 'Kinsta',
    url: 'https://kinsta.com/',
    ref: '', refParam: 'ref', sub: null,
    payout: 'one-time + recurring',
    why: 'Handles redirect rules at the edge, so 301s cost you nothing in server time.'
  },
  cloudways: {
    name: 'Cloudways',
    url: 'https://www.cloudways.com/',
    ref: '', refParam: 'ref', sub: null,
    payout: 'one-time + recurring',
    why: 'Staging environments let you test a redirect map before it touches production.'
  },

  /* ---------- link management ---------- */
  dub: {
    name: 'Dub.co',
    url: 'https://dub.co/',
    ref: '', refParam: 'via', sub: null,
    payout: 'recurring',
    why: 'Shortens and tracks these UTM links, with click analytics per campaign.'
  },
  shortio: {
    name: 'Short.io',
    url: 'https://short.io/',
    ref: '', refParam: 'ref', sub: null,
    payout: 'recurring',
    why: 'Branded short domains, so long UTM strings never appear in your creative.'
  },

  /* ---------- analytics ---------- */
  plausible: {
    name: 'Plausible',
    url: 'https://plausible.io/',
    ref: '', refParam: 'ref', sub: null,
    payout: 'recurring',
    why: 'Reads UTM tags out of the box without the cookie banner GA4 forces on you.'
  },
  fathom: {
    name: 'Fathom Analytics',
    url: 'https://usefathom.com/',
    ref: '', refParam: 'ref', sub: null,
    payout: 'recurring',
    why: 'Campaign reporting on these tags without sampling or a 24-hour delay.'
  }
};

/* Which programs each tool recommends, in priority order. */
TS.recs = {
  'negative-keywords': ['optmyzr', 'opteo', 'semrush'],
  'redirect-map':      ['rankmath', 'kinsta', 'ahrefs', 'cloudways'],
  'utm-builder':       ['dub', 'plausible', 'shortio', 'fathom']
};
