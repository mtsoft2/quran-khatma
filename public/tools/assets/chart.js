/* ==========================================================================
   Toolshed — dependency-free SVG charts

   Two forms only, chosen by the job the data does:
     line() — change over time
     bars() — magnitude compared across named categories (horizontal, so the
              labels read left-to-right without rotation)

   Series colours come from a validated categorical palette and are assigned in
   fixed order, never cycled. Text always wears text tokens, never the series
   colour. Every chart ships with a data table beside it, which is also what
   relieves the light-mode contrast warning on slot 3.
   ========================================================================== */

window.TS = window.TS || {};
TS.chart = {};

/* Validated categorical slots (light / dark). Both modes are selected, not flipped. */
TS.chart.SERIES = {
  light: ['#2a78d6', '#eb6834', '#1baf7a'],
  dark:  ['#3987e5', '#d95926', '#199e70']
};

TS.chart.isDark = function () {
  var attr = document.documentElement.getAttribute('data-theme');
  if (attr === 'dark') return true;
  if (attr === 'light') return false;
  return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
};

TS.chart.colors = function () {
  return TS.chart.SERIES[TS.chart.isDark() ? 'dark' : 'light'];
};

function svgEl(name, attrs) {
  var n = document.createElementNS('http://www.w3.org/2000/svg', name);
  Object.keys(attrs || {}).forEach(function (k) {
    if (attrs[k] !== null && attrs[k] !== undefined) n.setAttribute(k, attrs[k]);
  });
  return n;
}

function niceCeil(v) {
  if (v <= 0) return 1;
  var mag = Math.pow(10, Math.floor(Math.log10(v)));
  var norm = v / mag;
  var step = norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 2.5 ? 2.5 : norm <= 5 ? 5 : 10;
  return step * mag;
}

/* Shared tooltip element, positioned against the page. */
function tooltip() {
  var t = TS.$('#chart-tip');
  if (!t) {
    t = TS.el('div', { id: 'chart-tip', style:
      'position:fixed;pointer-events:none;opacity:0;transition:opacity .12s;z-index:300;' +
      'background:var(--surface);border:1px solid var(--border-strong);border-radius:8px;' +
      'padding:8px 11px;font-size:.82rem;box-shadow:var(--shadow-md);max-width:260px;' +
      'color:var(--text)' });
    document.body.appendChild(t);
  }
  return t;
}
function showTip(html, x, y) {
  var t = tooltip();
  t.innerHTML = html;
  t.style.opacity = '1';
  var r = t.getBoundingClientRect();
  var left = Math.min(Math.max(8, x + 14), window.innerWidth - r.width - 8);
  var top = Math.min(Math.max(8, y - r.height - 12), window.innerHeight - r.height - 8);
  t.style.left = left + 'px';
  t.style.top = top + 'px';
}
function hideTip() { tooltip().style.opacity = '0'; }

/* ---------- line: change over time ------------------------------------- */

/**
 * data: { labels: [...], series: [{ name, values: [...] }] }
 */
TS.chart.line = function (data, opts) {
  opts = opts || {};
  var W = opts.width || 720, H = opts.height || 260;
  var pad = { t: 14, r: 16, b: 30, l: 52 };
  var colors = TS.chart.colors();
  var labels = data.labels || [];
  var series = (data.series || []).slice(0, 3);

  var svg = svgEl('svg', {
    viewBox: '0 0 ' + W + ' ' + H, width: '100%', height: H,
    role: 'img', 'aria-label': opts.title || 'Line chart'
  });
  svg.style.overflow = 'visible';

  var max = 0;
  series.forEach(function (s) { s.values.forEach(function (v) { if (v > max) max = v; }); });
  max = niceCeil(max || 1);

  var plotW = W - pad.l - pad.r, plotH = H - pad.t - pad.b;
  var x = function (i) { return pad.l + (labels.length <= 1 ? plotW / 2 : (i / (labels.length - 1)) * plotW); };
  var y = function (v) { return pad.t + plotH - (v / max) * plotH; };

  // recessive grid + y labels
  for (var g = 0; g <= 4; g++) {
    var val = (max / 4) * g;
    var gy = y(val);
    svg.appendChild(svgEl('line', { x1: pad.l, x2: W - pad.r, y1: gy, y2: gy,
      stroke: 'var(--border)', 'stroke-width': 1 }));
    var tl = svgEl('text', { x: pad.l - 8, y: gy + 4, 'text-anchor': 'end',
      fill: 'var(--text-muted)', 'font-size': 10 });
    tl.textContent = TS.fmt.num(Math.round(val));
    svg.appendChild(tl);
  }

  // x labels — first, middle, last only, so they never collide
  [0, Math.floor(labels.length / 2), labels.length - 1].forEach(function (i, n, arr) {
    if (i < 0 || i >= labels.length) return;
    if (n > 0 && arr[n] === arr[n - 1]) return;
    var t = svgEl('text', { x: x(i), y: H - 10,
      'text-anchor': i === 0 ? 'start' : i === labels.length - 1 ? 'end' : 'middle',
      fill: 'var(--text-muted)', 'font-size': 10 });
    t.textContent = labels[i];
    svg.appendChild(t);
  });

  series.forEach(function (s, si) {
    var color = colors[si];
    var d = s.values.map(function (v, i) { return (i ? 'L' : 'M') + x(i) + ' ' + y(v); }).join(' ');
    svg.appendChild(svgEl('path', { d: d, fill: 'none', stroke: color,
      'stroke-width': 2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }));

    // markers only when sparse enough to be readable
    if (labels.length <= 40) {
      s.values.forEach(function (v, i) {
        var c = svgEl('circle', { cx: x(i), cy: y(v), r: 4, fill: color,
          stroke: 'var(--surface)', 'stroke-width': 2 });
        svg.appendChild(c);
      });
    }
  });

  // hover layer: one invisible column per index, wider than the marks
  if (labels.length) {
    var colW = plotW / Math.max(1, labels.length - 1);
    labels.forEach(function (lab, i) {
      var hit = svgEl('rect', {
        x: x(i) - colW / 2, y: pad.t, width: Math.max(colW, 10), height: plotH,
        fill: 'transparent', style: 'cursor:crosshair'
      });
      hit.addEventListener('mousemove', function (e) {
        var rows = series.map(function (s, si) {
          return '<div style="display:flex;gap:7px;align-items:center;margin-top:3px">' +
                 '<span style="width:9px;height:9px;border-radius:2px;background:' + colors[si] + '"></span>' +
                 '<span style="color:var(--text-muted)">' + esc(s.name) + '</span>' +
                 '<strong style="margin-left:auto">' + TS.fmt.num(s.values[i]) + '</strong></div>';
        }).join('');
        showTip('<strong>' + esc(lab) + '</strong>' + rows, e.clientX, e.clientY);
      });
      hit.addEventListener('mouseleave', hideTip);
      svg.appendChild(hit);
    });
  }

  return svg;
};

/* ---------- bars: magnitude across categories ---------------------------- */

/**
 * data: { rows: [{ label, value }] }  — horizontal, sorted by the caller
 */
TS.chart.bars = function (data, opts) {
  opts = opts || {};
  var rows = (data.rows || []).slice(0, opts.limit || 10);
  var barH = 26, gap = 8;
  var W = opts.width || 720;
  var labelW = opts.labelWidth || 210;
  var valueW = 76;
  var H = rows.length * (barH + gap) + 6;
  var color = TS.chart.colors()[0];

  var svg = svgEl('svg', {
    viewBox: '0 0 ' + W + ' ' + H, width: '100%', height: H,
    role: 'img', 'aria-label': opts.title || 'Bar chart'
  });

  var max = niceCeil(Math.max.apply(null, rows.map(function (r) { return r.value; }).concat([1])));
  var trackW = W - labelW - valueW;

  rows.forEach(function (r, i) {
    var y = i * (barH + gap);
    var w = Math.max(2, (r.value / max) * trackW);

    var lab = svgEl('text', { x: 0, y: y + barH / 2 + 4, fill: 'var(--text)', 'font-size': 12 });
    lab.textContent = truncate(r.label, 32);
    svg.appendChild(lab);

    // 4px rounded data-end, anchored flat against the baseline
    svg.appendChild(svgEl('rect', {
      x: labelW, y: y + 3, width: w, height: barH - 6, rx: 4, fill: color
    }));
    if (w > 8) {
      svg.appendChild(svgEl('rect', {
        x: labelW, y: y + 3, width: 5, height: barH - 6, fill: color
      }));
    }

    // direct label — this is what relieves the contrast warning in light mode
    var val = svgEl('text', { x: W, y: y + barH / 2 + 4, 'text-anchor': 'end',
      fill: 'var(--text)', 'font-size': 12, 'font-weight': 600 });
    val.textContent = opts.format ? opts.format(r.value) : TS.fmt.num(r.value);
    svg.appendChild(val);

    var hit = svgEl('rect', { x: 0, y: y, width: W, height: barH + gap,
      fill: 'transparent', style: 'cursor:default' });
    hit.addEventListener('mousemove', function (e) {
      showTip('<strong>' + esc(r.label) + '</strong><br>' +
              '<span style="color:var(--text-muted)">' + esc(opts.metricName || 'Value') + ': </span>' +
              (opts.format ? opts.format(r.value) : TS.fmt.num(r.value)), e.clientX, e.clientY);
    });
    hit.addEventListener('mouseleave', hideTip);
    svg.appendChild(hit);
  });

  return svg;
};

/* ---------- legend (always present for >= 2 series) ---------------------- */

TS.chart.legend = function (names) {
  var colors = TS.chart.colors();
  var box = TS.el('div', { style: 'display:flex;gap:16px;flex-wrap:wrap;margin-bottom:8px' });
  names.slice(0, 3).forEach(function (n, i) {
    box.appendChild(TS.el('span', { style: 'display:flex;gap:6px;align-items:center;font-size:.82rem;color:var(--text-muted)' }, [
      TS.el('span', { style: 'width:10px;height:10px;border-radius:3px;background:' + colors[i] }),
      document.createTextNode(n)
    ]));
  });
  return box;
};

function truncate(s, n) {
  s = String(s || '');
  return s.length > n ? s.slice(0, n - 1) + '…' : s;
}
function esc(s) {
  return String(s === null || s === undefined ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
TS.chart.truncate = truncate;
TS.chart.esc = esc;
