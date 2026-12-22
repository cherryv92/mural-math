/* Mural Math — mural paint calculator.
   Plain JavaScript, no libraries. Everything runs in the browser; uploaded
   images are read locally and never sent anywhere. */
(function () {
  'use strict';

  /* ------------------------------------------------------------------ data */

  // Rough coverage in sq ft per gallon, for paint and for primer.
  var MATS = {
    drywall:  { name: 'Drywall',  paint: 350, primer: 400, rough: false },
    wood:     { name: 'Wood',     paint: 300, primer: 350, rough: false },
    concrete: { name: 'Concrete', paint: 250, primer: 250, rough: true },
    brick:    { name: 'Brick',    paint: 200, primer: 200, rough: true },
    stucco:   { name: 'Stucco',   paint: 175, primer: 200, rough: true }
  };
  var SIZES = [['s', 'Small'], ['m', 'Medium'], ['l', 'Large']];
  var COATS = 2;        // paint coats
  var WASTE = 1.1;      // 10% extra
  var MAX_FILE = 25 * 1024 * 1024;

  var state = {
    mode: 'dims',
    mat: 'brick',
    place: 'out',
    nextId: 4,
    list: [
      { id: 1, hex: '#0F198E', count: 2, size: 'm', share: 0 },
      { id: 2, hex: '#B77529', count: 2, size: 'm', share: 0 },
      { id: 3, hex: '#440B0B', count: 2, size: 'm', share: 0 }
    ],
    pk: { h: 210, s: 70, l: 50 },
    imgK: 4,
    imgColors: [],
    imgUrl: '',
    matchUrl: '' // image the current paint split came from
  };
  var bins = null; // color histogram of the uploaded image

  /* --------------------------------------------------------------- helpers */

  function $(id) { return document.getElementById(id); }

  function el(tag, props, kids) {
    var node = document.createElement(tag);
    var k;
    if (props) {
      for (k in props) {
        if (!Object.prototype.hasOwnProperty.call(props, k)) continue;
        if (k === 'text') node.textContent = props[k];
        else if (k === 'class') node.className = props[k];
        else if (k === 'style') node.setAttribute('style', props[k]);
        else node.setAttribute(k, props[k]);
      }
    }
    if (kids) {
      for (var i = 0; i < kids.length; i++) if (kids[i]) node.appendChild(kids[i]);
    }
    return node;
  }

  function num(v) {
    var n = parseFloat(v);
    return isFinite(n) && n > 0 ? n : 0;
  }

  function plural(n, one, many) { return n === 1 ? one : many; }

  function hslToHex(h, s, l) {
    s /= 100; l /= 100;
    var a = s * Math.min(l, 1 - l);
    function f(n) {
      var k = (n + h / 30) % 12;
      return l - a * Math.max(-1, Math.min(k - 3, Math.min(9 - k, 1)));
    }
    function x(v) { var t = Math.round(255 * v).toString(16); return t.length < 2 ? '0' + t : t; }
    return ('#' + x(f(0)) + x(f(8)) + x(f(4))).toUpperCase();
  }

  function hexToHsl(hex) {
    var m = /^#?([0-9a-f]{6})$/i.exec(String(hex).trim());
    if (!m) return null;
    var n = parseInt(m[1], 16);
    var r = ((n >> 16) & 255) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
    var mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn, l = (mx + mn) / 2;
    var h = 0, s = 0;
    if (d) {
      s = d / (1 - Math.abs(2 * l - 1));
      if (mx === r) h = ((g - b) / d) % 6;
      else if (mx === g) h = (b - r) / d + 2;
      else h = (r - g) / d + 4;
      h *= 60;
      if (h < 0) h += 360;
    }
    return { h: Math.round(h) % 360, s: Math.round(s * 100), l: Math.round(l * 100) };
  }

  function rgbToHex(r, g, b) {
    function x(v) {
      var t = Math.max(0, Math.min(255, Math.round(v))).toString(16);
      return t.length < 2 ? '0' + t : t;
    }
    return ('#' + x(r) + x(g) + x(b)).toUpperCase();
  }

  /* ------------------------------------------------------------ the maths */

  function calc() {
    var m = MATS[state.mat];
    var out = state.place === 'out';
    var mod = out ? 0.9 : 1; // outdoor surfaces soak up more
    var area = state.mode === 'dims'
      ? Math.round(num($('w').value) * num($('h').value))
      : Math.round(num($('sqft').value));

    var paintCover = m.paint * mod;
    var primerCover = m.primer * mod;
    var qRaw = area * COATS * WASTE / (paintCover / 4);       // quarts of paint, all colors
    var primerQts = Math.ceil(area * WASTE / (primerCover / 4));
    var coatCover = m.rough ? 300 : 400;
    var coatCoats = out ? 2 : 1;
    var coatGal = Math.ceil(area * coatCoats * WASTE / coatCover);
    var perRoller = m.rough ? 150 : 250;
    var rollers = area ? Math.max(1, Math.ceil(area / perRoller)) : 0;

    // Each color's share of the paint. Image shares are used only when every
    // color has one; otherwise the paint is split evenly.
    var list = state.list;
    var shareOK = list.length > 0 && list.every(function (c) { return c.share > 0; });
    var shareSum = shareOK ? list.reduce(function (t, c) { return t + c.share; }, 0) : 1;
    function shareOf(c) { return shareOK ? c.share / shareSum : 1 / list.length; }
    function qtFor(share) { return area ? Math.max(1, Math.ceil(qRaw * share - 1e-9)) : 0; }

    return {
      m: m, out: out, area: area, shareOK: shareOK, shareOf: shareOf, qtFor: qtFor,
      paintPerSqft: Math.round(paintCover / 4),
      primerPerSqft: Math.round(primerCover / 4),
      primerQts: primerQts, coatGal: coatGal, rollers: rollers, perRoller: perRoller
    };
  }

  /* -------------------------------------------------------------- results */

  function setAmount(key, n, one, many) {
    $(key + '-n').textContent = String(n);
    $(key + '-u').textContent = plural(n, one, many);
  }

  function renderResults() {
    var c = calc();
    var list = state.list;

    $('area-pill').textContent = c.area + ' sq ft';

    // paint
    var total = 0;
    var chips = $('paint-chips');
    chips.textContent = '';
    list.forEach(function (item) {
      var share = c.shareOf(item);
      var qt = c.qtFor(share);
      total += qt;
      var label = (c.shareOK ? Math.round(share * 100) + '% · ' : '') + qt + ' qt';
      chips.appendChild(el('span', { title: item.hex }, [
        el('i', { style: 'background:' + item.hex, 'aria-hidden': 'true' }),
        document.createTextNode(label)
      ]));
    });
    $('paint-n').textContent = String(total);
    $('paint-u').textContent = plural(total, 'quart total', 'quarts total');
    $('paint-note').textContent = (c.shareOK ? 'Sized by your image' : 'Split evenly by color') +
      ' · ' + COATS + ' coats · about ' + c.paintPerSqft + ' sq ft per quart';

    // brushes
    var brushes = list.reduce(function (t, x) { return t + x.count; }, 0);
    var tally = { s: 0, m: 0, l: 0 };
    list.forEach(function (x) { tally[x.size] += x.count; });
    var names = { s: 'small', m: 'medium', l: 'large' };
    var sizeText = ['s', 'm', 'l'].filter(function (k) { return tally[k] > 0; })
      .map(function (k) { return tally[k] + ' ' + names[k]; }).join(' · ');
    setAmount('brush', brushes, 'brush', 'brushes');
    $('brush-note').textContent = (sizeText || 'none picked') + ' · ' + list.length + ' ' + plural(list.length, 'color', 'colors');

    // rollers, primer, coating
    setAmount('roller', c.rollers, 'roller', 'rollers');
    $('roller-note').textContent = '1 per ~' + c.perRoller + ' sq ft' + (c.m.rough ? ' · rough walls wear them out' : '');
    setAmount('primer', c.primerQts, 'quart', 'quarts');
    $('primer-note').textContent = '1 coat · about ' + c.primerPerSqft + ' sq ft per quart';
    setAmount('coat', c.coatGal, 'gallon', 'gallons');
    $('coat-note').textContent = c.out
      ? '2 coats of clear sealer to guard against sun and rain'
      : '1 coat of clear sealer for a tough, wipeable finish';

    renderMatch(c);
    renderImageTotals(c);
  }

  function renderMatch(c) {
    var show = c.shareOK && !!state.matchUrl;
    $('match').hidden = !show;
    if (!show) return;
    $('match-img').src = state.matchUrl;
    var bar = $('match-bar');
    bar.textContent = '';
    state.list.forEach(function (item) {
      bar.appendChild(el('span', { style: 'width:' + c.shareOf(item) * 100 + '%;background:' + item.hex }));
    });
  }

  /* ---------------------------------------------------------- size / wall */

  function pressed(btn, on) {
    btn.classList.toggle('on', on);
    btn.setAttribute('aria-pressed', on ? 'true' : 'false');
  }

  function renderMode() {
    var dims = state.mode === 'dims';
    pressed($('mode-dims'), dims);
    pressed($('mode-sqft'), !dims);
    $('panel-dims').hidden = !dims;
    $('panel-sqft').hidden = dims;
  }

  function renderMaterial() {
    var chips = document.querySelectorAll('[data-mat]');
    for (var i = 0; i < chips.length; i++) pressed(chips[i], chips[i].getAttribute('data-mat') === state.mat);
  }

  function renderPlace() {
    var opts = document.querySelectorAll('[data-place]');
    for (var i = 0; i < opts.length; i++) pressed(opts[i], opts[i].getAttribute('data-place') === state.place);
  }

  /* -------------------------------------------------------------- colors */

  function renderColors() {
    var box = $('color-list');
    box.textContent = '';
    state.list.forEach(function (item, i) {
      var remove = el('button', {
        type: 'button', class: 'step',
        'aria-label': 'Remove color ' + (i + 1) + ', ' + item.hex, text: '×'
      });
      if (state.list.length < 2) { remove.disabled = true; remove.setAttribute('aria-label', 'Keep at least one color'); }
      remove.addEventListener('click', function () {
        if (state.list.length < 2) return;
        state.list = state.list.filter(function (x) { return x.id !== item.id; });
        renderColors(); renderBrushes(); renderResults();
      });
      box.appendChild(el('div', { class: 'pill' }, [
        el('span', { class: 'swatch', style: 'background:' + item.hex, 'aria-hidden': 'true' }),
        el('span', { class: 'pill-hex', text: item.hex }),
        remove
      ]));
    });
  }

  /* -------------------------------------------------------------- brushes */

  function renderBrushes() {
    var box = $('brush-list');
    box.textContent = '';
    state.list.forEach(function (item, i) {
      var n = i + 1;
      var count = el('span', { class: 'f count', 'aria-live': 'polite', text: String(item.count) });
      var minus = el('button', { type: 'button', class: 'step', 'aria-label': 'Fewer brushes for color ' + n, text: '−' });
      var plus = el('button', { type: 'button', class: 'step', 'aria-label': 'More brushes for color ' + n, text: '+' });
      function sync() {
        count.textContent = String(item.count);
        minus.disabled = item.count <= 0;
        plus.disabled = item.count >= 12;
      }
      minus.addEventListener('click', function () { item.count = Math.max(0, item.count - 1); sync(); renderResults(); });
      plus.addEventListener('click', function () { item.count = Math.min(12, item.count + 1); sync(); renderResults(); });
      sync();

      var radios = SIZES.map(function (p) {
        var input = el('input', { type: 'radio', name: 'size-' + item.id, value: p[0] });
        input.checked = item.size === p[0];
        var label = el('label', { class: 'chip' + (input.checked ? ' on' : '') }, [input, document.createTextNode(p[1])]);
        input.addEventListener('change', function () {
          item.size = p[0];
          var all = label.parentNode.querySelectorAll('label');
          for (var j = 0; j < all.length; j++) all[j].classList.toggle('on', all[j].querySelector('input').checked);
          renderResults();
        });
        return label;
      });

      box.appendChild(el('div', { class: 'card' }, [
        el('div', { class: 'card-top' }, [
          el('span', { class: 'swatch', style: 'background:' + item.hex, 'aria-hidden': 'true' }),
          el('span', { class: 'card-name', text: 'Color ' + n }),
          minus, count, plus
        ]),
        el('fieldset', { class: 'sizes' }, [el('legend', { text: 'Brush size for color ' + n })].concat(radios))
      ]));
    });
  }

  /* --------------------------------------------------------- color picker */

  var picker = { open: false };

  function pickerHex() { return hslToHex(state.pk.h, state.pk.s, state.pk.l); }

  function renderPicker(skipHexInput) {
    var pk = state.pk;
    var hex = pickerHex();
    var L = pk.l;
    var stops = [0, 60, 120, 180, 240, 300, 360].map(function (d) { return 'hsl(' + d + ' 100% ' + L + '%)'; }).join(', ');
    $('wheel').style.background =
      'radial-gradient(circle closest-side, hsl(0 0% ' + L + '%), hsla(0,0%,' + L + '%,0)), conic-gradient(' + stops + ')';
    var r = pk.h * Math.PI / 180;
    var dot = $('wheel-dot');
    dot.style.left = (50 + pk.s / 2 * Math.sin(r)) + '%';
    dot.style.top = (50 - pk.s / 2 * Math.cos(r)) + '%';
    dot.style.background = hex;
    $('pk-swatch').style.background = hex;
    $('light').value = String(L);
    if (!skipHexInput) $('hex').value = hex;
  }

  function openPicker(open) {
    picker.open = open;
    $('picker').hidden = !open;
    $('add-color').setAttribute('aria-expanded', open ? 'true' : 'false');
    if (open) renderPicker(false);
  }

  function wheelPick(e) {
    var rect = $('wheel').getBoundingClientRect();
    var R = rect.width / 2;
    var dx = e.clientX - (rect.left + R), dy = e.clientY - (rect.top + R);
    var d = Math.min(Math.sqrt(dx * dx + dy * dy) / R, 1);
    var h = Math.atan2(dx, -dy) * 180 / Math.PI;
    if (h < 0) h += 360;
    state.pk.h = Math.round(h) % 360;
    state.pk.s = Math.round(d * 100);
    renderPicker(false);
  }

  function bindPicker() {
    $('add-color').addEventListener('click', function () { openPicker(!picker.open); });
    $('pk-cancel').addEventListener('click', function () { openPicker(false); $('add-color').focus(); });

    var wheel = $('wheel');
    wheel.addEventListener('pointerdown', function (e) {
      try { wheel.setPointerCapture(e.pointerId); } catch (err) { /* not supported */ }
      wheelPick(e);
    });
    wheel.addEventListener('pointermove', function (e) { if (e.buttons === 1) wheelPick(e); });

    $('light').addEventListener('input', function (e) {
      state.pk.l = Number(e.target.value);
      renderPicker(false);
    });

    var hex = $('hex');
    hex.addEventListener('input', function () {
      var hs = hexToHsl(hex.value);
      if (hs) {
        state.pk.h = hs.h; state.pk.s = hs.s; state.pk.l = Math.min(95, Math.max(5, hs.l));
        renderPicker(true);
      }
    });
    hex.addEventListener('change', function () { renderPicker(false); });

    $('pk-add').addEventListener('click', function () {
      state.list.push({ id: state.nextId, hex: pickerHex(), count: 2, size: 'm', share: 0 });
      state.nextId += 1;
      openPicker(false);
      renderColors(); renderBrushes(); renderResults();
      $('add-color').focus();
    });
  }

  /* ----------------------------------------------------- image -> colors */

  // Groups the image's colors into K clusters (weighted k-means on a 4096-bin
  // histogram) and returns [{hex, pct}] with whole-number percentages that
  // add up to 100.
  function analyze(b, K) {
    var pts = [], total = 0, i;
    for (i = 0; i < 4096; i++) {
      var n = b.n[i];
      if (n) { pts.push([b.r[i] / n, b.g[i] / n, b.b[i] / n, n]); total += n; }
    }
    if (!pts.length) return [];
    K = Math.min(K, pts.length);
    function d2(a, c) {
      return (a[0] - c[0]) * (a[0] - c[0]) + (a[1] - c[1]) * (a[1] - c[1]) + (a[2] - c[2]) * (a[2] - c[2]);
    }
    var top = pts[0];
    pts.forEach(function (p) { if (p[3] > top[3]) top = p; });
    var cs = [[top[0], top[1], top[2]]];
    while (cs.length < K) {
      var best = null, bs = -1;
      pts.forEach(function (p) {
        var md = Infinity;
        cs.forEach(function (c) { var d = d2(p, c); if (d < md) md = d; });
        var sc = Math.sqrt(p[3]) * md;
        if (sc > bs) { bs = sc; best = p; }
      });
      cs.push([best[0], best[1], best[2]]);
    }
    var wts = cs.map(function () { return 0; });
    for (var it = 0; it < 14; it++) {
      var sum = cs.map(function () { return [0, 0, 0, 0]; });
      pts.forEach(function (p) {
        var bi = 0, bd = Infinity;
        cs.forEach(function (c, j) { var d = d2(p, c); if (d < bd) { bd = d; bi = j; } });
        sum[bi][0] += p[0] * p[3]; sum[bi][1] += p[1] * p[3]; sum[bi][2] += p[2] * p[3]; sum[bi][3] += p[3];
      });
      wts = sum.map(function (q) { return q[3]; });
      sum.forEach(function (q, j) { if (q[3]) cs[j] = [q[0] / q[3], q[1] / q[3], q[2] / q[3]]; });
    }
    var out = cs.map(function (c, j) { return { c: c, w: wts[j] / total }; })
      .filter(function (o) { return o.w > 0; })
      .sort(function (a, c) { return c.w - a.w; });
    var raw = out.map(function (o) { return o.w * 100; });
    var pct = raw.map(function (v) { return Math.floor(v); });
    var left = 100 - pct.reduce(function (t, v) { return t + v; }, 0);
    raw.map(function (v, j) { return { i: j, r: v - Math.floor(v) }; })
      .sort(function (a, c) { return c.r - a.r; })
      .forEach(function (o) { if (left > 0) { pct[o.i] += 1; left -= 1; } });
    return out.map(function (o, j) { return { hex: rgbToHex(o.c[0], o.c[1], o.c[2]), pct: pct[j] }; })
      .filter(function (o) { return o.pct > 0; });
  }

  function setStatus(msg) {
    $('img-status').textContent = msg || '';
    $('sample-status').textContent = '';
  }

  function renderImage() {
    var has = !!state.imgUrl;
    $('img-result').hidden = !has;
    if (!has) return;
    $('img-preview').src = state.imgUrl;

    var kbox = $('k-opts');
    kbox.textContent = '';
    [3, 4, 5, 6].forEach(function (k) {
      var b = el('button', { type: 'button', class: 'chip k-chip', 'aria-pressed': 'false', text: String(k) });
      pressed(b, state.imgK === k);
      b.addEventListener('click', function () {
        state.imgK = k;
        if (bins) state.imgColors = analyze(bins, k);
        renderImage(); renderResults();
      });
      kbox.appendChild(b);
    });

    var box = $('img-colors');
    box.textContent = '';
    state.imgColors.forEach(function (c) {
      var qt = el('span', { class: 'f img-qt', 'data-qt': String(c.pct) });
      box.appendChild(el('div', { class: 'img-card' }, [
        el('div', { class: 'img-top' }, [
          el('span', { class: 'swatch', style: 'background:' + c.hex, 'aria-hidden': 'true' }),
          el('span', { class: 'f img-pct', text: c.pct + '%' }),
          el('span', { class: 'img-hex', text: c.hex }),
          qt
        ]),
        el('div', { class: 'bar', 'aria-hidden': 'true' }, [el('span', { style: 'width:' + c.pct + '%;background:' + c.hex })])
      ]));
    });
  }

  // Quart figures depend on the wall size, so they refresh with the results.
  function renderImageTotals(c) {
    if (!state.imgUrl) return;
    var cards = $('img-colors').querySelectorAll('[data-qt]');
    var sum = 0;
    for (var i = 0; i < cards.length; i++) {
      var q = c.qtFor(Number(cards[i].getAttribute('data-qt')) / 100);
      sum += q;
      cards[i].textContent = q + ' qt';
    }
    $('img-total').textContent = state.imgColors.length
      ? 'About ' + sum + ' ' + plural(sum, 'quart', 'quarts') + ' of paint across these colors for ' + c.area + ' sq ft.'
      : '';
  }

  function readImage(file) {
    if (!file) return;
    if (!/^image\//.test(file.type)) { setStatus('Please choose an image file (JPG, PNG, GIF, WebP).'); return; }
    if (file.size > MAX_FILE) { setStatus('That image is over 25 MB. Please pick a smaller one.'); return; }
    setStatus('Reading your image…');

    var reader = new FileReader();
    reader.onerror = function () { setStatus('We could not read that file.'); };
    reader.onload = function () { loadImage(reader.result); };
    reader.readAsDataURL(file);
  }

  // Finds the colors in an image given as a data URL, then calls done().
  function loadImage(src, done) {
    var im = new Image();
    im.onerror = function () { setStatus('That file does not look like an image we can open.'); };
    im.onload = function () {
      try {
        if (!im.width || !im.height) { setStatus('That image has no size we can read.'); return; }
        var draw = function (max) {
          var k = Math.min(1, max / Math.max(im.width, im.height));
          var cv = document.createElement('canvas');
          cv.width = Math.max(1, Math.round(im.width * k));
          cv.height = Math.max(1, Math.round(im.height * k));
          var cx = cv.getContext('2d', { willReadFrequently: true });
          cx.drawImage(im, 0, 0, cv.width, cv.height);
          return { cv: cv, cx: cx };
        };
        var small = draw(110);
        var px = small.cx.getImageData(0, 0, small.cv.width, small.cv.height).data;
        var b = { n: new Float64Array(4096), r: new Float64Array(4096), g: new Float64Array(4096), b: new Float64Array(4096) };
        for (var i = 0; i < px.length; i += 4) {
          if (px[i + 3] < 128) continue; // skip see-through pixels
          var key = ((px[i] >> 4) << 8) | ((px[i + 1] >> 4) << 4) | (px[i + 2] >> 4);
          b.n[key] += 1; b.r[key] += px[i]; b.g[key] += px[i + 1]; b.b[key] += px[i + 2];
        }
        var cols = analyze(b, state.imgK);
        if (!cols.length) { setStatus('We could not find any colors in that image.'); return; }
        bins = b;
        state.imgColors = cols;
        state.imgUrl = draw(640).cv.toDataURL('image/jpeg', 0.82);
        setStatus('');
        renderImage(); renderResults();
        if (done) done();
      } catch (err) {
        setStatus('Something went wrong reading that image.');
      }
    };
    im.src = src;
  }

  // Replaces the paint colors with the ones found in the image.
  function applyImageColors() {
    if (!state.imgColors.length) return;
    state.list = state.imgColors.map(function (c, i) {
      return { id: state.nextId + i, hex: c.hex, count: 2, size: 'm', share: c.pct / 100 };
    });
    state.nextId += state.imgColors.length;
    state.matchUrl = state.imgUrl;
    renderColors(); renderBrushes(); renderResults();
  }

  function bindSample() {
    $('try-sample').addEventListener('click', function () {
      if (!window.MURAL_MATH_SAMPLE) {
        $('sample-status').textContent = 'The sample mural did not load. Refresh the page to try again.';
        return;
      }
      state.imgK = 4;
      loadImage(window.MURAL_MATH_SAMPLE, function () {
        applyImageColors();
        var calm = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        $('h-results').focus({ preventScroll: true });
        document.querySelector('.results').scrollIntoView({ behavior: calm ? 'auto' : 'smooth', block: 'start' });
      });
    });
  }

  function bindImage() {
    var input = $('img-file');
    input.addEventListener('change', function () {
      var file = input.files && input.files[0];
      input.value = ''; // lets the same file be picked again
      readImage(file);
    });

    $('img-clear').addEventListener('click', function () {
      bins = null;
      state.imgUrl = '';
      state.imgColors = [];
      setStatus('');
      renderImage();
    });

    $('img-apply').addEventListener('click', applyImageColors);
  }

  /* ----------------------------------------------------------------- theme */

  function bindTheme() {
    var btn = $('theme-toggle');
    var root = document.documentElement;
    function apply(theme) {
      root.setAttribute('data-theme', theme);
      btn.setAttribute('aria-pressed', theme === 'dark' ? 'true' : 'false');
      var meta = document.querySelector('meta[name="theme-color"]');
      if (meta) meta.setAttribute('content', theme === 'dark' ? '#0E0C0C' : '#EFFBCE');
    }
    apply(root.getAttribute('data-theme') === 'dark' ? 'dark' : 'light');
    btn.addEventListener('click', function () {
      var next = root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      apply(next);
      try { window.localStorage.setItem('mural-math-theme', next); } catch (e) { /* storage blocked */ }
    });
  }

  /* ------------------------------------------------------------------ init */

  function bindForm() {
    $('form').addEventListener('submit', function (e) { e.preventDefault(); });

    $('mode-dims').addEventListener('click', function () { state.mode = 'dims'; renderMode(); renderResults(); });
    $('mode-sqft').addEventListener('click', function () { state.mode = 'sqft'; renderMode(); renderResults(); });
    ['w', 'h', 'sqft'].forEach(function (id) { $(id).addEventListener('input', renderResults); });

    var mats = document.querySelectorAll('[data-mat]');
    Array.prototype.forEach.call(mats, function (b) {
      b.addEventListener('click', function () { state.mat = b.getAttribute('data-mat'); renderMaterial(); renderResults(); });
    });
    var places = document.querySelectorAll('[data-place]');
    Array.prototype.forEach.call(places, function (b) {
      b.addEventListener('click', function () { state.place = b.getAttribute('data-place'); renderPlace(); renderResults(); });
    });
  }

  function init() {
    bindForm();
    bindPicker();
    bindImage();
    bindSample();
    bindTheme();
    renderMode(); renderMaterial(); renderPlace();
    renderColors(); renderBrushes(); renderImage();
    renderResults();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
