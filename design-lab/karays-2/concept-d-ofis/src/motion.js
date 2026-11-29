/* KARAYS Gün Işığı · hareket motoru (bağımlılıksız). Seviye 0-3: <html data-motion>. */
(() => {
  const D = document, H = D.documentElement;
  const $ = (s, r = D) => [...r.querySelectorAll(s)], $1 = (s, r = D) => r.querySelector(s);
  const KEY = 'karays-motion';
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const fine = matchMedia('(hover: hover) and (pointer: fine)');
  const K = (window.KARAYS = {});
  const maxLevel = () => (reduce.matches ? 0 : innerWidth < 768 || (navigator.hardwareConcurrency || 8) <= 4 ? 2 : 3);
  const level = () => +H.dataset.motion || 0;
  K.level = level;
  const listeners = [];
  K.onLevel = (f) => listeners.push(f);

  function paint() {
    const l = level(), m = maxLevel();
    $('[data-motion-select] button').forEach((b) => {
      const v = +b.dataset.level;
      b.setAttribute('aria-pressed', v === l ? 'true' : 'false');
      b.disabled = reduce.matches ? v !== 0 : v > m;
      b.title = reduce.matches ? 'Sistem ayarı hareketi azaltıyor' : v > m ? 'Bu cihazda en fazla seviye ' + m : '';
    });
    if (reduce.matches) H.dataset.forced = '1'; else delete H.dataset.forced;
    $('[data-motion-select]').forEach((s) => {
      let n = $1('.mo__cap', s);
      if (m < 3 && !reduce.matches) { if (!n) { n = D.createElement('p'); n.className = 'mo__cap'; n.textContent = 'Seviye 3 bu cihazda sınırlı: dar ekran veya en fazla 4 çekirdek.'; s.append(n); } }
      else n && n.remove();
    });
    if (l !== 3) $('[data-tilt],[data-magnetic]').forEach((e) => (e.style.transform = ''));
    if (l < 3) $('[data-parallax],[data-depth]').forEach((e) => (e.style.transform = ''));
    if (l === 0) { $('[data-reveal],[data-split]').forEach((e) => e.classList.add('in')); $('[data-scrub]').forEach((e) => e.style.removeProperty('--p')); }
    else scrub();
    listeners.forEach((f) => f(l));
  }
  function setLevel(v) {
    H.dataset.motion = reduce.matches ? 0 : Math.min(v, maxLevel());
    try { localStorage.setItem(KEY, String(v)); } catch (e) { /* özel mod */ }
    paint();
  }
  D.addEventListener('click', (e) => {
    const b = e.target.closest('[data-motion-select] button');
    if (b && !b.disabled) setLevel(+b.dataset.level);
  });
  reduce.addEventListener?.('change', () => { if (reduce.matches) H.dataset.motion = 0; paint(); });

  /* kademeli metin: kelime kelime maske açılışı */
  function split(el) {
    let n = 0;
    const walk = (node) => [...node.childNodes].forEach((c) => {
      if (c.nodeType === 3) {
        const f = D.createDocumentFragment();
        c.textContent.split(/(\s+)/).forEach((t) => {
          if (!t) return;
          if (/^\s+$/.test(t)) { f.append(' '); return; }
          const w = D.createElement('span'), i = D.createElement('span');
          w.className = 'w'; i.textContent = t; i.style.setProperty('--i', n++); w.append(i); f.append(w);
        });
        c.replaceWith(f);
      } else if (c.nodeType === 1) walk(c);
    });
    walk(el);
  }
  $('[data-split]').forEach(split);

  /* görünür olunca aç */
  const io = 'IntersectionObserver' in window
    ? new IntersectionObserver((es) => es.forEach((e) => {
        if (!e.isIntersecting) return;
        e.target.classList.add('in'); io.unobserve(e.target);
        if (e.target.matches('[data-count]')) count(e.target);
        $('[data-count]', e.target).forEach(count);
      }), { rootMargin: '0px 0px 18% 0px', threshold: 0 })
    : null;
  $('[data-reveal],[data-split],[data-count]').forEach((e) => (io ? io.observe(e) : e.classList.add('in')));

  /* animasyonlu sayı (yalnız gerçek sayılar, seviye >= 2) */
  function count(el) {
    if (el._done || level() < 2 || !el.dataset.count) return;
    el._done = 1;
    const to = +el.dataset.count, t0 = performance.now(), d = 900;
    const step = (t) => {
      const p = Math.min(1, (t - t0) / d);
      el.textContent = Math.round(to * (1 - Math.pow(1 - p, 3)));
      if (p < 1) requestAnimationFrame(step); else el.textContent = to;
    };
    el.textContent = '0';
    requestAnimationFrame(step);
  }

  /* kaydırmayla tamamlanan çizimler: --p 0..1 (yalnız rAF) */
  $('.dr[data-scrub] path').forEach((p) => p.setAttribute('pathLength', '1'));
  const sc = $('[data-scrub]');
  let tick = 0;
  function scrub() {
    tick = 0;
    if (level() === 0) return;
    const vh = innerHeight;
    sc.forEach((el) => {
      const r = el.getBoundingClientRect();
      if (r.bottom < -100) { el._p = 1; el.style.setProperty('--p', 1); return; }
      if (r.top > vh + 100) { if (el._p === undefined) { el._p = 0; el.style.setProperty('--p', 0); } return; }
      const span = Math.min(vh * 0.55, r.height + 80);
      const p = Math.max(el._p || 0, Math.max(0, Math.min(1, (vh * 1.08 - r.top) / (span * 0.7 + r.height * 0.2))));
      el._p = p;
      el.style.setProperty('--p', p.toFixed(3));
    });
  }
  addEventListener('scroll', () => { if (!tick) tick = requestAnimationFrame(scrub); }, { passive: true });
  addEventListener('resize', () => { if (!tick) tick = requestAnimationFrame(scrub); });

  /* manyetik CTA (seviye 3) */
  $('[data-magnetic]').forEach((el) => {
    el.addEventListener('pointermove', (e) => {
      if (level() < 3 || !fine.matches) return;
      const r = el.getBoundingClientRect();
      el.style.transform = `translate(${(e.clientX - r.left - r.width / 2) * 0.16}px, ${(e.clientY - r.top - r.height / 2) * 0.22}px)`;
    });
    el.addEventListener('pointerleave', () => { el.style.transform = ''; });
  });

  /* gün ışığı: imleçle kayan pencere ışığı (seviye 3) */
  $('[data-spot]').forEach((el) => {
    let f = 0;
    el.addEventListener('pointermove', (e) => {
      if (level() < 3 || !fine.matches || f) return;
      f = requestAnimationFrame(() => {
        const r = el.getBoundingClientRect();
        el.style.setProperty('--mx', ((e.clientX - r.left) / r.width * 100).toFixed(1) + '%');
        el.style.setProperty('--my', ((e.clientY - r.top) / r.height * 100).toFixed(1) + '%');
        f = 0;
      });
    });
  });

  /* imleç derinliği (seviye 3) */
  $('[data-pointer]').forEach((box) => {
    const layers = $('[data-depth]', box);
    let f = 0;
    box.addEventListener('pointermove', (e) => {
      if (level() < 3 || !fine.matches || f) return;
      f = requestAnimationFrame(() => {
        const r = box.getBoundingClientRect(), x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
        layers.forEach((l) => { const d = +l.dataset.depth; l.style.transform = `translate3d(${(x * d).toFixed(1)}px, ${(y * d).toFixed(1)}px, 0)`; });
        f = 0;
      });
    });
    box.addEventListener('pointerleave', () => layers.forEach((l) => (l.style.transform = '')));
  });

  /* tema geçişi: View Transitions + dairesel açılış */
  K.swap = (apply, x, y) => {
    const l = level();
    if (l < 1 || !D.startViewTransition) return apply();
    if (l >= 2) { H.style.setProperty('--vx', x + 'px'); H.style.setProperty('--vy', y + 'px'); H.dataset.vt = 'circle'; } else H.dataset.vt = 'fade';
    const t = D.startViewTransition(apply);
    t.finished.finally(() => delete H.dataset.vt);
  };

  /* odak tuzağı + Escape */
  K.trap = (box, onClose) => {
    const sel = 'a[href],button:not([disabled]),input,textarea,[tabindex]:not([tabindex="-1"])';
    const h = (e) => {
      if (e.key === 'Escape') { onClose(); return; }
      if (e.key !== 'Tab') return;
      const f = $(sel, box).filter((n) => n.offsetParent !== null || n === D.activeElement);
      if (!f.length) return;
      const a = f[0], z = f[f.length - 1];
      if (e.shiftKey && D.activeElement === a) { e.preventDefault(); z.focus(); }
      else if (!e.shiftKey && D.activeElement === z) { e.preventDefault(); a.focus(); }
    };
    D.addEventListener('keydown', h);
    return () => D.removeEventListener('keydown', h);
  };

  paint();
  scrub();
})();
