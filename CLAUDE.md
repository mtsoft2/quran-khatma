# CLAUDE.md

Read this before touching anything. It records the decisions that are not
obvious from the code, and the invariants that must survive edits.

## What this repo is

Two independent apps sharing one Express server:

| App | Routes | Purpose |
|---|---|---|
| **Quran Khatma tracker** | `/`, `/admin`, `/api/*` | The original app. Arabic UI. Do not change it unless asked. |
| **Toolshed** | `/tools/*`, `/api/tools/*` | Nine free marketing tools, monetised by affiliate links. |

They share nothing but `server.js` and the static middleware. Toolshed does not
import from the khatma app and must not start.

## Running it

```bash
npm install      # express + mongodb, nothing else
npm start        # http://localhost:3000
```

No MongoDB needed — without `MONGODB_URI` the khatma app writes `data.json`.
The tools need no database at all. There is no build step, no bundler, no
framework, and no TypeScript. Edit a file, refresh the browser.

## The product premise (this is a constraint, not marketing)

Every tool must be:

1. **A paid feature somewhere else.** If it is free everywhere, it is not a
   lead magnet.
2. **Free of any AI/LLM call.** No model inference anywhere. This is the whole
   pitch — the tools are deterministic parsing and arithmetic.
3. **Free of any paid data API.** No SERP data, no keyword volume, no backlink
   data. Those bill per query and break the zero-cost model. Tools needing them
   were deliberately excluded.
4. **Honest about its limits, in the UI.** Every tool states what it cannot do.
   This is a feature, not a disclaimer.

Six of nine run entirely in the browser. Only the SEO crawler, email auth
checker and domain checker touch the server, and only because DNS, RDAP and
cross-origin fetches cannot happen client-side.

## Architecture

```
public/tools/
  index.html              hub
  assets/site.css         the entire design system (theme-aware, no framework)
  assets/site.js          shared runtime: theme, toast, copy, download,
                          file reading w/ encoding detection, affiliate rendering
  assets/config.js        affiliate registry — the monetisation config
  assets/<engine>.js      pure functions, no DOM: csv, ngram, redirects, utm,
                          chart, report, placements, consent
  <tool-slug>/index.html  markup + the SEO copy below the tool
  <tool-slug>/app.js      that tool's UI wiring only

tools-api/                Express router at /api/tools
  net.js                  SSRF guards + safe fetch   <-- security boundary
  limits.js               per-IP rate limiting, response cache
  index.js                routes
  email-auth.js, domains.js, crawler.js, html.js
```

**Engines contain the logic; `app.js` files only wire the DOM.** Keep it that
way — it is what makes the logic testable without a browser:

```js
global.window = global;
require('./public/tools/assets/csv.js');
require('./public/tools/assets/ngram.js');
TS.ngram.build(rows, { sizes: [1,2,3] });
```

## Invariants — do not break these

**Affiliate honesty.** In `assets/config.js` every program has a `ref`. While
`ref` is empty the link renders as a plain outbound link with no
`rel="sponsored"` and the FTC disclosure banner stays hidden. Setting a `ref`
flips both on automatically. The site must never claim a paid relationship it
does not have, or hide one it does. Two entries (`cloudflareregistrar`,
`screamingfrog`) have no affiliate programme and are listed anyway because they
are the right answer — leave them.

**A failed lookup is never reported as a missing record.** In `email-auth.js`
every DNS query returns `status: 'ok' | 'missing' | 'error'`. A timeout must
surface as "could not check" with grade `?`, never as "no SPF record". Telling
someone their domain is safe when the query failed is the worst bug this
codebase can ship.

**SSRF guards are not optional.** Three endpoints accept a hostname or URL from
anonymous visitors. `net.js` resolves every host and rejects private, loopback,
link-local, CGNAT, multicast and reserved ranges including IPv4-mapped IPv6
forms, re-checks at every redirect hop, allows only http/https, and caps
response size and time. Never add an endpoint that fetches a user-supplied URL
without going through `safeFetch`. `fetchImpl` injection exists for tests only;
the router never passes it.

**HTML scanning stays linear.** `html.js` uses `stripTags`/`stripComments`
hand-written scanners, not `/<[^>]*>/g` or a lazy comment regex. Both are
quadratic on pathological input and were a reachable denial of service (a page
of 500k `<` took >120s). If you add HTML parsing, do not reintroduce them.

**Rates are averaged, counts are summed.** In `report.js`, CTR, position,
bounce rate and engagement rate are averaged across rows; clicks, sessions,
cost and conversions are summed. Summing a CTR column produces nonsense.

**N-gram savings union the underlying rows.** Overlapping patterns share search
terms, so summing their costs inflates the headline number. `TS.ngram.savings`
counts each row once. Do not "simplify" it to a sum.

**Charts follow the dataviz rules.** Fixed categorical order (never cycled),
never a second y-axis — metrics differing by more than 5x become small
multiples — and every chart ships with a data table beside it. The palette in
`chart.js` is validated for colour-vision separation and contrast; if you
change it, re-validate rather than eyeballing.

**All nine pages share one header and footer.** The footer lists every tool and
must stay crawlable HTML in each page, not injected by JS. When adding a tool,
update every page's footer, the hub cards, `sitemap.xml`, and `TS.recs`.

**No new npm dependencies.** The backend uses Node built-ins only (`dns`,
`net`, global `fetch`). The frontend uses nothing. This is deliberate: it keeps
the package small, the attack surface narrow, and deployment trivial.

## Testing

There is no test runner. Tests are standalone Node scripts that stub `window`
and assert. 394 assertions existed at handover, covering the CSV parser,
n-gram engine, redirect matcher, UTM validator, SSRF guards, RDAP handling,
HTML scanner, crawler and report ingest. Browser behaviour was checked with
Playwright against a local static server.

When changing an engine, write the assertions first — several real bugs were
caught this way (candidate ranking in the redirect matcher, phantom DKIM keys,
the ReDoS, dual-axis charts).

## Before deploying

1. Replace `example.com` in `public/tools/sitemap.xml`, `public/tools/robots.txt`
   and the crawler User-Agent in `tools-api/crawler.js`.
2. Set affiliate IDs in `public/tools/assets/config.js`.
3. `render.yaml` deploys from `main`.

## What is deliberately absent

DNSSEC checking (Node's resolver exposes neither DS records nor the AD flag),
blacklist lookups (major DNSBLs block cloud IPs), RDAP for ccTLDs that do not
publish one, JavaScript rendering in the crawler, and IAB TCF in the consent
banner. Each is surfaced in the relevant tool's UI. Do not "fix" these by
guessing — an honest gap beats a confident wrong answer.
