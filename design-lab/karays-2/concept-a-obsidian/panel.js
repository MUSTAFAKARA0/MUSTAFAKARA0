/* KARAYS Obsidian · panel.html mantığı: tema, menü, iskelet yükleme */
(function () {
  'use strict';
  var d = document, root = d.documentElement, KM = window.KMotion, $ = function (s) { return d.querySelector(s); };
  /* tema */
  var tb = $('[data-theme-toggle]');
  function paint() { var l = root.dataset.theme === 'light'; tb.setAttribute('aria-pressed', l); tb.setAttribute('aria-label', l ? 'Koyu temaya geç' : 'Açık temaya geç'); }
  paint();
  tb.addEventListener('click', function (e) {
    var next = root.dataset.theme === 'light' ? 'dark' : 'light';
    function set() { root.dataset.theme = next; try { localStorage.setItem('karays-a-theme', next); } catch (x) {} paint(); }
    if (d.startViewTransition && KM.level() >= 1) {
      var r = tb.getBoundingClientRect(); root.style.setProperty('--tx', (r.left + r.width / 2) + 'px'); root.style.setProperty('--ty', (r.top + r.height / 2) + 'px');
      d.startViewTransition(set);
    } else set();
  });
  /* mobil menü */
  var side = $('#p-side'), burger = $('[data-burger]'), scrim = $('[data-scrim]');
  function setSide(o) {
    side.classList.toggle('is-open', o); scrim.classList.toggle('is-on', o); burger.setAttribute('aria-expanded', o);
    burger.setAttribute('aria-label', o ? 'Menüyü kapat' : 'Menüyü aç');
    if (o) { var f = side.querySelector('a'); f && f.focus(); } else if (innerWidth < 1024) burger.focus();
  }
  burger.addEventListener('click', function () { setSide(!side.classList.contains('is-open')); });
  scrim.addEventListener('click', function () { setSide(false); });
  d.addEventListener('keydown', function (e) {
    if (!side.classList.contains('is-open')) return;
    if (e.key === 'Escape') setSide(false);
    if (e.key === 'Tab') { var f = [].slice.call(side.querySelectorAll('a')).concat([burger]); var a = d.activeElement;
      if (e.shiftKey && a === f[0]) { e.preventDefault(); f[f.length - 1].focus(); } else if (!e.shiftKey && a === f[f.length - 1]) { e.preventDefault(); f[0].focus(); } }
  });
  /* iskelet → içerik */
  var skel = $('[data-skel]'), live = $('[data-live]'), status = $('[data-status]'), bars = $('[data-bars]'), ring = $('.p-ring__v'), timer;
  function load(ms) {
    clearTimeout(timer); skel.hidden = false; live.hidden = true; live.classList.remove('p-live-in'); status.textContent = 'Panel yükleniyor';
    if (ring) ring.setAttribute('stroke-dasharray', '0 100'); bars.classList.remove('is-in');
    timer = setTimeout(function () {
      skel.hidden = true; live.hidden = false; void live.offsetWidth; live.classList.add('p-live-in'); status.textContent = 'Panel yüklendi';
      requestAnimationFrame(function () { bars.classList.add('is-in'); if (ring) ring.setAttribute('stroke-dasharray', '13 100'); });
    }, ms);
  }
  $('[data-reload]').addEventListener('click', function () { load(1600); });
  load(KM.level() === 0 ? 0 : 1300);
})();
