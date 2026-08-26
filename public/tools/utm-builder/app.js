/* ==========================================================================
   UTM Builder & Campaign Tag Validator — UI layer
   ========================================================================== */
(function () {
  'use strict';

  var TOOL = 'utm-builder';
  var PRESET_KEY = 'ts-utm-presets';
  var $ = TS.$;

  var FIELDS = {
    utm_source: '#in-source', utm_medium: '#in-medium', utm_campaign: '#in-campaign',
    utm_term: '#in-term', utm_content: '#in-content', utm_id: '#in-id'
  };

  /* ---------- tabs ------------------------------------------------------ */

  function showTab(which) {
    var single = which === 'single';
    $('#panel-single').classList.toggle('hidden', !single);
    $('#panel-bulk').classList.toggle('hidden', single);
    $('#tab-single').className = 'btn btn-sm' + (single ? '' : ' btn-secondary');
    $('#tab-bulk').className   = 'btn btn-sm' + (single ? ' btn-secondary' : '');
  }
  $('#tab-single').addEventListener('click', function () { showTab('single'); });
  $('#tab-bulk').addEventListener('click', function () { showTab('bulk'); });

  /* ---------- single link ------------------------------------------------ */

  function opts() {
    var sep = document.querySelector('input[name="sep"]:checked');
    return { lowercase: $('#opt-lower').checked, separator: sep ? sep.value : '-' };
  }

  function currentParams() {
    var p = {};
    Object.keys(FIELDS).forEach(function (k) { p[k] = $(FIELDS[k]).value; });
    return p;
  }

  function build() {
    var base = $('#in-url').value.trim();
    if (!base) {
      $('#out-url').value = '';
      $('#warnings').innerHTML = '';
      $('#rec-slot').innerHTML = '';
      $('#disclosure-slot').innerHTML = '';
      return;
    }

    var res = TS.utm.build(base, currentParams(), opts());
    $('#out-url').value = res.url;

    var box = $('#warnings');
    box.innerHTML = '';
    var order = { error: 0, warn: 1, info: 2 };
    res.warnings.slice().sort(function (a, b) { return order[a.level] - order[b.level]; })
      .forEach(function (w) {
        box.appendChild(TS.el('div', {
          class: 'callout mb-1 ' + (w.level === 'error' ? 'callout-danger'
                : w.level === 'warn' ? 'callout-warn' : ''),
          text: (w.level === 'error' ? '✕ ' : w.level === 'warn' ? '⚠ ' : 'ℹ ') + w.text
        }));
      });

    if (res.url && !res.warnings.some(function (w) { return w.level === 'error'; })) {
      box.appendChild(TS.el('div', { class: 'callout callout-ok',
        text: '✓ This link is correctly tagged and will report as ' +
              (res.applied.utm_source || '(no source)') + ' / ' +
              (res.applied.utm_medium || '(no medium)') + '.' }));
    }

    if (res.url) {
      TS.renderRecs($('#rec-slot'), {
        tool: TOOL, placement: 'single-link-built',
        title: 'Where these links usually go next',
        intro: 'A tagged URL this long is awkward in a bio, an ad, or print. ' +
               'These shorten it behind your own domain and report on the tags you just set.',
        limit: 2
      });
      TS.mountDisclosure($('#disclosure-slot'), TS.recs[TOOL]);
    }
  }

  ['#in-url'].concat(Object.keys(FIELDS).map(function (k) { return FIELDS[k]; }))
    .forEach(function (s) { $(s).addEventListener('input', build); });
  $('#opt-lower').addEventListener('change', build);
  TS.$$('input[name="sep"]').forEach(function (r) { r.addEventListener('change', build); });

  $('#btn-copy').addEventListener('click', function () {
    var v = $('#out-url').value;
    if (!v) return TS.toast('Nothing to copy yet');
    TS.copy(v, 'Tagged link copied');
  });

  $('#btn-clear').addEventListener('click', function () {
    $('#in-url').value = '';
    Object.keys(FIELDS).forEach(function (k) { $(FIELDS[k]).value = ''; });
    build();
  });

  $('#btn-audit').addEventListener('click', function () {
    var input = window.prompt('Paste an existing tagged URL to read its parameters back:');
    if (!input) return;
    var parsed = TS.utm.parse(input);
    if (!parsed) return TS.toast('That URL could not be parsed');
    $('#in-url').value = parsed.base;
    Object.keys(FIELDS).forEach(function (k) { $(FIELDS[k]).value = parsed.params[k] || ''; });
    build();
    TS.toast('Loaded ' + Object.keys(parsed.params).length + ' existing parameters');
  });

  /* ---------- presets ----------------------------------------------------- */

  function loadPresets() {
    try { return JSON.parse(localStorage.getItem(PRESET_KEY) || '{}'); }
    catch (e) { return {}; }
  }
  function savePresets(p) {
    try { localStorage.setItem(PRESET_KEY, JSON.stringify(p)); }
    catch (e) { TS.toast('Could not save — browser storage is unavailable'); }
  }
  function paintPresets() {
    var p = loadPresets(), sel = $('#preset-select'), current = sel.value;
    sel.innerHTML = '';
    sel.appendChild(TS.el('option', { value: '', text: '— none —' }));
    Object.keys(p).sort().forEach(function (name) {
      sel.appendChild(TS.el('option', { value: name, text: name }));
    });
    if (p[current]) sel.value = current;
  }

  $('#btn-save-preset').addEventListener('click', function () {
    var name = window.prompt('Name this preset (e.g. "Q3 email blast"):');
    if (!name) return;
    var p = loadPresets();
    p[name.trim()] = currentParams();
    savePresets(p); paintPresets();
    $('#preset-select').value = name.trim();
    TS.toast('Preset saved');
  });

  $('#btn-del-preset').addEventListener('click', function () {
    var name = $('#preset-select').value;
    if (!name) return TS.toast('Select a preset first');
    var p = loadPresets();
    delete p[name];
    savePresets(p); paintPresets();
    TS.toast('Preset deleted');
  });

  $('#preset-select').addEventListener('change', function () {
    var p = loadPresets()[$('#preset-select').value];
    if (!p) return;
    Object.keys(FIELDS).forEach(function (k) { $(FIELDS[k]).value = p[k] || ''; });
    build();
  });

  paintPresets();

  /* ---------- bulk ---------------------------------------------------------- */

  TS.wireDropzone($('#drop-bulk'), $('#file-bulk'), function (file) {
    TS.readFile(file).then(function (text) {
      $('#bulk-input').value = text;
      TS.toast('Loaded ' + file.name);
      runBulk();
    }).catch(function (e) { TS.toast(e.message); });
  });

  $('#btn-bulk-run').addEventListener('click', runBulk);

  $('#btn-bulk-sample').addEventListener('click', function () {
    $('#bulk-input').value = [
      'url,source,medium,campaign,content',
      'https://example.com/pricing,Google,cpc,Spring Sale 2026,text-ad-a',
      'https://example.com/pricing,newsletter,email,Spring Sale 2026,header-cta',
      'https://example.com/pricing,linkedin,paid_social,Spring Sale 2026,carousel-1',
      'https://example.com/demo,facebook,Newsletter,Spring Sale 2026,retarget',
      'https://example.com/demo,partner-site,referral,Spring Sale 2026,sidebar',
      'https://example.com/blog/guide,twitter,social,,organic-share'
    ].join('\n');
    runBulk();
  });

  var bulkState = { links: [] };

  function runBulk() {
    var text = $('#bulk-input').value;
    if (!text.trim()) return TS.toast('Paste some rows or drop a CSV first');

    var parsed = TS.csv.parse(text);
    var rows = parsed.rows.filter(function (r) {
      return r.some(function (c) { return String(c).trim(); });
    });
    var res = TS.utm.bulk(rows, opts());
    bulkState.links = res.links;

    $('#bulk-results').classList.remove('hidden');

    var withIssues = res.links.filter(function (l) {
      return l.warnings.some(function (w) { return w.level !== 'info'; });
    }).length;

    $('#bulk-stats').innerHTML = '';
    [
      ['Links built', TS.fmt.num(res.links.length), ''],
      ['With issues', TS.fmt.num(withIssues), withIssues ? 'danger' : 'ok'],
      ['Rows rejected', TS.fmt.num(res.errors.length), res.errors.length ? 'danger' : '']
    ].forEach(function (s) {
      $('#bulk-stats').appendChild(TS.el('div', { class: 'stat ' + s[2] }, [
        TS.el('div', { class: 'k', text: s[0] }), TS.el('div', { class: 'v', text: s[1] })
      ]));
    });

    var errBox = $('#bulk-errors');
    errBox.innerHTML = '';
    if (res.errors.length) {
      errBox.appendChild(TS.el('div', { class: 'callout callout-danger',
        html: '<strong>' + res.errors.length + ' row' + (res.errors.length === 1 ? '' : 's') +
              ' could not be built:</strong><br>' +
              res.errors.slice(0, 8).map(function (e) {
                return e.replace(/[<>&]/g, function (c) {
                  return { '<': '&lt;', '>': '&gt;', '&': '&amp;' }[c];
                });
              }).join('<br>') +
              (res.errors.length > 8 ? '<br>…and ' + (res.errors.length - 8) + ' more' : '') }));
    }

    var body = $('#bulk-rows');
    body.innerHTML = '';
    res.links.slice(0, 500).forEach(function (l) {
      var issues = l.warnings.filter(function (w) { return w.level !== 'info'; });
      var tr = TS.el('tr', { class: issues.length ? 'row-waste' : '' });
      tr.appendChild(TS.el('td', { class: 'num', text: String(l.row) }));
      tr.appendChild(TS.el('td', { class: 'term', text: l.url }));
      tr.appendChild(TS.el('td', {
        class: 'term',
        text: issues.length ? issues.map(function (w) { return w.text; }).join(' ') : '—'
      }));
      body.appendChild(tr);
    });

    if (res.links.length) {
      TS.renderRecs($('#rec-slot-bulk'), {
        tool: TOOL, placement: 'bulk-links-built',
        title: 'Managing links at this volume',
        intro: TS.fmt.num(res.links.length) + ' tagged links is past the point where a ' +
               'spreadsheet is the right home for them. These give every link a short branded ' +
               'URL and click reporting against the tags you just built.',
        limit: 2
      });
    }
  }

  $('#btn-bulk-download').addEventListener('click', function () {
    if (!bulkState.links.length) return TS.toast('Build some links first');
    var rows = [['Row', 'Original URL', 'Tagged URL', 'Issues']];
    bulkState.links.forEach(function (l) {
      rows.push([l.row, l.base, l.url,
        l.warnings.filter(function (w) { return w.level !== 'info'; })
          .map(function (w) { return w.text; }).join(' | ')]);
    });
    TS.download('utm-links.csv', TS.csv.stringify(rows), 'text/csv');
  });

  $('#btn-bulk-copy').addEventListener('click', function () {
    if (!bulkState.links.length) return TS.toast('Build some links first');
    TS.copy(bulkState.links.map(function (l) { return l.url; }).join('\n'),
            'Copied ' + bulkState.links.length + ' links');
  });
})();
