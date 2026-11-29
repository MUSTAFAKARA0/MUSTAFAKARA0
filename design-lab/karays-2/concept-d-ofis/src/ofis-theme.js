/* Ofis teması: ofis rengi → panel tokenları. Matematik src/platform/branding/theme.ts ile aynı (parse/toHex/luminance/contrastRatio/mix/foregroundFor/ensureContrast).
   Koyu zeminde açma HSL açıklığıyla (ton+doygunluk korunur). Hiçbir renk elle yazılmaz; her çift döngüyle ≥4.5:1 (metin dışı ≥3:1). Bu dosya yalnız SEÇİLİ ofisi hesaplar. */
(function (g) {
  'use strict';
  var W = '#ffffff', K = '#000000', DK = '#141a18', HEX = /^#[0-9a-f]{6}$/i;
  var parse = function (h) { return [1, 3, 5].map(function (i) { return parseInt(h.slice(i, i + 2), 16); }); };
  var toHex = function (c) { return '#' + c.map(function (v) { return Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0'); }).join(''); };
  var lum = function (h) {
    var c = parse(h).map(function (v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  };
  var ratio = function (a, b) { var x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  var mix = function (a, b, w) { var A = parse(a), B = parse(b); return toHex([0, 1, 2].map(function (i) { return A[i] * w + B[i] * (1 - w); })); };
  var fgFor = function (h) { return ratio(h, W) >= 4.5 ? W : DK; };
  function hsl(h) {
    var c = parse(h).map(function (v) { return v / 255; }), mx = Math.max.apply(0, c), mn = Math.min.apply(0, c), l = (mx + mn) / 2, d = mx - mn, s = 0, H = 0;
    if (d) { s = d / (1 - Math.abs(2 * l - 1)); H = mx === c[0] ? ((c[1] - c[2]) / d + 6) % 6 : mx === c[1] ? (c[2] - c[0]) / d + 2 : (c[0] - c[1]) / d + 4; }
    return [H * 60, s, l];
  }
  function unhsl(H, s, l) {
    var k = function (n) { var a = s * Math.min(l, 1 - l), q = (n + H / 30) % 12; return 255 * (l - a * Math.max(-1, Math.min(q - 3, 9 - q, 1))); };
    return toHex([k(0), k(8), k(4)]);
  }
  var worst = function (c, bgs) { return Math.min.apply(0, bgs.map(function (b) { return ratio(c, b); })); };
  var lift = function (c) { var x = hsl(c); return unhsl(x[0], x[1], Math.min(1, x[2] + 0.012)); };
  /* ensureContrast: açık zeminde siyaha doğru (mix), koyu zeminde ton/doygunluk korunarak HSL açıklığı artırılır; birden çok zemine karşı en kötüsü */
  function ensure(c, bgs, min) {
    bgs = [].concat(bgs);
    var dark = bgs.reduce(function (s, b) { return s + lum(b); }, 0) / bgs.length <= 0.4;
    for (var i = 0; i < 90 && worst(c, bgs) < min; i++) c = dark ? lift(c) : mix(c, K, 0.94);
    return c;
  }
  /* dolgu: üstündeki yazı (beyaz/koyu) ≥4.5 (foregroundFor'un ≈L .18–.22 boşluğunu kapatır) */
  function fill(c, up) {
    if (Math.max(ratio(c, W), ratio(c, DK)) >= 4.5) return c;
    var d = c, l = c, nd = 0, nl = 0;
    while (ratio(d, W) < 4.5 && nd < 90) { d = mix(d, K, 0.96); nd++; }
    while (ratio(l, DK) < 4.5 && nl < 90) { l = lift(l); nl++; }
    return up === 0 ? d : up || nl <= nd ? l : d;
  }
  function toLum(c, t) {
    var k = lum(c) > t, o = k ? K : W, lo = 0, hi = 1, m;
    for (var i = 0; i < 24; i++) { m = (lo + hi) / 2; if ((lum(mix(c, o, m)) > t) === k) hi = m; else lo = m; }
    return mix(c, o, (lo + hi) / 2);
  }

  function build(primary, accent, mode) {
    var P = HEX.test(primary) ? primary.toLowerCase() : '#0e4d45', A = HEX.test(accent) ? accent.toLowerCase() : '#b5813a';
    var dark = mode === 'dark', brightP = lum(P) > 0.3, t = {};
    var Pd = brightP ? mix(P, '#808080', 0.3) : P; /* açık renklerde koyu yüzey çamurlaşmasın: doygunluğu düşür */
    if (!dark) {
      t.bg = W; t.surf = W; t.bg2 = mix(P, W, 0.035); t.surf2 = mix(P, W, 0.02); t.bg3 = mix(P, W, 0.08);
      t.brandSoft = mix(P, W, 0.1); t.line2 = mix(P, W, 0.14); t.line = mix(P, W, 0.22);
    } else {
      t.bg = toLum(Pd, 0.007); t.bg2 = toLum(Pd, 0.012); t.surf = toLum(Pd, 0.019); t.surf2 = toLum(Pd, 0.026);
      t.bg3 = toLum(Pd, 0.036); t.brandSoft = toLum(Pd, 0.045); t.line2 = toLum(Pd, 0.05); t.line = toLum(Pd, 0.085);
    }
    var ti = [t.bg, t.bg2, t.bg3, t.surf, t.surf2, t.brandSoft], tx = [t.surf, t.bg2, t.bg3];
    t.ink = ensure(dark ? mix(P, W, 0.07) : mix(P, '#0b0f0e', 0.14), ti, 14);
    t.ink2 = ensure(mix(t.ink, dark ? t.bg : W, dark ? 0.8 : 0.72), ti, 7);
    t.ink3 = ensure(mix(t.ink, dark ? t.bg : W, dark ? 0.62 : 0.55), ti, 4.5);
    t.brandText = ensure(P, ti, 4.5); t.brandInk = ensure(P, ti, 7);
    t.draw = dark ? t.brandText : ensure(P, tx, 3);
    t.focus = ensure(P, ti, dark ? 4.5 : 3);
    t.brand = fill(dark ? t.brandText : P, dark); t.onBrand = fgFor(t.brand);
    t.brandHover = t.onBrand === W ? mix(t.brand, K, 0.86) : mix(t.brand, W, 0.88);
    t.live = t.brandText; t.liveSoft = t.brandSoft; t.liveDot = mix(t.draw, dark ? K : W, 0.5);
    t.sunSoft = dark ? mix(A, t.bg2, 0.16) : mix(A, W, 0.14);
    t.sunInk = ensure(A, [t.sunSoft].concat(tx), 4.5); t.sun = ensure(A, tx, dark ? 4.5 : 3);
    t.lineUi = ensure(mix(P, W, 0.5), tx, 3);
    /* yan menü: koyu ofis/koyu tema → ofis renginin derin tonu; parlak ofis (açık temada) → krem tonlu açık yan menü + doygun aktif öğe */
    var sb, sb2, act, hov, si;
    if (brightP && !dark) {
      sb = mix(P, W, 0.12); sb2 = mix(P, W, 0.22); hov = mix(P, W, 0.3); act = t.brand;
      si = ensure(mix(P, '#0b0f0e', 0.14), [sb, sb2, hov, act], 12);
    } else {
      si = mix(P, W, 0.07); sb = dark ? toLum(Pd, 0.004) : mix(P, K, 0.55);
      for (var i = 0; i < 60 && ratio(si, sb) < 9; i++) sb = mix(sb, K, 0.94);
      sb2 = mix(sb, K, 0.78); act = mix(sb, W, 0.84); hov = mix(sb, W, 0.92);
    }
    t.sideBg = sb; t.sideBg2 = sb2; t.sideAct = act; t.sideHover = hov; t.sideInk = si; t.sideLine = mix(sb, brightP && !dark ? P : W, 0.8);
    var sg = [sb, sb2, hov];
    t.sideInk2 = ensure(mix(si, sb, 0.78), sg, 7); t.sideInk3 = ensure(mix(si, sb, 0.62), sg, 4.5);
    t.sideHi = fill(ensure(P, sg, brightP && !dark ? 3 : 4.5), brightP && !dark ? 0 : true); t.sideHiFg = fgFor(t.sideHi);
    t.sideFocus = ensure(P, sg.concat([act]), 3); t.sideSun = ensure(A, sg, 3);
    t.P = P; t.A = A; t.dark = dark;
    return t;
  }

  var MAP = { bg: 'bg', 'bg-2': 'bg2', 'bg-3': 'bg3', surf: 'surf', 'surf-2': 'surf2', ink: 'ink', 'ink-2': 'ink2', 'ink-3': 'ink3', line: 'line', 'line-2': 'line2', 'line-ui': 'lineUi',
    brand: 'brand', 'brand-hover': 'brandHover', 'brand-ink': 'brandInk', 'brand-text': 'brandText', 'brand-soft': 'brandSoft', 'on-brand': 'onBrand', draw: 'draw',
    live: 'live', 'live-soft': 'liveSoft', 'live-dot': 'liveDot', sun: 'sun', 'sun-soft': 'sunSoft', 'sun-ink': 'sunInk', focus: 'focus',
    'side-bg': 'sideBg', 'side-bg-2': 'sideBg2', 'side-ink': 'sideInk', 'side-ink-2': 'sideInk2', 'side-ink-3': 'sideInk3', 'side-act': 'sideAct', 'side-hover': 'sideHover',
    'side-line': 'sideLine', 'side-hi': 'sideHi', 'side-hi-fg': 'sideHiFg', 'side-focus': 'sideFocus', 'side-sun': 'sideSun' };
  function css(t) {
    var s = Object.keys(MAP).map(function (k) { return '--' + k + ':' + t[MAP[k]]; });
    s.push('--raw-ink:' + t.ink, '--raw-navy:' + t.brandInk, '--glass:color-mix(in srgb,' + t.surf + ' 84%,transparent)', 'color-scheme:' + (t.dark ? 'dark' : 'light'));
    return s.join(';');
  }
  var OFFICES = {
    zumrut: { name: 'Zümrüt', primary: '#0e4d45', accent: '#b5813a' },
    lacivert: { name: 'Lacivert', primary: '#1d3a6b', accent: '#c58a22' },
    bordo: { name: 'Bordo', primary: '#a33523', accent: '#c9962b' },
    sari: { name: 'Sarı', primary: '#f2c230', accent: '#b5461f' }
  };
  var ALIAS = { yesil: 'zumrut', kirmizi: 'bordo', kiremit: 'bordo', mavi: 'lacivert', navy: 'lacivert', green: 'zumrut', yellow: 'sari', crimson: 'bordo' };
  var api = { ratio: ratio, mix: mix, toHex: toHex, fgFor: fgFor, build: build, css: css, OFFICES: OFFICES, ALIAS: ALIAS };
  if (typeof module !== 'undefined' && module.exports) { module.exports = api; return; }
  g.OfisTheme = api;

  var H = document.documentElement, KEY = 'ofis-renk', qs = new URLSearchParams(location.search), cur = 'zumrut';
  var norm = function (k) { k = (k || '').toLowerCase(); k = ALIAS[k] || k; return OFFICES[k] ? k : ''; };
  try { cur = norm(qs.get('renk')) || norm(localStorage.getItem(KEY)) || norm(H.dataset.ofis) || cur; } catch (e) { cur = norm(qs.get('renk')) || norm(H.dataset.ofis) || cur; }
  var q = qs.get('tema'); if (q === 'dark' || q === 'light') H.dataset.theme = q; else if (H.dataset.ofisTheme) H.dataset.theme = H.dataset.ofisTheme;
  api.apply = function (k) {
    if (k) cur = k;
    var o = OFFICES[cur], t = build(o.primary, o.accent, H.dataset.theme === 'dark' ? 'dark' : 'light');
    H.style.cssText = css(t); H.dataset.ofis = cur; H.dataset.side = brightSide(t);
    var m = document.querySelector('meta[name=theme-color]'); if (m) m.content = t.sideBg;
  };
  function brightSide(t) { return lum(t.sideBg) > 0.4 ? 'light' : 'dark'; }
  api.get = function () { return cur; };
  api.apply();
  new MutationObserver(function () { api.apply(); }).observe(H, { attributes: true, attributeFilter: ['data-theme'] });
})(typeof window !== 'undefined' ? window : globalThis);
