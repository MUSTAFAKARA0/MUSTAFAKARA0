/* Giriş prototipi: durum makinesi, doğrulama (gerçek hata metinleriyle), şifre göster/gizle, şifre gücü, hareket seviyeleri. Bağımlılık yok. */
(function () {
  'use strict';
  var D = document, H = D.documentElement;
  var $ = function (s, r) { return (r || D).querySelector(s); };
  var $$ = function (s, r) { return [].slice.call((r || D).querySelectorAll(s)); };

  /* ---- hareket seviyeleri: 0 kapalı · 1 minimal · 2 dengeli · 3 sinematik ---- */
  var mq = matchMedia('(prefers-reduced-motion: reduce)'), msel = $('#mot'), want = 2;
  try { var sv = localStorage.getItem('giris-hareket'); if (sv && /^[0-3]$/.test(sv)) want = +sv; } catch (e) { /* özel mod */ }
  function cap() { return mq.matches ? 0 : (innerWidth < 768 || (navigator.hardwareConcurrency || 8) <= 4) ? 2 : 3; }
  function motion() {
    var l = Math.min(want, cap());
    H.dataset.motion = l;
    if (msel) {
      msel.value = String(want);
      var n = $('#motInfo');
      if (n) n.textContent = l === want ? '' : 'etkin ' + l;
    }
  }
  if (msel) msel.addEventListener('change', function () { want = +msel.value; try { localStorage.setItem('giris-hareket', want); } catch (e) { /* yok say */ } motion(); });
  if (mq.addEventListener) mq.addEventListener('change', motion);
  motion();
  /* seviye 3: panelde imleç paralaksı (yalnız transform; sonsuz animasyon yok) */
  var pn = $('.panel'), raf = 0;
  if (pn) pn.addEventListener('pointermove', function (e) {
    if (H.dataset.motion !== '3' || raf) return;
    raf = requestAnimationFrame(function () {
      var r = pn.getBoundingClientRect();
      pn.style.setProperty('--px', ((e.clientX - r.left) / r.width - .5).toFixed(3));
      pn.style.setProperty('--py', ((e.clientY - r.top) / r.height - .5).toFixed(3));
      raf = 0;
    });
  });

  var cfgEl = $('#cfg'), app = $('#app');
  if (!cfgEl || !app) return;
  var cfg = JSON.parse(cfgEl.textContent), form = $('#f'), alertEl = $('.slot[data-id=alert]'), note = $('#note'), busyEl = $('#busy');
  var h1 = $('#h1'), desc = $('#desc'), cur = '', timer = 0;
  var d0 = desc ? desc.textContent : '';
  var inputs = form ? $$('input[data-d]', form) : [];

  function setNote(t) { if (note) note.textContent = t || ''; }
  var ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M12 8v4M12 16h.01"/></svg>';
  function clearErr() {
    inputs.forEach(function (i) { i.removeAttribute('aria-invalid'); i.setAttribute('aria-describedby', i.dataset.d); });
    $$('.slot').forEach(function (x) { x.textContent = ''; });
  }
  /* hata: ya genel uyarı kutusu (gerçek uygulamadaki gibi role=alert) ya da alan altı (doğrulama kodu) */
  function showErr(tone, text, names) {
    var inField = cfg.place === 'field', slot = inField ? $$('.slot[data-id]').filter(vis).filter(function (x) { return x !== alertEl; })[0] : alertEl;
    if (!slot) return;
    /* role=alert yalnız hata varken oluşturulur (gerçek uygulamadaki gibi koşullu) */
    var box = D.createElement('p'); box.id = slot.dataset.id; box.setAttribute('role', 'alert');
    if (inField) { box.className = 'ferr'; box.textContent = text; }
    else { box.className = 'msg msg--' + tone; box.innerHTML = ICON; var sp = D.createElement('span'); sp.textContent = text; box.appendChild(sp); }
    slot.appendChild(box);
    inputs.filter(vis).forEach(function (i) {
      if (names && names.indexOf(i.name) < 0) return;
      i.setAttribute('aria-invalid', 'true'); i.setAttribute('aria-describedby', (i.dataset.d + ' ' + box.id).trim());
    });
  }
  var vis = function (e) { return !e.closest('[hidden]'); };
  function codeOk() { var c = $$('input[data-mode=code]').filter(vis)[0]; return !!c && c.value.replace(/\s/g, '').length === 6; }
  function sub() { return $$('button[type=submit]', form).filter(vis)[0]; }
  function setBusy(on) {
    if (!form) return;
    form.setAttribute('aria-busy', on);
    var b = sub();
    if (b) { b.setAttribute('aria-busy', on); b.disabled = on || (cfg.kind === 'mfa' && !codeOk()); }
    inputs.forEach(function (i) { i.readOnly = on; });
    if (busyEl) busyEl.textContent = on ? (cfg.busy || 'İşleniyor…') : '';
  }

  function set(s) {
    if (!cfg.states[s]) s = cfg.def;
    clearTimeout(timer); cur = s;
    var c = cfg.states[s];
    app.dataset.state = s;
    $$('[data-in]').forEach(function (e) { e.hidden = e.dataset.in.split(' ').indexOf(s) < 0; });
    $$('[data-s]').forEach(function (b) { b.setAttribute('aria-pressed', b.dataset.s === s); });
    if (h1 && c.title) h1.textContent = c.title;
    if (desc) { desc.textContent = c.desc !== undefined ? c.desc : d0; desc.hidden = !desc.textContent; }
    clearErr();
    if (form) {
      form.reset();
      inputs.forEach(function (i) {
        var v = c.fill && c.fill[i.name]; if (v !== undefined) i.value = v;
        if (i.dataset.mode === 'code') i.dispatchEvent(new Event('input'));
      });
      strength();
    }
    if (c.alert) showErr(c.alert[0], c.alert[1], c.invalid);
    setBusy(!!c.busy);
    setNote(c.note);
  }

  /* ---- doğrulama: sunucudaki gerçek mesajlarla ---- */
  function validate() {
    var v = {}; inputs.filter(vis).forEach(function (i) { v[i.name] = i.value; });
    var k = cfg.kind;
    if ((k === 'login' || k === 'reset') && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.email)) return ['danger', 'Geçerli bir e-posta adresi girin.', ['email']];
    if (k === 'login' && v.password.length < 6) return ['danger', 'Şifre en az 6 karakter olmalıdır.', ['password']];
    if (k === 'pass') {
      var p = v.password, pb = ['password'];
      if (p.length < 10) return ['danger', 'Şifre en az 10 karakter olmalıdır.', pb];
      if (p.length > 200) return ['danger', 'Şifre çok uzun.', pb];
      if (!/[A-Za-zÇĞİÖŞÜçğıöşü]/.test(p) || !/\d/.test(p)) return ['danger', 'Şifre en az bir harf ve bir rakam içermelidir.', pb];
      if (/^(.)\1+$/.test(p)) return ['danger', 'Şifre tek bir karakterin tekrarı olamaz.', pb];
      if (p !== v.confirm) return ['danger', 'Şifreler birbiriyle eşleşmiyor.', ['confirm']];
    }
    if (k === 'mfa' && !/^\d{6}$/.test(v.code.replace(/\s/g, ''))) return ['danger', 'Uygulamadaki 6 haneli kodu girin.', ['code']];
    return null;
  }
  if (form) form.addEventListener('submit', function (e) {
    e.preventDefault();
    if (form.getAttribute('aria-busy') === 'true') return;
    clearErr();
    var bad = validate();
    if (bad) {
      showErr(bad[0], bad[1], bad[2]); setNote('');
      var f = inputs.filter(vis).filter(function (i) { return bad[2].indexOf(i.name) >= 0; })[0]; if (f) f.focus();
      return;
    }
    setBusy(true); setNote('');
    timer = setTimeout(function () { set(cfg.after); setNote(cfg.afterNote || 'Prototip: gönderim kapalı, örnek sonuç gösteriliyor.'); }, 1300);
  });

  /* ---- şifre göster/gizle (aria-pressed + gerçek etiketler) ---- */
  $$('.eye').forEach(function (b) {
    b.addEventListener('click', function () {
      var on = !b.hasAttribute('data-on');
      $$('.eye').forEach(function (x) { x.toggleAttribute('data-on', on); x.setAttribute('aria-label', on ? 'Şifreyi gizle' : 'Şifreyi göster'); });
      $$('input[data-pw]').forEach(function (i) { i.type = on ? 'text' : 'password'; });
    });
  });

  /* ---- şifre gücü: uygulamadaki strength() ile aynı puanlama ---- */
  var sEl = $('#password-strength'), pw = $('input[data-strength]');
  function strength() {
    if (!sEl || !pw) return;
    var v = pw.value;
    if (!v) { sEl.textContent = ''; return; }
    var s = 0;
    if (v.length >= 10) s++;
    if (v.length >= 14) s++;
    if (/[a-zçğıöşü]/.test(v) && /[A-ZÇĞİÖŞÜ]/.test(v)) s++;
    if (/\d/.test(v)) s++;
    if (/[^A-Za-z0-9ÇĞİÖŞÜçğıöşü]/.test(v)) s++;
    var cls = s <= 1 ? 'on1' : s <= 3 ? 'on2' : 'on3', lab = s <= 1 ? 'Zayıf' : s <= 3 ? 'Orta' : 'Güçlü', bars = '';
    for (var i = 0; i < 5; i++) bars += '<span' + (i < s ? ' class="' + cls + '"' : '') + '></span>';
    sEl.innerHTML = '<div class="strength__bars" aria-hidden="true">' + bars + '</div><b>' + lab + '</b>';
  }
  if (pw) pw.addEventListener('input', strength);

  /* ---- doğrulama kodu: yalnız rakam; 6 hane olmadan gönderilmez ---- */
  $$('input[data-mode=code]').forEach(function (c) {
    c.addEventListener('input', function () {
      c.value = c.value.replace(/[^\d ]/g, '');
      var b = sub(); if (b && form.getAttribute('aria-busy') !== 'true') b.disabled = !codeOk();
    });
  });
  $$('[data-href]').forEach(function (b) { b.addEventListener('click', function () { location.href = b.dataset.href; }); });
  $$('[data-go]').forEach(function (b) { b.addEventListener('click', function () { set(b.dataset.go); }); });
  /* AuthCard yedeği: ofis adı yoksa “Yönetim Paneli” (baş harfler YP) */
  var fb = $('[data-fallback]');
  if (fb) fb.addEventListener('click', function () {
    var on = fb.getAttribute('aria-pressed') !== 'true'; fb.setAttribute('aria-pressed', on);
    $$('[data-name]').forEach(function (e) { e.textContent = on ? 'Yönetim Paneli' : e.dataset.name; });
    $$('[data-init]').forEach(function (e) { e.textContent = on ? 'YP' : e.dataset.init; });
    $$('[data-label]').forEach(function (e) { e.setAttribute('aria-label', on ? 'Yönetim Paneli' : e.dataset.label); });
  });
  var cp = $('#copy'); if (cp) cp.addEventListener('click', function () { setNote('Anahtar kopyalandı.'); });

  $$('[data-s]').forEach(function (b) { b.addEventListener('click', function () { set(b.dataset.s); }); });
  var q = new URLSearchParams(location.search).get('durum');
  set(q && cfg.states[q] ? q : cfg.def);
})();
