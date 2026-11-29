/* KARAYS Gün Işığı · panel etkileşimleri: tema, çekmece, yayın çizgisi, aralık/boş durum, sekmeler, iskelet */
(() => {
  const D = document, H = D.documentElement, $ = (s, r = D) => [...r.querySelectorAll(s)], $1 = (s, r = D) => r.querySelector(s);
  const K = window.KARAYS;

  /* tema (açık varsayılan) */
  const tb = $1('#theme'), ti = $1('#themeIc');
  const paintTheme = () => {
    const dark = H.dataset.theme === 'dark';
    tb.setAttribute('aria-pressed', dark);
    tb.setAttribute('aria-label', dark ? 'Açık temaya geç' : 'Koyu temaya geç');
    ti.setAttribute('href', dark ? '#i-sun' : '#i-moon');
  };
  tb.addEventListener('click', () => {
    const r = tb.getBoundingClientRect(), next = H.dataset.theme === 'dark' ? 'light' : 'dark';
    K.swap(() => { H.dataset.theme = next; paintTheme(); }, r.left + r.width / 2, r.top + r.height / 2);
    try { localStorage.setItem('karays-theme', next); } catch (e) { /* özel mod */ }
  });
  paintTheme();

  /* mobil çekmece */
  const side = $1('#side'), scrim = $1('#scrim'), op = $1('#sopen');
  let rel = null;
  const drawer = (open) => {
    side.classList.toggle('open', open); scrim.classList.toggle('open', open); op.setAttribute('aria-expanded', open);
    D.body.style.overflow = open ? 'hidden' : '';
    if (open) { rel = K.trap(side, () => drawer(false)); setTimeout(() => $1('.sn a', side).focus(), 60); }
    else { rel && rel(); rel = null; op.focus({ preventScroll: true }); }
  };
  op.addEventListener('click', () => drawer(true));
  $1('#sclose').addEventListener('click', () => drawer(false));
  scrim.addEventListener('click', () => drawer(false));
  $('.sn a', side).forEach((a) => a.addEventListener('click', () => side.classList.contains('open') && drawer(false)));
  addEventListener('resize', () => innerWidth >= 1000 && side.classList.contains('open') && drawer(false));

  /* yayın çizgisi */
  const T = [
    ['Taslağa kaydedin', 'Değişiklikler önce taslağa yazılır; ziyaretçileriniz hiçbir şey görmez.'],
    ['Önizleyin', 'Taslağı yalnızca sizin tarayıcınızda görün; ziyaretçiler canlı siteyi görmeye devam eder.'],
    ['Yayınlayın', 'Tek tıkla canlıya alın; her yayın yeni bir sürümdür.'],
    ['Gerekirse geri alın', 'Geçmiş sekmesinden önceki sürüme dönün.'],
  ];
  const tl = $1('#tl');
  const step = (i) => {
    tl.dataset.step = i; tl.style.setProperty('--n', i);
    $('button', tl).forEach((b) => b.setAttribute('aria-pressed', +b.dataset.i === i));
    $1('#pubT').textContent = T[i][0]; $1('#pubP').textContent = T[i][1];
  };
  $('button', tl).forEach((b) => b.addEventListener('click', () => step(+b.dataset.i)));
  step(2);

  /* zaman aralığı: yalnız 30 günün örnek verisi var; diğerleri dürüst boş durum */
  const r30 = $1('.r30'), re = $1('#rEmpty');
  const range = (v) => {
    $('.rng2 button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.r === v));
    const ok = v === '30';
    r30.hidden = !ok; re.hidden = ok;
    $1('.sub').firstChild.textContent = `Son ${v} günün özeti · `;
    $1('#reH').textContent = `${v} günlük aralık için örnek veri hazırlanmadı`;
  };
  $('.rng2 button').forEach((b) => b.addEventListener('click', () => range(b.dataset.r)));
  $1('#re30').addEventListener('click', () => { range('30'); $('.rng2 button')[1].focus(); });

  /* sekmeler (ok tuşlarıyla) */
  const tabs = $('[role=tab]');
  const pick = (t, focus) => {
    tabs.forEach((x) => { const on = x === t; x.setAttribute('aria-selected', on); x.tabIndex = on ? 0 : -1; $1('#' + x.getAttribute('aria-controls')).hidden = !on; });
    if (focus) t.focus();
    reveal();
  };
  tabs.forEach((t, i) => {
    t.addEventListener('click', () => pick(t));
    t.addEventListener('keydown', (e) => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (d) { e.preventDefault(); pick(tabs[(i + d + tabs.length) % tabs.length], true); } });
  });

  /* çubuklar: görünür olunca dolar */
  const groups = $('.bars,.hbar,.rank');
  groups.forEach((g) => $('li', g).forEach((li, k) => li.style.setProperty('--k', k)));
  const io = 'IntersectionObserver' in window ? new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { threshold: 0.2 }) : null;
  function reveal() { groups.forEach((g) => { if (io && !g.hidden && !g.classList.contains('in')) io.observe(g); else if (!io) g.classList.add('in'); }); }
  reveal();

  /* markalı yükleme iskeleti (4,2 sn sınırlı) */
  const sb = $1('#skbtn'), pg = $1('#main');
  let tm = 0;
  const loading = (on) => {
    pg.classList.toggle('is-loading', on); pg.setAttribute('aria-busy', on);
    sb.setAttribute('aria-pressed', on); sb.textContent = on ? 'Yükleniyor…' : 'Yükleme durumunu göster';
  };
  sb.addEventListener('click', () => { clearTimeout(tm); loading(true); tm = setTimeout(() => loading(false), K.level() === 0 ? 1500 : 4300); });
  if (/[?&]skeleton/.test(location.search)) { loading(true); }
  if (/[?&]range=(7|90)/.test(location.search)) range(location.search.match(/range=(7|90)/)[1]);
})();
