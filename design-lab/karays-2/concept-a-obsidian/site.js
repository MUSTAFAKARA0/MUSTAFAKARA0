/* KARAYS Obsidian · karays.com sayfa mantığı */
(function () {
  'use strict';
  var d = document, KM = window.KMotion, $ = function (s, r) { return (r || d).querySelector(s); }, $$ = function (s, r) { return [].slice.call((r || d).querySelectorAll(s)); };

  /* ---- başlık ---- */
  var hdr = $('[data-hdr]'), lastY = 0;
  var onScroll = KM.raf(function () {
    var y = scrollY; hdr.classList.toggle('is-scrolled', y > 10);
    var hide = KM.level() >= 2 && y > 700 && y > lastY + 4 && !hdr.contains(d.activeElement) && !menuOpen;
    if (y < lastY - 4 || y < 700) hide = false; if (Math.abs(y - lastY) > 4) hdr.classList.toggle('is-hidden', hide); lastY = y;
  });
  addEventListener('scroll', onScroll, { passive: true }); onScroll();

  /* aktif bağlantı */
  var links = $$('.hdr__nav a'), map = {};
  links.forEach(function (a) { map[a.getAttribute('href').slice(1)] = a; });
  if ('IntersectionObserver' in window) {
    var nio = new IntersectionObserver(function (es) { es.forEach(function (e) { var a = map[e.target.id]; if (a && e.isIntersecting) { links.forEach(function (l) { l.classList.remove('is-active'); l.removeAttribute('aria-current'); }); a.classList.add('is-active'); a.setAttribute('aria-current', 'true'); } }); }, { rootMargin: '-45% 0px -50% 0px' });
    Object.keys(map).forEach(function (id) { var s = d.getElementById(id); if (s) nio.observe(s); });
  }

  /* ---- mobil menü ---- */
  var burger = $('.burger'), menu = $('#menu'), menuOpen = false;
  function focusables() { return [burger].concat($$('a,button', menu)).filter(function (e) { return e === burger || e.offsetParent !== null; }); }
  var inertEls = $$('main,footer,.skip');
  function setMenu(open) {
    if (open === menuOpen) return; menuOpen = open;
    burger.setAttribute('aria-expanded', open); burger.setAttribute('aria-label', open ? 'Menüyü kapat' : 'Menüyü aç');
    d.body.style.overflow = open ? 'hidden' : ''; inertEls.forEach(function (e) { open ? e.setAttribute('inert', '') : e.removeAttribute('inert'); });
    if (open) { menu.hidden = false; menu.classList.remove('is-closing'); void menu.offsetWidth; menu.classList.add('is-open'); setTimeout(function () { var f = $('a', menu); f && f.focus(); }, 60); }
    else {
      menu.classList.remove('is-open'); menu.classList.add('is-closing');
      var done = function () { if (!menuOpen) { menu.hidden = true; menu.classList.remove('is-closing'); } };
      KM.level() === 0 ? done() : setTimeout(done, 480); burger.focus();
    }
  }
  burger.addEventListener('click', function () { setMenu(!menuOpen); });
  menu.addEventListener('click', function (e) { if (e.target.closest('a')) setMenu(false); });
  d.addEventListener('keydown', function (e) {
    if (!menuOpen) return;
    if (e.key === 'Escape') { setMenu(false); return; }
    if (e.key === 'Tab') { var f = focusables(), first = f[0], last = f[f.length - 1], a = d.activeElement;
      if (f.indexOf(a) < 0) { e.preventDefault(); first.focus(); } else if (e.shiftKey && a === first) { e.preventDefault(); last.focus(); } else if (!e.shiftKey && a === last) { e.preventDefault(); first.focus(); } }
  });
  addEventListener('resize', function () { if (innerWidth >= 980 && menuOpen) setMenu(false); });

  /* ---- yapışkan yayın hikâyesi ---- */
  var story = $('[data-story]');
  if (story) {
    var stage = $('.stage', story), steps = $$('.wstep', story), pillT = $('[data-pilltxt]', story), who = $('[data-who]', story), now = $('[data-now]', story), siteTag = $('[data-sitetag]', story);
    var DESC = ['Değişiklikler önce taslağa yazılır; ziyaretçileriniz hiçbir şey görmez.', 'Taslağı yalnızca sizin tarayıcınızda görün; ziyaretçiler canlı siteyi görmeye devam eder.', 'Tek tıkla canlıya alın; her yayın yeni bir sürümdür.', 'Geçmiş sekmesinden önceki sürüme dönün.'];
    var WHO = ['Ziyaretçiler: mevcut canlı siteyi görür', 'Yalnız siz taslağı görürsünüz; ziyaretçiler değişmedi', 'Ziyaretçiler: yeni sürümü görür', 'Ziyaretçiler: önceki sürüme döndü'];
    var NAME = ['Taslak', 'Önizleme', 'Canlı', 'Önceki sürüm'], TAG = ['Canlı site · değişmedi', 'Önizleme · yalnız siz', 'Canlı · yeni sürüm', 'Canlı · geri alındı'], cur = -1;
    function setStep(i) {
      if (i === cur) return; cur = i; stage.dataset.step = i; pillT.textContent = NAME[i]; who.textContent = WHO[i]; siteTag.textContent = TAG[i]; if (now) now.textContent = DESC[i];
      stage.style.setProperty('--prog', i / 3);
      steps.forEach(function (s, k) { s.setAttribute('aria-current', k === i); });
    }
    var sp = KM.raf(function () {
      var r = story.getBoundingClientRect(), total = r.height - innerHeight, p = Math.min(1, Math.max(0, -r.top / total));
      if (r.top < innerHeight && r.bottom > 0) {
        setStep(Math.min(3, Math.floor(p * 4)));
        if (KM.level() === 3 && KM.fine()) {
          var inner = (p * 4) % 1; stage.style.setProperty('--ty', ((inner - .5) * 4).toFixed(2) + 'deg');
        } else stage.style.removeProperty('--ty');
      }
    });
    addEventListener('scroll', sp, { passive: true }); addEventListener('resize', sp); sp();
    steps.forEach(function (b, i) {
      b.addEventListener('click', function () {
        var top = story.getBoundingClientRect().top + scrollY, total = story.offsetHeight - innerHeight;
        scrollTo({ top: top + total * (i + 0.5) / 4, behavior: KM.level() === 0 ? 'auto' : 'smooth' });
        setStep(i);
      });
    });
    /* imleç eğimi: yalnız seviye 3 */
    var sc = $('.stage__scene', story);
    sc.addEventListener('pointermove', function (e) {
      if (KM.level() !== 3 || !KM.fine()) return; var r = sc.getBoundingClientRect();
      stage.style.setProperty('--tx', (-((e.clientY - r.top) / r.height - .5) * 6).toFixed(2) + 'deg');
    });
    sc.addEventListener('pointerleave', function () { stage.style.removeProperty('--tx'); });
  }

  /* ---- beyaz etiket: hero sitesi ofis markalarını giyer ---- */
  var skins = $$('.skin img'), bchips = $$('.bchip'), bname = $('[data-brandname]'), cur2 = 0, auto;
  function skin(i, user) {
    if (user) clearTimeout(auto); if (user && typeof playing !== 'undefined') playing = false;
    if (i === cur2 || !skins[i]) return;
    var prev = skins[cur2]; prev.classList.remove('is-on'); prev.classList.add('is-prev');
    skins[i].classList.add('is-on'); cur2 = i;
    setTimeout(function () { prev.classList.remove('is-prev'); }, 1000);
    bchips.forEach(function (b, n) { b.setAttribute('aria-pressed', n === i); });
    bname.textContent = bchips[i].textContent;
  }
  bchips.forEach(function (b, n) { b.addEventListener('click', function () { skin(n, true); }); });
  /* parsel haritası: odak / dokunma */
  $$('.parcel[data-parcel]').forEach(function (g) {
    function tog() { var on = g.classList.toggle('is-on'); g.setAttribute('aria-pressed', on); g.setAttribute('aria-label', 'Ofis ' + g.dataset.parcel + ': başka ofis' + (on ? '. Erişim yok: bu ofisin verisi sizin ofisinizden okunamaz.' : '. Dokunun: erişim durumunu göster')); }
    g.addEventListener('click', tog);
    g.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); tog(); } });
  });
  var MAXSKIN = innerWidth < 768 ? 2 : skins.length - 1, STEP = innerWidth < 768 ? 2100 : 2600;
  var ctl = $('[data-skinctl]'), playing = false;
  function label() { ctl.textContent = playing ? 'Duraklat' : (cur2 >= MAXSKIN ? 'Yeniden oynat' : 'Oynat'); ctl.setAttribute('aria-pressed', playing); }
  function tick() { clearTimeout(auto); if (!playing) return; if (cur2 >= MAXSKIN) { playing = false; label(); return; }
    auto = setTimeout(function () { if (!playing) return; if (KM.level() < 2) { playing = false; label(); return; } skin(cur2 + 1); tick(); }, STEP); }
  ctl.addEventListener('click', function () { if (playing) { playing = false; clearTimeout(auto); } else { if (cur2 >= MAXSKIN) skin(0); playing = true; tick(); } label(); });
  bchips.forEach(function (b) { b.addEventListener('click', function () { playing = false; label(); }); });
  if (skins.length && KM.level() >= 2) setTimeout(function () { playing = true; label(); tick(); }, 2200); else label();

  /* ---- özellik defteri: dokunmatikte merkez satırı vurgula ---- */
  var feats = $$('.feat');
  if ('IntersectionObserver' in window && !KM.fine()) {
    var fio = new IntersectionObserver(function (es) { es.forEach(function (e) { e.target.classList.toggle('is-on', e.isIntersecting); }); }, { rootMargin: '-42% 0px -42% 0px' });
    feats.forEach(function (f) { fio.observe(f); });
  }

  /* ---- aile galerisi ---- */
  var thumbs = $$('.thumb'), vimg = $('[data-vimg]'), vname = $('[data-vname]'), vno = $('[data-vno]'), vi = 0;
  function show(i, focus) {
    i = (i + thumbs.length) % thumbs.length; if (i === vi && !focus) return; vi = i;
    var t = thumbs[i];
    thumbs.forEach(function (b, k) { b.setAttribute('aria-pressed', k === i); });
    var swap = KM.level() > 0;
    if (swap) vimg.classList.add('is-swap');
    setTimeout(function () {
      vimg.src = t.dataset.src; vimg.alt = t.dataset.name + ' tasarım ailesinin ana sayfa önizlemesi'; vname.textContent = t.dataset.name; vno.textContent = String(i + 1).padStart(2, '0') + ' / ' + thumbs.length;
      var done = function () { vimg.classList.remove('is-swap'); };
      vimg.complete ? requestAnimationFrame(done) : (vimg.onload = done);
    }, swap ? 180 : 0);
    if (focus) { t.focus(); t.scrollIntoView({ block: 'nearest', inline: 'center' }); }
  }
  thumbs.forEach(function (b, i) { b.addEventListener('click', function () { show(i); }); b.addEventListener('keydown', function (e) {
    var n = { ArrowRight: 1, ArrowDown: 3, ArrowLeft: -1, ArrowUp: -3 }[e.key]; if (n) { e.preventDefault(); var t = i + n; if (t >= 0 && t < thumbs.length) show(t, true); }
  }); });

  /* ---- SSS ---- */
  $$('.qa__q').forEach(function (q) {
    q.addEventListener('click', function () {
      var open = q.getAttribute('aria-expanded') === 'true';
      q.setAttribute('aria-expanded', !open); d.getElementById(q.getAttribute('aria-controls')).classList.toggle('is-open', !open);
    });
  });

  /* ---- 4 adım çizgisi ---- */
  var stairs = $('[data-stairs]');
  if (stairs) {
    var st = KM.raf(function () {
      var r = stairs.getBoundingClientRect(), p = Math.min(1, Math.max(0, (innerHeight * 0.8 - r.top) / (r.height + innerHeight * 0.2)));
      stairs.style.setProperty('--sp', KM.level() === 0 ? 1 : p.toFixed(3));
    });
    addEventListener('scroll', st, { passive: true }); addEventListener('resize', st); KM.on(st); st();
  }

  /* ---- form ---- */
  var form = $('[data-form]'), done = $('[data-done]'), banner = $('[data-errbanner]');
  var RULES = {
    ad: function (v) { return v.trim().split(/\s+/).filter(Boolean).length >= 2 ? '' : 'Ad ve soyadınızı birlikte yazın.'; },
    ofis: function (v) { return v.trim().length >= 2 ? '' : 'Ofisinizin adını yazın.'; },
    tel: function (v) { var n = v.replace(/\D/g, ''); return /^(0?5\d{9}|0?[2-4]\d{9})$/.test(n) ? '' : 'Geçerli bir telefon numarası girin, örn. 0532 000 00 00.'; },
    mail: function (v) { return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.trim()) ? '' : 'Geçerli bir e-posta adresi girin.'; },
    kvkk: function (v, el) { return el.checked ? '' : 'Devam etmek için onay vermelisiniz.'; }
  };
  function check(el) {
    var rule = RULES[el.name]; if (!rule) return true; var m = rule(el.value, el), err = d.getElementById('e-' + el.id.replace('f-', ''));
    err.textContent = m; err.classList.toggle('on', !!m); el.setAttribute('aria-invalid', !!m); return !m;
  }
  $$('input[required]', form).forEach(function (el) {
    el.addEventListener('blur', function () { if (el.value || el.type === 'checkbox' ) check(el); });
    el.addEventListener('input', function () { if (el.getAttribute('aria-invalid') === 'true') check(el); });
    el.addEventListener('change', function () { if (el.getAttribute('aria-invalid') === 'true') check(el); });
  });
  form.addEventListener('submit', function (e) {
    e.preventDefault(); banner.hidden = true;
    var bad = $$('input[required]', form).filter(function (el) { return !check(el); });
    if (bad.length) { bad[0].focus(); form.classList.remove('shake'); void form.offsetWidth; form.classList.add('shake'); return; }
    var btn = $('[type=submit]', form), lab = $('[data-sublabel]', form); btn.classList.add('is-busy'); btn.disabled = true; lab.textContent = 'Doğrulanıyor';
    setTimeout(function () {
      btn.classList.remove('is-busy'); btn.disabled = false; lab.textContent = 'Bilgi al';
      banner.hidden = true; form.hidden = true; done.hidden = false; done.classList.remove('is-in'); void done.offsetWidth; done.classList.add('is-in'); done.focus();
    }, KM.level() === 0 ? 0 : 900);
  });
  $('[data-showerr]').addEventListener('click', function () { done.hidden = true; form.hidden = false; banner.hidden = false; banner.setAttribute('tabindex', '-1'); banner.focus(); });
  $('[data-reset]').addEventListener('click', function () { form.reset(); $$('.err', form).forEach(function (x) { x.classList.remove('on'); x.textContent = ''; }); $$('[aria-invalid]', form).forEach(function (x) { x.removeAttribute('aria-invalid'); }); banner.hidden = true; done.hidden = true; form.hidden = false; setTimeout(function () { $('#f-ad').focus(); }, 0); });
})();
