# Chairside Cases — dental before/after case catalog

**Proposal · v1 · 21 August 2026**
Scope: benefits, design direction, feature set, build plan. Not yet costed.

---

## The reframe

A before/after gallery on a website is a brochure — the only people who scroll it already
decided to look. The same photo library becomes a sales instrument when three things change:

1. **Organised by complaint, not by procedure.** Patients don't search "porcelain laminate
   veneers"; they search *the gap between my front teeth* and *my crown looks fake*.
2. **Delivered at the two decision moments.** In the chair while the patient is undecided,
   and on the phone that evening when they show the plan to whoever is paying.
3. **Instrumented.** Every case carries a conversion record, so next month's shortlist is
   ordered by what actually closed.

## Why it pays

Each item is a mechanism plus the number that proves it is working. Record the baselines
*before* building.

| Mechanism | Measure |
|---|---|
| Case acceptance rises — "let me think about it" is usually failure to picture the outcome, not price | Acceptance rate per treatment type, monthly |
| Consults get shorter — photos replace ten minutes of explanation | Consult minutes; consults per chair-hour |
| The price defends itself — comparison shifts from your price vs. a competitor's, to your result vs. your other results | Average accepted plan value; discount given |
| Cold leads become reachable — every non-booker leaves with a private link, not a folded quote | Recovered consults from non-bookers |
| Any coordinator can close — standard assets narrow the gap between your best closer and everyone else | Spread in acceptance between staff |
| The patient becomes the distributor — people forward their own case, not your ad | Link forwards; inbound attributed to shares |
| A compounding search asset — a competitor would need your patients to copy it | Organic sessions → consult requests |
| Demand tells you where to spend | Views-to-consult by category |
| You own the asset — not one associate's phone, not a rented Instagram grid | Cases captured per month; % complete sets |

### The bar to clear

Illustrative, at 60 new consults/month and an average accepted plan of 1,500 units:

| Scenario | Acceptance | Cases/month | Revenue | Difference |
|---|---|---|---|---|
| Today (baseline) | 30% | 18 | 27,000 | — |
| Modest lift | 35% | 21 | 31,500 | +4,500 |
| Strong lift | 40% | 24 | 36,000 | +9,000 |

A five-point move in acceptance is the bar. Caveat: acceptance also moves with season,
marketing spend and shift patterns — log a baseline for at least a month, and if volume
allows, roll out to half the consults first so you get a comparison rather than a story.

## Three surfaces, one loop

```
Public catalog  →  Chairside presenter  →  Private case link  →  Booked
(searching)        (in the chair)          (deciding at home)     (deposit paid)
     |                    |                      |                   |
   views              cases shown            opens/forwards      accepted, value
     └────────────────────┴──────────────────────┴───────────────────┘
                                  ↓
                          Case ranking store
              (which cases close; which sets are missing photos)
                                  ↓
                  re-orders what patients are shown first
```

The return edge is what makes it a system. Without it you have a slideshow.

## Features

### Capture — where these projects usually die

- **Fixed shot set, every case:** face at rest, full smile, retracted frontal, upper
  occlusal, lateral left and right. Shown as a checklist with empty slots; a case cannot be
  marked complete with holes in it.
- **Ghost overlay on retake:** the "before" frame appears faint on the camera screen while
  shooting the "after", so angle, distance and head tilt match. This is the difference
  between a pair that looks like proof and a pair that looks like a trick.
- **Clinic capture profile:** same background, same lighting, locked exposure.
- **Stages, not two points:** consult / prep / temporaries / delivery / 6-month review. The
  middle photos are what make a case credible and what answer the objection nobody voices
  ("what do I look like for the fortnight in between?").
- **Editing that can be defended:** crop, rotate, white balance to profile — allowed.
  Whitening, smoothing, reshaping — blocked. Edit history stored with the case.
- **Backlog import:** group the existing phone/WhatsApp dump by date, pair in a review
  queue. Expect ~half the historic material to be unusable. Deliberately *not* included:
  automatic face matching — that is biometric processing and a much heavier legal category.
- **Review states:** draft → clinically reviewed → consent verified → publishable.

### Organise

- Two taxonomies: clinical (implant, veneer, ortho, whitening…) and the patient's own words.
- Matching attributes: age band, visible concern, visit count, duration, cost band,
  complexity, treating dentist.
- Narrative fields: what they came in with, what was done, how long, what band it cost, and
  one line in the patient's own voice, quoted exactly.

### Consent — a record the software enforces

```
Case record ─┐
             ├─→ [scope check] ─→ Chairside presenter   (any consent)
Consent  ────┘         ▲        ─→ Clinic website        (scope: website)
record                 │        ─→ Paid ads & social     (scope: ads + face)
                  Revoke/expiry closes the published lanes
```

- Consent stores: scope per surface (chairside / website / social / paid ads / listings),
  face-visible vs. cropped to the mouth, duration and expiry with a reminder, signature, the
  exact form wording and the language signed in, a stored PDF, a copy to the patient.
- **The gate is in the query, not in someone remembering.** A surface can only retrieve cases
  whose stored consent covers that surface and has not expired.
- **Revocation that works:** one action removes the case everywhere, purges cached/CDN
  copies, writes an audit entry. Being able to say "it's already gone" on the same call
  matters.
- **Handled like records, not marketing files:** signed expiring URLs (never a public bucket
  path), roles (dentist / coordinator / marketer / admin), an access log, patient identifiers
  kept out of file names and out of exported image metadata.
- **Regulation:** before/after advertising by health practitioners is restricted or banned in
  some jurisdictions and permitted with disclaimers in others. Confirm with your dental
  council before Phase 3. The design supports either answer — per-surface disclaimers, and a
  clinic-only mode where nothing is ever published. Note the two revenue-critical surfaces
  (chairside, private link) are usually unaffected, since neither advertises to the public.

### The chairside presenter

- Two to four matched cases, not forty. Pre-matched on complaint and age band; the
  coordinator picks from the shortlist.
- No navigation, no logo bar, **no prices** — price belongs in the plan, not beside the
  photograph.
- **Press and hold to see "before", release to return to the result.** Not a drag slider: a
  slider cuts the smile in half, is fiddly with gloves, and ends up operated by the
  coordinator rather than the patient. Auto-flicking pairs read as an advertisement; under
  the patient's own control the same comparison reads as evidence. The screen rests on the
  outcome.
- **Show a modest case beside the spectacular one.** A range is more believable than a
  highlight reel and is the cheapest protection against the patient who expected the best
  case in the book.
- Works offline (operatories have bad reception), glove-friendly targets, no hover states,
  high contrast for a bright room and a plastic sleeve.
- Arabic-first RTL with an English toggle — including pair order: in RTL, "before" belongs on
  the right. Getting that wrong quietly reverses the story.

### The private case link — build this first

- One patient, one page: their name, their dentist, the same 2–4 cases they saw in the chair,
  the plan in plain language (what happens each visit, how long, how many appointments),
  staged pricing and financing stated once, and three buttons — book, pay a deposit, reply on
  WhatsApp. No form.
- Private by construction: unguessable address, not indexed, expires, revocable.
- **Read receipts:** opened or not, when, how often, which cases held attention, whether it
  was forwarded. Three opens and no booking is a price conversation. Never opened after two
  days is a wrong-number conversation. Same call, different opening line.
- Automated rhythm: nudge at 48h if unopened; flag repeat-opens to the coordinator; at 30 and
  90 days, one new case in their category.

### Public catalog and sharing (Phase 3)

- A page per complaint in the patient's language, with real local cases, treatment detail,
  visit count, duration, price band, structured data.
- Share cards generated for WhatsApp status, stories and square posts, with clinic mark and
  discreet watermark — so nobody has to screenshot.
- Embeddable widget, so no website rebuild.
- Realistic about theft: watermark, no full-resolution delivery, throttling. Mitigation, not
  prevention — a watermarked, dated case page is your provenance evidence.

### Analytics — the questions it must answer

| Question | Source | Decision it drives |
|---|---|---|
| Which cases close? | Cases shown, joined to plan acceptance | Re-order the shortlist; retire cases that never work |
| Which photos are missing? | Incomplete sets by category, weighted by demand | Next month's shooting list |
| Where does interest exceed capacity? | Category views vs. chair time | Move marketing spend; hire or refer |
| Who needs coaching? | Acceptance by coordinator, same case mix | Training aimed at the real gap |
| Did it work? | Acceptance vs. pre-launch baseline | Continue, change or stop, on evidence |

## Design direction

The photographs are the design; everything else is a quiet frame — an interface that competes
with a clinical image makes it look styled, and a styled clinical image looks retouched.

- Near-monochrome, image-forward, one accent colour for actions. No gradients over photos, no
  filters, no decorative frames.
- **Pairing discipline is a visual contract:** identical crop, scale, background and labelling
  on both halves. Any inconsistency reads as a lie, whatever the caption says.
- Facts under every case: treatment date, visit count, duration, treating dentist, and the
  unretouched-photography statement. Specifics separate a case record from an ad.
- One line in the patient's voice, never polished.
- Typography for arm's length — the chairside screen is a metre away and often angled.
- **One thing moves:** the press-and-hold crossfade, ~120ms. In a clinical context, motion
  reads as sales pressure.
- RTL as the primary layout; the English version is the mirror.

## Risks and guardrails

| Risk | Why it bites | Guardrail |
|---|---|---|
| Staff stop capturing | The most common failure; a month of missed after-photos = a stale year | Capture is in the delivery-visit checklist; a case can't be closed without its after set; named owner; 90 seconds |
| Regulatory exposure | Before/after advertising restricted or banned in some jurisdictions | Confirm before Phase 3; per-surface disclaimers; clinic-only mode |
| Consent gaps | A case published beyond its scope is a complaint and a data-protection matter at once | Scope enforced in the query; verified consent required; one-tap revoke with cache purge |
| Expectation inflation | Only-exceptional results invite disappointment and bad reviews | Every shortlist includes a typical result; honest visit counts; no retouching, enforced |
| Photo theft | Competitors reuse others' results constantly | Watermark, no full-res delivery, dated pages as provenance |
| Building the wrong half first | The public gallery is the visible half and the least valuable one | Phase 1 ships no public pages at all |

## Build plan

**Phase 1 — the closing tool.** No public site. Case and consent records, shot-set checklist,
ghost-overlay retake, backlog import and pairing, the private patient link with plan, pricing,
booking and read receipts, acceptance logging starting with the pre-launch baseline.
*Proves: does a matched case set move acceptance by five points?*

**Phase 2 — the chair and the loop.** Offline chairside presenter with press-and-hold
comparison, matching on complaint and age band, the coordinator's shortlist, case ranking by
conversion, the missing-photo shooting list, share cards, automated follow-up.
*Proves: outcomes change what gets shown next.*

**Phase 3 — reach.** Only once the regulatory position is confirmed. Public catalog (a page
per complaint), embeddable widget, reactivation campaigns into the non-booker list.
*Proves: the same library acquires patients as well as converting them.*

**Later, not yet committed.** Practice-management/booking integration so acceptance data
arrives without typing; outcome simulation previews (only with an unmissable "simulation, not
a promise" label — and arguably a step too far for a catalog whose value is that it shows real
results); further languages.

**Technically** this sits on the stack already in use here: Node/Express with MongoDB serving a
static front end. Additions are object storage with signed, expiring URLs (never a public
bucket), server-side derivative generation so tablets don't download originals, and
role-based access with an audit trail. No new platform required.

## Six answers that would change the design

1. Which regulator? It decides whether Phase 3 exists at all.
2. Current numbers: new consults/month, acceptance rate, average accepted plan.
3. Who holds the camera today, and what with — phone, DSLR, intraoral scanner?
4. What booking/records software is in use, and does it have an API?
5. Single site or several; do dentists carry portfolios between them? (Affects permissions.)
6. Do you want anything public at all? A clinic-only build is a legitimate, cheaper end state.

**Recommendation:** start Phase 1 narrow, with one treatment category — the highest plan value
with the clearest visual result, usually veneers or full-arch implants. Twenty complete,
well-shot, consented cases in one category will close more treatment than four hundred
inconsistent ones spread across everything you do.

---

*Regulatory and data-protection points here are practical guidance, not legal advice —
confirm your position locally before publishing patient imagery.*
