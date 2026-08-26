/* ==========================================================================
   Cookie Consent Banner Generator — UI layer
   The preview runs the real generated markup and CSS, not a mockup, so what
   you see is what the snippet produces.
   ========================================================================== */
(function () {
  'use strict';

  var TOOL = 'consent-banner';
  var $ = TS.$;
  var cfg = TS.consent.defaults();

  var FIELDS = {
    title: '#c-title', message: '#c-message', acceptText: '#c-accept',
    rejectText: '#c-reject', settingsText: '#c-settings', saveText: '#c-save',
    policyUrl: '#c-policy-url', policyText: '#c-policy-text',
    layout: '#c-layout', position: '#c-position', theme: '#c-theme',
    accent: '#c-accent', radius: '#c-radius', reshowDays: '#c-reshow'
  };

  /* ---------- categories ------------------------------------------------- */

  TS.consent.CATEGORIES.forEach(function (c) {
    var wrap = TS.el('label', { class: 'hint',
      style: 'display:flex;gap:7px;align-items:flex-start;margin:0 0 7px' });
    var cb = TS.el('input', { type: 'checkbox', style: 'width:auto;margin-top:3px' });
    cb.checked = c.locked || cfg.categories.indexOf(c.id) !== -1;
    cb.disabled = !!c.locked;
    cb.addEventListener('change', function () {
      cfg.categories = TS.consent.CATEGORIES.filter(function (x) {
        return !x.locked && TS.$('#cat-' + x.id).checked;
      }).map(function (x) { return x.id; });
      refresh();
    });
    cb.id = 'cat-' + c.id;
    wrap.appendChild(cb);
    wrap.appendChild(TS.el('span', { html:
      '<strong>' + TS.consent.escHtml(c.label) + (c.locked ? ' (always on)' : '') + '</strong> — ' +
      TS.consent.escHtml(c.desc) }));
    $('#c-categories').appendChild(wrap);
  });

  /* ---------- populate + bind ---------------------------------------------- */

  Object.keys(FIELDS).forEach(function (key) {
    var el = $(FIELDS[key]);
    if (!el) return;
    el.value = cfg[key];
    el.addEventListener('input', function () {
      cfg[key] = el.type === 'number' ? Number(el.value) : el.value;
      refresh();
    });
    el.addEventListener('change', function () {
      cfg[key] = el.type === 'number' ? Number(el.value) : el.value;
      refresh();
    });
  });

  [['#c-reject-btn', 'showRejectButton'], ['#c-gcm', 'gcm'], ['#c-gpc', 'respectGpc']]
    .forEach(function (pair) {
      var el = $(pair[0]);
      el.checked = cfg[pair[1]];
      el.addEventListener('change', function () { cfg[pair[1]] = el.checked; refresh(); });
    });

  /* ---------- live preview -------------------------------------------------- */

  function optional() {
    return TS.consent.CATEGORIES.filter(function (c) {
      return !c.locked && cfg.categories.indexOf(c.id) !== -1;
    });
  }

  function renderPreview() {
    var mount = $('#cb-mount');
    mount.innerHTML = '';

    var style = TS.el('style', { text: TS.consent.css(cfg) });
    mount.appendChild(style);

    var banner = TS.el('div', { id: 'tsc-banner', role: 'dialog',
      'aria-label': cfg.title || 'Cookie consent' });
    banner.innerHTML = TS.consent.markup(cfg, optional());
    mount.appendChild(banner);

    // Wire the preview's buttons so the panel and choices are genuinely testable.
    var panel = banner.querySelector('[data-tsc=panel]');
    var settings = banner.querySelector('[data-tsc=settings]');
    if (settings && panel) {
      settings.onclick = function () {
        var open = panel.style.display === 'block';
        panel.style.display = open ? 'none' : 'block';
        settings.setAttribute('aria-expanded', String(!open));
      };
    }
    var accept = banner.querySelector('[data-tsc=accept]');
    if (accept) accept.onclick = function () { dismiss('accepted everything'); };
    var reject = banner.querySelector('[data-tsc=reject]');
    if (reject) reject.onclick = function () { dismiss('rejected everything but essentials'); };
    var save = banner.querySelector('[data-tsc=save]');
    if (save) save.onclick = function () {
      var picked = optional().filter(function (c) {
        var box = banner.querySelector('input[data-cat="' + c.id + '"]');
        return box && box.checked;
      }).map(function (c) { return c.label.toLowerCase(); });
      dismiss(picked.length ? 'allowed ' + picked.join(' and ') : 'allowed only essentials');
    };

    $('#cb-state').textContent = '';
  }

  function dismiss(what) {
    $('#cb-mount').innerHTML = '';
    $('#cb-state').textContent = 'Visitor ' + what + '. The banner would not show again for ' +
      cfg.reshowDays + ' days.';
  }

  $('#btn-replay').addEventListener('click', renderPreview);

  /* ---------- code output ---------------------------------------------------- */

  function refresh() {
    // A layout with no position control should not pretend to have one.
    $('#c-position').disabled = cfg.layout === 'modal';

    renderPreview();

    var code = TS.consent.generate(cfg);
    $('#code-out').textContent = code;
    $('#usage-out').textContent = TS.consent.usageExample(cfg);
    $('#code-size').textContent = (new Blob([code]).size / 1024).toFixed(1) +
      ' KB, no dependencies, nothing loaded from this site';

    TS.renderRecs($('#rec-slot'), {
      tool: TOOL, placement: 'code-generated',
      title: 'When a snippet is not enough',
      intro: 'This blocks tags and records the choice in the browser. What it cannot give you is a ' +
             'server-side consent log you can produce for a regulator, an automatic scan of what ' +
             'your site actually sets, or IAB TCF support for programmatic inventory.',
      limit: 2
    });
    TS.mountDisclosure($('#disclosure-slot'), TS.recs[TOOL]);
  }

  $('#btn-copy-code').addEventListener('click', function () {
    TS.copy($('#code-out').textContent, 'Banner code copied');
  });
  $('#btn-download-code').addEventListener('click', function () {
    TS.download('consent-banner.html', $('#code-out').textContent, 'text/html');
  });
  $('#btn-copy-usage').addEventListener('click', function () {
    TS.copy($('#usage-out').textContent, 'Example copied');
  });

  refresh();
})();
