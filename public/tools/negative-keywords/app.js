/* ==========================================================================
   Negative Keyword & Wasted Spend Finder — UI layer
   ========================================================================== */
(function () {
  'use strict';

  var TOOL = 'negative-keywords';
  var MAX_ROWS = 200000;
  var PAGE = 200;

  var state = {
    header: [], dataRows: [], map: {}, currency: 'USD',
    rows: [], result: null, threshold: 0,
    selected: Object.create(null),
    sortKey: 'cost', sortDir: -1, limit: PAGE
  };

  var $ = TS.$;

  /* ---------- step 1: input ------------------------------------------- */

  var dropzone = $('#dropzone'), fileInput = $('#file');

  TS.wireDropzone(dropzone, fileInput, function (file) {
    showError('');
    if (file.size > 80 * 1024 * 1024) {
      return showError('That file is ' + TS.fmt.bytes(file.size) +
        '. Files over 80 MB will freeze the tab — export a shorter date range and try again.');
    }
    dropzone.querySelector('strong').textContent = 'Reading ' + file.name + '…';
    TS.readFile(file).then(function (text) {
      dropzone.querySelector('strong').textContent = 'Drop your report here, or click to browse';
      ingest(text, file.name);
    }).catch(function (e) {
      dropzone.querySelector('strong').textContent = 'Drop your report here, or click to browse';
      showError(e.message || 'Could not read that file.');
    });
  });

  $('#btn-paste').addEventListener('click', function () {
    $('#paste-area').classList.toggle('hidden');
    if (!$('#paste-area').classList.contains('hidden')) $('#paste-input').focus();
  });

  $('#btn-parse-paste').addEventListener('click', function () {
    var text = $('#paste-input').value;
    if (!text.trim()) return showError('Paste some rows first.');
    ingest(text, 'pasted data');
  });

  $('#btn-sample').addEventListener('click', function () {
    ingest(sampleData(), 'sample data');
  });

  $('#btn-reset').addEventListener('click', function () {
    state.result = null;
    state.selected = Object.create(null);
    $('#step-map').classList.add('hidden');
    $('#step-results').classList.add('hidden');
    $('#paste-area').classList.add('hidden');
    fileInput.value = '';
    showError('');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });

  function showError(msg) {
    var box = $('#input-error');
    box.textContent = msg || '';
    box.classList.toggle('hidden', !msg);
  }

  /* ---------- parse + column mapping ---------------------------------- */

  function ingest(text, label) {
    var parsed;
    try { parsed = TS.csv.parse(text); }
    catch (e) { return showError('That file could not be parsed as CSV or TSV.'); }

    var rows = parsed.rows.filter(function (r) {
      return r.some(function (c) { return String(c).trim(); });
    });
    if (rows.length < 2) return showError('That file has no data rows in it.');

    var h = TS.csv.findHeaderRow(rows);
    state.header = rows[h];
    state.dataRows = rows.slice(h + 1)
      .filter(function (r) { return !TS.csv.isTotalRow(r); })
      .slice(0, MAX_ROWS);

    if (!state.dataRows.length) return showError('Found a header but no data rows underneath it.');

    state.map = TS.csv.mapColumns(state.header);

    var costCol = state.map.cost;
    var samples = costCol === undefined ? [] : state.dataRows.slice(0, 20).map(function (r) { return r[costCol]; });
    state.currency = TS.csv.detectCurrency(state.header, samples);

    if (state.map.searchTerm === undefined) {
      showError('Could not find a search term column — pick it manually below.');
    } else {
      showError('');
    }

    $('#map-summary').textContent =
      'Read ' + TS.fmt.num(state.dataRows.length) + ' rows from ' + label +
      ' (' + (parsed.delimiter === '\t' ? 'tab' : parsed.delimiter === ';' ? 'semicolon' : 'comma') +
      '-separated, currency detected as ' + state.currency + '). ' +
      'Columns were matched automatically — change any that look wrong.';

    buildMapUI();
    $('#step-map').classList.remove('hidden');
    $('#step-map').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  var MAP_FIELDS = [
    ['searchTerm',  'Search term',    true],
    ['cost',        'Cost / spend',   false],
    ['clicks',      'Clicks',         false],
    ['impressions', 'Impressions',    false],
    ['conversions', 'Conversions',    false],
    ['convValue',   'Conversion value', false],
    ['status',      'Added/Excluded', false]
  ];

  function buildMapUI() {
    var box = $('#map-fields');
    box.innerHTML = '';
    MAP_FIELDS.forEach(function (f) {
      var key = f[0], label = f[1], required = f[2];
      var wrap = TS.el('div', { class: 'field' });
      wrap.appendChild(TS.el('label', { for: 'map-' + key, text: label + (required ? ' *' : '') }));
      var sel = TS.el('select', { id: 'map-' + key });
      sel.appendChild(TS.el('option', { value: '', text: required ? '— choose a column —' : '— not in this file —' }));
      state.header.forEach(function (h, i) {
        var opt = TS.el('option', { value: String(i), text: (String(h).trim() || 'Column ' + (i + 1)) });
        if (state.map[key] === i) opt.selected = true;
        sel.appendChild(opt);
      });
      sel.addEventListener('change', function () {
        if (sel.value === '') delete state.map[key];
        else state.map[key] = Number(sel.value);
      });
      wrap.appendChild(sel);
      box.appendChild(wrap);
    });
  }

  /* ---------- analysis ------------------------------------------------- */

  $('#btn-analyse').addEventListener('click', function () {
    if (state.map.searchTerm === undefined) {
      return showError('Pick which column holds the search term before running the analysis.');
    }
    showError('');
    normaliseRows();
    if (!state.rows.length) {
      return showError('No usable rows — the search term column looks empty.');
    }
    run(true);
    $('#step-results').classList.remove('hidden');
    $('#step-results').scrollIntoView({ behavior: 'smooth', block: 'start' });
  });

  function normaliseRows() {
    var m = state.map, out = [];
    for (var i = 0; i < state.dataRows.length; i++) {
      var r = state.dataRows[i];
      var term = String(r[m.searchTerm] === undefined ? '' : r[m.searchTerm]).trim();
      if (!term) continue;
      // Google marks aggregated rows with a placeholder rather than a real query.
      if (/^(other search terms|total|--)$/i.test(term)) continue;
      out.push({
        term: term,
        impressions: m.impressions === undefined ? 0 : (TS.csv.num(r[m.impressions]) || 0),
        clicks:      m.clicks      === undefined ? 0 : (TS.csv.num(r[m.clicks]) || 0),
        cost:        m.cost        === undefined ? 0 : (TS.csv.num(r[m.cost]) || 0),
        conversions: m.conversions === undefined ? 0 : (TS.csv.num(r[m.conversions]) || 0),
        convValue:   m.convValue   === undefined ? 0 : (TS.csv.num(r[m.convValue]) || 0),
        excluded:    m.status      === undefined ? false : /exclud/i.test(String(r[m.status] || ''))
      });
    }
    state.rows = out;
  }

  function currentSizes() {
    var s = TS.$$('.opt-size').filter(function (c) { return c.checked; })
      .map(function (c) { return Number(c.value); });
    return s.length ? s : [1, 2, 3];
  }

  function run(resetThreshold) {
    state.result = TS.ngram.build(state.rows, {
      sizes: currentSizes(),
      minImpressions: Number($('#opt-minimpr').value) || 0,
      includeStopwordUnigrams: $('#opt-stopwords').checked,
      skipExcluded: true
    });

    if (resetThreshold) {
      state.threshold = TS.ngram.suggestThreshold(state.result);
      $('#opt-threshold').value = state.threshold.toFixed(2);
    } else {
      state.threshold = Number($('#opt-threshold').value) || 0;
    }

    var t = state.result.totals;
    $('#threshold-hint').textContent = t.conversions > 0
      ? 'Suggested: one account CPA (' + TS.fmt.money(t.cost / t.conversions, state.currency) +
        '). A pattern that spent this much and never converted is wasting money.'
      : 'No conversions in this file, so this defaults to the 75th percentile of pattern cost.';

    // Drop selections that no longer exist under the new settings.
    var live = Object.create(null);
    state.result.grams.forEach(function (g) { live[g.gram] = true; });
    Object.keys(state.selected).forEach(function (k) { if (!live[k]) delete state.selected[k]; });

    state.limit = PAGE;
    render();
  }

  /* ---------- rendering ------------------------------------------------ */

  function selectedGrams() {
    return state.result.grams.filter(function (g) { return state.selected[g.gram]; });
  }

  function render() {
    renderStats();
    renderTable();
    renderSelection();
  }

  function renderStats() {
    var t = state.result.totals;
    var wasted = TS.ngram.wasted(state.result, state.threshold);
    var wastedSavings = TS.ngram.savings(wasted, state.rows);
    var share = t.cost ? (wastedSavings.cost / t.cost) * 100 : 0;

    $('#stats').innerHTML = '';
    [
      ['Search terms', TS.fmt.num(t.terms), ''],
      ['Total spend', TS.fmt.money(t.cost, state.currency), ''],
      ['Wasted spend', TS.fmt.money(wastedSavings.cost, state.currency), 'danger'],
      ['Share of budget wasted', TS.fmt.pct(share, 1), 'danger'],
      ['Patterns to review', TS.fmt.num(wasted.length), '']
    ].forEach(function (s) {
      $('#stats').appendChild(TS.el('div', { class: 'stat ' + s[2] }, [
        TS.el('div', { class: 'k', text: s[0] }),
        TS.el('div', { class: 'v', text: s[1] })
      ]));
    });

    // The affiliate block, attached to the finding and stated in the user's own numbers.
    if (wastedSavings.cost > 0) {
      TS.renderRecs($('#rec-slot'), {
        tool: TOOL,
        placement: 'wasted-spend-headline',
        title: 'Stop this happening again',
        intro: TS.fmt.money(wastedSavings.cost, state.currency) + ' of this report went to ' +
               TS.fmt.num(wasted.length) + ' word patterns that have never produced a conversion. ' +
               'A one-off cleanup fixes today; these run the same analysis automatically, every week.',
        limit: 2
      });
      TS.mountDisclosure($('#disclosure-slot'), TS.recs[TOOL]);
    } else {
      $('#rec-slot').innerHTML = '';
      $('#disclosure-slot').innerHTML = '';
    }
  }

  var COLUMNS = [
    { key: '_sel',        label: '',            sortable: false },
    { key: 'gram',        label: 'Pattern',     sortable: true,  cls: 'term' },
    { key: 'n',           label: 'Words',       sortable: true,  cls: 'num' },
    { key: 'termCount',   label: 'Terms',       sortable: true,  cls: 'num', fmt: function (v) { return TS.fmt.num(v); } },
    { key: 'impressions', label: 'Impr.',       sortable: true,  cls: 'num', fmt: function (v) { return TS.fmt.num(v); } },
    { key: 'clicks',      label: 'Clicks',      sortable: true,  cls: 'num', fmt: function (v) { return TS.fmt.num(v); } },
    { key: 'ctr',         label: 'CTR',         sortable: true,  cls: 'num', fmt: function (v) { return TS.fmt.pct(v, 2); } },
    { key: 'cost',        label: 'Cost',        sortable: true,  cls: 'num', fmt: function (v) { return TS.fmt.money(v, state.currency); } },
    { key: 'cpc',         label: 'CPC',         sortable: true,  cls: 'num', fmt: function (v) { return TS.fmt.money(v, state.currency); } },
    { key: 'conversions', label: 'Conv.',       sortable: true,  cls: 'num', fmt: function (v) { return TS.fmt.num(v, 2); } },
    { key: 'cpa',         label: 'CPA',         sortable: true,  cls: 'num', fmt: function (v) { return TS.fmt.money(v, state.currency); } },
    { key: 'costShare',   label: '% of spend',  sortable: true,  cls: 'num', fmt: function (v) { return TS.fmt.pct(v * 100, 1); } },
    { key: 'risk',        label: 'Risk',        sortable: true }
  ];

  function visibleGrams() {
    var q = $('#opt-search').value.trim().toLowerCase();
    var wastedOnly = $('#opt-wasted-only').checked;
    var list = state.result.grams.filter(function (g) {
      if (wastedOnly && !(g.conversions === 0 && g.cost >= state.threshold)) return false;
      if (q && g.gram.indexOf(q) === -1) return false;
      return true;
    });
    var k = state.sortKey, dir = state.sortDir;
    list.sort(function (a, b) {
      var av = a[k], bv = b[k];
      if (k === 'gram' || k === 'risk') {
        av = String(av); bv = String(bv);
        return av < bv ? -dir : av > bv ? dir : 0;
      }
      av = (av === null || av === undefined || isNaN(av)) ? -Infinity : av;
      bv = (bv === null || bv === undefined || isNaN(bv)) ? -Infinity : bv;
      return (av - bv) * dir;
    });
    return list;
  }

  function renderTable() {
    var head = $('#results-head');
    head.innerHTML = '';
    COLUMNS.forEach(function (c) {
      var arrow = state.sortKey === c.key ? (state.sortDir === -1 ? ' ↓' : ' ↑') : '';
      var th = TS.el('th', {
        text: c.label + arrow,
        class: (c.sortable ? 'sortable ' : '') + (c.cls === 'num' ? 'num' : '')
      });
      if (c.sortable) th.addEventListener('click', function () {
        if (state.sortKey === c.key) state.sortDir *= -1;
        else { state.sortKey = c.key; state.sortDir = (c.key === 'gram' || c.key === 'risk') ? 1 : -1; }
        renderTable();
      });
      head.appendChild(th);
    });

    var list = visibleGrams();
    var shown = list.slice(0, state.limit);
    var body = $('#results-body');
    body.innerHTML = '';

    if (!list.length) {
      body.appendChild(TS.el('tr', {}, [
        TS.el('td', { colspan: String(COLUMNS.length), class: 'muted center',
          text: 'No patterns match these settings. Lower the threshold or untick "wasted patterns only".' })
      ]));
    }

    shown.forEach(function (g) {
      var isWaste = g.conversions === 0 && g.cost >= state.threshold;
      var tr = TS.el('tr', { class: isWaste ? 'row-waste' : '' });

      var cbCell = TS.el('td', {});
      var cb = TS.el('input', { type: 'checkbox', style: 'width:auto;cursor:pointer' });
      cb.checked = !!state.selected[g.gram];
      cb.setAttribute('aria-label', 'Add "' + g.gram + '" as a negative keyword');
      cb.addEventListener('change', function () {
        if (cb.checked) state.selected[g.gram] = true; else delete state.selected[g.gram];
        renderSelection();
      });
      cbCell.appendChild(cb);
      tr.appendChild(cbCell);

      COLUMNS.slice(1).forEach(function (c) {
        if (c.key === 'risk') {
          var cls = g.risk === 'safe' ? 'tag tag-free'
                  : g.risk === 'caution' ? 'tag tag-paid' : 'tag';
          var style = g.risk === 'danger'
            ? 'background:var(--danger-soft);color:var(--danger);border-color:var(--danger-border)' : '';
          tr.appendChild(TS.el('td', {}, [TS.el('span', { class: cls, style: style, text: g.risk })]));
          return;
        }
        var v = g[c.key];
        tr.appendChild(TS.el('td', {
          class: c.cls || '',
          text: c.fmt ? c.fmt(v) : String(v)
        }));
      });
      body.appendChild(tr);
    });

    $('#table-count').textContent =
      list.length ? 'showing ' + TS.fmt.num(shown.length) + ' of ' + TS.fmt.num(list.length) + ' patterns' : '';
    $('#more-row').classList.toggle('hidden', shown.length >= list.length);
  }

  $('#btn-more').addEventListener('click', function () { state.limit += PAGE; renderTable(); });

  function renderSelection() {
    var sel = selectedGrams();
    var box = $('#selection-preview');

    if (!sel.length) {
      $('#selection-summary').textContent = 'Tick patterns in the table below to build a list.';
      box.classList.add('hidden');
      $('#rec-slot-2').innerHTML = '';
      renderTableChecks();
      return;
    }

    var sav = TS.ngram.savings(sel, state.rows);
    $('#selection-summary').innerHTML =
      '<strong>' + TS.fmt.num(sel.length) + ' pattern' + (sel.length === 1 ? '' : 's') + ' selected</strong>, ' +
      'covering ' + TS.fmt.num(sav.terms) + ' search terms that together cost ' +
      '<strong>' + TS.fmt.money(sav.cost, state.currency) + '</strong> ' +
      'and produced ' + TS.fmt.num(sav.clicks) + ' clicks over this date range.';

    $('#neg-output').value = TS.ngram.formatNegatives(sel, $('#opt-match').value);
    box.classList.remove('hidden');

    var risky = sel.filter(function (g) { return g.risk !== 'safe'; });
    if (risky.length) {
      $('#selection-summary').innerHTML +=
        '<br><span style="color:var(--warn)">⚠ ' + risky.length + ' of these are flagged caution or danger — ' +
        'read the risk column before you upload this list.</span>';
    }

    TS.renderRecs($('#rec-slot-2'), {
      tool: TOOL,
      placement: 'negative-list-built',
      title: 'Push this list live without copy-pasting',
      intro: 'You have a ' + TS.fmt.num(sel.length) + '-keyword negative list worth ' +
             TS.fmt.money(sav.cost, state.currency) + ' a period. These push negatives straight into ' +
             'the ad account and re-check for new waste on a schedule.',
      limit: 2
    });

    renderTableChecks();
  }

  function renderTableChecks() {
    TS.$$('#results-body tr').forEach(function (tr, i) {
      var cb = tr.querySelector('input[type=checkbox]');
      if (!cb) return;
      var label = cb.getAttribute('aria-label') || '';
      var gram = label.replace(/^Add "/, '').replace(/" as a negative keyword$/, '');
      cb.checked = !!state.selected[gram];
    });
  }

  /* ---------- selection actions ---------------------------------------- */

  $('#btn-select-safe').addEventListener('click', function () {
    var safe = TS.ngram.wasted(state.result, state.threshold)
      .filter(function (g) { return g.risk === 'safe'; });
    var minimal = TS.ngram.selectNonRedundant(safe);
    var redundant = safe.length - minimal.length;

    var added = 0;
    minimal.forEach(function (g) {
      if (!state.selected[g.gram]) { state.selected[g.gram] = true; added++; }
    });
    renderTable(); renderSelection();

    if (!added && !minimal.length) return TS.toast('No safe wasted patterns at this threshold');
    TS.toast('Selected ' + minimal.length + ' patterns' +
      (redundant ? ' (' + redundant + ' redundant ones skipped)' : ''));
  });

  $('#btn-clear').addEventListener('click', function () {
    state.selected = Object.create(null);
    renderTable(); renderSelection();
  });

  $('#btn-copy').addEventListener('click', function () {
    var sel = selectedGrams();
    if (!sel.length) return TS.toast('Select some patterns first');
    TS.copy(TS.ngram.formatNegatives(sel, $('#opt-match').value),
            'Copied ' + sel.length + ' negative keywords');
  });

  $('#btn-dl-editor').addEventListener('click', function () {
    var sel = selectedGrams();
    if (!sel.length) return TS.toast('Select some patterns first');
    TS.download('negative-keywords-google-ads-editor.csv',
      TS.ngram.editorCsv(sel, $('#opt-match').value, ''), 'text/csv');
  });

  $('#btn-dl-full').addEventListener('click', function () {
    if (!state.result) return;
    TS.download('ngram-analysis.csv', TS.ngram.fullCsv(visibleGrams()), 'text/csv');
  });

  /* ---------- control wiring -------------------------------------------- */

  ['#opt-minimpr', '#opt-stopwords'].forEach(function (s) {
    $(s).addEventListener('change', function () { run(false); });
  });
  TS.$$('.opt-size').forEach(function (c) {
    c.addEventListener('change', function () { run(false); });
  });
  $('#opt-threshold').addEventListener('input', function () {
    state.threshold = Number($('#opt-threshold').value) || 0;
    state.limit = PAGE;
    render();
  });
  ['#opt-wasted-only', '#opt-search'].forEach(function (s) {
    $(s).addEventListener('input', function () { state.limit = PAGE; renderTable(); });
  });
  $('#opt-match').addEventListener('change', renderSelection);

  /* ---------- sample data ------------------------------------------------ */

  function sampleData() {
    var rows = [
      ['Search terms report'],
      ['Jun 1, 2026 - Aug 26, 2026'],
      ['Search term', 'Match type', 'Added/Excluded', 'Campaign', 'Impr.', 'Clicks', 'Cost', 'Conversions'],
      ['crm software for small business', 'Phrase match', 'None', 'Generic', '4210', '312', '1284.40', '11.00'],
      ['best crm for startups', 'Phrase match', 'None', 'Generic', '3180', '241', '998.10', '8.00'],
      ['crm software pricing', 'Broad match', 'None', 'Generic', '1890', '140', '602.30', '5.00'],
      ['simple crm for agencies', 'Phrase match', 'None', 'Generic', '1420', '98', '441.20', '4.00'],
      ['crm with email automation', 'Broad match', 'None', 'Features', '1160', '81', '372.55', '3.00'],
      ['free crm software', 'Broad match', 'None', 'Generic', '5240', '388', '1102.75', '0.00'],
      ['free crm for small business', 'Broad match', 'None', 'Generic', '3910', '287', '812.40', '0.00'],
      ['free crm download', 'Broad match', 'None', 'Generic', '2140', '156', '431.90', '0.00'],
      ['best free crm 2026', 'Broad match', 'None', 'Generic', '1880', '131', '368.20', '0.00'],
      ['free crm no credit card', 'Broad match', 'None', 'Generic', '1240', '92', '254.10', '0.00'],
      ['completely free crm tool', 'Broad match', 'None', 'Generic', '880', '61', '171.30', '0.00'],
      ['crm jobs near me', 'Broad match', 'None', 'Generic', '3320', '198', '564.80', '0.00'],
      ['crm manager salary', 'Broad match', 'None', 'Generic', '2610', '151', '438.25', '0.00'],
      ['crm administrator jobs', 'Broad match', 'None', 'Generic', '1740', '104', '301.60', '0.00'],
      ['crm analyst salary uk', 'Broad match', 'None', 'Generic', '1180', '68', '198.40', '0.00'],
      ['salesforce admin jobs', 'Broad match', 'None', 'Competitor', '940', '54', '162.90', '0.00'],
      ['crm template excel', 'Broad match', 'None', 'Generic', '2880', '176', '402.15', '0.00'],
      ['free crm template excel', 'Broad match', 'None', 'Generic', '1960', '118', '271.40', '0.00'],
      ['crm spreadsheet template', 'Broad match', 'None', 'Generic', '1310', '79', '181.20', '0.00'],
      ['what is a crm', 'Broad match', 'None', 'Generic', '6100', '210', '388.90', '0.00'],
      ['what does crm stand for', 'Broad match', 'None', 'Generic', '4420', '148', '264.10', '0.00'],
      ['how to build a crm in excel', 'Broad match', 'None', 'Generic', '1520', '88', '198.60', '0.00'],
      ['how to use a crm system', 'Broad match', 'None', 'Generic', '1180', '64', '141.20', '0.00'],
      ['crm software reviews', 'Broad match', 'None', 'Generic', '1640', '112', '398.40', '2.00'],
      ['hubspot alternative', 'Phrase match', 'None', 'Competitor', '1280', '96', '412.80', '3.00'],
      ['salesforce alternative small business', 'Phrase match', 'None', 'Competitor', '980', '72', '318.60', '2.00'],
      ['pipedrive vs hubspot', 'Broad match', 'None', 'Competitor', '820', '58', '244.10', '1.00'],
      ['crm demo', 'Phrase match', 'None', 'Brand', '640', '84', '218.40', '6.00'],
      ['crm free trial', 'Phrase match', 'None', 'Brand', '580', '76', '196.20', '5.00'],
      ['crm software torrent', 'Broad match', 'None', 'Generic', '410', '28', '61.40', '0.00'],
      ['crm crack download', 'Broad match', 'None', 'Generic', '320', '21', '46.80', '0.00'],
      ['crm course online free', 'Broad match', 'None', 'Generic', '1140', '68', '148.90', '0.00'],
      ['crm certification training', 'Broad match', 'None', 'Generic', '760', '44', '112.30', '0.00'],
      ['Total: Search terms', '', '', '', '62890', '4085', '13181.10', '50.00']
    ];
    return rows.map(function (r) { return r.join('\t'); }).join('\n');
  }
})();
