# Running this locally

The repo holds two apps that share one Express server:

- **Quran Khatma tracker** — `/` and `/admin` (the original app)
- **Toolshed marketing tools** — `/tools/` plus an API at `/api/tools`

## Get the code

```bash
git clone https://github.com/mtsoft2/quran-khatma.git
cd quran-khatma
git checkout claude/marketing-tools-affiliate-magnet-nzepe6
```

## Run it

```bash
npm install     # express + mongodb, nothing else
npm start       # http://localhost:3000
```

On Windows, `start.bat` does both and opens the browser.

Then open:

| URL | What |
|---|---|
| http://localhost:3000/ | Khatma tracker |
| http://localhost:3000/admin | Khatma admin |
| http://localhost:3000/tools/ | Toolshed hub |
| http://localhost:3000/api/tools/health | API health check |

No MongoDB is required — without `MONGODB_URI` the khatma app falls back to a
local `data.json`. The tools need no database at all.

## Working on the tools

Six of the nine tools are pure static files. You can edit them and just refresh
the browser — there is no build step, no bundler, and no framework.

```
public/tools/<tool-name>/index.html   markup + the SEO copy below the tool
public/tools/<tool-name>/app.js       UI wiring for that tool
public/tools/assets/*.js              shared engines (pure functions, no DOM)
public/tools/assets/site.css          the whole design system
public/tools/assets/config.js         affiliate registry — edit to earn
```

The three server-backed tools (SEO crawler, email auth, domain checker) live in
`tools-api/`. Restart `npm start` after editing those.

### Testing an engine without a browser

The engines are pure functions with no DOM access, so they run under Node by
stubbing `window`:

```js
global.window = global;
require('./public/tools/assets/csv.js');
require('./public/tools/assets/ngram.js');

const result = TS.ngram.build(
  [{ term: 'free crm software', cost: 400, clicks: 100, impressions: 1000, conversions: 0 }],
  { sizes: [1, 2, 3] }
);
console.log(result.grams.map(g => g.gram + ' $' + g.cost));
```

The backend modules are ordinary CommonJS:

```js
const { checkDomain } = require('./tools-api/email-auth');
checkDomain('example.com').then(r => console.log(r.grade, r.spf.present));
```

### Adding a tool

1. Create `public/tools/<slug>/index.html` and `app.js`. Copy the header and
   footer blocks from any existing tool page — they are identical across all
   nine, and the footer must list every tool.
2. Add the slug to the `TOOLS` list wherever it appears (hub card in
   `public/tools/index.html`, footer links, `sitemap.xml`).
3. Add an entry to `TS.recs` in `assets/config.js` naming which affiliate
   programs that tool recommends.
4. Put the analysis logic in `assets/<slug>.js` as pure functions so it can be
   unit tested outside the browser.

## Before you deploy

1. Replace `example.com` in `public/tools/sitemap.xml`, `public/tools/robots.txt`,
   and the crawler's User-Agent in `tools-api/crawler.js`.
2. Paste your affiliate IDs into `public/tools/assets/config.js`. Until a `ref`
   is set, links stay plain and the FTC disclosure stays hidden by design.
3. `render.yaml` deploys from `main`. Merge the branch, or change the `branch:`
   field to deploy this one directly.

## Splitting the tools out later

Nothing in `public/tools/` imports from the khatma app, and the six
browser-only tools never call `/api/tools`. To move them to Cloudflare Pages or
Netlify, copy `public/tools/` as-is and drop the three server-backed tools (or
host `tools-api/` separately and point them at it).
