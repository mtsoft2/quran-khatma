# Chairside Cases — in-app dental case catalog

**Module spec · v2 · 21 August 2026**
Scope: a catalog that lives *inside* the dental application. Before/after pairs attached to
procedures, so that designing a treatment plan generates the page that sells it.
**Nothing is published. There is no public catalog and no website.**

---

## The shape of it

The catalog is not a place the dentist visits. It is a layer under the procedure list, seen
as a catalog only while it is being curated. In daily use:

1. Photo pairs are filed against a case, and the case is **tagged to the procedures it
   demonstrates** — the same procedure records already in the price list.
2. The dentist builds a treatment plan as they do today.
3. The plan offers a **Present** action: gather cases matching the plan's line items, propose
   3–5, dentist confirms or swaps, page is generated.
4. The page is shown across the desk, printed/exported, and on acceptance frozen as a record
   of exactly what the patient was shown.

Everything follows from one decision: **the case-to-procedure link is what turns a photo
library into automation.** Without it, someone has to remember which folder the good veneer
case is in, and after three weeks nobody does.

## Data model

```
Photo pairs ──many──► Case ──tagged──► Case ⇄ procedure ◄── Procedure list (existing
   (before+after,       ▲              (many-to-many,          + showcaseable flag)
    per view)           │               tooth/region)
                    Consent                   │
              (shown to other patients)   candidates
                                              ▼
              Treatment plan ──line items──► Match & rank ──top 3–5──► Plan presentation
                (versioned)                                            (dentist confirms)
                                                                              │
                                                                       on acceptance
                                                                              ▼
                                                                      Accepted snapshot
                                                                  (frozen images + prices)
```

| Record | Holds | Notes |
|---|---|---|
| **Case** | Presenting condition, patient's words, treating dentist, start/finish dates, visit count, complexity, status, source type | One treatment episode for one patient. draft → approved → retired |
| **Photo pair** | Before image, after image, view type, capture dates, edit log | Several per case, one per view. A pair is the atom; a lone photo is never displayed |
| **Case ⇄ procedure** | Case id, procedure id, primary flag, tooth/region | Many-to-many — a full-arch case legitimately demonstrates six procedures |
| **Procedure** *(existing)* | + `showcaseable`, + `defaultViews` | Two new fields. Root canals and scaling are not showcaseable; anterior crowns are |
| **Plan presentation** | Plan version, ordered pair selection, patient's own photos, simulation if any, frozen plan text and prices | Belongs to a plan **version**, never to the plan |
| **Presentation event** | Generated, shown, exported, accepted, declined, by whom, when | This is what later tells you which cases actually close |

The field doing the most work is `showcaseable` on the procedure. A plan with fourteen line
items must not produce fourteen photo pairs, and "worth showing" is a property of the
procedure, not a judgement someone makes each time.

## Image sources — and the line between them

Own photographs and AI generation are not two flavours of the same thing. They are evidence
and illustration, and the patient must always be able to tell which they are looking at — not
chiefly for regulatory reasons, but because a patient who later feels they were shown a
fabricated result is a refund, a review, and possibly a complaint.

| Source | What it is | How it appears to the patient |
|---|---|---|
| **Real case** | An actual patient, photographed before and after | Presented as a case with treatment date, visit count, treating dentist. The only category that is evidence |
| **Patient preview** | AI-generated *after*, from this patient's own real before photo | Permanently marked `Simulated preview — not a guarantee of outcome`, burned into the image |
| **Generic illustration** | Synthetic pair, no real patient behind it | Marked `Illustration — not a patient of this clinic`. Only where no case exists yet |

### Four rules that keep the categories from collapsing

1. **Never generate a "before."** Only ever generate the after, from a real before. A
   synthesised before is a fabricated record of disease — the one version of this feature
   with no honest use.
2. **Simulations never enter the shared library.** A patient preview belongs to that
   patient's plan and nowhere else: not a case, not taggable to a procedure, can never
   surface in someone else's presentation. The library stays clean by construction rather
   than by discipline.
3. **The label is burned into the pixels,** not drawn by the UI around them — patients
   photograph the screen and forward it. Give simulated images a different frame colour in
   the UI too, so the distinction reads from across the desk.
4. **Acknowledged once, in writing.** If a plan includes a simulation, the acceptance record
   carries a line the patient signs: images marked as simulations illustrate an intended
   result, they do not promise one.

### Where the simulation is genuinely strong

Used properly the patient preview is the most persuasive object in the system — more so than
any stranger's case, because the face is theirs. The power and the risk come from the same
place, which is why the guardrails matter.

It also creates something no photo library can: **a calibration record.** When a previewed
case finishes, store the real after beside the simulation produced months earlier. After forty
cases you can tell a hesitant patient, "this is our preview, and this is how close the result
came, across our last forty patients." A simulation you can vouch for becomes evidence.

**Caution on generation:** sending a patient's facial photograph to a third-party image
service means health data leaves the clinic. Check retention, training use, and whether a data
processing agreement is available. If that can't be settled, generating from cropped intraoral
photographs — teeth only, no identifying features — removes most of the exposure and covers
the great majority of cases.

## Selection: fourteen line items, four photographs

Three steps, with the dentist confirming before anything is shown. Never generate a
presentation silently — the judgement about what *this* patient should see is the last thing
to automate away.

1. **Filter** to showcaseable line items.
2. **Consolidate.** One case demonstrating several line items beats several single-item cases.
   A full upper-arch case tells the story of eight veneers better than eight single teeth.
3. **Rank** by closeness of match (same presenting condition, similar age band, similar
   starting shade or crowding), then by which cases have historically been in front of
   patients who accepted.

| Plan line items (14) | Result |
|---|---|
| Composite filling ×3 · root canal 26 · scale and polish ×2 · extraction 38 | Not showcaseable — no images |
| Crown 26 | One posterior crown case |
| Veneers, 8 upper anterior *(6 line items)* | One 8-unit case with similar starting shade + one **modest** result from the same category |
| Implant 36 + crown | One single-implant case, healed |
| → shown | **4 pairs, each beside the phase of the plan it belongs to** |

Including one ordinary result alongside the best one is deliberate. A page of only exceptional
outcomes sets an expectation you then have to meet, and a patient who feels oversold at
handover costs more than one who was never sold at all.

**The gap list.** Because cases are tagged to procedures, the system knows for free which
showcaseable procedures have *no* approved case behind them — ordered by how often each
appears in plans. That is the month's photography list, and the difference between a catalog
that fills in and one that stalls at forty cases.

## Anatomy of the generated page

Cases sit **beside the phase of treatment they illustrate**, not in a gallery at the bottom.
That placement is the whole payoff of attaching cases to procedures: the evidence arrives at
the moment the patient is reading the thing it proves.

1. **Their own photograph, large.** The strongest image in the room is the patient's own face.
   If a preview was generated, it sits here as the pair, labelled.
2. **What we found** — three or four lines of plain language, quoting the patient's own
   complaint where they gave one.
3. **The plan, staged by visit** — what happens, how long, how many visits, and what the gaps
   between them look like. The awkward fortnight in temporaries is the objection nobody voices;
   answer it before it is asked.
4. **The matched cases, inline** — one per phase, with treatment date and visit count under.
5. **Cost, stated once,** staged as the visits are staged, with financing if offered.
6. **Two outcomes, both recorded:** accept, or take it away. "Take it away" produces the export
   and the follow-up date rather than a dead end.

### The comparison control

**Press and hold to see the before; release to return to the result.** Not a drag slider: a
slider cuts the smile in half so the patient never sees either state whole, and it is fiddly
enough with gloves that staff end up operating it instead of the patient. Auto-flicking pairs
read as an advertisement; the same comparison under the patient's own thumb reads as evidence.
On release the screen settles on the result — the image you want in front of them while you
talk.

### Details that matter in the operatory

- **Right-to-left first,** including pair order: in RTL the before belongs on the right.
  Reversed, the page quietly tells the opposite story.
- **Works with no signal** — cache the generated presentation on the device.
- **Gloves and a bright room:** large targets, no hover states, high contrast.
- **No interface over the photographs** — no gradients, filters or decorative frames. An image
  that looks styled looks retouched.
- **Identical crop, scale and background on both halves of every pair.** Any mismatch reads as
  a trick, whatever the caption says.

## Capture — keeping the library from going stale

- **Ghost overlay on retake.** Show the matching before as a faint overlay on the camera screen
  while shooting the after, so tilt, angle and distance line up. This single feature is the
  difference between a pair that looks like proof and one that looks manipulated.
- **A fixed shot set, enforced.** Face at rest, full smile, retracted frontal, upper occlusal,
  lateral left and right — as slots on the case; a case cannot be approved with holes. Pair the
  requirement with the procedure's `defaultViews` so only the relevant views are mandatory.
- **Attach it to the visit, not to goodwill.** The commonest failure is nobody taking the after
  photograph. Prompt on the delivery-visit record: the case is open, the procedures are known,
  the tagging is prefilled. Ninety seconds, at the moment the patient is happiest.
- **Edits that can be defended.** Crop, rotate, white balance to a clinic profile: allowed.
  Whitening, smoothing, reshaping: blocked. Keep the edit history on the pair — which matters
  more now that some images in the system are generated.

## Consent and the accepted snapshot

**Consent still applies, in a smaller form.** Showing patient A's clinical photographs to
patient B is a disclosure of A's health information to a stranger, even with nothing published.
It needs its own scope — "may be shown to other patients of this clinic" — an easier
conversation than publishing, and most patients agree at the delivery visit while looking at
their own result. Store it as a record (scope, face or mouth only, expiry, signature, the
wording signed), not a checkbox. A case without verified consent is simply not a match
candidate. Add one-tap withdrawal that pulls the case immediately.

**Freeze what the patient was shown.** Plans change, prices change, cases get retired. If the
presentation points at live records, a patient who accepted in March cannot be shown what they
agreed to in July. On acceptance, snapshot the exact images displayed, their labels, the plan
wording, the staged prices, the date and the presenter — immutable, attached to the plan
version. It is a few extra rows, and it is the record that settles "but you showed me a result
like this" — precisely the conversation AI previews make more likely, and precisely why the
label must be part of the stored image.

## Build order

| Step | Ships | Ends with |
|---|---|---|
| **1 · Catalog foundations** | Case, photo pair, procedure join, two new procedure fields, consent, upload + manual tagging | A searchable internal library. No patient-facing output yet |
| **2 · Present from a plan** | The Present action, generated page, comparison control, print/export, accepted snapshot. Cases picked by hand | **The sales tool, working.** Everything after is leverage |
| **3 · Matching + gap list** | Automatic candidates from line items, consolidation, ranking, the no-case-yet list | Presentations in fifteen seconds instead of five minutes |
| **4 · Patient preview generation** | Generation from the real before, burned-in labelling, distinct frame, acknowledgment line, provider data question settled first | The strongest image on the page — on top of a library that already works without it |
| **5 · Calibration + performance** | Preview vs. real outcome; which cases were shown to patients who accepted; acceptance by category and presenter | A catalog that improves itself, and an answer to "how close will mine be?" |

**Why generation comes fourth.** It is the most attractive feature and the one most likely to
be built first, but a simulation is only persuasive next to real results — on its own it is a
rendering, and patients know what a rendering is. Build the evidence first and the simulation
inherits its credibility.

## Five things to settle

1. **The application's stack and where images live today** — is there already object storage
   and a photo module, or does this bring the first one?
2. **Do procedures have stable codes,** and is the price list shared or per-clinic? The join
   hangs off this.
3. **Does the presentation ever leave the room?** Internal-only, printable, and a link the
   patient can reopen at home are three quite different amounts of work — and the third is
   where most of the persuasion happens after they leave.
4. **Which generation provider,** and can you get a written answer on retention and training?
   If not, plan for intraoral-only generation.
5. **Do you photograph systematically today, and with what?** Decides how much of the capture
   flow is built versus configured.

**Recommendation for the first pass:** steps 1 and 2 only, scoped to the three
highest-value showcaseable procedures. Twenty complete, consented, well-shot cases across three
categories will close more treatment than four hundred scattered ones — and it puts the tool in
front of real patients in weeks rather than months.

---

*Consent and data-handling points are practical guidance, not legal advice — confirm your
position locally before showing one patient's clinical images to another.*
