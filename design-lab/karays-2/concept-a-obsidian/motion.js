/* KARAYS Obsidian · hareket motoru (vanilla, bağımlılıksız).
   Seviyeler: 0 Kapalı · 1 Minimal · 2 Dengeli · 3 Sinematik. <html data-motion> ile yönetilir. */
(function () {
  'use strict';
  var d = document, root = d.documentElement, KEY = 'karays-a-motion';
  var mq = window.matchMedia('(prefers-reduced-motion: reduce)');
  var fine = window.matchMedia('(hover:hover) and (pointer:fine)');
  var pref = 2;
  try { var v = localStorage.getItem(KEY); if (v !== null && +v >= 0 && +v <= 3) pref = +v; } catch (e) {}
  var listeners = [];
  function cap() {
    if (mq.matches) return 0;
    if (innerWidth < 768 || (navigator.hardwareConcurrency || 8) <= 4) return 2;
    return 3;
  }
  function level() { return Math.min(pref, cap()); }
  function reason() {
    if (mq.matches) return 'Sistem "hareketi azalt" istiyor: seviye 0\'a zorlandı.';
    if (innerWidth < 768) return 'Dar ekranda en çok seviye 2 kullanılır.';
    if ((navigator.hardwareConcurrency || 8) <= 4) return 'Düşük işlemci çekirdeği: en çok seviye 2.';
    return 'Tercih bu tarayıcıda saklanır.';
  }
  function apply() {
    var l = level();
    root.setAttribute('data-motion', l); var st = d.querySelector('.stage'); if (st) st.dataset.lv = l;
    listeners.forEach(function (f) { f(l); });
    if (dock) paintDock();
  }
  var KM = window.KMotion = {
    level: level,
    on: function (f) { listeners.push(f); },
    raf: function (fn) { var p = false; return function () { if (p) return; p = true; requestAnimationFrame(function () { p = false; fn(); }); }; },
    fine: function () { return fine.matches; }
  };
  mq.addEventListener && mq.addEventListener('change', apply);
  addEventListener('resize', KM.raf(apply));

  /* ---- hareket seçici ---- */
  var dock, dBtn, dPanel, dRow, dNote, NAMES = ['Kapalı', 'Minimal', 'Dengeli', 'Sinematik'];
  function buildDock() {
    dock = d.createElement('div'); dock.className = 'dock';
    dock.innerHTML = '<button type="button" class="dock__btn" aria-expanded="false" aria-controls="dockp"><svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true"><path d="M2 5h16M2 10h16M2 15h16"/><circle cx="6" cy="5" r="2" fill="currentColor"/><circle cx="13" cy="10" r="2" fill="currentColor"/><circle cx="8" cy="15" r="2" fill="currentColor"/></svg><span>Hareket</span><b></b></button>' +
      '<div class="dock__panel" id="dockp" hidden role="group" aria-label="Hareket seviyesi"><span class="dock__lbl">Hareket seviyesi</span><div class="dock__row" role="radiogroup" aria-label="Hareket seviyesi"></div><p class="dock__note" aria-live="polite"></p></div>';
    var slot = d.querySelector('[data-dock-slot]'); (slot || d.body).appendChild(dock);
    dBtn = dock.querySelector('.dock__btn'); dPanel = dock.querySelector('.dock__panel');
    dRow = dock.querySelector('.dock__row'); dNote = dock.querySelector('.dock__note');
    for (var i = 0; i < 4; i++) {
      var b = d.createElement('button'); b.type = 'button'; b.setAttribute('role', 'radio'); b.dataset.l = i;
      b.textContent = i; b.setAttribute('aria-label', i + ' ' + NAMES[i]); dRow.appendChild(b);
    }
    dBtn.addEventListener('click', function () { var o = dPanel.hidden; dPanel.hidden = !o; dBtn.setAttribute('aria-expanded', o); if (o) dRow.querySelector('[aria-checked="true"]').focus(); });
    dRow.addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b || b.disabled) return;
      pref = +b.dataset.l; try { localStorage.setItem(KEY, pref); } catch (x) {} apply();
    });
    dock.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && !dPanel.hidden) { dPanel.hidden = true; dBtn.setAttribute('aria-expanded', 'false'); dBtn.focus(); }
      var b = e.target.closest && e.target.closest('[role=radio]');
      if (b && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) {
        e.preventDefault(); var n = +b.dataset.l + (e.key === 'ArrowRight' ? 1 : -1), t = dRow.children[n];
        if (t && !t.disabled) { t.click(); t.focus(); }
      }
    });
    d.addEventListener('click', function (e) { if (!dock.contains(e.target) && !dPanel.hidden) { dPanel.hidden = true; dBtn.setAttribute('aria-expanded', 'false'); } });
    paintDock();
  }
  function paintDock() {
    var l = level(), c = cap();
    dBtn.querySelector('b').innerHTML = l + '<em> · ' + NAMES[l] + '</em>'; dBtn.title = dBtn.setAttribute('aria-label', 'Hareket seviyesi: ' + l + ' ' + NAMES[l]) || 'Hareket seviyesi';
    [].forEach.call(dRow.children, function (b) {
      var n = +b.dataset.l; b.setAttribute('aria-checked', n === l); b.tabIndex = n === l ? 0 : -1; b.disabled = n > c;
    });
    dNote.textContent = reason();
  }

  /* ---- metin bölme ---- */
  function splitEl(el) {
    var n = 0;
    (function walk(node) {
      [].slice.call(node.childNodes).forEach(function (c) {
        if (c.nodeType === 3) {
          var f = d.createDocumentFragment();
          c.nodeValue.split(/(\s+)/).forEach(function (p) {
            if (!p) return;
            if (/^\s+$/.test(p)) { f.appendChild(d.createTextNode(' ')); return; }
            var w = d.createElement('span'), i = d.createElement('span');
            w.className = 'w'; i.className = 'wi'; i.style.setProperty('--wi', n++); i.textContent = p; w.appendChild(i); f.appendChild(w);
          });
          node.replaceChild(f, c);
        } else if (c.nodeType === 1) walk(c);
      });
    })(el);
  }

  /* ---- görünürlük ---- */
  function initReveal() {
    d.querySelectorAll('[data-split]').forEach(splitEl);
    d.querySelectorAll('[data-reveal-group]').forEach(function (g) { [].forEach.call(g.children, function (c, i) { c.style.setProperty('--ri', i); }); });
    d.querySelectorAll('.hero .eyebrow,.hero .lead,.hero__cta').forEach(function (e, i) { e.setAttribute('data-in', ''); e.style.setProperty('--k', i + 2); });
    var els = d.querySelectorAll('[data-split],[data-reveal],[data-reveal-group]>*,.done');
    if (!('IntersectionObserver' in window)) { els.forEach(function (e) { e.classList.add('is-in'); }); return; }
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('is-in'); io.unobserve(e.target); if (e.target.querySelector && e.target.querySelector('[data-count]')) countUp(e.target); } });
    }, { threshold: 0.12, rootMargin: '0px 0px -6% 0px' });
    els.forEach(function (e) { io.observe(e); });
  }
  function countUp(scope) {
    if (level() < 2) return;
    scope.querySelectorAll('[data-count]').forEach(function (el) {
      var to = +el.dataset.count, t0 = performance.now(), dur = 1000;
      (function step(t) {
        var k = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - k, 3);
        el.textContent = Math.round(to * e);
        if (k < 1) requestAnimationFrame(step);
      })(t0);
    });
  }

  /* ---- paralaks, imleç ışığı, manyetik düğme (seviye 3) ---- */
  function initPointer() {
    var hero = d.querySelector('[data-parallax]'), mags = [].slice.call(d.querySelectorAll('[data-magnetic]'));
    var px = 0, py = 0, tx = 0, ty = 0, pend = false;
    function frame() {
      pend = false;
      if (level() === 3 && fine.matches) {
        root.style.setProperty('--sx', tx + 'px'); root.style.setProperty('--sy', ty + 'px');
        root.style.setProperty('--mx-px', tx + 'px'); root.style.setProperty('--my-px', ty + 'px');
        if (hero) {
          var r = hero.getBoundingClientRect();
          if (r.bottom > 0 && r.top < innerHeight) {
            var nx = (tx - (r.left + r.width / 2)) / r.width, ny = (ty - (r.top + r.height / 2)) / r.height;
            hero.style.setProperty('--px', (nx * 60).toFixed(1)); hero.style.setProperty('--py', (ny * 40).toFixed(1));
            hero.style.setProperty('--hry', (nx * 7).toFixed(2) + 'deg'); var fw = hero.querySelector('.win--front'); if (fw) { var fr = fw.getBoundingClientRect(); fw.style.setProperty('--gx', ((tx - fr.left) / fr.width * 100).toFixed(1) + '%'); fw.style.setProperty('--gy', ((ty - fr.top) / fr.height * 100).toFixed(1) + '%'); }
          }
        }
        mags.forEach(function (m) {
          var b = m.getBoundingClientRect(), cx = b.left + b.width / 2, cy = b.top + b.height / 2, dx = tx - cx, dy = ty - cy;
          if (Math.hypot(dx, dy) < Math.max(b.width, b.height) * 0.9) {
            m.style.transition = 'transform .15s ease-out'; m.style.transform = 'translate(' + (dx * 0.22).toFixed(1) + 'px,' + (dy * 0.3).toFixed(1) + 'px)'; m._m = 1;
          } else if (m._m) { m._m = 0; m.style.transition = 'transform .6s var(--ease-spring)'; m.style.transform = ''; }
        });
      }
    }
    addEventListener('pointermove', function (e) { tx = e.clientX; ty = e.clientY; if (level() === 3 && !pend) { pend = true; requestAnimationFrame(frame); } }, { passive: true });
    KM.on(function (l) { if (l !== 3) { mags.forEach(function (m) { m.style.transform = ''; }); if (hero) { hero.style.removeProperty('--px'); hero.style.removeProperty('--py'); hero.style.removeProperty('--hry'); } } });
    /* kaydırmada ürün penceresi düzleşir (seviye 2+) */
    if (hero) {
      var sc = KM.raf(function () {
        if (level() < 2) { hero.style.removeProperty('--hrx'); return; }
        var k = Math.min(1, Math.max(0, scrollY / (innerHeight * 0.7))); root.style.setProperty('--sy-s', Math.min(3, scrollY / innerHeight).toFixed(3));
        hero.style.setProperty('--hrx', (14 - k * 11).toFixed(2) + 'deg');
      });
      addEventListener('scroll', sc, { passive: true }); sc();
    }
  }

  function init() {
    buildDock(); apply(); initReveal(); initPointer();
  }
  if (d.readyState === 'loading') d.addEventListener('DOMContentLoaded', init); else init();
})();
