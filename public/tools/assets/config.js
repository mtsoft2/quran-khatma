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
  },

  /* ---------- email deliverability ---------- */
  easydmarc: {
    name: 'EasyDMARC',
    url: 'https://easydmarc.com/',
    ref: '', refParam: 'ref', sub: 'subid',
    payout: 'recurring',
    why: 'Monitors DMARC reports continuously and walks you from p=none to p=reject without breaking mail.'
  },
  instantly: {
    name: 'Instantly',
    url: 'https://instantly.ai/',
    ref: '', refParam: 'ref', sub: null,
    payout: 'recurring',
    why: 'Warms up sending domains and monitors placement, which is the other half of getting delivered.'
  },
  zerobounce: {
    name: 'ZeroBounce',
    url: 'https://www.zerobounce.net/',
    ref: '', refParam: 'ref', sub: null,
    payout: 'recurring',
    why: 'Verifies your list before you send — bounces damage the domain reputation these records protect.'
  },
  kit: {
    name: 'Kit (ConvertKit)',
    url: 'https://kit.com/',
    ref: '', refParam: 'lmref', sub: null,
    payout: 'recurring',
    why: 'Handles SPF and DKIM alignment for you on a sending subdomain.'
  },

  /* ---------- registrars ---------- */
  namecheap: {
    name: 'Namecheap',
    url: 'https://www.namecheap.com/',
    ref: '', refParam: 'aff', sub: null,
    payout: 'one-time',
    why: 'Register an available name here, with free WHOIS privacy included.'
  },
  porkbun: {
    name: 'Porkbun',
    url: 'https://porkbun.com/',
    ref: '', refParam: 'ref', sub: null,
    payout: 'one-time',
    why: 'Consistently among the cheapest for renewals, not just the first year.'
  },
  cloudflareregistrar: {
    name: 'Cloudflare Registrar',
    url: 'https://www.cloudflare.com/products/registrar/',
    ref: '', refParam: 'ref', sub: null,
    payout: 'none',
    why: 'Sells domains at wholesale cost with no markup — listed because it is genuinely the cheapest, not because it pays.'
  },

  /* ---------- site performance ---------- */
  wprocket: {
    name: 'WP Rocket',
    url: 'https://wp-rocket.me/',
    ref: '', refParam: 'ref', sub: null,
    payout: 'recurring',
    why: 'Fixes the render-blocking and caching problems behind most slow-page findings, without touching code.'
  },
  screamingfrog: {
    name: 'Screaming Frog',
    url: 'https://www.screamingfrog.co.uk/seo-spider/',
    ref: '', refParam: 'ref', sub: null,
    payout: 'none',
    why: 'The desktop crawler to graduate to when 50 pages is not enough. No affiliate programme — listed because it is the right tool.'
  },

  /* ---------- reporting ---------- */
  agencyanalytics: {
    name: 'AgencyAnalytics',
    url: 'https://agencyanalytics.com/',
    ref: '', refParam: 'ref', sub: 'subid',
    payout: 'recurring',
    why: 'Connects the same data sources live, so client reports build themselves every month instead of by CSV.'
  },
  looker: {
    name: 'Whatagraph',
    url: 'https://whatagraph.com/',
    ref: '', refParam: 'ref', sub: null,
    payout: 'recurring',
    why: 'White-label reporting with scheduled delivery straight to the client.'
  },

  /* ---------- creative ---------- */
  canva: {
    name: 'Canva Pro',
    url: 'https://www.canva.com/',
    ref: '', refParam: 'ref', sub: null,
    payout: 'one-time',
    why: 'Magic Resize does this across every format, plus brand kits to keep it consistent.'
  },
  envato: {
    name: 'Envato Elements',
    url: 'https://elements.envato.com/',
    ref: '', refParam: 'ref', sub: 'subid',
    payout: 'recurring',
    why: 'Unlimited stock photography, video and templates for the creative going into these placements.'
  },

  /* ---------- privacy / consent ---------- */
  cookieyes: {
    name: 'CookieYes',
    url: 'https://www.cookieyes.com/',
    ref: '', refParam: 'ref', sub: null,
    payout: 'recurring',
    why: 'Auto-scans your site for cookies and keeps the consent log regulators actually ask for.'
  },
  termly: {
    name: 'Termly',
    url: 'https://termly.io/',
    ref: '', refParam: 'ref', sub: null,
    payout: 'recurring',
    why: 'Generates and maintains the policy documents this banner has to link to.'
  }
};

/* Which programs each tool recommends, in priority order. */
TS.recs = {
  'negative-keywords': ['optmyzr', 'opteo', 'semrush'],
  'redirect-map':      ['rankmath', 'kinsta', 'ahrefs', 'cloudways'],
  'utm-builder':       ['dub', 'plausible', 'shortio', 'fathom'],
  'email-auth':        ['easydmarc', 'zerobounce', 'instantly', 'kit'],
  'domain-checker':    ['namecheap', 'porkbun', 'cloudflareregistrar'],
  'seo-crawler':       ['ahrefs', 'wprocket', 'semrush', 'kinsta'],
  'report-builder':    ['agencyanalytics', 'looker', 'plausible'],
  'ad-previewer':      ['canva', 'envato'],
  'consent-banner':    ['cookieyes', 'termly', 'plausible']
};
