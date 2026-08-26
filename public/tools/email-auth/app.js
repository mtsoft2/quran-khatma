/* ==========================================================================
   Email Domain Auth Checker — UI layer
   ========================================================================== */
(function () {
  'use strict';

  var TOOL = 'email-auth';
  var $ = TS.$;
  var state = { result: null };

  /* ---------- the check ------------------------------------------------- */

  function showError(msg) {
    var box = $('#error');
    box.textContent = msg || '';
    box.classList.toggle('hidden', !msg);
  }

  async function check() {
    var domain = $('#in-domain').value.trim();
    if (!domain) return showError('Enter a domain to check.');
    showError('');

    var selectors = $('#in-selectors').value.split(',')
      .map(function (s) { return s.trim(); }).filter(Boolean).slice(0, 10);

    var btn = $('#btn-check');
    btn.disabled = true;
    btn.innerHTML = '<span class="spinner"></span> Checking DNS…';

    try {
      var res = await fetch('/api/tools/email-auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ domain: domain, selectors: selectors })
      });
      var data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Check failed (HTTP ' + res.status + ')');
      state.result = data;
      render(data);
      $('#results').classList.remove('hidden');
      $('#results').scrollIntoView({ behavior: 'smooth', block: 'start' });
      if (!$('#gen-domain').value) { $('#gen-domain').value = data.domain; generate(); }
    } catch (e) {
      showError(e.message || 'Could not reach the checker.');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Check domain';
    }
  }

  $('#btn-check').addEventListener('click', check);
  $('#in-domain').addEventListener('keydown', function (e) { if (e.key === 'Enter') check(); });
  $('#btn-example').addEventListener('click', function () {
    $('#in-domain').value = 'github.com';
    check();
  });

  /* ---------- rendering ---------------------------------------------------- */

  function render(d) {
    $('#grade').textContent = d.grade;
    $('#grade').className = 'grade grade-' + d.grade;
    $('#result-domain').textContent = d.domain;

    var parts = [];
    parts.push(d.spf.unknown ? 'SPF could not be checked' : d.spf.present ? 'SPF present' : 'no SPF');
    parts.push(d.validDkimCount ? d.validDkimCount + ' DKIM key' + (d.validDkimCount === 1 ? '' : 's') : 'no DKIM key found');
    parts.push(d.dmarc.unknown ? 'DMARC could not be checked'
             : d.dmarc.present ? ('DMARC p=' + ((d.dmarc.tags && d.dmarc.tags.p) || '?')) : 'no DMARC');
    parts.push(d.mx.length + ' MX record' + (d.mx.length === 1 ? '' : 's'));
    $('#result-summary').textContent = parts.join(' · ') +
      (d.cached ? ' · cached result' : '');

    // Reliability banner — never let a failed lookup masquerade as a clean bill of health.
    var rel = $('#reliability');
    rel.innerHTML = '';
    if (!d.scoreReliable) {
      rel.appendChild(TS.el('div', { class: 'callout callout-warn', text:
        'Some DNS lookups failed (' + d.lookupErrors.map(function (e) { return e.what + ': ' + e.code; }).join(', ') +
        '), so this grade is incomplete. A failed lookup is not the same as a missing record — ' +
        'run the check again in a moment.' }));
    }

    renderChecks(d);
    renderDetail(d);
    renderRecs(d);
  }

  var ICON = { pass: '✓', fail: '✕', warn: '⚠', unknown: '?' };

  function renderChecks(d) {
    var box = $('#checks');
    box.innerHTML = '';

    function row(state, name, summary, issues) {
      var wrap = TS.el('div', { class: 'check-row' });
      var colour = state === 'pass' ? 'var(--ok)' : state === 'fail' ? 'var(--danger)'
                 : state === 'warn' ? 'var(--warn)' : 'var(--text-faint)';
      wrap.appendChild(TS.el('div', { class: 'check-icon', style: 'color:' + colour, text: ICON[state] }));
      var body = TS.el('div', { class: 'check-body' });
      body.appendChild(TS.el('h3', { text: name }));
      body.appendChild(TS.el('p', { text: summary }));
      (issues || []).forEach(function (i) {
        var c = i.level === 'error' ? 'callout-danger' : i.level === 'warn' ? 'callout-warn'
              : i.level === 'ok' ? 'callout-ok' : '';
        body.appendChild(TS.el('div', { class: 'callout ' + c, style: 'margin-top:8px;font-size:.85rem',
                                        text: i.text }));
      });
      wrap.appendChild(body);
      box.appendChild(wrap);
    }

    // SPF
    var spfState = d.spf.unknown ? 'unknown'
      : !d.spf.present ? 'fail'
      : (d.spf.all === '-' || d.spf.all === '~') && d.spf.lookups <= 10 ? 'pass' : 'warn';
    row(spfState, 'SPF',
      d.spf.unknown ? 'The lookup failed, so this is unknown.'
        : d.spf.present ? ('Policy "' + d.spf.all + 'all" with ' + d.spf.lookups + ' of 10 permitted DNS lookups.')
        : 'No SPF record published.',
      d.spf.issues);

    // DKIM
    var dkimState = d.wildcardDkim ? 'warn' : d.validDkimCount ? 'pass' : 'warn';
    row(dkimState, 'DKIM',
      d.wildcardDkim ? 'This domain answers every selector with the same wildcard record.'
        : d.validDkimCount ? (d.validDkimCount + ' working key found across ' + d.selectorsTried + ' selectors probed: ' +
            d.dkim.filter(function (k) { return !k.revoked; }).map(function (k) { return k.selector; }).join(', '))
        : 'No key found on ' + d.selectorsTried + ' common selectors.',
      d.dkimIssues);

    // DMARC
    var pol = ((d.dmarc.tags && d.dmarc.tags.p) || '').toLowerCase();
    var dmarcState = d.dmarc.unknown ? 'unknown' : !d.dmarc.present ? 'fail'
      : pol === 'reject' ? 'pass' : 'warn';
    row(dmarcState, 'DMARC',
      d.dmarc.unknown ? 'The lookup failed, so this is unknown.'
        : d.dmarc.present ? ('Policy p=' + (pol || '?') +
            (d.dmarc.tags.rua ? ', reports going to ' + d.dmarc.tags.rua : ', no report address set'))
        : 'No DMARC record published — this domain can be spoofed freely.',
      d.dmarc.issues);

    // MX
    row(d.mx.length ? 'pass' : 'warn', 'MX',
      d.mx.length ? (d.mx.length + ' mail server' + (d.mx.length === 1 ? '' : 's') + ': ' +
                     d.mx.slice(0, 3).map(function (m) { return m.exchange; }).join(', '))
                  : 'No MX records — this domain cannot receive mail.',
      d.mx.length ? [] : [{ level: 'info', text: 'Fine for a send-only domain, but worth confirming it is deliberate.' }]);
  }

  function renderDetail(d) {
    var box = $('#detail');
    box.innerHTML = '';

    function section(title, rows) {
      if (!rows.length) return;
      box.appendChild(TS.el('h3', { style: 'margin-top:18px;font-size:.9rem', text: title }));
      rows.forEach(function (r) { box.appendChild(TS.el('div', { class: 'record', text: r })); });
    }

    if (d.spf.record) section('SPF', [d.spf.record]);
    if (d.dmarc.record) section('DMARC', [d.dmarc.record]);
    if (d.dkim && d.dkim.length) {
      section('DKIM keys found', d.dkim.map(function (k) {
        return k.selector + '._domainkey  (' + k.provider + ')' +
               (k.revoked ? '  — REVOKED, empty key' : k.weakKey ? '  — 1024-bit' : '') +
               '\n' + k.record.slice(0, 180) + (k.record.length > 180 ? '…' : '');
      }));
    }
    section('MX', d.mx.map(function (m) { return m.priority + '  ' + m.exchange; }));
    section('Nameservers', d.ns || []);
    if (d.bimi && d.bimi.present) section('BIMI', d.bimi.records);
    if (d.mtaSts && d.mtaSts.present) section('MTA-STS', d.mtaSts.records);

    box.appendChild(TS.el('p', { class: 'hint mt-2', text:
      'Checked ' + new Date(d.checkedAt).toLocaleString() + ' · ' + d.selectorsTried +
      ' DKIM selectors probed · DNSSEC not checked (' + d.dnssec.reason + ')' }));
  }

  function renderRecs(d) {
    // Only recommend when something is actually wrong — the finding is the reason.
    var problems = [];
    if (!d.spf.present && !d.spf.unknown) problems.push('no SPF record');
    if (!d.dmarc.present && !d.dmarc.unknown) problems.push('no DMARC record');
    else if (d.dmarc.present && ((d.dmarc.tags && d.dmarc.tags.p) || '').toLowerCase() === 'none') {
      problems.push('DMARC set to monitor-only');
    }
    if (d.dmarc.present && d.dmarc.tags && !d.dmarc.tags.rua) problems.push('no DMARC report address');
    if (!d.validDkimCount && !d.wildcardDkim) problems.push('no DKIM key found');

    if (!problems.length) {
      $('#rec-slot').innerHTML = '';
      $('#disclosure-slot').innerHTML = '';
      return;
    }

    TS.renderRecs($('#rec-slot'), {
      tool: TOOL, placement: 'failing-records',
      title: 'Close the gap this leaves open',
      intro: d.domain + ' has ' + problems.join(', ') + '. Until that is fixed, anyone can send ' +
             'mail that appears to come from this domain — and the reports that tell you who is ' +
             'already doing it only arrive once DMARC is publishing them.',
      limit: 2
    });
    TS.mountDisclosure($('#disclosure-slot'), TS.recs[TOOL]);
  }

  /* ---------- DMARC generator ------------------------------------------------ */

  function generate() {
    var domain = ($('#gen-domain').value || 'yourdomain.com').trim().toLowerCase();
    var policy = $('#gen-policy').value;
    var rua = $('#gen-rua').value.trim();
    var sp = $('#gen-sp').value;
    var pct = Number($('#gen-pct').value);
    var align = $('#gen-align').value;

    var parts = ['v=DMARC1', 'p=' + policy];
    if (sp) parts.push('sp=' + sp);
    if (rua) parts.push('rua=mailto:' + rua.replace(/[^\w.@+-]/g, ''));
    if (pct >= 1 && pct < 100) parts.push('pct=' + Math.round(pct));
    if (align === 's') { parts.push('adkim=s'); parts.push('aspf=s'); }

    $('#gen-host').textContent = '_dmarc.' + domain;
    $('#gen-value').textContent = parts.join('; ');
  }

  ['#gen-domain', '#gen-policy', '#gen-rua', '#gen-sp', '#gen-pct', '#gen-align']
    .forEach(function (s) { $(s).addEventListener('input', generate); });
  $('#gen-policy').addEventListener('change', generate);
  $('#gen-sp').addEventListener('change', generate);
  $('#gen-align').addEventListener('change', generate);

  $('#btn-copy-dmarc').addEventListener('click', function () {
    TS.copy($('#gen-value').textContent, 'DMARC record copied');
  });

  generate();
})();
