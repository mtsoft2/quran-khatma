/* ==========================================================================
   Technical SEO Crawler — UI layer
   ========================================================================== */
(function () {
  'use strict';

  var TOOL = 'seo-crawler';
  var $ = TS.$;
  var state = { report: null, sev: 'all' };

  function showError(msg) {
    var box = $('#error');
    box.textContent = msg || '';
    box.classList.toggle('hidden', !msg);
  }

  /* ---------- run the crawl --------------------------------------------- */

  async function crawl() {
    var url = $('#in-url').value.trim();
    if (!url) return showError('Enter a URL to crawl.');
    if (!/^https?:\/\//i.test(url)) url = 'https://' + url;
    showError('');

    var btn = $('#btn-crawl');
    btn.disabled = true;
    btn.innerHTML = '<span class="spinner"></span> Crawling…';

    try {
      var res = await fetch('/api/tools/crawl', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: url, maxPages: Number($('#in-max').value) })
      });
      var data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Crawl failed (HTTP ' + res.status + ')');
      if (data.error) throw new Error(data.error);

      state.report = data;
      render(data);
      $('#results').classList.remove('hidden');
      $('#results').scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch (e) {
      showError(e.message || 'Could not reach the crawler.');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Crawl site';
    }
  }

  $('#btn-crawl').addEventListener('click', crawl);
  $('#in-url').addEventListener('keydown', function (e) { if (e.key === 'Enter') crawl(); });

  /* ---------- rendering --------------------------------------------------- */

  function render(r) {
    var band = r.score >= 90 ? 'A' : r.score >= 75 ? 'B' : r.score >= 55 ? 'C' : r.score >= 35 ? 'D' : 'F';
    $('#score').textContent = r.score;
    $('#score').className = 'grade grade-' + band;
    $('#score').style.fontSize = '1.6rem';

    $('#result-origin').textContent = r.origin;
    $('#result-summary').textContent =
      r.pagesCrawled + ' pages crawled in ' + (r.elapsedMs / 1000).toFixed(1) + 's · ' +
      r.counts.error + ' errors, ' + r.counts.warn + ' warnings, ' + r.counts.info + ' notices' +
      (r.robotsFound ? ' · robots.txt respected (' + r.robotsRuleCount + ' rules)' : ' · no robots.txt found') +
      (r.cached ? ' · cached result' : '');

    // Be explicit when the crawl was cut short — a partial crawl is not a clean bill of health.
    var partial = $('#partial');
    partial.innerHTML = '';
    if (r.budgetHit || r.queueRemaining > 0) {
      partial.appendChild(TS.el('div', { class: 'callout callout-warn', text:
        r.budgetHit
          ? 'The 25-second budget ran out before the crawl finished, with ' + r.queueRemaining +
            ' URLs still queued. These findings cover only the pages reached.'
          : 'Stopped at the ' + r.maxPages + '-page limit with ' + r.queueRemaining +
            ' URLs still queued. Raise the limit or crawl a subsection for fuller coverage.' }));
    }

    $('#stats').innerHTML = '';
    [
      ['Pages crawled', TS.fmt.num(r.pagesCrawled), ''],
      ['Errors', TS.fmt.num(r.counts.error), r.counts.error ? 'danger' : 'ok'],
      ['Warnings', TS.fmt.num(r.counts.warn), r.counts.warn ? 'danger' : ''],
      ['Notices', TS.fmt.num(r.counts.info), ''],
      ['Links checked', TS.fmt.num(r.linksChecked), '']
    ].forEach(function (x) {
      $('#stats').appendChild(TS.el('div', { class: 'stat ' + x[2] }, [
        TS.el('div', { class: 'k', text: x[0] }),
        TS.el('div', { class: 'v', text: x[1] })
      ]));
    });

    renderIssues();
    renderPages(r);

    if (r.counts.error + r.counts.warn > 0) {
      var headline = r.issues.filter(function (i) { return i.severity === 'error'; })[0]
                  || r.issues[0];
      TS.renderRecs($('#rec-slot'), {
        tool: TOOL, placement: 'crawl-findings',
        title: 'Going further than 50 pages',
        intro: r.origin + ' has ' + r.counts.error + ' errors and ' + r.counts.warn +
               ' warnings across just ' + r.pagesCrawled + ' pages' +
               (headline ? ', starting with ' + headline.message.toLowerCase() : '') +
               '. Template problems repeat, so the real count across the whole site is usually ' +
               'a multiple of this.',
        limit: 2
      });
      TS.mountDisclosure($('#disclosure-slot'), TS.recs[TOOL]);
    } else {
      $('#rec-slot').innerHTML = '';
      $('#disclosure-slot').innerHTML = '';
    }
  }

  var SEV_LABEL = { error: 'Error', warn: 'Warning', info: 'Notice' };

  function renderIssues() {
    var r = state.report;
    var list = r.issues.filter(function (i) { return state.sev === 'all' || i.severity === state.sev; });
    var box = $('#issues');
    box.innerHTML = '';

    if (!list.length) {
      box.appendChild(TS.el('div', { class: 'callout callout-ok',
        text: state.sev === 'all' ? 'Nothing flagged on the pages crawled.'
                                  : 'No ' + SEV_LABEL[state.sev].toLowerCase() + 's found.' }));
    }

    list.forEach(function (i) {
      var el = TS.el('div', { class: 'issue ' + i.severity });
      var h = TS.el('h3', {});
      var colour = i.severity === 'error' ? 'var(--danger)' : i.severity === 'warn' ? 'var(--warn)' : 'var(--text-faint)';
      h.appendChild(TS.el('span', { style: 'color:' + colour + ';font-size:.72rem;font-weight:700;text-transform:uppercase;letter-spacing:.05em',
                                    text: SEV_LABEL[i.severity] }));
      h.appendChild(TS.el('span', { text: i.message }));
      el.appendChild(h);
      el.appendChild(TS.el('p', { class: 'help', text: i.help }));

      var det = TS.el('details', {});
      det.appendChild(TS.el('summary', { text: 'Show the ' + Math.min(i.urls.length, 50) +
        (i.count > i.urls.length ? ' of ' + i.count : '') + ' affected' }));
      var ul = TS.el('ul', {});
      i.urls.forEach(function (u) { ul.appendChild(TS.el('li', { text: u })); });
      det.appendChild(ul);
      el.appendChild(det);

      box.appendChild(el);
    });

    $('#issue-count').textContent = list.length + ' of ' + r.issues.length + ' issue types';
  }

  TS.$$('.sev-filter').forEach(function (b) {
    b.addEventListener('click', function () {
      state.sev = b.getAttribute('data-sev');
      TS.$$('.sev-filter').forEach(function (x) {
        x.className = 'btn btn-sm sev-filter' + (x === b ? '' : ' btn-secondary');
      });
      renderIssues();
    });
  });

  function renderPages(r) {
    var body = $('#pages');
    body.innerHTML = '';
    r.pages.forEach(function (p) {
      var tr = TS.el('tr', { class: (p.status >= 400 || p.status === 0) ? 'row-waste' : '' });
      tr.appendChild(TS.el('td', { class: 'term', text: p.url.replace(r.origin, '') || '/' }));
      tr.appendChild(TS.el('td', { class: 'num', text: p.status || 'err' }));
      tr.appendChild(TS.el('td', { class: 'term', text: p.title || '—' }));
      tr.appendChild(TS.el('td', { class: 'num', text: p.h1Count }));
      tr.appendChild(TS.el('td', { class: 'num', text: p.words === null ? '—' : TS.fmt.num(p.words) }));
      tr.appendChild(TS.el('td', { class: 'num', text: p.bytes ? Math.round(p.bytes / 1024) : '—' }));
      tr.appendChild(TS.el('td', { class: 'num', text: p.inbound }));

      var flags = [];
      if (p.noindex) flags.push('noindex');
      if (p.redirects) flags.push(p.redirects + ' redirect' + (p.redirects === 1 ? '' : 's'));
      if (!p.title) flags.push('no title');
      if (!p.description) flags.push('no description');
      if (p.imagesMissingAlt) flags.push(p.imagesMissingAlt + ' missing alt');
      tr.appendChild(TS.el('td', { class: 'term', text: flags.join(', ') || '—' }));

      body.appendChild(tr);
    });
  }

  $('#btn-csv').addEventListener('click', function () {
    var r = state.report;
    if (!r) return TS.toast('Run a crawl first');
    var rows = [['Severity', 'Issue', 'Count', 'Affected URL', 'Why it matters']];
    r.issues.forEach(function (i) {
      i.urls.forEach(function (u) { rows.push([i.severity, i.message, i.count, u, i.help]); });
    });
    TS.download('seo-crawl-issues.csv', TS.csv.stringify(rows), 'text/csv');
  });
})();
