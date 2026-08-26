/* ==========================================================================
   White-Label Client Report Builder — UI layer
   ========================================================================== */
(function () {
  'use strict';

  var TOOL = 'report-builder';
  var $ = TS.$;
  var state = { datasets: [], logo: null };

  /* ---------- file intake ------------------------------------------------ */

  function showError(msg) {
    var box = $('#error');
    box.textContent = msg || '';
    box.classList.toggle('hidden', !msg);
  }

  function addFiles(fileList) {
    var files = Array.prototype.slice.call(fileList).slice(0, 8);
    showError('');
    var errors = [];

    Promise.all(files.map(function (f) {
      return TS.readFile(f).then(function (text) {
        var d = TS.report.ingest(text, f.name);
        if (d.error) { errors.push(d.error); return null; }
        return d;
      }).catch(function (e) { errors.push(f.name + ': ' + e.message); return null; });
    })).then(function (results) {
      results.filter(Boolean).forEach(function (d) { state.datasets.push(d); });
      if (errors.length) showError(errors.join(' '));
      renderFileList();
      build();
    });
  }

  TS.wireDropzone($('#drop'), $('#file'), function () {});
  $('#file').addEventListener('change', function () {
    if (this.files && this.files.length) addFiles(this.files);
    this.value = '';
  });
  $('#drop').addEventListener('drop', function (e) {
    if (e.dataTransfer && e.dataTransfer.files.length) addFiles(e.dataTransfer.files);
  });

  $('#btn-clear').addEventListener('click', function () {
    state.datasets = [];
    renderFileList();
    build();
  });

  function renderFileList() {
    var box = $('#files');
    box.innerHTML = '';
    if (!state.datasets.length) return;

    state.datasets.forEach(function (d, i) {
      var row = TS.el('div', { class: 'callout', style: 'display:flex;gap:12px;align-items:center;margin-bottom:8px' });
      row.appendChild(TS.el('span', { style: 'flex:1;min-width:0', html:
        '<strong>' + TS.chart.esc(d.name) + '</strong> — ' +
        (d.kind === 'timeseries' ? 'trend over time' : 'breakdown by ' + TS.chart.esc(d.dimension || 'category')) +
        ', ' + d.rowCount + ' rows, ' + d.metrics.length + ' metrics (' +
        d.metrics.map(function (m) { return TS.chart.esc(m.label); }).join(', ') + ')' }));
      var rm = TS.el('button', { class: 'btn btn-secondary btn-sm', type: 'button', text: 'Remove' });
      rm.addEventListener('click', function () {
        state.datasets.splice(i, 1);
        renderFileList();
        build();
      });
      row.appendChild(rm);
      box.appendChild(row);
    });
  }

  /* ---------- logo ------------------------------------------------------- */

  $('#in-logo').addEventListener('change', function () {
    var f = this.files && this.files[0];
    if (!f) return;
    if (f.size > 2 * 1024 * 1024) return showError('That logo is over 2 MB — use a smaller image.');
    var fr = new FileReader();
    fr.onload = function () { state.logo = fr.result; build(); };
    fr.readAsDataURL(f);
  });

  /* ---------- build the report ------------------------------------------- */

  ['#in-client', '#in-title', '#in-period', '#in-agency', '#in-notes']
    .forEach(function (s) { $(s).addEventListener('input', build); });
  $('#in-color').addEventListener('input', build);
  $('#btn-refresh').addEventListener('click', build);
  $('#btn-print').addEventListener('click', function () {
    if (!state.datasets.length) return TS.toast('Add a CSV export first');
    window.print();
  });

  function build() {
    var box = $('#report');
    var brand = $('#in-color').value || '#4f46e5';
    box.style.setProperty('--brand', brand);
    box.innerHTML = '';

    if (!state.datasets.length) {
      box.appendChild(TS.el('p', { class: 'muted center', style: 'padding:50px 0;margin:0',
        text: 'Add a CSV export above and the report builds itself here.' }));
      $('#rec-slot') && ($('#rec-slot').innerHTML = '');
      return;
    }

    box.appendChild(cover(brand));

    var overall = kpiSection();
    if (overall) box.appendChild(overall);

    var notes = $('#in-notes').value.trim();
    if (notes) {
      var n = TS.el('div', { class: 'rpt-section' });
      n.appendChild(TS.el('h2', { text: 'Summary' }));
      notes.split(/\n{2,}/).forEach(function (p) {
        n.appendChild(TS.el('p', { style: 'font-size:.9rem;line-height:1.65;margin:10px 0 0 15px', text: p }));
      });
      box.appendChild(n);
    }

    state.datasets.forEach(function (d) { box.appendChild(section(d)); });

    box.appendChild(footer());
    renderRecs();
  }

  function cover(brand) {
    var c = TS.el('div', { class: 'rpt-cover' });
    if (state.logo) c.appendChild(TS.el('img', { class: 'rpt-logo', src: state.logo, alt: '' }));

    var t = TS.el('div', { style: 'flex:1;min-width:220px' });
    t.appendChild(TS.el('h1', { style: 'color:' + brand,
      text: $('#in-title').value.trim() || 'Performance Report' }));

    var bits = [];
    if ($('#in-client').value.trim()) bits.push('Prepared for ' + $('#in-client').value.trim());
    if ($('#in-period').value.trim()) bits.push($('#in-period').value.trim());
    else {
      var ranges = state.datasets.filter(function (d) { return d.dateRange; });
      if (ranges.length) {
        bits.push(TS.report.longDate(ranges[0].dateRange.from) + ' – ' +
                  TS.report.longDate(ranges[0].dateRange.to));
      }
    }
    t.appendChild(TS.el('p', { class: 'sub', text: bits.join('  ·  ') }));
    c.appendChild(t);
    return c;
  }

  /* Headline KPIs, taken from the first timeseries dataset if there is one. */
  function kpiSection() {
    var d = state.datasets.filter(function (x) { return x.kind === 'timeseries'; })[0]
         || state.datasets[0];
    if (!d) return null;

    var wrap = TS.el('div', { class: 'rpt-section' });
    wrap.appendChild(TS.el('h2', { text: 'Headline numbers' }));
    wrap.appendChild(TS.el('p', { class: 'sub',
      text: d.kind === 'timeseries'
        ? 'Totals across ' + d.rowCount + ' days. Rates are averaged, not summed.'
        : 'Totals across ' + d.rowCount + ' rows.' }));

    var grid = TS.el('div', { class: 'rpt-kpis' });
    d.metrics.slice(0, 5).forEach(function (m) {
      grid.appendChild(TS.el('div', { class: 'rpt-kpi' }, [
        TS.el('div', { class: 'k', text: m.label }),
        TS.el('div', { class: 'v', text: TS.report.format(d.totals[m.label], m.fmt) })
      ]));
    });
    wrap.appendChild(grid);
    return wrap;
  }

  function section(d) {
    var wrap = TS.el('div', { class: 'rpt-section' });
    var countMetrics = d.metrics.filter(function (m) { return m.fmt === 'num'; });
    var heading = d.kind === 'timeseries'
      ? (countMetrics.length > 1 ? 'Performance over time'
         : d.metrics[0] ? d.metrics[0].label + ' over time' : 'Trend')
      : 'Top ' + (d.dimension || 'items');
    wrap.appendChild(TS.el('h2', { text: heading }));
    wrap.appendChild(TS.el('p', { class: 'sub', text: 'Source: ' + d.name }));

    if (d.kind === 'timeseries') {
      var plotted = d.metrics.filter(function (m) { return m.fmt === 'num'; }).slice(0, 3);
      if (!plotted.length) plotted = d.metrics.slice(0, 1);

      var labels = d.rows.map(function (r) { return TS.report.shortDate(r.date); });
      var seriesFor = function (m) {
        return { name: m.label, values: d.rows.map(function (r) { return r.metrics[m.label] || 0; }) };
      };

      // Metrics of very different magnitude must not share an axis: 300 clicks
      // against 8,000 impressions flattens the smaller series into the baseline
      // and invents a correlation. A second y-axis would be worse still, so the
      // answer is small multiples — one chart each, same x, own y.
      var maxes = plotted.map(function (m) {
        return Math.max.apply(null, d.rows.map(function (r) { return r.metrics[m.label] || 0; }).concat([0]));
      });
      var positive = maxes.filter(function (v) { return v > 0; });
      var disparate = plotted.length > 1 && positive.length > 1 &&
                      Math.max.apply(null, positive) > Math.min.apply(null, positive) * 5;

      var groups = disparate ? plotted.map(function (m) { return [m]; }) : [plotted];

      groups.forEach(function (group, gi) {
        if (groups.length > 1) {
          wrap.appendChild(TS.el('h3', {
            style: 'font-size:.9rem;margin:' + (gi ? '22px' : '4px') + ' 0 2px 15px;color:#15151d',
            text: group[0].label
          }));
        } else if (group.length > 1) {
          wrap.appendChild(TS.chart.legend(group.map(function (m) { return m.label; })));
        }
        wrap.appendChild(TS.chart.line(
          { labels: labels, series: group.map(seriesFor) },
          { title: group.map(function (m) { return m.label; }).join(', '), height: groups.length > 1 ? 170 : 260 }
        ));
      });

      if (disparate) {
        wrap.appendChild(TS.el('p', { style: 'font-size:.78rem;color:#80809a;margin:8px 0 0 15px',
          text: 'Shown as separate charts because these metrics differ too much in scale to share ' +
                'one axis. They share the same date range, so the shapes are directly comparable.' }));
      }

      wrap.appendChild(table(d, d.rows.slice(-31), 'Date', function (r) {
        return TS.report.shortDate(r.date);
      }));
    } else {
      var metric = d.metrics.filter(function (m) { return m.fmt === 'num' || m.fmt === 'money'; })[0] || d.metrics[0];
      wrap.appendChild(TS.chart.bars({
        rows: d.rows.slice(0, 10).map(function (r) {
          return { label: r.label, value: r.metrics[metric.label] || 0 };
        })
      }, { metricName: metric.label, format: function (v) { return TS.report.format(v, metric.fmt); } }));

      wrap.appendChild(table(d, d.rows.slice(0, 15), d.dimension || 'Item', function (r) { return r.label; }));
    }

    return wrap;
  }

  /* Every chart ships with its table — it is both the accessible view and
     what relieves the light-mode contrast warning on the third series slot. */
  function table(d, rows, firstHeader, firstCell) {
    var t = TS.el('table', { class: 'rpt-table' });
    var thead = TS.el('thead');
    var hr = TS.el('tr');
    hr.appendChild(TS.el('th', { text: firstHeader }));
    d.metrics.forEach(function (m) { hr.appendChild(TS.el('th', { class: 'num', text: m.label })); });
    thead.appendChild(hr);
    t.appendChild(thead);

    var tb = TS.el('tbody');
    rows.forEach(function (r) {
      var tr = TS.el('tr');
      tr.appendChild(TS.el('td', { text: TS.chart.truncate(firstCell(r), 46) }));
      d.metrics.forEach(function (m) {
        tr.appendChild(TS.el('td', { class: 'num', text: TS.report.format(r.metrics[m.label], m.fmt) }));
      });
      tb.appendChild(tr);
    });

    var tr2 = TS.el('tr', { style: 'font-weight:650;background:#f4f4f8' });
    tr2.appendChild(TS.el('td', { text: d.kind === 'timeseries' ? 'Total' : 'Total (all rows)' }));
    d.metrics.forEach(function (m) {
      tr2.appendChild(TS.el('td', { class: 'num', text: TS.report.format(d.totals[m.label], m.fmt) }));
    });
    tb.appendChild(tr2);
    t.appendChild(tb);

    if (rows.length < d.rowCount) {
      var cap = TS.el('p', { style: 'font-size:.75rem;color:#80809a;margin:6px 0 0',
        text: 'Showing ' + rows.length + ' of ' + d.rowCount + ' rows; the total row covers all of them.' });
      var holder = TS.el('div');
      holder.appendChild(t);
      holder.appendChild(cap);
      return holder;
    }
    return t;
  }

  function footer() {
    var f = TS.el('div', { class: 'rpt-foot' });
    var agency = $('#in-agency').value.trim();
    f.appendChild(TS.el('span', { text: agency ? 'Prepared by ' + agency : '' }));
    f.appendChild(TS.el('span', { text: 'Generated ' + new Date().toLocaleDateString(undefined,
      { year: 'numeric', month: 'long', day: 'numeric' }) }));
    return f;
  }

  function renderRecs() {
    var slot = $('#rec-slot');
    if (!slot) {
      slot = TS.el('div', { id: 'rec-slot', class: 'no-print mt-2' });
      $('#report').parentNode.appendChild(slot);
      var disc = TS.el('div', { id: 'disclosure-slot', class: 'no-print' });
      $('#report').parentNode.appendChild(disc);
    }
    TS.renderRecs(slot, {
      tool: TOOL, placement: 'report-built',
      title: 'When exporting CSVs stops scaling',
      intro: 'You built this from ' + state.datasets.length + ' export' +
             (state.datasets.length === 1 ? '' : 's') + '. That is fine for a few clients. Past ' +
             'roughly ten, the ten minutes per report becomes a day a month, and a live ' +
             'connection to the same data sources pays for itself.',
      limit: 2
    });
    TS.mountDisclosure($('#disclosure-slot'), TS.recs[TOOL]);
  }

  /* ---------- sample ------------------------------------------------------- */

  $('#btn-sample').addEventListener('click', function () {
    var days = [], base = Date.UTC(2026, 7, 1);
    var trend = 'Date,Clicks,Impressions,CTR,Position\n';
    for (var i = 0; i < 31; i++) {
      var d = new Date(base + i * 86400000);
      var clicks = Math.round(120 + i * 4 + Math.sin(i / 2.2) * 34);
      var impr = Math.round(clicks * (32 + Math.cos(i / 3) * 5));
      trend += d.toISOString().slice(0, 10) + ',' + clicks + ',' + impr + ',' +
               ((clicks / impr) * 100).toFixed(2) + '%,' + (13.4 - i * 0.09).toFixed(1) + '\n';
      days.push(d);
    }
    var queries = 'Query,Clicks,Impressions\n' +
      [['crm software for small business', 1204, 38200], ['best crm for startups', 890, 24100],
       ['free crm software', 742, 51300], ['crm pricing comparison', 486, 12900],
       ['simple crm for agencies', 391, 9800], ['crm with email automation', 355, 8700],
       ['hubspot alternative', 288, 6200], ['crm demo', 244, 3100],
       ['salesforce alternative', 201, 5400], ['crm integrations', 176, 4900]]
      .map(function (r) { return r.join(','); }).join('\n');

    var channels = 'Session default channel group,Sessions,Total users,Conversions\n' +
      'Organic Search,12043,9800,143\nDirect,5310,4900,61\nPaid Search,3120,2800,88\n' +
      'Referral,1840,1610,22\nOrganic Social,1204,1120,9\nEmail,980,870,31';

    state.datasets = [
      TS.report.ingest(trend, 'search-console-performance.csv'),
      TS.report.ingest(queries, 'search-console-queries.csv'),
      TS.report.ingest(channels, 'ga4-channels.csv')
    ].filter(function (d) { return d && !d.error; });

    if (!$('#in-client').value) $('#in-client').value = 'Acme Corporation';
    if (!$('#in-period').value) $('#in-period').value = 'August 2026';
    if (!$('#in-agency').value) $('#in-agency').value = 'Your Agency';
    if (!$('#in-notes').value) {
      $('#in-notes').value = 'Organic clicks grew 34% month over month, driven by the ' +
        'commercial-intent pages published in July.\n\nNext month we tackle the query cluster ' +
        'around pricing comparisons, where we currently rank on page two with high impressions ' +
        'and a weak click-through rate.';
    }

    renderFileList();
    build();
    TS.toast('Sample report built');
  });
})();
