# Toolshed

Nine free marketing tools, each a paid feature somewhere else, built as a lead
magnet monetised through contextual affiliate links.

The static site is served at `/tools/` by the existing Express static middleware.
Three tools also need a small API, mounted at `/api/tools` from `tools-api/`.
No new npm dependencies — everything uses Node built-ins.

## Start here

- `CLAUDE.md` (repo root) — architecture and the invariants that must not break
- `docs/NEXT-STAGES.md` — how to brief a new session, and the staged prompts
  for finishing the project
- `LOCAL-DEV.md` — running and editing it locally

## The tools

| Tool | Runs | Paywalled by |
|---|---|---|
| Negative Keyword & Wasted Spend Finder | browser | Optmyzr, Adalysis |
| Technical SEO Crawler | server | Screaming Frog (500-URL cap), Ahrefs |
| Email Domain Auth Checker | server | EasyDMARC, dmarcian |
| Redirect Map Generator | browser | agency billable hours |
| Bulk Domain Availability Checker | server | bulk search is gated everywhere |
| White-Label Report Builder | browser | AgencyAnalytics, DashThis |
| Ad Creative Previewer & Resizer | browser | Canva Pro, Creatopy |
| UTM Builder & Tag Validator | browser | bulk mode in campaign platforms |
| Cookie Consent Banner Generator | browser | CookieYes, Termly |

Six of nine never touch the server: one static page is served and every
subsequent computation happens in the visitor's browser, so ten thousand users
cost the same as one. Those six can be lifted onto Cloudflare Pages unchanged.

## Layout

```
public/tools/
├── index.html            hub
├── sitemap.xml           update the domain before submitting
├── robots.txt            same
├── assets/
│   ├── site.css          design system (theme-aware, no framework)
│   ├── config.js         affiliate registry        <-- edit this to earn
│   ├── site.js           shared runtime
│   ├── csv.js            delimited parsing for messy ad-platform exports
│   ├── ngram.js          wasted-spend engine
│   ├── redirects.js      URL matching engine
│   ├── utm.js            UTM building + validation
│   ├── chart.js          dependency-free SVG charts
│   ├── report.js         report data ingest
│   ├── placements.js     ad placement specs + safe zones
│   └── consent.js        consent banner code generation
└── <one directory per tool>

tools-api/                Express router, mounted at /api/tools
├── index.js              routes, rate limits, caching
├── net.js                SSRF guards + safe fetch
├── limits.js             per-IP rate limiting, response cache
├── email-auth.js         SPF / DKIM / DMARC / MX
├── domains.js            RDAP availability
├── crawler.js            crawl + issue analysis
└── html.js               HTML scanning, robots.txt
```

Engines are pure functions with no DOM access, so they unit test under Node by
stubbing `global.window`.

## Turning on the money

Open `assets/config.js`. Every program ships with an empty `ref`:

```js
optmyzr: {
  name: 'Optmyzr',
  url: 'https://optmyzr.com/',
  ref: '',              // <-- paste your affiliate ID here
  refParam: 'ref',      // the program's affiliate query parameter
  sub: 'subid',         // sub-ID parameter, or null if unsupported
}
```

While `ref` is empty the link renders as a plain outbound link, with no
`rel="sponsored"` and no FTC disclosure banner — because nothing is monetised
yet. Setting a `ref` flips that link to `rel="sponsored nofollow"`, attaches a
`<tool>__<placement>` sub-ID, and reveals the disclosure on every page showing
it. The site cannot claim a paid relationship it does not have, or hide one it
does.

Two entries (`cloudflareregistrar`, `screamingfrog`) have no affiliate programme
and are listed anyway, because they are the right answer for their finding.
Leave them.

## Before deploying

1. Replace `example.com` in `sitemap.xml`, `robots.txt`, and the crawler's
   User-Agent string in `tools-api/crawler.js`.
2. Set your affiliate IDs in `assets/config.js`.
3. The crawler is the only tool with meaningful server cost. Render's free tier
   (512 MB, spins down when idle) will handle light traffic; budget for a paid
   instance if it gets popular.

## Security notes for the API

The three server-backed tools take a hostname or URL from anonymous visitors,
so `tools-api/net.js` is the important file:

- Every host is resolved and checked against private, loopback, link-local,
  CGNAT, multicast and reserved ranges — including IPv4-mapped IPv6 forms.
  Cloud metadata at `169.254.169.254` is blocked by range, and by name.
- Redirects are followed manually with the same check at every hop, because a
  public URL is free to redirect somewhere private.
- Only `http:` and `https:` are accepted; credentials in URLs are refused.
- Responses are size-capped and time-limited; bodies stream and stop at the cap.
- Per-IP rate limits, with the crawler costing more of the budget than a DNS
  lookup.
- HTML scanning uses linear scanners rather than `/<[^>]*>/g`, which is
  quadratic on pathological input and was a reachable denial of service.

## Known limits, stated deliberately

These are surfaced in the UI rather than hidden:

- **DNSSEC is not checked.** Node's resolver exposes neither DS records nor the
  AD flag, so any answer would be a guess.
- **Blacklist checks are absent.** The major DNSBLs block cloud IPs, so results
  would be unreliable.
- **RDAP does not cover every ccTLD.** `.de` and `.co.uk` return "can't check"
  rather than a guess.
- **DKIM has no discovery mechanism.** 45 common selectors are probed; a
  wildcard `*._domainkey` record is detected with a control probe so it does not
  report 45 phantom keys.
- **A failed DNS lookup is never reported as a missing record.** The grade shows
  `?` and says which lookup failed.
- **The crawler caps at 50 pages and 25 seconds**, does not execute JavaScript,
  and scopes orphan detection to what it crawled.
