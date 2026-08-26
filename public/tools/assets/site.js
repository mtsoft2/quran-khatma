/* ==========================================================================
   Toolshed — shared runtime
   Plain script (no modules) so every page works from file:// as well as HTTP.
   ========================================================================== */

window.TS = window.TS || {};

/* ---------- theme ---------------------------------------------------- */

TS.theme = {
  KEY: 'ts-theme',
  get() {
    try { return localStorage.getItem(TS.theme.KEY) || 'system'; }
    catch (e) { return 'system'; }
  },
  apply(mode) {
    if (mode === 'system') document.documentElement.removeAttribute('data-theme');
    else document.documentElement.setAttribute('data-theme', mode);
  },
  cycle() {
    const order = ['system', 'light', 'dark'];
    const next = order[(order.indexOf(TS.theme.get()) + 1) % order.length];
    try { localStorage.setItem(TS.theme.KEY, next); } catch (e) {}
    TS.theme.apply(next);
    TS.theme.paint();
    TS.toast('Theme: ' + next);
  },
  paint() {
    const icons = { system: '◐', light: '☀', dark: '☾' };
    document.querySelectorAll('.theme-toggle').forEach(function (b) {
      b.textContent = icons[TS.theme.get()];
      b.setAttribute('aria-label', 'Theme: ' + TS.theme.get() + '. Click to change.');
      b.title = 'Theme: ' + TS.theme.get();
    });
  },
  init() { TS.theme.apply(TS.theme.get()); }
};
TS.theme.init(); // run before paint to avoid a flash

/* ---------- tiny helpers --------------------------------------------- */

TS.$  = function (sel, root) { return (root || document).querySelector(sel); };
TS.$$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

TS.el = function (tag, attrs, children) {
  const n = document.createElement(tag);
  if (attrs) Object.keys(attrs).forEach(function (k) {
    if (k === 'class') n.className = attrs[k];
    else if (k === 'text') n.textContent = attrs[k];
    else if (k === 'html') n.innerHTML = attrs[k];
    else if (k.slice(0, 2) === 'on') n.addEventListener(k.slice(2), attrs[k]);
    else if (attrs[k] !== null && attrs[k] !== undefined) n.setAttribute(k, attrs[k]);
  });
  (children || []).forEach(function (c) {
    n.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
  });
  return n;
};

TS.toast = function (msg) {
  let t = TS.$('.toast');
  if (!t) { t = TS.el('div', { class: 'toast' }); document.body.appendChild(t); }
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(TS._toastTimer);
  TS._toastTimer = setTimeout(function () { t.classList.remove('show'); }, 2200);
};

TS.copy = function (text, msg) {
  const done = function () { TS.toast(msg || 'Copied to clipboard'); };
  if (navigator.clipboard && window.isSecureContext) {
    navigator.clipboard.writeText(text).then(done, function () { TS.copyFallback(text, done); });
  } else {
    TS.copyFallback(text, done);
  }
};
TS.copyFallback = function (text, done) {
  const ta = TS.el('textarea', { style: 'position:fixed;left:-9999px;top:0' });
  ta.value = text;
  document.body.appendChild(ta);
  ta.select();
  try { document.execCommand('copy'); done(); }
  catch (e) { TS.toast('Copy failed — select the text manually'); }
  document.body.removeChild(ta);
};

TS.download = function (filename, text, mime) {
  const blob = new Blob([text], { type: (mime || 'text/plain') + ';charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = TS.el('a', { href: url, download: filename });
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  TS.toast('Downloaded ' + filename);
};

/* ---------- formatting ------------------------------------------------ */

TS.fmt = {
  num: function (n, dp) {
    if (n === null || n === undefined || isNaN(n)) return '—';
    return Number(n).toLocaleString(undefined, {
      minimumFractionDigits: dp || 0, maximumFractionDigits: dp === undefined ? 0 : dp
    });
  },
  money: function (n, currency) {
    if (n === null || n === undefined || isNaN(n)) return '—';
    try {
      return Number(n).toLocaleString(undefined, {
        style: 'currency', currency: currency || 'USD',
        minimumFractionDigits: 2, maximumFractionDigits: 2
      });
    } catch (e) {
      return (currency || '$') + Number(n).toFixed(2);
    }
  },
  pct: function (n, dp) {
    if (n === null || n === undefined || isNaN(n)) return '—';
    return Number(n).toFixed(dp === undefined ? 2 : dp) + '%';
  },
  bytes: function (b) {
    const u = ['B', 'KB', 'MB', 'GB'];
    let i = 0;
    while (b >= 1024 && i < u.length - 1) { b /= 1024; i++; }
    return b.toFixed(i ? 1 : 0) + ' ' + u[i];
  }
};

/* ---------- file reading with encoding detection ---------------------- *
 * Google Ads and several other ad platforms still export CSV as UTF-16LE
 * with a BOM (and tab separators). Reading those as UTF-8 produces mojibake
 * and every column mapping silently fails, so sniff the encoding first.     */

TS.readFile = function (file) {
  return new Promise(function (resolve, reject) {
    const fr = new FileReader();
    fr.onerror = function () { reject(new Error('Could not read ' + file.name)); };
    fr.onload = function () {
      try { resolve(TS.decodeBuffer(fr.result)); }
      catch (e) { reject(e); }
    };
    fr.readAsArrayBuffer(file);
  });
};

TS.decodeBuffer = function (buf) {
  const bytes = new Uint8Array(buf);
  let encoding = 'utf-8';
  let offset = 0;

  if (bytes.length >= 2 && bytes[0] === 0xFF && bytes[1] === 0xFE) {
    encoding = 'utf-16le'; offset = 2;
  } else if (bytes.length >= 2 && bytes[0] === 0xFE && bytes[1] === 0xFF) {
    encoding = 'utf-16be'; offset = 2;
  } else if (bytes.length >= 3 && bytes[0] === 0xEF && bytes[1] === 0xBB && bytes[2] === 0xBF) {
    encoding = 'utf-8'; offset = 3;
  } else {
    // No BOM. UTF-16 text is full of NUL bytes in the ASCII range; UTF-8 is not.
    const probe = Math.min(bytes.length, 512);
    let nulEven = 0, nulOdd = 0;
    for (let i = 0; i < probe; i++) {
      if (bytes[i] === 0) { if (i % 2) nulOdd++; else nulEven++; }
    }
    if (nulOdd > probe / 8 && nulEven === 0)      encoding = 'utf-16le';
    else if (nulEven > probe / 8 && nulOdd === 0) encoding = 'utf-16be';
  }

  try {
    return new TextDecoder(encoding).decode(bytes.subarray(offset));
  } catch (e) {
    return new TextDecoder('utf-8').decode(bytes.subarray(offset));
  }
};

/* ---------- drag & drop file input ------------------------------------ */

TS.wireDropzone = function (zone, input, onFile) {
  zone.addEventListener('click', function () { input.click(); });
  zone.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); input.click(); }
  });
  input.addEventListener('change', function () {
    if (input.files && input.files[0]) onFile(input.files[0]);
  });
  ['dragenter', 'dragover'].forEach(function (ev) {
    zone.addEventListener(ev, function (e) { e.preventDefault(); zone.classList.add('over'); });
  });
  ['dragleave', 'drop'].forEach(function (ev) {
    zone.addEventListener(ev, function (e) { e.preventDefault(); zone.classList.remove('over'); });
  });
  zone.addEventListener('drop', function (e) {
    const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    if (f) onFile(f);
  });
};

/* ---------- affiliate links ------------------------------------------- */

/* True only once at least one program in the registry has a real ref set. */
TS.hasLiveAffiliates = function (keys) {
  return (keys || Object.keys(TS.affiliates || {})).some(function (k) {
    const a = TS.affiliates[k];
    return a && a.ref;
  });
};

TS.affiliateUrl = function (key, tool, placement) {
  const a = TS.affiliates[key];
  if (!a) return '#';
  let url;
  try { url = new URL(a.url); } catch (e) { return a.url; }
  if (a.ref) {
    url.searchParams.set(a.refParam || 'ref', a.ref);
    if (a.sub) url.searchParams.set(a.sub, [tool, placement].filter(Boolean).join('__'));
  }
  return url.toString();
};

/**
 * Render a recommendation block.
 * The whole point of this component: it is rendered *next to a specific
 * finding*, and `intro` restates that finding in the user's own numbers.
 * A sidebar banner earns nothing; "you wasted $4,200 → here's the fix" earns.
 */
TS.renderRecs = function (container, opts) {
  if (!container) return;
  const keys = (opts.keys || TS.recs[opts.tool] || []).slice(0, opts.limit || 2);
  if (!keys.length) { container.innerHTML = ''; return; }

  const live = TS.hasLiveAffiliates(keys);
  const box  = TS.el('div', { class: 'rec' });
  const head = TS.el('div', { class: 'rec-head' }, [
    TS.el('h3', { text: opts.title || 'Recommended next step' })
  ]);
  if (live) head.appendChild(TS.el('span', { class: 'rec-label', text: 'Affiliate' }));
  box.appendChild(head);

  if (opts.intro) box.appendChild(TS.el('p', { text: opts.intro }));

  const items = TS.el('div', { class: 'rec-items' + (keys.length > 1 ? ' two' : '') });
  keys.forEach(function (k) {
    const a = TS.affiliates[k];
    if (!a) return;
    const attrs = {
      class: 'rec-item',
      href: TS.affiliateUrl(k, opts.tool, opts.placement),
      target: '_blank',
      rel: a.ref ? 'sponsored nofollow noopener' : 'noopener'
    };
    items.appendChild(TS.el('a', attrs, [
      TS.el('span', {}, [
        TS.el('span', { class: 'rec-name', text: a.name }),
        TS.el('span', { class: 'rec-why', text: opts.whyOverride || a.why })
      ]),
      TS.el('span', { class: 'rec-arrow', text: '↗' })
    ]));
  });
  box.appendChild(items);

  container.innerHTML = '';
  container.appendChild(box);
};

/**
 * FTC disclosure. Renders only when at least one link on the page actually
 * carries an affiliate ref — so the site never claims a paid relationship it
 * does not have, and never hides one it does.
 */
TS.mountDisclosure = function (container, keys) {
  if (!container) return;
  if (!TS.hasLiveAffiliates(keys)) { container.innerHTML = ''; return; }
  container.innerHTML = '';
  container.appendChild(TS.el('div', { class: 'disclosure' }, [
    TS.el('strong', { text: 'Disclosure: ' }),
    document.createTextNode(
      'Some links on this page are affiliate links. If you buy through one, we may earn ' +
      'a commission at no extra cost to you. It never changes what the tool reports — ' +
      'the analysis runs entirely in your browser and we never see your data.'
    )
  ]));
};

/* ---------- boot ------------------------------------------------------- */

document.addEventListener('DOMContentLoaded', function () {
  TS.theme.paint();
  TS.$$('.theme-toggle').forEach(function (b) {
    b.addEventListener('click', TS.theme.cycle);
  });
  const year = TS.$('#year');
  if (year) year.textContent = new Date().getFullYear();
});
