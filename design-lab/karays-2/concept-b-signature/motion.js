/* KARAYS Signature · hareket motoru (bağımlılıksız). Seviyeler: 0 Kapalı · 1 Minimal · 2 Dengeli · 3 Sinematik */
(() => {
  'use strict';
  const root = document.documentElement;
  const $ = (s, c = document) => c.querySelector(s);
  const $$ = (s, c = document) => Array.from(c.querySelectorAll(s));
  const store = {
    get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* özel mod */ } },
  };
  const mqReduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  const NAMES = ['Kapalı', 'Minimal', 'Dengeli', 'Sinematik'];
  let level = 2;
  const listeners = [];

  function capInfo() {
    if (mqReduce.matches) return { cap: 0, why: 'Sistem tercihiniz hareketi azaltmayı istiyor: seviye 0\'a zorlandı.' };
    if (window.innerWidth < 768 || (navigator.hardwareConcurrency || 8) <= 4) return { cap: 2, why: 'Dar ekran veya düşük işlemci: en fazla seviye 2.' };
    return { cap: 3, why: 'Seviye tercihiniz bu tarayıcıda saklanır.' };
  }
  function resolveLevel() {
    const saved = parseInt(store.get('karays-motion') || '2', 10);
    const pref = saved >= 0 && saved <= 3 ? saved : 2;
    const { cap } = capInfo();
    return Math.min(pref, cap);
  }
  function applyLevel() {
    level = resolveLevel();
    root.dataset.motion = String(level);
    listeners.forEach((f) => f(level));
  }
  applyLevel();
  mqReduce.addEventListener && mqReduce.addEventListener('change', applyLevel);
  let rt; window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(applyLevel, 200); });

  /* ---- Seviye seçici ---- */
  function buildControl(slot, n) {
    const el = document.createElement('div');
    el.className = 'mctl';
    el.dataset.drop = slot.dataset.drop || 'down';
    el.setAttribute('role', 'group');
    el.setAttribute('aria-label', 'Hareket seviyesi');
    el.innerHTML = '<button type="button" class="mctl-t" aria-expanded="false" aria-controls="mctl-p' + n + '"><svg viewBox="0 0 14 14" aria-hidden="true"><path d="M1 7h12M8 2l5 5-5 5"/></svg>Hareket <b></b></button>' +
      '<div class="mctl-p" id="mctl-p' + n + '"><p></p><div class="mctl-row">' + NAMES.map((n, i) => '<button type="button" data-lv="' + i + '" aria-pressed="false" aria-label="Seviye ' + i + ': ' + n + '">' + i + '</button>').join('') +
      '</div><div class="mctl-names">' + NAMES.map((n) => '<span>' + n + '</span>').join('') + '</div></div>';
    slot.appendChild(el);
    const t = $('.mctl-t', el);
    const sync = () => {
      $('b', t).textContent = String(level);
      const { cap, why } = capInfo();
      $('p', el).textContent = why;
      $$('[data-lv]', el).forEach((b) => {
        const v = +b.dataset.lv;
        b.setAttribute('aria-pressed', String(v === level));
        b.setAttribute('aria-disabled', String(v > cap));
      });
    };
    t.addEventListener('click', () => { const o = el.classList.toggle('open'); t.setAttribute('aria-expanded', String(o)); });
    el.addEventListener('keydown', (e) => { if (e.key === 'Escape' && el.classList.contains('open')) { el.classList.remove('open'); t.setAttribute('aria-expanded', 'false'); t.focus(); } });
    $$('[data-lv]', el).forEach((b) => b.addEventListener('click', () => {
      if (b.getAttribute('aria-disabled') === 'true') return;
      store.set('karays-motion', b.dataset.lv); applyLevel();
    }));
    listeners.push(sync); sync();
  }

  /* ---- Metni sözcük sözcük maskeli açılışa hazırla ---- */
  function split(el) {
    let n = 0;
    const walk = (node) => {
      Array.from(node.childNodes).forEach((c) => {
        if (c.nodeType === 3) {
          const frag = document.createDocumentFragment();
          c.textContent.split(/(\s+)/).forEach((p) => {
            if (!p) return;
            if (/^\s+$/.test(p)) { frag.appendChild(document.createTextNode(' ')); return; }
            const w = document.createElement('span'); w.className = 'w';
            const i = document.createElement('i'); i.textContent = p; i.style.setProperty('--i', String(n++));
            w.appendChild(i); frag.appendChild(w);
          });
          c.replaceWith(frag);
        } else if (c.nodeType === 1) walk(c);
      });
    };
    walk(el);
  }
  $$('[data-split]').forEach(split);

  /* ---- Görünür olunca aç ---- */
  const io = 'IntersectionObserver' in window ? new IntersectionObserver((es) => {
    es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('is-in'); (e.target._proxy || []).forEach((x) => x.classList.add('is-in')); io.unobserve(e.target); if (e.target.dataset.count) count(e.target); } });
  }, { rootMargin: '0px 0px -8% 0px', threshold: 0.12 }) : null;
  /* Kırpılmış (clip-path) öğeler gözlemciyi tetiklemez: üst öğeyi gözleyip maskeyi onun adına aç */
  $$('[data-reveal],[data-split],[data-draw],[data-count],.cover,.intro-t').forEach((el) => {
    if (!io) { el.classList.add('is-in'); return; }
    if (el.dataset.reveal === 'mask' || el.dataset.reveal === 'wipe') {
      const par = el.parentElement;
      (par._proxy = par._proxy || []).push(el);
      io.observe(par);
    } else io.observe(el);
  });
  function count(el) {
    const to = +el.dataset.count;
    if (level < 1) { el.textContent = String(to); return; }
    const t0 = performance.now(), dur = 900 * (level === 1 ? .5 : 1);
    const step = (t) => { const k = Math.min(1, (t - t0) / dur); el.textContent = String(Math.round(to * (1 - Math.pow(1 - k, 3)))); if (k < 1) requestAnimationFrame(step); };
    el.textContent = '0'; requestAnimationFrame(step);
  }

  /* ---- Üst bilgi durumu, paralaks, perde (rAF ile sınırlı) ---- */
  const hdr = $('.hdr');
  const par = $$('[data-parallax]'), cur = $$('[data-curtain]');
  const sd = $$('[data-scrolldraw]');
  sd.forEach((s) => {
    const it = $$('path,rect,circle,line', s);
    it.forEach((e, i) => e.style.setProperty('--k', (i / Math.max(1, it.length - 1)).toFixed(3)));
  });
  let tick = false;
  function frame() {
    tick = false;
    if (hdr) {
      hdr.classList.toggle('scrolled', window.scrollY > 40);
      const mx = document.documentElement.scrollHeight - window.innerHeight;
      hdr.style.setProperty('--prog', mx > 0 ? (window.scrollY / mx).toFixed(4) : '0');
    }
    if (level >= 2) {
      const h0 = window.innerHeight;
      sd.forEach((el) => {
        const r = el.getBoundingClientRect();
        if (el._done) return;
        const pr = r.bottom < 0 ? 1 : Math.min(1, Math.max(0, (h0 * 0.95 - r.top) / (h0 * 0.62)));
        if (pr >= 1) el._done = true;
        el.style.setProperty('--p', pr.toFixed(3));
      });
    }
    if (level < 3) return;
    const vh = window.innerHeight;
    par.forEach((el) => { const r = el.getBoundingClientRect(); if (r.bottom < -100 || r.top > vh + 100) return; el.style.transform = 'translate3d(0,' + (((r.top + r.height / 2) - vh / 2) * parseFloat(el.dataset.parallax)).toFixed(1) + 'px,0)'; });
    cur.forEach((el) => { const r = el.getBoundingClientRect(); if (r.bottom < 0 || r.top > vh) return; const k = Math.min(1, Math.max(0, (vh * 0.95 - r.top) / (vh * 0.75))); el.style.setProperty('--cv', (1 - (1 - k) ** 3).toFixed(3)); });
  }
  const req = () => { if (!tick) { tick = true; requestAnimationFrame(frame); } };
  window.addEventListener('scroll', req, { passive: true });
  listeners.push(() => { if (level < 3) { par.forEach((e) => { e.style.transform = ''; }); cur.forEach((e) => e.style.removeProperty('--cv')); } req(); });
  req();

  /* ---- İmleç ışığı ve manyetik CTA (seviye 3) ---- */
  $$('[data-spot]').forEach((s) => s.addEventListener('pointermove', (e) => {
    if (level < 3) return; const r = s.getBoundingClientRect();
    s.style.setProperty('--mx', (e.clientX - r.left) + 'px'); s.style.setProperty('--my', (e.clientY - r.top) + 'px');
    s.style.setProperty('--px', ((e.clientX - r.left) / r.width - 0.5).toFixed(3));
    s.style.setProperty('--py', ((e.clientY - r.top) / r.height - 0.5).toFixed(3));
  }, { passive: true }));
  $$('[data-magnet]').forEach((m) => {
    m.addEventListener('pointermove', (e) => { if (level < 3) return; const r = m.getBoundingClientRect(); m.style.transform = 'translate(' + ((e.clientX - r.left - r.width / 2) * .18).toFixed(1) + 'px,' + ((e.clientY - r.top - r.height / 2) * .28).toFixed(1) + 'px)'; });
    m.addEventListener('pointerleave', () => { m.style.transform = ''; });
  });

  /* ---- Sahne perdesi: sayfa geçişi ---- */
  const curtain = document.createElement('div'); curtain.className = 'curtain'; curtain.setAttribute('aria-hidden', 'true'); curtain.innerHTML = '<span>KARAYS</span>';
  document.body.appendChild(curtain);
  window.addEventListener('pageshow', () => curtain.classList.remove('on'));
  $$('a[data-transition]').forEach((a) => a.addEventListener('click', (e) => {
    if (level < 2 || e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
    e.preventDefault(); curtain.classList.add('on'); setTimeout(() => { location.href = a.href; }, 560);
  }));

  /* ---- Mobil menü ---- */
  const btn = $('.menu-btn'), nav = $('#nav');
  if (btn && nav) {
    const main = $('main'), foot = $('footer');
    const focusables = () => [btn, ...$$('a[href]', nav)];
    const setOpen = (o) => {
      nav.classList.toggle('open', o); btn.setAttribute('aria-expanded', String(o)); btn.setAttribute('aria-label', o ? 'Menüyü kapat' : 'Menüyü aç');
      [main, foot].forEach((x) => x && (o ? x.setAttribute('inert', '') : x.removeAttribute('inert')));
      document.body.style.overflow = o ? 'hidden' : '';
      if (o) { const f = $('a[href]', nav); f && f.focus({ preventScroll: true }); } else if (document.activeElement && nav.contains(document.activeElement)) btn.focus();
    };
    const mobile = () => window.matchMedia('(max-width:1179px)').matches;
    btn.addEventListener('click', () => setOpen(btn.getAttribute('aria-expanded') !== 'true'));
    nav.addEventListener('click', (e) => { if (e.target.closest('a') && mobile() && !e.target.closest('a[data-transition]')) setOpen(false); });
    document.addEventListener('keydown', (e) => {
      if (btn.getAttribute('aria-expanded') !== 'true') return;
      if (e.key === 'Escape') { setOpen(false); btn.focus(); return; }
      if (e.key === 'Tab') { const f = focusables(), i = f.indexOf(document.activeElement); if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); } else if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); f[0].focus(); } }
    });
    window.addEventListener('resize', () => { if (!mobile() && btn.getAttribute('aria-expanded') === 'true') setOpen(false); });
    if (!mobile()) nav.removeAttribute('aria-hidden');
  }

  /* ---- Yatay galeri ---- */
  const gal = $('[data-gallery]');
  if (gal) {
    const cards = $$('.gcard', gal), now = $('[data-gal-now]'), prog = $('[data-gal-prog]');
    const prev = $('[data-gal="-1"]'), next = $('[data-gal="1"]');
    let gt = false, lastIdx = -1;
    const upd = () => {
      gt = false;
      const x = gal.scrollLeft, pad = parseFloat(getComputedStyle(gal).paddingLeft) || 0;
      let idx = 0, best = 1e9; cards.forEach((c, i) => { const d = Math.abs(c.offsetLeft - pad - x); if (d < best) { best = d; idx = i; } });
      const atEnd = x > gal.scrollWidth - gal.clientWidth - 4;
      if (atEnd) idx = cards.length - 1;
      now.textContent = String(idx + 1).padStart(2, '0');
      const endEl = $('[data-gal-end]'); if (endEl) endEl.hidden = !atEnd;
      const st = $('[data-gal-status]');
      if (st && idx !== lastIdx) { lastIdx = idx; st.textContent = 'Aile ' + (idx + 1) + ' / ' + cards.length + (atEnd ? ', son aile' : ''); }
      const max = gal.scrollWidth - gal.clientWidth;
      prog.style.setProperty('--pg', Math.max(.06, max ? x / max : 1).toFixed(3));
      prev.setAttribute('aria-disabled', String(x < 4)); next.setAttribute('aria-disabled', String(x > max - 4));
    };
    gal.addEventListener('scroll', () => { if (!gt) { gt = true; requestAnimationFrame(upd); } }, { passive: true });
    const go = (d) => { const w = cards[0].getBoundingClientRect().width; gal.scrollBy({ left: d * (w + 24), behavior: level ? 'smooth' : 'auto' }); };
    $$('[data-gal]').forEach((b) => {
      b.addEventListener('click', (e) => { e.preventDefault(); if (b.getAttribute('aria-disabled') !== 'true') go(+b.dataset.gal); });
    });
    gal.addEventListener('keydown', (e) => { if (e.key === 'ArrowRight') { e.preventDefault(); go(1); } if (e.key === 'ArrowLeft') { e.preventDefault(); go(-1); } });
    window.addEventListener('resize', upd); upd();
  }

  /* ---- Yayın akışı ---- */
  const flow = $('[data-flow]');
  if (flow) {
    const steps = $$('[data-step]', flow), stamp = $('[data-stamp]', flow), note = $('[data-stage-note]', flow);
    const labels = ['Taslak', 'Önizleme', 'Canlı', 'Önceki sürüm'];
    const notes = ['Yalnızca taslak: ziyaretçiler hiçbir şey görmez.', 'Yalnız sizin tarayıcınızda görünür.', 'Canlı: ziyaretçiler bu sürümü görür.', 'Önceki sürüm: bir önceki yayına dönülür.'];
    const setStage = (i) => {
      flow.dataset.stage = String(i); stamp.textContent = labels[i]; note.textContent = notes[i];
      steps.forEach((s, k) => k === i ? s.setAttribute('aria-current', 'step') : s.removeAttribute('aria-current'));
    };
    if ('IntersectionObserver' in window) {
      const fo = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting && window.innerWidth >= 900) setStage(+e.target.dataset.step); }), { rootMargin: '-42% 0px -42% 0px' });
      steps.forEach((s) => fo.observe(s));
    }
    $$('[data-goto]', flow).forEach((b) => b.addEventListener('click', () => setStage(+b.dataset.goto)));
  }

  /* ---- SSS akordeon ---- */
  $$('[data-acc]').forEach((acc) => {
    const bs = $$('button[aria-expanded]', acc);
    bs.forEach((b) => b.addEventListener('click', () => { const o = b.getAttribute('aria-expanded') === 'true'; bs.forEach((x) => x.setAttribute('aria-expanded', 'false')); b.setAttribute('aria-expanded', String(!o)); }));
  });

  /* ---- Form: doğrulama ve geri bildirim (gönderim kapalı) ---- */
  const form = $('[data-form]');
  if (form) {
    const done = $('[data-done]'), banner = $('[data-banner]'), chk = $('[data-chk]');
    const rules = {
      'f-ad': (v) => v.trim().split(/\s+/).filter(Boolean).length >= 2 && v.trim().length >= 5,
      'f-ofis': (v) => v.trim().length >= 2,
      'f-tel': (v) => v.replace(/\D/g, '').length >= 10 && v.replace(/\D/g, '').length <= 13,
      'f-mail': (v) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.trim()),
    };
    const mark = (input, ok) => { const f = input.closest('.fld'); if (!f) return; f.toggleAttribute('data-bad', !ok); input.setAttribute('aria-invalid', String(!ok)); };
    Object.keys(rules).forEach((id) => { const i = document.getElementById(id); i.addEventListener('blur', () => { if (i.value) mark(i, rules[id](i.value)); }); i.addEventListener('input', () => { if (i.closest('.fld').hasAttribute('data-bad')) mark(i, rules[id](i.value)); }); });
    const onay = document.getElementById('f-onay'), eo = document.getElementById('e-onay');
    onay.addEventListener('change', () => { chk.toggleAttribute('data-bad', !onay.checked); eo.style.display = onay.checked ? 'none' : 'block'; });
    form.addEventListener('submit', (e) => {
      e.preventDefault(); let first = null;
      Object.keys(rules).forEach((id) => { const i = document.getElementById(id), ok = rules[id](i.value); mark(i, ok); if (!ok && !first) first = i; });
      chk.toggleAttribute('data-bad', !onay.checked); eo.style.display = onay.checked ? 'none' : 'block'; if (!onay.checked && !first) first = onay;
      if (first) { banner.classList.remove('show'); form.classList.remove('shake'); void form.offsetWidth; form.classList.add('shake'); first.focus(); return; }
      banner.classList.remove('show'); form.hidden = true; done.classList.add('show'); done.focus();
    });
    $('[data-demo-err]').addEventListener('click', () => { banner.classList.add('show'); form.classList.remove('shake'); void form.offsetWidth; form.classList.add('shake'); banner.scrollIntoView({ block: 'center', behavior: level ? 'smooth' : 'auto' }); });
    $('[data-again]').addEventListener('click', () => { done.classList.remove('show'); form.hidden = false; form.reset(); $$('.fld[data-bad]', form).forEach((f) => f.removeAttribute('data-bad')); $('#f-ad').focus(); });
  }

  /* ---- Panel ---- */
  const panel = $('[data-panel]');
  if (panel) {
    const toast = (msg) => { const t = $('[data-toast]'); t.textContent = msg; t.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show'), 3200); };
    // Tema
    const tbtn = $('[data-theme-toggle]');
    const setTheme = (th) => { root.dataset.theme = th; tbtn.setAttribute('aria-pressed', String(th === 'dark')); tbtn.querySelector('span').textContent = th === 'dark' ? 'Koyu orman' : 'Açık'; store.set('karays-theme', th); };
    setTheme(store.get('karays-theme') === 'dark' ? 'dark' : 'light');
    tbtn.addEventListener('click', (e) => {
      const next = root.dataset.theme === 'dark' ? 'light' : 'dark';
      if (document.startViewTransition && level >= 2) {
        const r = tbtn.getBoundingClientRect(); root.style.setProperty('--tx', (r.left + r.width / 2) + 'px'); root.style.setProperty('--ty', (r.top + r.height / 2) + 'px');
        document.startViewTransition(() => setTheme(next));
      } else setTheme(next);
    });
    // Yükleme iskeleti
    const main = $('[data-main]'), load = () => {
      if (level < 1) return; main.classList.add('loading'); main.setAttribute('aria-busy', 'true');
      setTimeout(() => { main.classList.remove('loading'); main.removeAttribute('aria-busy'); }, 1700);
    };
    $('[data-reload]').addEventListener('click', load);
    if (level >= 1) { main.classList.add('loading'); main.setAttribute('aria-busy', 'true'); setTimeout(() => { main.classList.remove('loading'); main.removeAttribute('aria-busy'); }, 900); }
    // Çekmece
    const dr = $('[data-drawer]'), db = $('[data-drawer-btn]'), sc = $('[data-scrim]');
    const setDr = (o) => { dr.classList.toggle('open', o); sc.classList.toggle('on', o); db.setAttribute('aria-expanded', String(o)); if (o) $('a', dr).focus(); };
    db.addEventListener('click', () => setDr(!dr.classList.contains('open'))); sc.addEventListener('click', () => setDr(false));
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && dr.classList.contains('open')) { setDr(false); db.focus(); } });
    $$('[data-fake]').forEach((a) => a.addEventListener('click', (e) => { e.preventDefault(); toast('Prototip: bu bağlantı çalışmıyor.'); }));
    // Yayın aşamaları
    const stg = $$('[data-pstage]'), pn = $('[data-pnote]');
    const pnotes = ['Taslak: değişiklikler yalnızca panelde, ziyaretçiler görmez.', 'Önizleme: yalnız sizin tarayıcınızda görünür.', 'Canlı: site ziyaretçilere açık.', 'Önceki sürüm: geçmiş sekmesinden bir önceki yayına dönülür.'];
    stg.forEach((b, i) => b.addEventListener('click', () => { stg.forEach((s) => s.setAttribute('aria-pressed', String(s === b))); pn.textContent = pnotes[i]; }));
    $$('[data-toast-btn]').forEach((b) => b.addEventListener('click', () => toast(b.dataset.toastBtn)));
  }

  $$('[data-motion-slot]').forEach((s, n) => buildControl(s, n));
  document.addEventListener('DOMContentLoaded', req);
})();
