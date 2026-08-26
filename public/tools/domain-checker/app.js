/* ==========================================================================
   Bulk Domain Availability Checker — UI layer
   ========================================================================== */
(function () {
  'use strict';

  var TOOL = 'domain-checker';
  var $ = TS.$;
  var DEFAULT_TLDS = ['com', 'net', 'org', 'io', 'co', 'ai', 'app', 'dev', 'xyz', 'biz'];
  var CHECKED_BY_DEFAULT = ['com', 'io', 'co', 'ai'];
  var state = { results: [] };

  /* ---------- tld checkboxes ------------------------------------------- */

  DEFAULT_TLDS.forEach(function (t) {
    var id = 'tld-' + t;
    var label = TS.el('label', { class: 'hint', style: 'display:flex;gap:5px;align-items:center;margin:0' });
    var cb = TS.el('input', { type: 'checkbox', id: id, value: t, style: 'width:auto' });
    if (CHECKED_BY_DEFAULT.indexOf(t) !== -1) cb.checked = true;
    label.appendChild(cb);
    label.appendChild(document.createTextNode('.' + t));
    $('#tld-boxes').appendChild(label);
  });

  function selectedTlds() {
    var out = TS.$$('#tld-boxes input:checked').map(function (c) { return c.value; });
    $('#in-tlds').value.split(',').forEach(function (t) {
      var clean = t.trim().toLowerCase().replace(/^\.+/, '').replace(/[^a-z0-9.-]/g, '');
      if (clean && out.indexOf(clean) === -1) out.push(clean);
    });
    return out.slice(0, 10);
  }

  function showError(msg) {
    var box = $('#error');
    box.textContent = msg || '';
    box.classList.toggle('hidden', !msg);
  }

  /* ---------- the check --------------------------------------------------- */

  async function check() {
    var names = $('#in-names').value.split(/[\n,]/)
      .map(function (n) { return n.trim(); }).filter(Boolean).slice(0, 20);
    var tlds = selectedTlds();

    if (!names.length) return showError('Add at least one name to check.');
    if (!tlds.length) return showError('Pick at least one extension.');
    showError('');

    var btn = $('#btn-check');
    btn.disabled = true;
    btn.innerHTML = '<span class="spinner"></span> Querying registries…';

    try {
      var res = await fetch('/api/tools/domains', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ names: names, tlds: tlds })
      });
      var data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Check failed (HTTP ' + res.status + ')');
      if (data.error) throw new Error(data.error);

      state.results = data.results || [];
      render(data);
      $('#results').classList.remove('hidden');
      $('#results').scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch (e) {
      showError(e.message || 'Could not reach the checker.');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Check availability';
    }
  }

  $('#btn-check').addEventListener('click', check);

  $('#btn-sample').addEventListener('click', function () {
    $('#in-names').value = ['nimbusledger', 'ledgernimbus', 'getnimbus', 'trynimbus', 'nimbusbooks']
      .join('\n');
    check();
  });

  /* ---------- rendering ----------------------------------------------------- */

  function render(data) {
    var s = data.summary || {};
    $('#stats').innerHTML = '';
    [
      ['Checked', TS.fmt.num(data.checked || 0), ''],
      ['Available', TS.fmt.num(s.available || 0), s.available ? 'ok' : ''],
      ['Taken', TS.fmt.num(s.registered || 0), ''],
      ["Can't check", TS.fmt.num(s.unsupported || 0), ''],
      ['Errors', TS.fmt.num(s.error || 0), s.error ? 'danger' : '']
    ].forEach(function (x) {
      $('#stats').appendChild(TS.el('div', { class: 'stat ' + x[2] }, [
        TS.el('div', { class: 'k', text: x[0] }),
        TS.el('div', { class: 'v', text: x[1] })
      ]));
    });

    var note = $('#note');
    if (data.truncatedNote) {
      note.textContent = data.truncatedNote;
      note.classList.remove('hidden');
    } else {
      note.classList.add('hidden');
    }

    renderRows();

    var available = state.results.filter(function (r) { return r.status === 'available'; });
    if (available.length) {
      TS.renderRecs($('#rec-slot'), {
        tool: TOOL, placement: 'available-domains',
        title: 'Register before you announce',
        intro: available.length + ' of the names you checked ' + (available.length === 1 ? 'is' : 'are') +
               ' still free, starting with ' + available.slice(0, 3).map(function (r) { return r.domain; }).join(', ') +
               '. Availability is the most perishable thing on this page — a name you have told ' +
               'people about is a name someone else can register first.',
        limit: 3
      });
      TS.mountDisclosure($('#disclosure-slot'), TS.recs[TOOL]);
    } else {
      $('#rec-slot').innerHTML = '';
      $('#disclosure-slot').innerHTML = '';
    }
  }

  var LABEL = {
    available: ['Available', 'pill-exact'],
    registered: ['Taken', 'pill-low'],
    unsupported: ["Can't check", 'pill-medium'],
    error: ['Error', 'pill-medium'],
    unknown: ['Unknown', 'pill-medium']
  };

  function visible() {
    var f = $('#filter-status').value;
    return state.results.filter(function (r) {
      if (f === 'all') return true;
      return r.status === f;
    });
  }

  function fmtDate(d) {
    if (!d) return '—';
    var t = new Date(d);
    return isNaN(t) ? '—' : t.toISOString().slice(0, 10);
  }

  function renderRows() {
    var list = visible();
    var body = $('#rows');
    body.innerHTML = '';

    if (!list.length) {
      body.appendChild(TS.el('tr', {}, [
        TS.el('td', { colspan: '6', class: 'muted center', text: 'Nothing matches this filter.' })
      ]));
    }

    list.forEach(function (r) {
      var tr = TS.el('tr', {});
      tr.appendChild(TS.el('td', { class: 'mono', text: r.domain }));

      var lab = LABEL[r.status] || ['?', 'pill-medium'];
      var td = TS.el('td', {});
      td.appendChild(TS.el('span', { class: 'pill ' + lab[1], text: lab[0] }));
      tr.appendChild(td);

      tr.appendChild(TS.el('td', { text: r.registrar || (r.note ? '' : '—') }));
      tr.appendChild(TS.el('td', { text: fmtDate(r.created) }));
      tr.appendChild(TS.el('td', { text: fmtDate(r.expires) }));

      var last = TS.el('td', {});
      if (r.status === 'available') {
        // The buy link is the affiliate moment — attached to a specific free name.
        var key = TS.recs[TOOL][0];
        var a = TS.affiliates[key];
        last.appendChild(TS.el('a', {
          class: 'btn btn-sm', href: TS.affiliateUrl(key, TOOL, 'row-register'),
          target: '_blank', rel: a && a.ref ? 'sponsored nofollow noopener' : 'noopener',
          text: 'Register'
        }));
      } else if (r.note) {
        last.appendChild(TS.el('span', { class: 'hint', style: 'white-space:normal', text: r.note }));
      }
      tr.appendChild(last);

      body.appendChild(tr);
    });

    $('#table-count').textContent = 'showing ' + TS.fmt.num(list.length) + ' of ' +
      TS.fmt.num(state.results.length);
  }

  $('#filter-status').addEventListener('change', renderRows);

  $('#btn-copy').addEventListener('click', function () {
    var avail = state.results.filter(function (r) { return r.status === 'available'; })
      .map(function (r) { return r.domain; });
    if (!avail.length) return TS.toast('No available domains to copy');
    TS.copy(avail.join('\n'), 'Copied ' + avail.length + ' available domains');
  });

  $('#btn-csv').addEventListener('click', function () {
    if (!state.results.length) return TS.toast('Run a check first');
    var rows = [['Domain', 'Status', 'Registrar', 'Registered', 'Expires', 'Note']];
    state.results.forEach(function (r) {
      rows.push([r.domain, r.status, r.registrar || '', r.created || '', r.expires || '', r.note || '']);
    });
    TS.download('domain-availability.csv', TS.csv.stringify(rows), 'text/csv');
  });
})();
