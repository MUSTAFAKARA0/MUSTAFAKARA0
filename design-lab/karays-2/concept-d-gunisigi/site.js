/* KARAYS Gün Işığı · landing etkileşimleri */
(() => {
  const D = document, H = D.documentElement, $ = (s, r = D) => [...r.querySelectorAll(s)], $1 = (s, r = D) => r.querySelector(s);
  const K = window.KARAYS;

  /* --- mobil menü --- */
  const sheet = $1('#sheet'), bg = $1('.burger');
  let rel = null;
  const menu = (open) => {
    sheet.hidden = !open; bg.setAttribute('aria-expanded', open); bg.setAttribute('aria-label', open ? 'Menüyü kapat' : 'Menüyü aç');
    D.body.style.overflow = open ? 'hidden' : '';
    if (open) { rel = K.trap(sheet, () => menu(false)); setTimeout(() => $1('nav a', sheet).focus(), 40); }
    else { rel && rel(); rel = null; bg.focus({ preventScroll: true }); }
  };
  bg.addEventListener('click', () => menu(sheet.hidden));
  $1('.sheet__close').addEventListener('click', () => menu(false));
  $('a[href^="#"]', sheet).forEach((a) => a.addEventListener('click', () => { sheet.hidden = true; bg.setAttribute('aria-expanded', 'false'); D.body.style.overflow = ''; rel && rel(); rel = null; }));
  addEventListener('resize', () => innerWidth >= 1180 && !sheet.hidden && menu(false));

  /* --- hero: beyaz etiket yeniden giydirme (duraklat denetimli) --- */
  const imgs = $('#skin img'), lab = $1('#skinLab'), play = $1('#skinPlay');
  let cur = 0, timer = 0, paused = false;
  const show = (i) => {
    cur = (i + imgs.length) % imgs.length;
    imgs.forEach((im, k) => { im.classList.toggle('on', k === cur); if (k === cur) im.loading = 'eager'; });
    lab.textContent = `Aile ${cur + 1}/${imgs.length} · ${imgs[cur].dataset.name}`;
  };
  const tick = () => { clearInterval(timer); timer = 0; if (!paused && K.level() >= 2) timer = setInterval(() => show(cur + 1), 3600); };
  const setPaused = (p) => {
    paused = p; play.setAttribute('aria-pressed', p);
    play.setAttribute('aria-label', p ? 'Otomatik geçişi başlat' : 'Otomatik geçişi duraklat');
    $1('use', play).setAttribute('href', p ? '#i-play' : '#i-pause'); tick();
  };
  $1('#skinNext').addEventListener('click', () => { show(cur + 1); setPaused(true); });
  $1('#skinPrev').addEventListener('click', () => { show(cur - 1); setPaused(true); });
  play.addEventListener('click', () => setPaused(!paused));
  K.onLevel(() => { if (K.level() < 2) { clearInterval(timer); timer = 0; } else tick(); });
  if (K.level() < 2) setPaused(true); else tick();
  D.addEventListener('visibilitychange', () => (D.hidden ? clearInterval(timer) : tick()));

  /* --- yayın akışı kaydırıcısı --- */
  const pub = $1('#pub'), rng = $1('#pubRange');
  const ST = [
    ['Taslak', 'Taslağa kaydedin', 'Değişiklikler önce taslağa yazılır; ziyaretçileriniz hiçbir şey görmez.', 'Eski tasarım'],
    ['Önizleme', 'Önizleyin', 'Taslağı yalnızca sizin tarayıcınızda görün; ziyaretçiler canlı siteyi görmeye devam eder.', 'Eski tasarım'],
    ['Canlı', 'Yayınlayın', 'Tek tıkla canlıya alın; her yayın yeni bir sürümdür.', 'Yeni tasarım'],
    ['Önceki sürüm', 'Gerekirse geri alın', 'Geçmiş sekmesinden önceki sürüme dönün.', 'Önceki sürüm'],
  ];
  const setStep = (i) => {
    pub.dataset.step = i; rng.value = i; rng.style.setProperty('--v', i);
    rng.setAttribute('aria-valuetext', ST[i][0]);
    $1('#pubN').textContent = `${i + 1}/4`; $1('#pubT').textContent = ST[i][1]; $1('#pubP').textContent = ST[i][2];
    $1('#visBadge').textContent = ST[i][3]; $1('#meBadge').textContent = ST[i][0];
    $('.pub__stops button').forEach((b) => b.setAttribute('aria-pressed', +b.dataset.i === i));
  };
  rng.addEventListener('input', () => setStep(+rng.value));
  $('.pub__stops button').forEach((b) => b.addEventListener('click', () => setStep(+b.dataset.i)));
  setStep(0);

  /* --- oyun alanı --- */
  const pg = $1('#pg'), nm = $1('#pgName');
  const PAL = { zumrut: 'Zümrüt', lacivert: 'Lacivert', bordo: 'Bordo', komur: 'Kömür', okyanus: 'Okyanus', kum: 'Kum' };
  const slug = (s) => (s || 'ofisiniz').toLocaleLowerCase('tr').replace(/ğ/g, 'g').replace(/ü/g, 'u').replace(/ş/g, 's').replace(/ı/g, 'i').replace(/ö/g, 'o').replace(/ç/g, 'c').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'ofisiniz';
  const radio = (sel, fn) => $(sel, pg).forEach((b) => b.addEventListener('click', () => { $(sel, pg).forEach((x) => x.setAttribute('aria-checked', x === b)); fn(b); }));
  radio('.pals button', (b) => { pg.dataset.pal = b.dataset.pal; $1('#pgPalName').textContent = PAL[b.dataset.pal]; });
  radio('.seg button', (b) => { pg.dataset.lay = b.dataset.lay; });
  const brand = () => {
    const v = nm.value.trim() || 'Ofisiniz';
    $1('#pgBrand').textContent = v; $1('#pgMark').textContent = v[0].toLocaleUpperCase('tr'); $1('#pgUrl').textContent = slug(v) + '.com';
  };
  nm.addEventListener('input', brand);
  /* ok tuşlarıyla radyo gezintisi */
  $('[role=radiogroup]', pg).forEach((g) => g.addEventListener('keydown', (e) => {
    const k = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!k) return;
    const bs = $('[role=radio]', g), i = bs.findIndex((b) => b.getAttribute('aria-checked') === 'true'), n = bs[(i + k + bs.length) % bs.length];
    e.preventDefault(); n.focus(); n.click();
  }));

  /* --- galeri --- */
  const tr = $1('#galTrack'), arts = $('.art', tr), gn = $1('#galN');
  const gi = () => { const l = tr.scrollLeft + 40, a = arts.map((x) => Math.abs(x.offsetLeft - parseFloat(getComputedStyle(tr).paddingLeft) - tr.scrollLeft)); return a.indexOf(Math.min(...a)); };
  const gal = () => { const i = gi(); gn.textContent = `Aile ${i + 1}/18 · ${arts[i].dataset.n}`; };
  const go = (d) => { const i = Math.max(0, Math.min(arts.length - 1, gi() + d)); tr.scrollTo({ left: arts[i].offsetLeft - parseFloat(getComputedStyle(tr).paddingLeft), behavior: K.level() ? 'smooth' : 'auto' }); };
  let gt = 0; tr.addEventListener('scroll', () => { clearTimeout(gt); gt = setTimeout(gal, 80); }, { passive: true });
  $1('#galNext').addEventListener('click', () => go(1)); $1('#galPrev').addEventListener('click', () => go(-1));
  tr.addEventListener('keydown', (e) => { if (e.key === 'ArrowRight') { e.preventDefault(); go(1); } if (e.key === 'ArrowLeft') { e.preventDefault(); go(-1); } });

  /* --- kadastro haritası --- */
  const lots = $('.lotb'), st = $1('#cadSt');
  const MSG = {
    idle: ['yok', 'Bir parsel seçin', 'Her ofisin ilanları, müşterileri ve talepleri kendi çiti içindedir.'],
    mine: ['Parsel A', 'Sizin ofisiniz', 'İlanlarınız, müşterileriniz ve talepleriniz yalnızca sizin rolleriniz için açıktır; yetki sunucuda kontrol edilir.'],
    denied: ['', 'Erişim yok', 'Satır düzeyi güvenlik (RLS): bir ofis başka bir ofisin ilanını, müşterisini veya talebini okuyamaz.'],
  };
  const sel = (b) => {
    const was = b.getAttribute('aria-pressed') === 'true';
    lots.forEach((l) => l.setAttribute('aria-pressed', 'false'));
    let s = 'idle';
    if (!was) { b.setAttribute('aria-pressed', 'true'); s = b.classList.contains('mine') ? 'mine' : 'denied'; }
    const m = MSG[s];
    st.dataset.s = s;
    $1('#cadK').textContent = s === 'denied' ? 'Parsel ' + b.dataset.k : m[0];
    $1('#cadH').textContent = s === 'denied' ? 'Ofis ' + b.dataset.k + ': erişim yok' : m[1];
    $1('#cadP').textContent = m[2];
  };
  lots.forEach((b) => b.addEventListener('click', () => sel(b)));

  /* --- form --- */
  const f = $1('#frm'), ok = $1('#ok');
  const rules = [
    ['fAd', 'eAd', (v) => v.trim().length >= 3, 'Lütfen adınızı ve soyadınızı yazın.'],
    ['fOfis', 'eOfis', (v) => v.trim().length >= 2, 'Ofisinizin adını yazın.'],
    ['fTel', 'eTel', (v) => v.replace(/\D/g, '').length >= 10, 'Telefon numaranızı alan koduyla yazın, örneğin 0532 000 00 00.'],
    ['fMail', 'eMail', (v) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v), 'E-posta adresi geçerli görünmüyor, örneğin ad@ofisiniz.com.'],
  ];
  const check = (r) => { const i = $1('#' + r[0]), e = $1('#' + r[1]), good = r[2](i.value); i.setAttribute('aria-invalid', !good); e.textContent = good ? '' : r[3]; return good; };
  rules.forEach((r) => $1('#' + r[0]).addEventListener('blur', () => $1('#' + r[0]).value && check(r)));
  f.addEventListener('submit', (e) => {
    e.preventDefault();
    const res = rules.map(check), kk = $1('#fK'), kok = kk.checked;
    $1('#eK').textContent = kok ? '' : 'Devam etmek için onay kutusunu işaretleyin.';
    if (res.every(Boolean) && kok) { f.hidden = true; ok.hidden = false; ok.focus(); return; }
    const first = rules.find((r, i) => !res[i]);
    (first ? $1('#' + first[0]) : kk).focus();
    f.classList.remove('shake'); void f.offsetWidth; f.classList.add('shake');
  });
  $1('#again').addEventListener('click', () => { f.reset(); $('input', f).forEach((i) => i.removeAttribute('aria-invalid')); ok.hidden = true; f.hidden = false; $1('#fAd').focus(); });
})();
