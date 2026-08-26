/* ==========================================================================
   Redirect Map Generator — UI layer
   ========================================================================== */
(function () {
  'use strict';

  var TOOL = 'redirect-map';
  var PAGE = 300;
  var SOFT_LIMIT = 20000;

  var $ = TS.$;
  var state = { matches: [], limit: PAGE };

  /* ---------- inputs ---------------------------------------------------- */

  function countUrls(which) {
    var text = $('#' + which + '-urls').value;
    var n = TS.redirects.parseUrlList(text).length;
    $('#' + which + '-count').textContent = TS.fmt.num(n) + ' URL' + (n === 1 ? '' : 's');
    return n;
  }

  ['old', 'new'].forEach(function (which) {
    $('#' + which + '-urls').addEventListener('input', function () { countUrls(which); });
    TS.wireDropzone($('#drop-' + which), $('#file-' + which), function (file) {
      showError('');
      TS.readFile(file).then(function (text) {
        $('#' + which + '-urls').value = text;
        countUrls(which);
        TS.toast('Loaded ' + file.name);
      }).catch(function (e) { showError(e.message); });
    });
  });

  function showError(msg) {
    var box = $('#match-error');
    box.textContent = msg || '';
    box.classList.toggle('hidden', !msg);
  }

  /* ---------- format dropdown -------------------------------------------- */

  Object.keys(TS.redirects.FORMATS).forEach(function (k) {
    $('#opt-format').appendChild(TS.el('option', { value: k, text: TS.redirects.FORMATS[k].label }));
  });

  /* ---------- matching ---------------------------------------------------- */

  $('#btn-match').addEventListener('click', function () {
    showError('');
    var olds = TS.redirects.parseUrlList($('#old-urls').value);
    var news = TS.redirects.parseUrlList($('#new-urls').value);

    if (!olds.length) return showError('Add at least one old URL.');
    if (!news.length) return showError('Add at least one new URL to match against.');
    if (olds.length > SOFT_LIMIT || news.length > SOFT_LIMIT) {
      return showError('That is over ' + TS.fmt.num(SOFT_LIMIT) + ' URLs per side. Split the ' +
        'migration into sections (by folder) and run them separately — the browser will ' +
        'stop responding above this.');
    }

    var btn = $('#btn-match');
    btn.disabled = true;
    btn.innerHTML = '<span class="spinner"></span> Matching…';

    // Yield once so the button state paints before the blocking work starts.
    setTimeout(function () {
      try {
        state.matches = TS.redirects.match(olds, news);
        state.limit = PAGE;
        $('#results').classList.remove('hidden');
        render();
        $('#results').scrollIntoView({ behavior: 'smooth', block: 'start' });
      } catch (e) {
        showError('Matching failed: ' + (e.message || e));
      } finally {
        btn.disabled = false;
        btn.textContent = 'Match URLs';
      }
    }, 30);
  });

  /* ---------- rendering --------------------------------------------------- */

  function options() {
    return { useFullUrl: $('#opt-absolute').checked, keepQuery: $('#opt-query').checked };
  }

  function render() { renderStats(); renderOutput(); renderRows(); }

  function renderStats() {
    var s = TS.redirects.summarise(state.matches);
    $('#stats').innerHTML = '';
    [
      ['Old URLs', TS.fmt.num(s.total), ''],
      ['Exact', TS.fmt.num(s.exact), 'ok'],
      ['High confidence', TS.fmt.num(s.high), 'ok'],
      ['Needs review', TS.fmt.num(s.needsReview), s.needsReview ? 'danger' : ''],
      ['No match found', TS.fmt.num(s.unmatched), s.unmatched ? 'danger' : '']
    ].forEach(function (x) {
      $('#stats').appendChild(TS.el('div', { class: 'stat ' + x[2] }, [
        TS.el('div', { class: 'k', text: x[0] }),
        TS.el('div', { class: 'v', text: x[1] })
      ]));
    });

    var atRisk = s.needsReview + s.unmatched;
    if (atRisk > 0) {
      TS.renderRecs($('#rec-slot'), {
        tool: TOOL,
        placement: 'unmatched-urls',
        title: 'Ship this without losing rankings',
        intro: TS.fmt.num(atRisk) + ' of your ' + TS.fmt.num(s.total) + ' old URLs have no ' +
               'confident match. Those are the ones that will 404 on launch day and quietly ' +
               'drop out of the index — worth checking against live link data before you cut over.',
        limit: 2
      });
      TS.mountDisclosure($('#disclosure-slot'), TS.recs[TOOL]);
    } else {
      $('#rec-slot').innerHTML = '';
      $('#disclosure-slot').innerHTML = '';
    }
  }

  function currentRows() { return TS.redirects.toRows(state.matches, options()); }

  function renderOutput() {
    var fmt = TS.redirects.FORMATS[$('#opt-format').value];
    $('#output').value = fmt.render(currentRows());
  }

  function visibleMatches() {
    var conf = $('#filter-conf').value;
    var q = $('#filter-text').value.trim().toLowerCase();
    return state.matches.filter(function (m) {
      if (conf === 'review' && ['medium', 'low', 'none'].indexOf(m.confidence) === -1) return false;
      if (conf !== 'all' && conf !== 'review' && m.confidence !== conf) return false;
      if (q && m.old.norm.indexOf(q) === -1) return false;
      return true;
    });
  }

  function renderRows() {
    var list = visibleMatches();
    var shown = list.slice(0, state.limit);
    var body = $('#rows');
    body.innerHTML = '';

    if (!list.length) {
      body.appendChild(TS.el('tr', {}, [
        TS.el('td', { colspan: '4', class: 'muted center', text: 'No rows match this filter.' })
      ]));
    }

    shown.forEach(function (m) {
      var tr = TS.el('tr', {});
      tr.appendChild(TS.el('td', { class: 'term', text: m.old.path + m.old.query }));

      // target picker — alternatives let a human fix a wrong guess in one click
      var td = TS.el('td', {});
      var sel = TS.el('select', {});
      sel.appendChild(TS.el('option', { value: '', text: '— no target (410) —' }));
      var have = Object.create(null);
      m.alternatives.forEach(function (alt) {
        if (have[alt.url.norm]) return;
        have[alt.url.norm] = true;
        var o = TS.el('option', {
          value: alt.url.norm,
          text: alt.url.path + '  (' + Math.round(alt.score * 100) + '%)'
        });
        if (m.target && alt.url.norm === m.target.norm) o.selected = true;
        sel.appendChild(o);
      });
      if (!m.target) sel.value = '';
      sel.addEventListener('change', function () {
        if (!sel.value) { m.target = null; m.action = '410'; }
        else {
          var found = m.alternatives.filter(function (a) { return a.url.norm === sel.value; })[0];
          if (found) { m.target = found.url; m.score = found.score; m.action = '301'; }
        }
        renderStats(); renderOutput();
      });
      td.appendChild(sel);
      tr.appendChild(td);

      tr.appendChild(TS.el('td', {}, [
        TS.el('span', { class: 'pill pill-' + m.confidence,
                        text: m.confidence === 'none' ? 'no match'
                            : m.confidence + ' ' + Math.round(m.score * 100) + '%' })
      ]));

      var act = TS.el('td', {});
      var actSel = TS.el('select', {});
      [['301', '301 redirect'], ['410', '410 gone'], ['skip', 'Skip']].forEach(function (a) {
        var o = TS.el('option', { value: a[0], text: a[1] });
        if (m.action === a[0]) o.selected = true;
        actSel.appendChild(o);
      });
      actSel.addEventListener('change', function () { m.action = actSel.value; renderOutput(); });
      act.appendChild(actSel);
      tr.appendChild(act);

      body.appendChild(tr);
    });

    $('#table-count').textContent = list.length
      ? 'showing ' + TS.fmt.num(shown.length) + ' of ' + TS.fmt.num(list.length) + ' rows' : '';
    $('#more-row').classList.toggle('hidden', shown.length >= list.length);
  }

  /* ---------- wiring -------------------------------------------------------- */

  $('#btn-more').addEventListener('click', function () { state.limit += PAGE; renderRows(); });
  $('#opt-format').addEventListener('change', renderOutput);
  ['#opt-absolute', '#opt-query'].forEach(function (s) {
    $(s).addEventListener('change', renderOutput);
  });
  ['#filter-conf', '#filter-text'].forEach(function (s) {
    $(s).addEventListener('input', function () { state.limit = PAGE; renderRows(); });
  });

  $('#btn-download').addEventListener('click', function () {
    var fmt = TS.redirects.FORMATS[$('#opt-format').value];
    TS.download(fmt.filename, fmt.render(currentRows()), fmt.mime);
  });
  $('#btn-copy').addEventListener('click', function () {
    TS.copy($('#output').value, 'Redirect file copied');
  });
  $('#btn-copy-csv').addEventListener('click', function () {
    TS.copy(TS.redirects.FORMATS.csv.render(currentRows()), 'Copied as CSV');
  });

  /* ---------- sample ---------------------------------------------------------- */

  $('#btn-sample').addEventListener('click', function () {
    $('#old-urls').value = [
      'https://example.com/blog/2024/03/technical-seo-guide.html',
      'https://example.com/blog/2024/03/ppc-basics-for-beginners.html',
      'https://example.com/blog/2023/11/content-strategy-template.html',
      'https://example.com/products/blue-widget-pro',
      'https://example.com/products/red-widget-mini',
      'https://example.com/products/discontinued-gadget-v1',
      'https://example.com/about-us/',
      'https://example.com/about-us/our-team.html',
      'https://example.com/contact-us.php',
      'https://example.com/services/seo-audits',
      'https://example.com/services/paid-media-management',
      'https://example.com/legacy/2011-company-brochure.pdf',
      'https://example.com/index.html'
    ].join('\n');

    $('#new-urls').value = [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
      '  <url><loc>https://example.com/</loc></url>',
      '  <url><loc>https://example.com/guides/technical-seo-guide</loc></url>',
      '  <url><loc>https://example.com/guides/ppc-basics-for-beginners</loc></url>',
      '  <url><loc>https://example.com/guides/content-strategy-template</loc></url>',
      '  <url><loc>https://example.com/shop/blue-widget-pro</loc></url>',
      '  <url><loc>https://example.com/shop/red-widget-mini</loc></url>',
      '  <url><loc>https://example.com/about</loc></url>',
      '  <url><loc>https://example.com/about/team</loc></url>',
      '  <url><loc>https://example.com/contact</loc></url>',
      '  <url><loc>https://example.com/what-we-do/seo-audits</loc></url>',
      '  <url><loc>https://example.com/what-we-do/paid-media-management</loc></url>',
      '</urlset>'
    ].join('\n');

    countUrls('old'); countUrls('new');
    TS.toast('Sample migration loaded — hit "Match URLs"');
  });
})();
