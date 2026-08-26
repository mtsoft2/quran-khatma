/* ==========================================================================
   Ad Creative Previewer & Resizer — UI layer
   Everything is drawn on a canvas in the visitor's browser.
   ========================================================================== */
(function () {
  'use strict';

  var TOOL = 'ad-previewer';
  var $ = TS.$;
  var state = { img: null, focal: { x: 0.5, y: 0.5 }, enabled: {} };

  TS.placementGroups().forEach(function (g) { state.enabled[g.name] = true; });

  function showError(msg) {
    var box = $('#error');
    box.textContent = msg || '';
    box.classList.toggle('hidden', !msg);
  }

  /* ---------- intake ----------------------------------------------------- */

  TS.wireDropzone($('#drop'), $('#file'), function (file) { loadFile(file); });

  function loadFile(file) {
    showError('');
    if (!/^image\//.test(file.type)) return showError('That is not an image file.');
    if (file.size > 25 * 1024 * 1024) return showError('That image is over 25 MB — resize it first.');

    var fr = new FileReader();
    fr.onload = function () {
      var img = new Image();
      img.onload = function () {
        state.img = img;
        state.focal = { x: 0.5, y: 0.5 };
        $('#focal-img').src = img.src;
        $('#controls').classList.remove('hidden');
        $('#previews').classList.remove('hidden');
        placeDot();
        describeSource(file);
        renderAll();
        $('#controls').scrollIntoView({ behavior: 'smooth', block: 'start' });
      };
      img.onerror = function () { showError('That image could not be decoded.'); };
      img.src = fr.result;
    };
    fr.onerror = function () { showError('Could not read that file.'); };
    fr.readAsDataURL(file);
  }

  function describeSource(file) {
    var img = state.img;
    var ratio = img.width / img.height;
    var shape = Math.abs(ratio - 1) < 0.05 ? 'square'
              : ratio > 1 ? 'landscape (' + ratio.toFixed(2) + ':1)'
              : 'portrait (1:' + (1 / ratio).toFixed(2) + ')';
    // Built as nodes rather than innerHTML: the filename is user-supplied.
    var box = $('#source-info');
    box.innerHTML = '';
    box.appendChild(TS.el('strong', { text: file ? file.name : 'Test pattern' }));
    box.appendChild(document.createTextNode(
      ' — ' + img.width + '\u00d7' + img.height + ', ' + shape +
      (file ? ', ' + TS.fmt.bytes(file.size) : '') + '.'));
    if (img.width < 1080) {
      box.appendChild(TS.el('span', { class: 'crop-warn', text:
        ' This is only ' + img.width + 'px wide — it will be upscaled and look soft in the ' +
        'larger placements.' }));
    }
  }

  /* ---------- focal point ------------------------------------------------- */

  $('#focal-box').addEventListener('click', function (e) {
    var r = $('#focal-img').getBoundingClientRect();
    state.focal = {
      x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)),
      y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height))
    };
    placeDot();
    renderAll();
  });

  function placeDot() {
    var dot = $('#focal-dot');
    dot.style.left = (state.focal.x * 100) + '%';
    dot.style.top = (state.focal.y * 100) + '%';
  }

  /* ---------- platform filter --------------------------------------------- */

  TS.placementGroups().forEach(function (g) {
    var label = TS.el('label', { class: 'hint', style: 'display:flex;gap:5px;align-items:center;margin:0' });
    var cb = TS.el('input', { type: 'checkbox', style: 'width:auto' });
    cb.checked = true;
    cb.addEventListener('change', function () { state.enabled[g.name] = cb.checked; renderAll(); });
    label.appendChild(cb);
    label.appendChild(document.createTextNode(g.name));
    $('#opt-groups').appendChild(label);
  });

  ['#opt-chrome', '#opt-safe', '#opt-grid'].forEach(function (s) {
    $(s).addEventListener('change', renderAll);
  });

  /* ---------- drawing ------------------------------------------------------ */

  /** Draw the creative, cover-fitted, into a canvas context. */
  function drawCreative(ctx, p, W, H) {
    var img = state.img;
    var fit = TS.coverFit(img.width, img.height, W, H, state.focal);
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, W, H);
    ctx.drawImage(img, fit.x, fit.y, fit.w, fit.h);
    return fit;
  }

  function drawSafe(ctx, p, W, H, scale) {
    var s = p.safe;
    if (!s || (!s.t && !s.r && !s.b && !s.l)) return;
    var t = s.t * scale, r = s.r * scale, b = s.b * scale, l = s.l * scale;

    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.42)';
    if (t) ctx.fillRect(0, 0, W, t);
    if (b) ctx.fillRect(0, H - b, W, b);
    if (l) ctx.fillRect(0, t, l, H - t - b);
    if (r) ctx.fillRect(W - r, t, r, H - t - b);

    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.setLineDash([5, 4]);
    ctx.lineWidth = 1;
    ctx.strokeRect(l + 0.5, t + 0.5, W - l - r - 1, H - t - b - 1);
    ctx.restore();
  }

  function drawGrid(ctx, W, H) {
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.28)';
    ctx.lineWidth = 1;
    [1, 2].forEach(function (i) {
      ctx.beginPath(); ctx.moveTo((W / 3) * i, 0); ctx.lineTo((W / 3) * i, H); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, (H / 3) * i); ctx.lineTo(W, (H / 3) * i); ctx.stroke();
    });
    ctx.restore();
  }

  /* Platform interface, drawn in proportion so it reads at any preview size. */
  function drawChrome(ctx, p, W, H) {
    var u = Math.min(W, H) / 100;      // proportional unit
    ctx.save();

    function avatar(x, y, r) {
      ctx.fillStyle = 'rgba(255,255,255,0.9)';
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    }
    function pill(x, y, w, h, alpha) {
      ctx.fillStyle = 'rgba(255,255,255,' + (alpha || 0.8) + ')';
      ctx.beginPath();
      var r = h / 2;
      ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y);
      ctx.arc(x + w - r, y + r, r, -Math.PI / 2, Math.PI / 2);
      ctx.lineTo(x + r, y + h); ctx.arc(x + r, y + r, r, Math.PI / 2, -Math.PI / 2);
      ctx.fill();
    }
    function shade(x, y, w, h, from, to) {
      var g = ctx.createLinearGradient(0, y, 0, y + h);
      g.addColorStop(0, from); g.addColorStop(1, to);
      ctx.fillStyle = g; ctx.fillRect(x, y, w, h);
    }
    function rail(cx, startY, count, gap) {
      for (var i = 0; i < count; i++) {
        avatar(cx, startY + i * gap, u * 2.2);
      }
    }

    if (p.chrome === 'story' || p.chrome === 'tiktok') {
      shade(0, 0, W, u * 22, 'rgba(0,0,0,0.55)', 'rgba(0,0,0,0)');
      shade(0, H - u * 30, W, u * 30, 'rgba(0,0,0,0)', 'rgba(0,0,0,0.65)');

      if (p.chrome === 'story') {
        // progress bar + profile row
        ctx.fillStyle = 'rgba(255,255,255,0.35)';
        ctx.fillRect(u * 3, u * 4, W - u * 6, u * 0.6);
        ctx.fillStyle = 'rgba(255,255,255,0.95)';
        ctx.fillRect(u * 3, u * 4, (W - u * 6) * 0.4, u * 0.6);
        avatar(u * 6.5, u * 10, u * 3);
        pill(u * 11, u * 8.4, u * 26, u * 3.2, 0.85);
        pill(u * 6, H - u * 14, W - u * 12, u * 7, 0.22);
        pill(W / 2 - u * 16, H - u * 24, u * 32, u * 6, 0.9);
      } else {
        // tiktok: caption block bottom-left, action rail bottom-right
        pill(u * 5, H - u * 40, u * 30, u * 3, 0.85);
        pill(u * 5, H - u * 34, u * 55, u * 2.6, 0.6);
        pill(u * 5, H - u * 29, u * 42, u * 2.6, 0.6);
        pill(u * 5, H - u * 20, u * 34, u * 5, 0.25);
        rail(W - u * 9, H - u * 46, 5, u * 9);
      }
    } else if (p.chrome === 'ig-feed' || p.chrome === 'fb-feed' || p.chrome === 'li-feed') {
      shade(0, 0, W, u * 14, 'rgba(0,0,0,0.5)', 'rgba(0,0,0,0)');
      avatar(u * 6, u * 7, u * 3.4);
      pill(u * 11, u * 5.4, u * 24, u * 3, 0.85);
      shade(0, H - u * 16, W, u * 16, 'rgba(0,0,0,0)', 'rgba(0,0,0,0.5)');
      pill(u * 5, H - u * 10, u * 40, u * 2.8, 0.7);
      pill(u * 5, H - u * 6, u * 55, u * 2.4, 0.5);
    } else if (p.chrome === 'yt-thumb') {
      // duration badge, bottom right — the classic thumbnail collision
      var bw = u * 13, bh = u * 7;
      ctx.fillStyle = 'rgba(0,0,0,0.85)';
      ctx.fillRect(W - bw - u * 3, H - bh - u * 3, bw, bh);
      ctx.fillStyle = '#fff';
      ctx.font = '600 ' + (u * 4.2) + 'px system-ui, sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('12:34', W - bw / 2 - u * 3, H - bh / 2 - u * 3);
    } else if (p.chrome === 'x-feed' || p.chrome === 'pin') {
      shade(0, H - u * 14, W, u * 14, 'rgba(0,0,0,0)', 'rgba(0,0,0,0.45)');
      pill(u * 4, H - u * 9, u * 34, u * 3, 0.7);
    }

    ctx.restore();
  }

  /* ---------- previews ------------------------------------------------------ */

  function renderAll() {
    if (!state.img) return;
    var grid = $('#grid');
    grid.innerHTML = '';

    var shown = TS.placements.filter(function (p) { return state.enabled[p.group]; });

    shown.forEach(function (p) {
      var card = TS.el('div', { class: 'prev' });

      var head = TS.el('div', { class: 'prev-head' });
      head.appendChild(TS.el('h3', { text: p.group + ' — ' + p.name }));
      head.appendChild(TS.el('div', { class: 'dim', text: p.w + ' × ' + p.h }));
      card.appendChild(head);

      // Preview canvas, scaled down but true to ratio.
      var maxW = 260, maxH = 380;
      var scale = Math.min(maxW / p.w, maxH / p.h);
      var W = Math.round(p.w * scale), H = Math.round(p.h * scale);

      var canvas = TS.el('canvas', { width: W, height: H });
      var ctx = canvas.getContext('2d');
      var fit = drawCreative(ctx, p, W, H);
      if ($('#opt-grid').checked) drawGrid(ctx, W, H);
      if ($('#opt-safe').checked) drawSafe(ctx, p, W, H, scale);
      if ($('#opt-chrome').checked) drawChrome(ctx, p, W, H);

      var stage = TS.el('div', { class: 'prev-stage' });
      stage.appendChild(canvas);
      card.appendChild(stage);

      var foot = TS.el('div', { class: 'prev-foot' });
      var lost = Math.round(Math.max(fit.cropX, fit.cropY) * 100);
      foot.appendChild(TS.el('span', {
        class: lost >= 30 ? 'crop-warn' : '',
        text: lost > 1 ? lost + '% of the image is cropped away' : 'No crop'
      }));
      var dl = TS.el('button', { class: 'btn btn-secondary btn-sm', type: 'button', text: 'PNG' });
      dl.addEventListener('click', function () { exportOne(p); });
      foot.appendChild(dl);
      card.appendChild(foot);

      card.title = p.note;
      grid.appendChild(card);
    });

    renderRecs(shown.length);
  }

  /* ---------- export --------------------------------------------------------- */

  function renderFull(p) {
    var canvas = document.createElement('canvas');
    canvas.width = p.w; canvas.height = p.h;
    var ctx = canvas.getContext('2d');
    // Exports are always the clean creative: no chrome, no guides.
    drawCreative(ctx, p, p.w, p.h);
    return canvas;
  }

  function exportOne(p) {
    renderFull(p).toBlob(function (blob) {
      var url = URL.createObjectURL(blob);
      var a = TS.el('a', { href: url, download: 'creative-' + p.id + '-' + p.w + 'x' + p.h + '.png' });
      document.body.appendChild(a); a.click(); document.body.removeChild(a);
      setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
      TS.toast('Saved ' + p.w + '×' + p.h);
    }, 'image/png');
  }

  $('#btn-download-all').addEventListener('click', function () {
    var shown = TS.placements.filter(function (p) { return state.enabled[p.group]; });
    if (!shown.length) return TS.toast('Enable at least one platform');
    // Staggered: browsers throttle or block a burst of simultaneous downloads.
    shown.forEach(function (p, i) { setTimeout(function () { exportOne(p); }, i * 350); });
    TS.toast('Saving ' + shown.length + ' sizes…');
  });

  /* ---------- recommendations ------------------------------------------------- */

  function renderRecs(count) {
    TS.renderRecs($('#rec-slot'), {
      tool: TOOL, placement: 'previews-rendered',
      title: 'Designing for the crop instead of around it',
      intro: 'One source image is now covering ' + count + ' placements, and the heavier crops are ' +
             'losing real parts of the frame. Purpose-built variants always beat a single asset ' +
             'stretched across everything.',
      limit: 2
    });
    TS.mountDisclosure($('#disclosure-slot'), TS.recs[TOOL]);
  }

  /* ---------- test pattern ------------------------------------------------------ */

  $('#btn-sample').addEventListener('click', function () {
    var c = document.createElement('canvas');
    c.width = 1080; c.height = 1080;
    var x = c.getContext('2d');

    var g = x.createLinearGradient(0, 0, 1080, 1080);
    g.addColorStop(0, '#4f46e5'); g.addColorStop(0.55, '#7c3aed'); g.addColorStop(1, '#06b6d4');
    x.fillStyle = g; x.fillRect(0, 0, 1080, 1080);

    // edge rulers, so the crop is obvious at a glance
    x.strokeStyle = 'rgba(255,255,255,.5)'; x.lineWidth = 3;
    for (var i = 1; i < 10; i++) {
      x.beginPath(); x.moveTo(i * 108, 0); x.lineTo(i * 108, 26); x.stroke();
      x.beginPath(); x.moveTo(i * 108, 1080); x.lineTo(i * 108, 1054); x.stroke();
      x.beginPath(); x.moveTo(0, i * 108); x.lineTo(26, i * 108); x.stroke();
      x.beginPath(); x.moveTo(1080, i * 108); x.lineTo(1054, i * 108); x.stroke();
    }

    x.fillStyle = '#fff';
    x.textAlign = 'center'; x.textBaseline = 'middle';
    x.font = '700 92px system-ui, -apple-system, sans-serif';
    x.fillText('YOUR HEADLINE', 540, 470);
    x.font = '400 44px system-ui, -apple-system, sans-serif';
    x.globalAlpha = 0.9;
    x.fillText('this line sits in the safe zone', 540, 560);
    x.globalAlpha = 1;

    x.font = '600 34px system-ui, -apple-system, sans-serif';
    x.globalAlpha = 0.75;
    x.fillText('top edge — cropped in portrait', 540, 90);
    x.fillText('bottom edge — cropped in portrait', 540, 990);
    x.save(); x.translate(64, 540); x.rotate(-Math.PI / 2);
    x.fillText('left edge — cropped in landscape', 0, 0); x.restore();
    x.save(); x.translate(1016, 540); x.rotate(Math.PI / 2);
    x.fillText('right edge — cropped in landscape', 0, 0); x.restore();

    var img = new Image();
    img.onload = function () {
      state.img = img;
      state.focal = { x: 0.5, y: 0.5 };
      $('#focal-img').src = img.src;
      $('#controls').classList.remove('hidden');
      $('#previews').classList.remove('hidden');
      placeDot();
      describeSource(null);
      renderAll();
      $('#controls').scrollIntoView({ behavior: 'smooth', block: 'start' });
    };
    img.src = c.toDataURL('image/png');
  });
})();
