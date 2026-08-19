# Idea Lab — Verification Protocol v2

A repeatable process for finding and stress-testing tool-site / micro-SaaS business ideas
for a solo, AI-assisted developer (Lebanon/MENA base, bilingual Arabic/English, zero ad
budget, new domains, organic + community distribution only).

Run one **wave** per invocation. Each wave: generate → screen → verify → cross-check →
update ledger → update the published report. Never re-research an idea already in
`ledger.json` unless its `revisit_after` date has passed.

## Operator constraints (apply to every idea)

- Solo developer, AI-assisted coding. No sales team, no ad spend.
- New domain per project: assume 6–12 month Google sandbox, YMYL is slower.
- 2026 search reality: 58–69% zero-click; interactive tools resist AI Overviews
  (~5–15% trigger rate on transactional queries vs 35–65% informational).
- Payments from Lebanon require a merchant of record (Paddle / Lemon Squeezy).
- Existing assets that count as moats: HMS/HMS_DENT (clinic SaaS), Islamic apps
  audience (quran-khatma, zikr-tracker), native Arabic, licensing/maintenance code.
- Healthcare: B2B admin tools acceptable; patient-facing medical content is out
  (regulation + YMYL + liability).

## Wave structure

### 1. Generate (10–15 candidates)
Sources of candidates, in priority order:
1. **Regulation-created demand** — new laws forcing thousands of businesses to act,
   where no free official tool exists yet. Check enforcement is real, not announced.
2. **Paywalled-incumbent gaps** — niches where hobbyists/pros pay $50+ for desktop
   software or $20+/mo SaaS and no polished browser freemium exists.
3. **Language/geo arbitrage** — English-proven models with empty Arabic/French SERPs.
4. **Owned-asset funnels** — free tools whose visitors are prospects for something
   the operator already sells or owns.
5. **AI-era new pains** — needs created in the last 18 months that incumbents
   haven't absorbed.

Novelty rule: every candidate must be checked against `ledger.json` (including the
`killed` list). A candidate that is a near-duplicate of a killed idea needs a stated
reason the kill factor no longer applies, or it is dropped before research.

### 2. Screen (cheap, 1–2 searches per candidate)
Drop immediately on any of: SERP head terms owned by a government/official free tool;
an exact-match-domain swarm already present; the monetization audience is nonprofits
or a community that culturally expects the service free; the demand deadline was
deferred or repealed. Screening kills cost one line in the ledger, not a dossier.

### 3. Verify (one research agent per 2–3 candidates, kill-first)
Each agent gets the standard brief: "verify or kill with real web evidence, 8+
searches per idea, cheerleading is failure." Required sections per idea:

- **Demand evidence** — third-party traffic numbers (Similarweb etc.) or competitor
  density as proxy; state plainly when volumes are unverified.
- **SERP reality** — who ranks today, their strength, which sub-SERPs are open.
- **Competitor landscape** — names, prices, weaknesses. Check for the AI-builder
  swarm: recently launched template microsites mean the window is closing.
- **Monetization path** — realistic numbers with sources. Ads: use geo-honest RPMs
  (MENA utility $1–4, US finance $15–30, dev traffic ~$1). Prefer lead-gen,
  subscriptions, and owned-product funnels over ads.
- **Differentiation gap** — what is genuinely unclaimed, and for how long.
- **Kill risks** — actively attempt to kill: free official tools, platform absorption,
  regulation, AI cannibalization, affiliate-rail fragility, legality of the claim
  the product would make.
- **Scores** — Competition / Differentiation / Monetization / Time-to-revenue, each
  /10 (10 = favorable), plus verdict: GO, CONDITIONAL GO (with explicit conditions),
  or NO GO.
- **Evidence grades** — mark each load-bearing claim A/B/C:
  A = third-party measured data (traffic, published pricing, law text);
  B = direct SERP/product observation; C = inference. A verdict of GO or
  CONDITIONAL GO requires its two most load-bearing claims at grade A or B.

### 4. Cross-check (the confidence step — new in v2)
Every GO / CONDITIONAL GO from step 3 gets a **second, independent agent** whose only
job is refutation: "here is a dossier claiming this idea survives; find the fact that
kills it." If the refuter finds a material fact the first agent missed (an existing
direct competitor, a legal bar, a foreclosing free tool), the verdict drops or dies.
Only ideas surviving refutation enter the leaderboard. Record both agents' findings.

### 5. Keyword validation (before any build decision)
A leaderboard position is not a build decision. Before building, one day in Google
Keyword Planner / a paid SEO tool validating the specific keyword clusters named in
the dossier. The dossier must name which volumes need confirming.

### 6. Update
- `ledger.json`: append new entries (killed and survivors), update any displaced
  leaderboard ideas, set `revisit_after` on kills whose kill factor is dated
  (e.g. a deferred regulation).
- Rebuild the top-10 leaderboard: a new idea enters only by displacing the current
  #10 on composite score adjusted for monetization quality and owned-asset fit.
- Update the published report artifact (same URL) with the new leaderboard, new
  dossiers, and a dated revision note.
- Summarize the wave for the operator: what was killed and why, what entered,
  what moved.

## Lessons already paid for (do not relearn)

1. Interactive tools are the last defensible search format; informational content
   is losing 30–40% of clicks to AI Overviews.
2. The AI-builder swarm exists in every obvious niche since ~2024. The edge is a
   proprietary dataset, hard engineering, a language moat, or an owned funnel —
   never "a calculator plus affiliate links."
3. Attractive lead prices ($80+ solar, $60+ Airbnb) mark SERPs owned by companies
   whose entire business is that funnel. Winnable money hides in niche payouts:
   $60 pet-food sales, $10 embroidery designs, $100–500 audit leads.
4. Regulation-driven demand requires: enforcement actually happening, no free
   official tool, and honest legality of the product's compliance claim (ZATCA
   died on this).
5. Distribution you own beats SEO you rent. Ideas funneling into an owned product
   or audience skip the 9–18 month valley every pure-SEO idea carries.
6. Google policy has dismantled widget-link SEO (nofollow required, templated links
   are a named spam pattern). Embed strategies earn referral traffic only.
7. Utility ad traffic is worth $2–3 RPM everywhere and $0.30–1.50 in Arabic
   education/religion. Never build a business on it.

## Invocation

In a Claude Code session on this branch:

> Run the next Idea Lab wave per idea-lab/PROTOCOL.md. Read idea-lab/ledger.json
> first. Generate candidates per the protocol, verify with kill-first agents,
> cross-check survivors, update the ledger, republish the report artifact, and
> commit + push the ledger changes to this branch.

The published report lives at the artifact URL recorded in `ledger.json` →
`report_url`. Republishing from another session must pass that URL as the `url`
parameter of the Artifact tool, or it will create a separate page.
