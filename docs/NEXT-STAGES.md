# Handover and next stages

Two things live here: a briefing you can paste into a fresh session, and the
staged prompts to take this from "nine tools built" to "a site that earns".

---

## Part 1 — Briefing a new session

If you are using Claude Code in this folder, `CLAUDE.md` is picked up
automatically and you can skip this. Paste the block below only when the tool
does not read `CLAUDE.md` (a web session, a different assistant, a colleague).

> I'm working on **Toolshed**, a set of nine free marketing tools that are paid
> features elsewhere, built as a lead magnet monetised by contextual affiliate
> links. It lives at `public/tools/` in a Node/Express repo that also hosts an
> unrelated Quran Khatma tracker; the two share only `server.js`.
>
> Read `CLAUDE.md` first — it has the architecture and the invariants. The ones
> that matter most: no AI/LLM calls anywhere (that is the product premise), no
> paid data APIs, no new npm dependencies, engines are pure functions with no
> DOM so they test under Node, and affiliate links stay plain with no
> `rel="sponsored"` and no disclosure banner until a real affiliate ID is set in
> `assets/config.js`.
>
> There is no build step. `npm start`, then `http://localhost:3000/tools/`.
>
> Then read `docs/NEXT-STAGES.md` and tell me which stage you think we should do
> next and why, before writing any code.

---

## Part 2 — The stages

Do them in order. Each unblocks the next, and stages 1–3 are the difference
between a portfolio piece and a business.

### Stage 1 — Go live

**Goal:** the site is publicly reachable, on a real domain, with working
affiliate links.

Nothing else matters until this is done. Nine tools on localhost earn nothing.

**Prompt:**

> Get Toolshed deployed and monetised.
>
> 1. Ask me for the domain and my affiliate IDs, then replace every
>    `example.com` placeholder — `public/tools/sitemap.xml`,
>    `public/tools/robots.txt`, and the crawler User-Agent in
>    `tools-api/crawler.js` — and fill the `ref` fields in
>    `public/tools/assets/config.js`.
> 2. Verify the honesty mechanism flips correctly: with a ref set, links must
>    gain `rel="sponsored nofollow"`, carry a `<tool>__<placement>` sub-ID, and
>    the FTC disclosure must appear. Test this in a browser, do not assume.
> 3. Review `render.yaml`. It deploys from `main`, so tell me whether to merge
>    the feature branch or point it at the branch, and why.
> 4. Add a `/tools/privacy` and `/tools/terms` page. The consent banner tool
>    generates links to a privacy policy, so the site needs its own.
> 5. Deploy, then check every one of the nine tools on the live domain,
>    including the three server-backed ones. The crawler and RDAP checks were
>    never verified against a live network — RDAP in particular was only tested
>    against injected responses because the build sandbox blocked those hosts.
>
> Report anything that behaves differently live than it did locally.

**Done when:** all nine tools work on the real domain, affiliate links carry
your IDs, and the disclosure appears.

---

### Stage 2 — Shareable result pages

**Goal:** every result gets a URL that can be shared and indexed.

This is the growth engine, and it is the single highest-leverage thing left.
Right now a result vanishes on refresh. Tools that win in this category win
because users share their own results and the site accumulates indexed pages
nobody wrote.

**Prompt:**

> Add shareable result URLs to Toolshed.
>
> For the six browser-only tools, serialise the input state into the URL hash so
> a result can be restored by opening the link — no server involved. Keep the
> hash compact; it must survive being pasted into Slack. Do not put uploaded
> file contents in the URL, only the settings needed to reproduce a view.
>
> For the three server-backed tools (SEO crawler, email auth, domain checker),
> store the result server-side under a short opaque ID and serve it at
> `/tools/<tool>/r/<id>`. These results contain third-party data, so:
> - the ID must be unguessable
> - results expire (pick a TTL and tell me why)
> - add a visible "this result is public at this URL" notice before anyone can
>   share it, and a way to not create one
>
> Every result page needs its own `<title>` and meta description built from the
> result — "Email auth report for example.com" beats a generic title — plus
> Open Graph tags so the link previews well.
>
> Add a "Copy shareable link" button next to the existing export buttons on
> every tool.
>
> Constraints from CLAUDE.md still apply: no new npm dependencies, and the
> server-side store must not be a database — use the existing file-based
> approach or an in-memory cache with disk backup, and say which you chose.

**Done when:** every tool has a share button, links restore the result, and the
server-backed ones warn before publishing.

---

### Stage 3 — Measurement

**Goal:** you can see which tool, and which specific finding, earns clicks.

The affiliate sub-IDs are already emitted (`<tool>__<placement>`) but nothing
reads them back. Without this you are guessing about what to build next.

**Prompt:**

> Wire up measurement for Toolshed, privacy-first.
>
> 1. Add cookieless analytics. Prefer Plausible or Fathom — both are already in
>    the affiliate registry, so we should use what we recommend. If self-hosting
>    is cheaper, say so.
> 2. Track these events, and nothing else: tool run, export/download, share link
>    created, affiliate click (with which tool and which placement).
> 3. Build a small internal page at `/tools/_stats` (not linked, not indexed)
>    that shows runs per tool, exports per tool, and affiliate clicks broken
>    down by placement, so I can see whether the "wasted spend headline"
>    placement out-earns the "list built" one.
> 4. Do not add any tracking that would require the consent banner we ship. If
>    the analytics choice needs consent, we have to use our own banner on our
>    own site — which is a good dogfooding test, so tell me which way you went
>    and why.
>
> Keep the "nothing you type is stored" promise true: track that a tool was
> run, never what was put into it.

**Done when:** you can answer "which finding earns the most clicks" with data.

---

### Stage 4 — Email capture

**Goal:** the lead magnet half actually captures leads.

The split was designed in from the start but never built: the result is free
and ungated (that is what gets shared and linked), and the *export* is where
you ask for an email.

**Prompt:**

> Add email capture to Toolshed, on the export step only.
>
> The rule: results stay free and completely ungated. The gate goes on the
> PDF/CSV export, and on any "re-run this weekly" feature.
>
> 1. Ask me which email service I use, then integrate it. If I do not have one,
>    recommend one from the affiliate registry and explain the trade-off.
> 2. Add the capture to the highest-intent exports first: the white-label PDF in
>    the report builder, the Google Ads Editor CSV in the negative keyword tool,
>    and the redirect file in the migration tool. Those three have the most
>    valuable audiences.
> 3. Make it skippable. A hard wall on a free tool destroys the sharing that
>    makes the tool work in the first place. Offer the email in exchange for
>    something extra, not for the thing they came for.
> 4. Tag subscribers by which tool they came from — an agency downloading a
>    white-label report is a different lead from someone checking one domain.
>
> Do not add a dependency for this if an HTTPS POST to the provider's API will
> do.

**Done when:** exports optionally capture an email, tagged by source tool, and
skipping still gives the user their file.

---

### Stage 5 — More tools

**Goal:** widen the top of the funnel.

The hub already advertises a roadmap. These were shortlisted against the same
filter (paywalled elsewhere, no paid data API, obvious affiliate fit) and are
ordered by effort-to-reward:

| Tool | Runs | Paywalled by | Affiliate fit |
|---|---|---|---|
| Schema / JSON-LD generator | browser | Rank Math Pro | SEO plugins, hosting |
| GTM container generator | browser | consultants bill $2k+ | Stape, Plausible |
| Internal link opportunity finder | server | Link Whisper | Link Whisper, SEO suites |
| Server log file analyzer | browser | Screaming Frog Log Analyser | hosting, CDN |
| Merchant Center feed validator | browser | every Shopify feed app | Shopify, DataFeedWatch |
| Brand kit / WCAG contrast generator | browser | Coolors Pro, Figma | Canva, Envato |
| YouTube metadata + thumbnail previewer | browser | TubeBuddy, VidIQ | TubeBuddy, VidIQ |
| Landing page friction scorecard | server | CRO consultants | Unbounce, Instapage |
| Email signature generator (bulk) | browser | WiseStamp team plans | Google Workspace |

**Prompt:**

> Add the [TOOL NAME] to Toolshed.
>
> Follow the existing pattern exactly:
> - analysis logic as pure functions in `public/tools/assets/<slug>.js`, no DOM
>   access, so it can be tested under Node by stubbing `global.window`
> - UI wiring only in `public/tools/<slug>/app.js`
> - the page carries real explanatory copy below the tool: what it does, why it
>   is paywalled elsewhere, and an honest section on what it cannot do
> - register the slug in all four places: the hub cards, every page's footer,
>   `sitemap.xml`, and `TS.recs` in `assets/config.js`
> - write the unit assertions first, and run them
> - check the page in a browser at 390px and 1280px, light and dark
>
> Before writing code, tell me what the tool cannot do, so we can put that in
> the UI honestly rather than discovering it later.

**Done when:** the tool ships with tests, honest limits stated, and all four
registration points updated.

---

### Stage 6 — Programmatic SEO

**Goal:** capture the long tail the hub pages cannot.

Each tool answers a general question. The searches are specific: "is .io
available", "instagram story safe zone size", "how to fix SPF too many
lookups", "nginx 301 redirect syntax".

**Prompt:**

> Build programmatic SEO pages for Toolshed.
>
> Generate a page per specific query from data we already have:
> - one per TLD from the domain checker (`/tools/domain-checker/io/`)
> - one per placement from the ad previewer (`/tools/ad-previewer/instagram-story/`),
>   including the exact dimensions and safe zones
> - one per export format from the redirect mapper (`/tools/redirect-map/nginx/`)
> - one per DNS record problem from the email auth checker (SPF ten-lookup
>   limit, DMARC p=none, missing DKIM)
>
> Each page must answer the specific question in real prose before linking to
> the tool. A thin page that just says "use our tool" earns nothing and risks
> the whole site being treated as doorway pages — if a page has nothing useful
> to say, do not generate it.
>
> Generate them as static files committed to the repo, not at request time.
> Update `sitemap.xml`. Tell me the total page count before you generate, and
> stop if it exceeds a few hundred.

**Done when:** each generated page stands on its own as a useful answer.

---

### Stage 7 — Hardening for traffic

**Goal:** survive success.

Only worth doing once Stage 3 shows real traffic.

**Prompt:**

> Toolshed is getting real traffic. Harden it.
>
> 1. The SEO crawler is the only meaningful cost centre — it burns RAM,
>    bandwidth and time per request. Measure what it actually costs per crawl,
>    then decide between a job queue with polling, a stricter per-IP budget, or
>    both. Current limits: 50 pages, 25s, 6 requests/min/IP.
> 2. The six browser-only tools serve one static file and then cost nothing.
>    Evaluate moving them to Cloudflare Pages, leaving only `tools-api/` on the
>    paid instance. Give me the trade-off, including what breaks.
> 3. Rate limiting and caching are in-memory and reset on redeploy. Say whether
>    that is still acceptable at current traffic, and what the failure mode is
>    if it is not.
> 4. Re-run the abuse cases: pathological HTML through the crawler, oversized
>    uploads, and the SSRF suite in the test scripts. Confirm the guards still
>    hold.
>
> Do not add infrastructure we do not need yet. Tell me what the actual
> bottleneck is before proposing a fix for it.

**Done when:** you know the real cost per crawl and the limits match it.

---

## Quick reference for any session

**Run:** `npm start` → `http://localhost:3000/tools/`

**Test an engine without a browser:**
```js
global.window = global;
require('./public/tools/assets/csv.js');
require('./public/tools/assets/ngram.js');
console.log(TS.ngram.build(rows, { sizes: [1,2,3] }));
```

**Adding a tool touches four registration points:** hub cards in
`public/tools/index.html`, the footer in all nine pages, `sitemap.xml`, and
`TS.recs` in `assets/config.js`.

**The invariants that have already caused real bugs** are listed in
`CLAUDE.md`. Read them before editing an engine — most were found by tests,
not by review.
