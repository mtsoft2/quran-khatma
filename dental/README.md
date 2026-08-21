# 3D Dental Chart

An interactive 3D dentition for chairside patient communication. Rotate the
arches, click a tooth to see what it is and what is planned for it, and switch
between a realistic **patient view** and a flat-coded **clinical view**.

Everything here is a static site — HTML, JavaScript and one `.glb` model. There
is no server, no database and no patient data, so it can be hosted free on
Cloudflare Pages, Netlify or GitHub Pages and loads instantly.

## Run it

```bash
cd dental/public
python3 -m http.server 8000
# open http://localhost:8000
```

Opening `index.html` straight off the disk will not work — browsers block the
model load from `file://`. Any static server is fine.

## What is in the box

```
dental/
  public/            the site — deploy this folder, nothing else
    index.html
    app.js           three.js viewer, picking, camera presets
    cases.js         treatment vocabulary and the sample cases
    models/
      teeth.glb      32 teeth + both gingivae, one named node per tooth
      teeth.json     per-tooth metadata (FDI, Universal, name, root count)
    vendor/three/    three.js r169 (MIT), vendored so the site works offline
  tools/
    tooth_geometry.py  procedural crown, cusp and root generation
    arch.py            arch curve, tooth seating, gingiva
    glb.py             minimal glTF 2.0 writer
    export_glb.py      builds public/models/teeth.glb
    blender_build.py   builds the same dentition as editable Blender objects
    build_single_file.py  bundles the whole viewer into one .html file
```

## Where the geometry comes from

Nothing was downloaded from a model library. Every vertex is generated from
published average tooth dimensions — mesiodistal width, buccolingual width,
crown height and root length, per tooth, from Wheeler's *Dental Anatomy,
Physiology and Occlusion*.

That matters for licensing: because no third-party mesh was imported, the
output carries **no upstream licence**. It is an original work, free to use
commercially and to keep closed. Nothing here obliges you to share anything.

The arch is not an ellipse. The curve is built by integrating a heading angle
that eases towards a posterior asymptote, which is why it turns sharply through
the anterior segment and runs almost straight back through the molars, like a
real arch. Teeth are then seated by arc length using their own widths. The
resulting measurements land on clinical norms:

| | intercanine | intermolar (6s) |
|---|---|---|
| Maxilla | 35.4 mm | 49.7 mm |
| Mandible | 25.9 mm | 44.2 mm |

Occlusion has 1.3 mm of overjet, 1.4 mm of anterior overbite fading to nothing
by the molars, a shared curve of Spee and 0.5 mm of posterior clearance.

## Regenerate the model

```bash
python3 dental/tools/export_glb.py
```

Pure standard library — no numpy, no Blender, no install step.

## Sculpt it in Blender

```bash
blender --background --python dental/tools/blender_build.py
```

or open Blender and run that file from the Text Editor. You get one editable
mesh object per tooth, named by FDI number, in `Maxilla` and `Mandible`
collections. Sculpt whatever you like, then export with
**File > Export > glTF 2.0 (.glb)** over `public/models/teeth.glb` and the
viewer picks up the new shapes with no code changes.

**Keep the object names.** The viewer addresses teeth by node name, so renaming
`T16` disconnects that tooth from its chart entry.

## One-file build

To get the whole thing as a single `.html` you can email, drop on a tablet or
host anywhere:

```bash
npx esbuild dental/public/app.js --bundle --format=esm --minify \
  --alias:three=dental/public/vendor/three/three.module.js \
  --alias:three/addons/controls/OrbitControls.js=dental/public/vendor/three/examples/jsm/controls/OrbitControls.js \
  --alias:three/addons/loaders/GLTFLoader.js=dental/public/vendor/three/examples/jsm/loaders/GLTFLoader.js \
  --outfile=bundle.js
python3 dental/tools/build_single_file.py bundle.js dental-chart.html
```

three.js, the app, the model and the metadata all end up inlined — about 4 MB,
with no request going anywhere except Google Fonts.

## Add a case

Cases are plain data in `public/cases.js`. Each entry maps FDI numbers to a
status, whether it is planned or already done, and an optional note:

```js
{
  id: 'mrs-haddad',
  title: 'Lower right bridge',
  summary: 'One sentence the patient reads on screen.',
  chart: {
    46: t('pontic', true, 'Bridge tooth over the gap'),
    45: t('crown', true, 'Bridge support'),
    47: t('crown', true, 'Bridge support'),
    18: t('missing'), 28: t('missing'), 38: t('missing'), 48: t('missing'),
  },
}
```

Available statuses: `sound`, `caries`, `filling`, `crown`, `veneer`,
`rootcanal`, `implant`, `pontic`, `missing`, `extract`. The summary counts,
the legend and the patient-facing captions all follow automatically.

## Using it chairside

- **Present** hides the clinical panels and shows a large caption instead.
  Click a tooth in this mode and the caption becomes that tooth's explanation.
  `Esc` exits.
- **Gums** off is the x-ray view — full root anatomy. This is the view that
  explains an implant or a root canal.
- **Upper** and **Lower** isolate one arch for a true occlusal view, the same
  way the opposing arch has to be out of the way for an intraoral photo.

## A note on patient data

This app stores nothing. The moment you attach a patient's name to a chart it
becomes protected health information, and free static hosting does not come
with the agreements HIPAA or GDPR compliance requires. Two clean options:
keep using case codes with identities living in your practice management
system, or run the site locally with nothing uploaded.

## Third-party code

three.js r169, MIT licensed, vendored under `public/vendor/three/` with its
licence file. It is the only dependency.
