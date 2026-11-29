/* KARAYS Konsol · kabuk davranışları (bağımlılıksız). Hareket 0-3, tema, çekmece, açılır menüler, durumlar, filtreler. */
(() => {
  const D = document, H = D.documentElement;
  const $ = (s, r = D) => [...r.querySelectorAll(s)], $1 = (s, r = D) => r.querySelector(s);
  const store = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) { /* özel mod */ } return null; };
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const maxLevel = () => (reduce.matches ? 0 : innerWidth < 768 || (navigator.hardwareConcurrency || 8) <= 4 ? 2 : 3);
  const toastEl = $1('#toast');
  let tt;
  const toast = (m) => { if (!toastEl) return; toastEl.textContent = m; toastEl.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => toastEl.classList.remove('on'), 2600); };

  /* ---- hareket seviyesi ---- */
  function paintMotion() {
    const l = +H.dataset.motion, m = maxLevel();
    $('[data-motion-set] button').forEach((b) => {
      const v = +b.dataset.level;
      b.setAttribute('aria-pressed', v === l ? 'true' : 'false');
      b.disabled = reduce.matches ? v !== 0 : v > m;
      b.title = reduce.matches ? 'Sistem ayarı hareketi azaltıyor' : v > m ? 'Bu cihazda en fazla seviye ' + m : '';
    });
    const n = $1('#motionNote');
    if (n) n.textContent = reduce.matches ? 'Sistem ayarı hareketi azalttığı için seviye 0.' : m < 3 ? 'Seviye 3 bu cihazda sınırlı: dar ekran veya en fazla 4 çekirdek.' : 'Seviye 3: harita ışığı ve parsel çizimi.';
  }
  function setMotion(v, keep) {
    H.dataset.motion = reduce.matches ? 0 : Math.min(v, maxLevel());
    if (!keep) store('karays-motion', String(v));
    paintMotion();
  }
  setMotion(+(store('karays-motion') ?? 2), true);
  addEventListener('resize', () => setMotion(+H.dataset.motion, true));
  reduce.addEventListener?.('change', () => setMotion(2, true));

  /* ---- tema ---- */
  const paintTheme = () => $('[data-theme-toggle]').forEach((b) => { const d = H.dataset.theme === 'dark'; b.setAttribute('aria-pressed', d); b.setAttribute('aria-label', d ? 'Açık temaya geç' : 'Koyu temaya geç'); });
  paintTheme();

  /* ---- açılır menüler ---- */
  const pops = $('.pop');
  const closePops = (except) => pops.forEach((p) => { if (p === except) return; const b = $1('[aria-expanded]', p), x = $1('.pop__box', p); if (x && !x.hidden) { x.hidden = true; b.setAttribute('aria-expanded', 'false'); } });
  pops.forEach((p) => {
    const b = $1('[aria-controls]', p), x = $1('.pop__box', p);
    b.addEventListener('click', () => { const o = x.hidden; closePops(p); x.hidden = !o; b.setAttribute('aria-expanded', String(o)); });
    p.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !x.hidden) { x.hidden = true; b.setAttribute('aria-expanded', 'false'); b.focus(); e.stopPropagation(); } });
  });
  D.addEventListener('click', (e) => { if (!e.target.closest('.pop')) closePops(); });

  /* ---- mobil çekmece ---- */
  const side = $1('#side'), scrim = $1('#scrim'), burger = $1('#burger');
  const trap = (e) => {
    if (e.key === 'Escape') return drawer(false);
    if (e.key !== 'Tab') return;
    const f = $('a[href],button:not([disabled])', side).filter((n) => n.offsetParent !== null);
    const a = f[0], z = f[f.length - 1];
    if (e.shiftKey && D.activeElement === a) { z.focus(); e.preventDefault(); } else if (!e.shiftKey && D.activeElement === z) { a.focus(); e.preventDefault(); }
  };
  function drawer(open) {
    if (!side) return;
    side.classList.toggle('on', open); scrim.classList.toggle('on', open); burger.setAttribute('aria-expanded', String(open));
    if (open) { D.addEventListener('keydown', trap); (($1('a[aria-current]', side)) || $1('a', side)).focus(); } else { D.removeEventListener('keydown', trap); if (D.activeElement && side.contains(D.activeElement)) burger.focus(); }
  }
  burger?.addEventListener('click', () => drawer(!side.classList.contains('on')));
  scrim?.addEventListener('click', () => drawer(false));
  matchMedia('(min-width:1181px)').addEventListener?.('change', (e) => e.matches && drawer(false));

  /* ---- genel tıklamalar ---- */
  D.addEventListener('click', (e) => {
    const m = e.target.closest('[data-motion-set] button');
    if (m && !m.disabled) return setMotion(+m.dataset.level);
    if (e.target.closest('[data-theme-toggle]')) {
      const d = H.dataset.theme === 'dark' ? 'light' : 'dark';
      const go = () => { H.dataset.theme = d; store('karays-theme', d); paintTheme(); };
      if (D.startViewTransition && +H.dataset.motion >= 2) D.startViewTransition(go); else go();
      return;
    }
    const t = e.target.closest('[data-todo]');
    if (t) { e.preventDefault(); toast(t.dataset.todo + ' (prototip)'); return; }
    const dm = e.target.closest('[data-data-mode]');
    if (dm) { store('karays-konsol-data', dm.dataset.dataMode); mode(); }
    const st = e.target.closest('[data-set-state]');
    if (st) setState(st.dataset.setState);
    if (e.target.closest('[data-retry]')) { setState('loading'); setTimeout(() => setState('normal'), 900); }
    const ss = e.target.closest('[data-site-set]');
    if (ss) siteSet(ss.dataset.siteSet);
    const a = e.target.closest('a[href^="#"]');
    if (a && a.getAttribute('href') === '#') e.preventDefault();
  });
  D.addEventListener('submit', (e) => {
    const f = e.target;
    if (f.matches('[data-local]')) { e.preventDefault(); if (f.dataset.local === 'log') filterLog(); else toast('Prototip: gönderim kapalı.'); }
  });
  D.addEventListener('keydown', (e) => {
    if (e.key === '/' && !/INPUT|TEXTAREA|SELECT/.test(D.activeElement.tagName)) { const s = $1('#gq'); if (s) { e.preventDefault(); s.focus(); } }
  });

  /* ---- ekran durumu (normal / yükleniyor / hata / boş) ---- */
  const root = $1('[data-stateroot]');
  function setState(s) {
    if (!root) return;
    root.dataset.state = s === 'normal' ? '' : s;
    $('[data-set-state]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.setState === s)));
    root.setAttribute('aria-busy', String(s === 'loading'));
    const live = $1('#live'); if (live) live.textContent = s === 'loading' ? 'Yükleniyor…' : s === 'error' ? 'Bu ekran şu anda yüklenemedi.' : '';
  }

  /* ---- veri modu + parça çizimi ---- */
  const KD = window.KD;
  let orgs = KD.BASE;
  const params = new URLSearchParams(location.search);
  function mode() {
    const m = store('karays-konsol-data') === 'multi' ? 'multi' : 'single';
    orgs = m === 'multi' ? KD.BASE.concat(KD.EXTRA) : KD.BASE;
    $('[data-data-mode]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.dataMode === m)));
    $('[data-multi-note]').forEach((n) => (n.hidden = m !== 'multi'));
    renderAll();
  }
  function filtered() {
    const q = (params.get('q') || '').trim().toLowerCase(), d = params.get('durum');
    return orgs.filter((o) => (!d || o.key === d) && (!q || (o.name + ' ' + o.slug + ' ' + o.domain + ' ' + o.owner).toLowerCase().includes(q)));
  }
  function renderAll() {
    $('[data-r]').forEach((el) => {
      const k = el.dataset.r;
      el.innerHTML = KD.R[k](k === 'rows' && el.dataset.filter ? filtered() : orgs);
    });
    const c = (k) => (k === 'all' ? orgs.length : orgs.filter((o) => o.key === k).length);
    $('[data-c]').forEach((n) => (n.textContent = c(n.dataset.c)));
    const rows = $1('[data-r="rows"][data-filter]');
    if (rows) {
      const none = !rows.children.length;
      $('[data-if-rows]').forEach((n) => (n.hidden = none));
      $('[data-if-none]').forEach((n) => (n.hidden = !none));
    }
    const mc = $1('#mcount'); if (mc) mc.textContent = orgs.length + ' ofis';
  }
  if ($1('[data-r]')) {
    $('.fc[data-f]').forEach((a) => {
      a.addEventListener('click', (e) => {
        e.preventDefault();
        const f = a.dataset.f;
        f ? params.set('durum', f) : params.delete('durum');
        history.replaceState(null, '', '?' + params.toString());
        $('.fc[data-f]').forEach((x) => (x.getAttribute('aria-current') ? x.removeAttribute('aria-current') : 0));
        a.setAttribute('aria-current', 'page');
        renderAll();
      });
    });
    const d = params.get('durum'); const cur = $1('.fc[data-f="' + (d || '') + '"]'); if (cur) { $('.fc[data-f]').forEach((x) => x.removeAttribute('aria-current')); cur.setAttribute('aria-current', 'page'); }
    const q = $1('#org-q'); if (q) { q.value = params.get('q') || ''; q.form?.addEventListener('submit', (e) => { e.preventDefault(); q.value.trim() ? params.set('q', q.value.trim()) : params.delete('q'); history.replaceState(null, '', '?' + params.toString()); renderAll(); }); }
    mode();
  }

  /* ---- tablo klavye gezinmesi (ok yukarı/aşağı, Home/End) ---- */
  D.addEventListener('keydown', (e) => {
    const l = e.target.closest?.('tbody a.rowlink'); if (!l || !['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return;
    const all = $('tbody a.rowlink', l.closest('table')), i = all.indexOf(l);
    const n = e.key === 'ArrowDown' ? all[i + 1] : e.key === 'ArrowUp' ? all[i - 1] : e.key === 'Home' ? all[0] : all[all.length - 1];
    if (n) { e.preventDefault(); n.focus(); }
  });

  /* ---- harita: imleç ışığı (yalnız seviye 3) ---- */
  const cad = $1('.cad__in');
  if (cad) cad.addEventListener('pointermove', (e) => { if (+H.dataset.motion !== 3) return; const r = cad.getBoundingClientRect(); cad.style.setProperty('--mx', e.clientX - r.left + 'px'); cad.style.setProperty('--my', e.clientY - r.top + 'px'); });

  /* ---- talepler süzgeci ---- */
  const leads = $('[data-lead]');
  if (leads.length) {
    const F = { acik: ['new', 'contacted', 'qualified'], yeni: ['new'], kapali: ['closed'], tumu: ['new', 'contacted', 'qualified', 'closed'] };
    const key = F[params.get('durum')] ? params.get('durum') : 'acik';
    const apply = (k) => {
      let n = 0;
      leads.forEach((x) => { const v = F[k].includes(x.dataset.s); x.hidden = !v; if (v) n++; });
      $('[data-if-none]').forEach((e) => (e.hidden = n > 0));
      $('.fc[data-lf]').forEach((a) => (a.dataset.lf === k ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
    };
    apply(key);
    $('.fc[data-lf]').forEach((a) => a.addEventListener('click', (e) => { e.preventDefault(); history.replaceState(null, '', '?durum=' + a.dataset.lf); apply(a.dataset.lf); }));
  }

  /* ---- sistem kayıtları süzgeci ---- */
  function filterLog() {
    const f = $1('#logf'); if (!f) return;
    const q = f.q.value.trim().toLowerCase(), o = f.org.value, c = f.kategori.value, t = +f.tarih.value || 0;
    let n = 0;
    $('#logrows tr').forEach((r) => {
      const ok = (!q || r.dataset.q.includes(q)) && (!o || r.dataset.org === o) && (!c || r.dataset.cat.split(' ').includes(c)) && (!t || +r.dataset.age < t);
      r.hidden = !ok; if (ok) n++;
    });
    $('#logn').textContent = n + ' kayıt';
    $('[data-if-none]').forEach((e) => (e.hidden = n > 0));
    $('[data-if-rows]').forEach((e) => (e.hidden = n === 0));
  }
  $1('#logf')?.addEventListener('reset', () => setTimeout(filterLog));

  /* ---- ofis detayı: site durumu (Taslak / Yayında / Bakımda) ---- */
  function siteSet(s) {
    const fl = $1('.flow'); if (!fl) return;
    fl.dataset.site = s;
    const li = $('li', fl);
    li[0].toggleAttribute('data-on', true); li[0].toggleAttribute('data-now', s === 'taslak');
    li[1].toggleAttribute('data-on', s !== 'taslak'); li[1].toggleAttribute('data-now', s === 'yayinda'); li[1].toggleAttribute('data-warn', s === 'bakim');
    li[0].toggleAttribute('data-line', s !== 'taslak');
    $('[data-site-t]').forEach((n) => (n.hidden = n.dataset.siteT !== s));
    $('[data-site-set]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.siteSet === s)));
  }
  if ($1('.flow')) siteSet('yayinda');
  const lab = $1('details.lab'); if (lab && innerWidth < 768) lab.removeAttribute('open');

  if (!$1('[data-r]')) $('[data-multi-note]').forEach((n) => (n.hidden = true));
})();
