/* Prototip denetimi: 4 ofis rengini canlı değiştirir (gerçek üründe yok). */
(function () {
  var O = window.OfisTheme, D = document, box = D.getElementById('ofisPick'); if (!O || !box) return;
  var b = [].slice.call(box.querySelectorAll('button[data-o]')), h = D.getElementById('ofisHex');
  var paint = function () {
    var c = O.get();
    b.forEach(function (x) { var on = x.dataset.o === c; x.setAttribute('aria-checked', on); x.tabIndex = on ? 0 : -1; });
    if (h) h.textContent = O.OFFICES[c].primary;
  };
  var pick = function (k, f) {
    O.apply(k); paint();
    try { localStorage.setItem('ofis-renk', k); } catch (e) { /* özel mod */ }
    if (f) b.filter(function (x) { return x.dataset.o === k; })[0].focus();
  };
  b.forEach(function (x, i) {
    x.addEventListener('click', function () { pick(x.dataset.o); });
    x.addEventListener('keydown', function (e) {
      var d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
      if (d) { e.preventDefault(); pick(b[(i + d + b.length) % b.length].dataset.o, true); }
    });
  });
  paint();
})();
