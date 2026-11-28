/* KARAYS Future · hareket motoru (bağımlılıksız). Seviye 0-3: <html data-motion>. */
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
    if (l !== 3) $('[data-tilt]').forEach((e) => (e.style.transform = ''));
    $('.spot').forEach((e) => e.classList.toggle('spot', l === 3 && fine.matches));
    if (l === 3 && fine.matches) $('[data-spot]').forEach((e) => e.classList.add('spot'));
    if (l < 3) $('[data-parallax],[data-depth]').forEach((e) => (e.style.transform = ''));
    if (l === 0) $('[data-reveal],[data-split],[data-draw]').forEach((e) => e.classList.add('in'));
  }
  function setLevel(v) {
    const l = Math.min(v, maxLevel());
    H.dataset.motion = reduce.matches ? 0 : l;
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
    const walk = (node) => {
      [...node.childNodes].forEach((c) => {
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
    };
    walk(el);
  }
  $('[data-split]').forEach(split);

  /* görünür olunca aç (IntersectionObserver) */
  const io = 'IntersectionObserver' in window
    ? new IntersectionObserver((es) => es.forEach((e) => {
        if (!e.isIntersecting) return;
        e.target.classList.add('in'); io.unobserve(e.target);
        if (e.target.matches('[data-count]')) count(e.target);
        $('[data-count]', e.target).forEach(count);
      }), { rootMargin: '0px 0px -8% 0px', threshold: 0.08 })
    : null;
  $('[data-reveal],[data-split],[data-draw]').forEach((e) => (io ? io.observe(e) : e.classList.add('in')));

  /* animasyonlu sayı (yalnız gerçek sayılar, seviye >= 2) */
  function count(el) {
    if (el._done || level() < 2) return;
    el._done = 1;
    const to = +el.dataset.count, t0 = performance.now(), d = 900;
    const step = (t) => {
      const p = Math.min(1, (t - t0) / d);
      el.textContent = Math.round(to * (1 - Math.pow(1 - p, 3)));
      if (p < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  /* manyetik CTA (seviye 3) */
  $('[data-magnetic]').forEach((el) => {
    el.addEventListener('pointermove', (e) => {
      if (level() < 3 || !fine.matches) return;
      const r = el.getBoundingClientRect();
      el.style.transform = `translate(${(e.clientX - r.left - r.width / 2) * 0.18}px, ${(e.clientY - r.top - r.height / 2) * 0.25}px)`;
    });
    el.addEventListener('pointerleave', () => { el.style.transform = ''; });
  });

  /* imleç ışığı (seviye 3) */
  $('[data-spot]').forEach((el) => {
    let f = 0;
    el.addEventListener('pointermove', (e) => {
      if (level() < 3 || f) return;
      f = requestAnimationFrame(() => {
        const r = el.getBoundingClientRect();
        el.style.setProperty('--mx', e.clientX - r.left + 'px');
        el.style.setProperty('--my', e.clientY - r.top + 'px');
        f = 0;
      });
    });
  });

  /* eğim / derinlik (seviye 3): ürün penceresi ve bento blokları imleci izler */
  $('[data-tilt]').forEach((el) => {
    const a = +el.dataset.tilt || 4;
    el.addEventListener('pointermove', (e) => {
      if (level() < 3 || !fine.matches) return;
      const r = el.getBoundingClientRect(), x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
      el.classList.add('tilting');
      el.style.transform = `perspective(1100px) rotateX(${(-y * a * 1.6).toFixed(1)}deg) rotateY(${(x * a * 1.6).toFixed(1)}deg) translate3d(0,0,0.1px)`;
    });
    el.addEventListener('pointerleave', () => { el.style.transform = ''; el.classList.remove('tilting'); });
  });

  /* imleç derinliği (seviye 3): [data-pointer] içindeki [data-depth] katmanları farklı hızda kayar */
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

  /* paralaks (seviye 3, geniş ekran); scroll içinde yalnız rAF */
  const par = $('[data-parallax]');
  if (par.length) {
    let tick = 0;
    const run = () => {
      tick = 0;
      if (level() < 3 || innerWidth < 1024) return;
      par.forEach((el) => {
        const r = el.getBoundingClientRect();
        if (r.bottom < -200 || r.top > innerHeight + 200) return;
        el.style.transform = `translate3d(0, ${((r.top + r.height / 2 - innerHeight / 2) * +el.dataset.parallax).toFixed(1)}px, 0)`;
      });
    };
    addEventListener('scroll', () => { if (!tick) tick = requestAnimationFrame(run); }, { passive: true });
  }

  /* tema geçişi: View Transitions + dairesel açılış (seviye >= 2), aksi halde anında/solma */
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
})();
