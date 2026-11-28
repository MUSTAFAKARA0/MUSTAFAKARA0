/* KARAYS Future · landing etkileşimleri (menü, oyun alanı, filtre, yayın akışı, form) */
(() => {
  const D = document, $ = (s, r = D) => [...r.querySelectorAll(s)], $1 = (s, r = D) => r.querySelector(s);
  const K = window.KARAYS, lv = () => (K ? K.level() : 0);

  /* --- Mobil menü --- */
  const sheet = $1('#sheet'), burger = $1('.burger');
  let release = null;
  const menu = (open) => {
    sheet.classList.toggle('open', open);
    burger.setAttribute('aria-expanded', open);
    burger.setAttribute('aria-label', open ? 'Menüyü kapat' : 'Menüyü aç');
    D.body.style.overflow = open ? 'hidden' : '';
    if (open) { release = K.trap(sheet, () => menu(false)); setTimeout(() => $1('a', sheet)?.focus(), 60); }
    else { release?.(); release = null; if (D.activeElement && sheet.contains(D.activeElement)) burger.focus(); }
  };
  burger.addEventListener('click', () => menu(!sheet.classList.contains('open')));
  $1('.sheet__close').addEventListener('click', () => menu(false));
  $('a', sheet).forEach((a) => a.addEventListener('click', () => menu(false)));
  addEventListener('resize', () => innerWidth >= 1040 && sheet.classList.contains('open') && menu(false));
  $('a[href^="#"]').forEach((a) => a.addEventListener('click', () => { if (K && lv() === 0) D.documentElement.style.scrollBehavior = 'auto'; }));

  /* --- Başlık sahne rengi: başlığın altındaki sahneye (mesh şeritlerinde konuma) göre --- */
  const hd = $1('.hd'), secs = $('.scene[data-scene], .mesh, #lead[data-scene]');
  let hf = 0;
  const hdrScene = () => {
    hf = 0;
    const y = 34; let s = 'light';
    secs.forEach((e) => {
      const r = e.getBoundingClientRect();
      if (r.top > y || r.bottom <= y) return;
      if (e.classList.contains('mesh')) {
        const f = (y - r.top) / r.height;
        s = e.classList.contains('mesh--ld') ? (f > 0.8 ? 'dark' : 'light') : e.classList.contains('mesh--dl') ? (f < 0.2 ? 'dark' : 'light') : 'light';
      } else s = e.dataset.scene || 'light';
    });
    if (hd.dataset.scene !== s) hd.dataset.scene = s;
  };
  addEventListener('scroll', () => { if (!hf) hf = requestAnimationFrame(hdrScene); }, { passive: true });
  hdrScene();

  /* --- Gezinme: etkin bölüm --- */
  if ('IntersectionObserver' in window) {
    const links = $('.nav a'), map = new Map(links.map((a) => [a.getAttribute('href').slice(1), a]));
    const so = new IntersectionObserver((es) => es.forEach((e) => {
      if (e.isIntersecting) links.forEach((a) => a.setAttribute('aria-current', map.get(e.target.id) === a ? 'true' : 'false'));
    }), { rootMargin: '-45% 0px -50% 0px' });
    map.forEach((_, id) => { const s = D.getElementById(id); s && so.observe(s); }); so.observe($1('#top'));
  }

  /* --- Hero mini oyun alanı --- */
  const hm = $1('#hmock');
  $1('.hm__sw').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    $('.hm__sw button').forEach((x) => x.setAttribute('aria-pressed', x === b));
    hm.dataset.pal = b.dataset.v; $1('#hm-l').textContent = b.getAttribute('aria-label') + ' · örnek ofis';
  });

  /* --- Oyun alanı --- */
  const mock = $1('#mock'), wipe = $1('.mock__wipe', mock), state = $1('#pg-state');
  const names = { th: {}, pal: {}, font: {} };
  $('[data-grp]').forEach((g) => $('.chip', g).forEach((c) => (names[g.dataset.grp][c.dataset.v] = c.textContent.trim())));
  let timer = 0, pending = null;
  const commit = () => {
    if (!pending) return;
    Object.entries(pending).forEach(([k, v]) => mock.setAttribute('data-' + k, v));
    state.textContent = ['th', 'pal', 'font'].map((k) => names[k][mock.getAttribute('data-' + k)]).join(' · ');
    pending = null;
  };
  $('[data-grp]').forEach((g) => g.addEventListener('click', (e) => {
    const c = e.target.closest('.chip');
    if (!c) return;
    $('.chip', g).forEach((x) => x.setAttribute('aria-pressed', x === c));
    clearTimeout(timer); commit();
    pending = { [g.dataset.grp]: c.dataset.v };
    if (lv() >= 2 && matchMedia('(min-width: 1000px)').matches || lv() >= 2) {
      const r = mock.getBoundingClientRect(), cr = c.getBoundingClientRect();
      const x = Math.min(Math.max(cr.left + cr.width / 2 - r.left, 0), r.width), y = Math.min(Math.max(cr.top - r.top, 0), r.height);
      wipe.style.setProperty('--wx', x + 'px'); wipe.style.setProperty('--wy', y + 'px');
      wipe.setAttribute('data-pal', g.dataset.grp === 'pal' ? c.dataset.v : mock.dataset.pal);
      wipe.classList.remove('go'); void wipe.offsetWidth; wipe.classList.add('go');
      timer = setTimeout(commit, 340);
    } else commit();
  }));
  const ctl = $1('#pgctl'), scrim = $1('[data-pg-scrim]'), opener = $1('.pg__open');
  let rel2 = null;
  const sheetPg = (open) => {
    ctl.classList.toggle('open', open); scrim.classList.toggle('open', open); opener.setAttribute('aria-expanded', open);
    if (open) { rel2 = K.trap(ctl, () => sheetPg(false)); setTimeout(() => $1('.chip', ctl).focus(), 60); }
    else { rel2?.(); rel2 = null; opener.focus({ preventScroll: true }); }
  };
  opener.addEventListener('click', () => sheetPg(!ctl.classList.contains('open')));
  scrim.addEventListener('click', () => sheetPg(false));
  $1('.pg__close').addEventListener('click', () => sheetPg(false));

  /* --- Filtre (FLIP) --- */
  const cards = $('.lc'), fgrid = $1('#fgrid'), fempty = $1('#fempty');
  const filt = { deal: 'all', type: 'all' };
  const show = (c) => (filt.deal === 'all' || c.dataset.deal === filt.deal) && (filt.type === 'all' || c.dataset.type === filt.type);
  const runFilter = async () => {
    const animate = lv() >= 1 && cards[0].animate;
    const hiding = cards.filter((c) => !c.classList.contains('out') && !show(c));
    if (animate && hiding.length) await Promise.all(hiding.map((c) => c.animate([{ opacity: 1, transform: 'scale(1)' }, { opacity: 0, transform: 'scale(.92)' }], { duration: 160, fill: 'forwards' }).finished)).catch(() => 0);
    const vis = cards.filter((c) => !c.classList.contains('out') && show(c));
    const first = new Map(vis.map((c) => [c, c.getBoundingClientRect()]));
    cards.forEach((c) => { c.classList.toggle('out', !show(c)); c.getAnimations().forEach((a) => a.cancel()); });
    fempty.hidden = cards.some(show);
    if (!animate) return;
    cards.filter(show).forEach((c, i) => {
      const f = first.get(c), l = c.getBoundingClientRect();
      if (f) {
        const dx = f.left - l.left, dy = f.top - l.top;
        if (dx || dy) c.animate([{ transform: `translate(${dx}px,${dy}px)` }, { transform: 'none' }], { duration: lv() >= 2 ? 520 : 180, easing: 'cubic-bezier(.34,1.3,.64,1)' });
      } else c.animate([{ opacity: 0, transform: 'scale(.92)' }, { opacity: 1, transform: 'none' }], { duration: 320, delay: i * 40, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'backwards' });
    });
  };
  $('[data-fgrp]').forEach((g) => g.addEventListener('click', (e) => {
    const c = e.target.closest('.chip');
    if (!c) return;
    $('.chip', g).forEach((x) => x.setAttribute('aria-pressed', x === c));
    filt[g.dataset.fgrp] = c.dataset.v; runFilter();
  }));

  /* --- Yayın akışı --- */
  const stage = $1('#flpanel'), tabs = $('.fs'), range = $1('#flrange');
  const vb = $1('#visbadge'), eb = $1('#edbadge'), el = $1('#edlab'), vl = $1('#vlist');
  const S = [
    { n: 'Taslak', v: 'Canlı · Sürüm 12', l: 'Taslak · yalnızca siz', ver: [['Sürüm 13 · taslak', 0], ['Sürüm 12', 1]] },
    { n: 'Önizleme', v: 'Canlı · Sürüm 12', l: 'Önizleme · yalnızca sizin tarayıcınızda', ver: [['Sürüm 13 · önizlemede', 0], ['Sürüm 12', 1]] },
    { n: 'Canlı', v: 'Canlı · Sürüm 13', l: 'Yayınlandı · herkes görüyor', ver: [['Sürüm 13', 1], ['Sürüm 12 · önceki', 0]] },
    { n: 'Önceki sürüm', v: 'Canlı · Sürüm 12 (geri alındı)', l: 'Geri alındı · Sürüm 13 arşivde', ver: [['Sürüm 13 · arşivde', 0], ['Sürüm 12', 1]] },
  ];
  const setStep = (i, focus) => {
    const s = S[i];
    stage.dataset.step = i; stage.dataset.vis = i === 2 ? 'b' : 'a'; stage.setAttribute('aria-labelledby', 'fs' + i);
    tabs.forEach((t, j) => { t.setAttribute('aria-selected', j === i); t.tabIndex = j === i ? 0 : -1; });
    range.value = i; range.setAttribute('aria-valuetext', s.n);
    vb.textContent = s.v; eb.textContent = s.n; eb.dataset.s = i; el.textContent = s.l;
    $1('#nowk').textContent = 'Adım ' + (i + 1) + '/4'; $1('#nowt').textContent = s.n;
    $1('#nowp').textContent = ['Ziyaretçiler hâlâ Sürüm 12\'yi görür.', 'Yalnız siz görürsünüz; ziyaretçiler Sürüm 12\'de.', 'Herkes Sürüm 13\'ü görür.', 'Ziyaretçiler yeniden Sürüm 12\'yi görür.'][i];
    vl.innerHTML = s.ver.map(([t, c]) => `<li class="${c ? 'cur' : ''}"><span>${t}</span></li>`).join('');
    if (focus) tabs[i].focus();
  };
  tabs.forEach((t, i) => t.addEventListener('click', () => setStep(i)));
  $1('#flsteps').addEventListener('keydown', (e) => {
    const cur = tabs.findIndex((t) => t.getAttribute('aria-selected') === 'true');
    const k = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (k) { e.preventDefault(); setStep((cur + k + 4) % 4, true); }
    else if (e.key === 'Home') { e.preventDefault(); setStep(0, true); }
    else if (e.key === 'End') { e.preventDefault(); setStep(3, true); }
  });
  range.addEventListener('input', () => setStep(+range.value));
  setStep(0);

  /* --- Aile rayı --- */
  const rail = $1('#rail'), cnt = $1('#railcnt');
  $('[data-rail]').forEach((b) => b.addEventListener('click', () => rail.scrollBy({ left: +b.dataset.rail * rail.clientWidth * 0.8, behavior: lv() ? 'smooth' : 'auto' })));
  let rf = 0;
  rail.addEventListener('scroll', () => {
    if (rf) return;
    rf = requestAnimationFrame(() => {
      rf = 0;
      const f = $1('.fam', rail), w = f.offsetWidth + 16, n = Math.min(18, Math.round(rail.scrollLeft / w) + 1);
      cnt.textContent = n + ' / 18 aile';
    });
  }, { passive: true });

  /* --- Form: doğrulama + geri bildirim (gönderim kapalı) --- */
  const form = $1('#lead'), msg = $1('#fmsg'), ok = $1('#fok');
  const rules = {
    'f-ad': (v) => v.trim().length >= 3 && /\S+\s+\S+/.test(v.trim()),
    'f-ofis': (v) => v.trim().length >= 2,
    'f-mail': (v) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.trim()),
    'f-tel': (v) => { const d = v.replace(/\D/g, ''); return d.length === 10 || (d.length === 11 && d[0] === '0'); },
  };
  const mark = (id, bad) => { const f = $1('#' + id).closest('.fld'); f.dataset.bad = bad ? 1 : 0; $1('#' + id).setAttribute('aria-invalid', bad); };
  Object.keys(rules).forEach((id) => $1('#' + id).addEventListener('input', () => { if ($1('#' + id).closest('.fld').dataset.bad === '1' && rules[id]($1('#' + id).value)) mark(id, false); }));
  $1('[name=onay]').addEventListener('change', (e) => { if (e.target.checked) $1('#f-kvkk').dataset.bad = 0; });
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const bad = Object.keys(rules).filter((id) => !rules[id]($1('#' + id).value));
    Object.keys(rules).forEach((id) => mark(id, bad.includes(id)));
    const noConsent = !$1('[name=onay]').checked;
    $1('#f-kvkk').dataset.bad = noConsent ? 1 : 0;
    if (bad.length || noConsent) {
      msg.dataset.k = 'err';
      msg.textContent = (bad.length + (noConsent ? 1 : 0)) + ' alanı düzeltin; hata veren alanlar işaretlendi.';
      (bad.length ? $1('#' + bad[0]) : $1('[name=onay]')).focus();
      return;
    }
    msg.dataset.k = ''; msg.textContent = '';
    const sum = $1('#fsum'); sum.innerHTML = '';
    [['Ad soyad', 'f-ad'], ['Ofis', 'f-ofis'], ['E-posta', 'f-mail'], ['Telefon', 'f-tel']].forEach(([k, id]) => {
      const d = D.createElement('div'), t = D.createElement('dt'), v = D.createElement('dd');
      t.textContent = k; v.textContent = $1('#' + id).value.trim(); d.append(t, v); sum.append(d);
    });
    form.classList.add('done'); $1('#fback').focus();
  });
  $1('#fback').addEventListener('click', () => { form.classList.remove('done'); form.reset(); $1('#f-ad').focus(); });
})();
