# FX Toolkit

Free trading calculators, built so that no financial-services authorisation is
required to run the business.

## The one rule

> Never render a broker-specific paid promotion to a UK or EEA retail visitor.

A CFD/forex broker affiliate link is a **financial promotion**. Communicating one
is restricted by s21 FSMA in the UK and by MiFID II marketing rules in the EEA,
and doing it without authorisation — or without an authorised firm approving the
promotion — is an offence. Several member states go further: Belgium bans
distribution of leveraged CFDs to consumers outright, Spain prohibits CFD
advertising to retail and bans influencer-led promotion, and France restricts
electronic advertising of the most speculative contracts.

Everything else — the tools, the content, prop-firm, software, infrastructure and
payment offers — is unrestricted, because none of it is a financial promotion.

## How the rule is enforced

Three files, and nothing else needs to know about any of this:

| File | Responsibility |
|---|---|
| `src/lib/geo.ts` | Read the visitor's country from the edge header. Returns `null` when unresolvable. |
| `src/config/monetization.ts` | Map a country to the set of offer kinds that may be shown. |
| `src/components/OfferSlot.astro` | The only component that renders a paid link. |

Pages ask for an `<OfferSlot>` and never think about geography.

### Why it must be server-side

Rendering the link and then hiding it with CSS, or stripping it in client-side
JavaScript, does **not** work: the link was still in the HTML that was sent, so it
was still communicated. Pages carrying an offer slot are therefore server-rendered
(`output: 'server'`), and a restricted visitor's HTML does not contain a broker
link at all — it is absent, not hidden.

Pages with no offer slot opt into static rendering with `export const prerender = true`.

### Fail closed

`getCountry()` returns `null` for a missing header and for Cloudflare's sentinel
values (`T1` for Tor, `XX` for undeterminable). `offersFor(null)` withholds broker
offers. Losing revenue on a few unresolved IPs is cheap; an unlawful promotion is
not.

### Verifying it

```bash
npm test          # 14 tests, including every restricted country and both sentinels
npm run dev
curl -s -H 'cf-ipcountry: US' localhost:4321/tools/position-size-calculator | grep -c 'sponsored'   # 1
curl -s -H 'cf-ipcountry: GB' localhost:4321/tools/position-size-calculator | grep -c 'sponsored'   # 0
```

In `astro dev` only, `?geo=GB` overrides the lookup — there is no edge in front of
the dev server to set the header. It is ignored in production.

## Adding an affiliate partner

Add a row to `src/config/offers.ts` with the right `kind` and set `enabled: true`
once a real tracking link exists. `kind` alone decides who may see it. Never add
geo logic anywhere else.

```ts
{ id: 'acme', kind: 'software', name: 'Acme Charts',
  pitch: '...', cta: 'See plans', url: 'https://...', enabled: true }
```

All shipped entries are placeholders with dead links and `enabled: false`.

## Setup checklist before launch

- [ ] Sign partners and replace the placeholder offers
- [ ] Point a real domain at the deployment and update `SITE.url` in
      `src/config/site.ts` **and** `site` in `astro.config.mjs`
- [ ] Update the sitemap URL in `public/robots.txt`
- [ ] Have a lawyer review `/legal/*` against the final partner mix
- [ ] Segment any mailing list by country before sending broker offers — the same
      rule applies to email
- [ ] Do not run paid ads for broker offers targeting the UK or EEA

## Watch item: prop firms

Prop-firm evaluations currently sit outside the regulatory perimeter because there
is no client money and no live execution. ESMA has run preliminary reviews into
whether the model is a MiFID investment service. If it is pulled inside, prop
offers become financial promotions and must move to the restricted set — which is
a one-line change in `monetization.ts` precisely because the geo logic lives in
one place.

Prefer partners whose funded stage remains simulated. A firm that routes to live
accounts reintroduces the problem.

## Stack

Astro 5 (SSR) · Tailwind 4 · Cloudflare Pages · no client framework

```bash
npm install
npm run dev      # http://localhost:4321
npm test
npm run build
```

## Deploying to Cloudflare Pages

Connect the repo in the Cloudflare dashboard with build command `npm run build`
and output directory `dist`. `CF-IPCountry` is set automatically at the edge, so
the geo layer needs no configuration.

## Disclaimer

This repository encodes one engineering team's reading of the applicable rules.
It is not legal advice. Have the structure reviewed before launch.
