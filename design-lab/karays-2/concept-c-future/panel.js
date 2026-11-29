/* KARAYS Future · panel etkileşimleri: tema geçişi, grafik, sparkline, iskelet, çekmece */
(() => {
  const D = document, H = D.documentElement, $ = (s, r = D) => [...r.querySelectorAll(s)], $1 = (s, r = D) => r.querySelector(s);
  const K = window.KARAYS;

  /* --- Tema (açık/koyu) + dairesel geçiş --- */
  const tb = $1('#theme');
  const paintTheme = () => {
    const dark = H.dataset.theme === 'dark';
    tb.setAttribute('aria-pressed', dark);
    tb.setAttribute('aria-label', dark ? 'Açık temaya geç' : 'Koyu temaya geç');
  };
  tb.addEventListener('click', () => {
    const r = tb.getBoundingClientRect(), next = H.dataset.theme === 'dark' ? 'light' : 'dark';
    K.swap(() => { H.dataset.theme = next; paintTheme(); }, r.left + r.width / 2, r.top + r.height / 2);
    try { localStorage.setItem('karays-theme', next); } catch (e) { /* özel mod */ }
  });
  paintTheme();

  /* --- Mobil çekmece --- */
  const side = $1('#side'), scrim = $1('#scrim'), op = $1('#sopen');
  let rel = null;
  const drawer = (open) => {
    side.classList.toggle('open', open); scrim.classList.toggle('open', open); op.setAttribute('aria-expanded', open);
    D.body.style.overflow = open ? 'hidden' : '';
    if (open) { rel = K.trap(side, () => drawer(false)); setTimeout(() => $1('.sn a', side).focus(), 60); }
    else { rel?.(); rel = null; op.focus({ preventScroll: true }); }
  };
  op.addEventListener('click', () => drawer(true));
  $1('#sclose').addEventListener('click', () => drawer(false));
  scrim.addEventListener('click', () => drawer(false));
  addEventListener('resize', () => innerWidth >= 900 && side.classList.contains('open') && drawer(false));

  /* --- Toplamlar çubukları (yalnız gerçek örnek toplamlar; günlük seri yok) --- */
  $('.src').forEach((s) => {
    if (!('IntersectionObserver' in window) || K.level() === 0) return s.classList.add('in');
    const o = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { s.classList.add('in'); o.disconnect(); } }));
    o.observe(s);
  });

  /* --- Yayın akışı çizgisi: adım seçince gerçek açıklama --- */
  const TXT = ['Değişiklikler önce taslağa yazılır; ziyaretçileriniz hiçbir şey görmez.', 'Taslağı yalnızca sizin tarayıcınızda görün; ziyaretçiler canlı siteyi görmeye devam eder.', 'Tek tıkla canlıya alın; her yayın yeni bir sürümdür.', 'Geçmiş sekmesinden önceki sürüme dönün.'];
  $('#tl button').forEach((b) => b.addEventListener('click', () => {
    $('#tl button').forEach((x) => x.setAttribute('aria-pressed', x === b));
    $1('#tlt').textContent = TXT[+b.dataset.i];
  }));

  /* --- Yükleme iskeleti (marka bloklarında plan çizgisi + parıltı) --- */
  const sb = $1('#skbtn'), bd = $1('#bd');
  let tm = 0;
  const loading = (on) => {
    $('.bk', bd).forEach((b) => b.classList.toggle('loading', on));
    sb.setAttribute('aria-pressed', on); sb.textContent = on ? 'Yükleniyor…' : 'Yükleme durumunu göster';
    bd.setAttribute('aria-busy', on);
  };
  sb.addEventListener('click', () => { clearTimeout(tm); loading(true); tm = setTimeout(() => loading(false), K.level() === 0 ? 1200 : 4300); });
  if (/[?&]skeleton/.test(location.search)) loading(true);
})();
