# Toolshed

Free marketing tools that are normally paywalled, built as a lead magnet monetised
through contextual affiliate links.

Served at `/tools/` by the existing Express static middleware — no server changes,
no new dependencies. Every tool runs entirely in the visitor's browser: no uploads,
no API keys, no per-request cost, so traffic is free regardless of volume.

## Layout

```
tools/
├── index.html              hub / landing page
├── assets/
│   ├── site.css            design system (theme-aware, no framework)
│   ├── config.js           brand + affiliate registry   <-- edit this to earn
│   ├── site.js             shared runtime (theme, toast, copy, downloads,
│   │                       file reading w/ encoding detection, affiliate render)
│   ├── csv.js              delimited parsing for messy ad-platform exports
│   ├── ngram.js            wasted-spend engine
│   ├── redirects.js        URL matching engine
│   └── utm.js              UTM building + validation
├── negative-keywords/      Negative Keyword & Wasted Spend Finder
├── redirect-map/           Redirect Map Generator
└── utm-builder/            UTM Builder & Campaign Tag Validator
```

Engines are pure functions with no DOM access, so they can be unit tested under
Node by stubbing `global.window`.

## Turning on the money

Open `assets/config.js`. Every program ships with an empty `ref`:

```js
optmyzr: {
  name: 'Optmyzr',
  url: 'https://optmyzr.com/',
  ref: '',              // <-- paste your affiliate ID here
  refParam: 'ref',      // the program's affiliate query parameter
  sub: 'subid',         // sub-ID parameter, or null if unsupported
  ...
}
```

While `ref` is empty the link renders as a plain outbound link, with no
`rel="sponsored"` and no FTC disclosure banner — because nothing is monetised yet.
The moment you paste an ID in, that link becomes `rel="sponsored nofollow"`, starts
carrying a `<tool>__<placement>` sub-ID, and the disclosure appears on every page
showing it. The site can't claim a paid relationship it doesn't have, or hide one
it does.

Placements currently firing:

| Tool | Placement | Fires when |
|---|---|---|
| negative-keywords | `wasted-spend-headline` | analysis finds wasted spend |
| negative-keywords | `negative-list-built` | user has selected patterns |
| redirect-map | `unmatched-urls` | some URLs have no confident match |
| utm-builder | `single-link-built` | a valid link is generated |
| utm-builder | `bulk-links-built` | a bulk run completes |

Sub-IDs mean you can see which specific *finding* earns clicks, then build more
tools around that finding.

## Which tools to add next

Ranked by (paywalled elsewhere) × (no paid data API) × (affiliate fit). The roadmap
cards on the hub page list the shortlist. Note that anything needing SERP position,
keyword volume, or backlink data requires a paid data API and breaks the zero-cost
model — those were deliberately excluded.

## Portability

Nothing here touches `server.js`, MongoDB, or any Express route. The whole
directory is static and can be lifted onto Cloudflare Pages or Netlify unchanged
if the tools outgrow sharing a host with the main app.
