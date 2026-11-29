// node build.cjs → tüm HTML sayfalarını üretir (yalnız geliştirme aracı; teslim edilen JS değildir).
const fs = require('fs');
const OFFICE = 'Elvankent Gayrimenkul', INIT = 'EG';
const E = { ofis: 'ayse.demir@elvankent.example', platform: 'yonetici@karays.example' };
const RESET_SENT = 'Bu adrese kayıtlı bir hesap varsa şifre yenileme bağlantısı gönderildi. Gelen kutunuzu (ve istenmeyen klasörünü) kontrol edin.';
const INVALID = 'Bu davet artık geçerli değil. Bağlantının süresi dolmuş, daha önce kullanılmış veya iptal edilmiş olabilir. Yeni davet için platform yöneticinizle iletişime geçin.';
const RATE = 'Kısa sürede çok fazla deneme yapıldı. Lütfen birkaç dakika sonra tekrar deneyin.';
const UNAV = 'Hesap etkinleştirme şu anda yapılamıyor. Lütfen daha sonra tekrar deneyin.';
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const ic = (p, cls = '') => `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${p}</svg>`;
const I = {
  eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  eyeOff: '<path d="M9.9 4.2A10 10 0 0 1 12 4c6.5 0 10 8 10 8a17 17 0 0 1-3.2 4.4M6.6 6.6A16.5 16.5 0 0 0 2 12s3.5 8 10 8c1.8 0 3.4-.5 4.8-1.2M9.9 9.9a3 3 0 0 0 4.2 4.2M2 2l20 20"/>',
  login: '<path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4M10 17l5-5-5-5M15 12H3"/>',
  send: '<path d="M22 2 11 13M22 2l-7 20-4-9-9-4z"/>',
  mail: '<path d="M22 13V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h8M22 7l-8.97 5.7a2 2 0 0 1-2.06 0L2 7M16 19l2 2 4-4"/>',
  key: '<circle cx="7.5" cy="15.5" r="5.5"/><path d="m21 2-9.6 9.6M15.5 7.5l3 3L22 7l-3-3"/>',
  shield: '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/><path d="m9 12 2 2 4-4"/>',
  check: '<circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/>',
  info: '<circle cx="12" cy="12" r="10"/><path d="M12 8v4M12 16h.01"/>',
  copy: '<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
};

/* ---------- plan paftası (dekoratif SVG; sayı yok) ---------- */
function plan() {
  const P = [
    'M60 110H320L370 160V330H60Z', 'M400 110H620L660 150V330H400Z', 'M60 360H250L290 400V560H60Z',
    'M320 360H620L660 400V520H320Z', 'M320 550H620L660 590V740H320Z', 'M60 590H250L290 630V740H60Z',
  ];
  const L = ['A', 'B', 'C', 'D', 'E', 'F'], at = [[80, 150], [420, 150], [80, 400], [340, 400], [340, 590], [80, 630]];
  return `<svg class="panel__plan" viewBox="0 0 720 840" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">
<defs><pattern id="g1" width="24" height="24" patternUnits="userSpaceOnUse"><path d="M24 0H0V24" fill="none" stroke="currentColor" stroke-width=".6"/></pattern><pattern id="g2" width="120" height="120" patternUnits="userSpaceOnUse"><path d="M120 0H0V120" fill="none" stroke="currentColor" stroke-width="1"/></pattern></defs>
<g class="layer" style="--k:-8"><rect class="grid" width="720" height="840" fill="url(#g1)"/><rect class="grid2" width="720" height="840" fill="url(#g2)"/></g>
<g class="layer" style="--k:14">
<path class="thin draw" pathLength="1" style="--i:0" d="M-20 250C120 200 240 260 360 220S580 180 740 230"/><path class="thin draw" pathLength="1" style="--i:1" d="M-20 282C120 232 240 292 360 252S580 212 740 262"/>
${P.map((d, i) => `<path class="p draw" pathLength="1" style="--i:${i + 1}" d="${d}"/>`).join('\n')}
<path class="dash" d="M76 126H306L354 174V314H76Z"/><path class="dash" d="M76 376H244L274 406V544H76Z"/>
<path class="thin draw" pathLength="1" style="--i:7" d="M60 84H660M60 74V94M660 74V94M380 78V90M220 78V90M520 78V90"/>
<path class="dash" d="M0 790C160 770 300 805 440 780S640 790 720 770"/><path class="thin" d="M0 812C160 792 300 827 440 802S640 812 720 792"/>
${L.map((t, i) => `<text x="${at[i][0]}" y="${at[i][1]}">${t}</text>`).join('')}
<circle class="thin" cx="650" cy="790" r="20"/><path class="thin" d="M650 772V808M642 782L650 772L658 782"/><text x="642" y="826">K</text>
</g></svg>`;
}

const TILES = [['Organizasyonlar', 'organizasyonlar', 's3', 1], ['Siteler', 'siteler', 's3', 0], ['Kullanıcılar', 'kullanicilar', 's2', 0], ['Planlar', 'planlar', 's2', 0], ['Talepler', 'talepler', 's2', 0], ['Kayıtlar', 'kayitlar', 's4', 0], ['Ayarlar', 'ayarlar', 's2', 0]];
function panel(fam) {
  const bg = '<div class="glow"></div><div class="beam"></div>' + plan();
  if (fam === 'platform') {
    return `<aside class="panel" aria-hidden="true">${bg}<div class="panel__in"><div class="lrow"><p class="label">Platform konsolu</p><p class="stamp stamp--p">Yalnız KARAYS ekibi</p></div>
<div class="tiles">${TILES.map(([n, r, s, hi], i) => `<div class="parcel ${s}${hi ? ' parcel--hi' : ''}" style="--i:${i}"><b>${n}</b><small>/${r}</small></div>`).join('')}</div>
<div class="cart"><img src="../shared/brand/karays-amblem.webp" alt="" width="32" height="34"><p>KARAYS · Platform yönetimi<br>Gayrimenkul Teknolojileri</p></div></div></aside>`;
  }
  return `<aside class="panel" aria-hidden="true">${bg}<div class="panel__in panel__in--c"><div class="own"><div class="bigmono"><span data-init="${INIT}">${INIT}</span></div><p class="stamp">Sizin ofisiniz</p><p class="bigname" data-name="${OFFICE}">${OFFICE}</p><p class="label">Yönetim paneli</p></div></div></aside>`;
}

/* ---------- alan / düğme parçaları ---------- */
function field(o) {
  const hid = o.hint ? `${o.id}-hint` : '';
  const d = [hid, o.strength ? 'password-strength' : ''].filter(Boolean).join(' ');
  const attrs = `id="${o.id}" name="${o.name}" type="${o.type || 'text'}" autocomplete="${o.ac}"${o.req === false ? '' : ' required'}${o.min ? ` minlength="${o.min}"` : ''}${o.af ? ' autofocus' : ''}${o.pw ? ' data-pw' : ''}${o.strength ? ' data-strength' : ''}${o.code ? ' data-mode="code" inputmode="numeric" pattern="[0-9 ]*" maxlength="7" placeholder="123456"' : ''}${o.spell === false ? ' spellcheck="false"' : ''} data-d="${d}"`;
  const eye = o.eye ? `<button type="button" class="eye" aria-label="Şifreyi göster">${ic(I.eye, 'on')}${ic(I.eyeOff, 'off')}</button>` : '';
  return `<div class="field"><label for="${o.id}">${o.label}</label>
<div class="in${o.eye ? ' in--pw' : ''}${o.code ? ' in--code' : ''}"><input ${attrs}>${eye}</div>
${o.strength ? '<div id="password-strength" class="strength" aria-live="polite"></div>' : ''}${o.hint ? `<p id="${hid}" class="hint${o.swap ? ' hint--swap' : ''}">${o.hint}</p>` : ''}${o.err ? `<div class="slot" data-id="${o.id}-error"></div>` : ''}</div>`;
}
const btn = (label, icon, extra = '') => `<button type="submit" class="btn"${extra}>${icon ? ic(icon) : ''}<span>${label}</span><span class="btn__bar"></span></button>`;
const alertSlot = '<div class="slot" data-id="alert"></div>';

/* ---------- sayfa iskeleti ---------- */
function shell(fam, file, title, h1, desc, body, cfg, states, extraFoot = '') {
  LAST = states;
  const ofis = fam === 'ofis';
  const top = ofis
    ? `<header class="top"><a href="#" aria-label="${OFFICE}" data-label="${OFFICE}"><span class="mono" aria-hidden="true" data-init="${INIT}">${INIT}</span><span><span class="top__name" data-name="${OFFICE}">${OFFICE}</span><span class="top__tag">Yönetim paneli</span></span></a></header>`
    : `<header class="top"><a href="index.html" aria-label="KARAYS"><img src="../shared/brand/karays-logo-yatay.webp" alt="KARAYS" width="170" height="55"></a></header>`;
  const foot = ofis
    ? `<footer class="foot"><a href="#">← Siteye dön</a><span>KARAYS altyapısıyla çalışır</span></footer>`
    : `<footer class="foot"><span>KARAYS · Gayrimenkul Teknolojileri</span></footer>`;
  const pick = ofis ? `<button type="button" class="chip" data-fallback aria-pressed="false">Ofis adı yok</button><div class="demo__group"><div id="ofisPick" role="radiogroup" aria-label="Ofis rengi" class="demo__states">${[['zumrut', 'Zümrüt', '#0e4d45'], ['lacivert', 'Lacivert', '#1d3a6b'], ['bordo', 'Bordo', '#a33523'], ['sari', 'Sarı', '#f2c230']].map(([k, n, c]) => `<button type="button" role="radio" class="chip sw" data-o="${k}" aria-checked="false" tabindex="-1"><i style="background:${c}"></i>${n}</button>`).join('')}</div></div>` : '';
  const cfgFull = Object.assign({ def: 'varsayilan' }, cfg, { states: Object.fromEntries(Object.entries(cfg.states)) });
  return `<!doctype html>
<html lang="tr" data-motion="2"${ofis ? ' data-ofis="zumrut"' : ''}>
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="theme-color" content="#ffffff"><title>${title}</title>
<link rel="stylesheet" href="giris.css">${ofis ? '<script src="ofis-theme.js"></script>' : ''}</head>
<body>
<div class="demo" role="region" aria-label="Prototip denetimleri"><a class="demo__home" href="index.html">← Dizin</a>
<div class="demo__group"><span class="demo__lab">Durum</span><div class="demo__states" role="group" aria-label="Ekran durumu">${states.map(([k, l]) => `<button type="button" class="chip" data-s="${k}" aria-pressed="false">${l}</button>`).join('')}</div></div>
${pick}<label class="demo__group"><span class="demo__lab">Hareket</span><select id="mot"><option value="0">0 · Kapalı</option><option value="1">1 · Minimal</option><option value="2">2 · Dengeli</option><option value="3">3 · Sinematik</option></select></label><span id="motInfo" class="demo__lab"></span>
<span id="note" class="demo__note" role="status"></span></div>
<div class="shell shell--${fam}${ofis ? ' shell--r' : ''}">
<div class="pane">${top}
<main class="main"><div class="sheet" id="app"><span id="busy" class="sr" role="status"></span>
<div class="head rise" style="--i:0"><h1 id="h1">${h1}</h1><p id="desc"${desc ? '' : ' hidden'}>${desc}</p></div>
<div class="rise" style="--i:1">${body}</div></div></main>
${foot}</div>
${panel(fam)}
</div>
<script type="application/json" id="cfg">${JSON.stringify(cfgFull)}</script>
${ofis ? '<script src="ofis-pick.js"></script>' : ''}<script src="giris.js"></script>
</body></html>
`;
}

const files = [], REG = {};
let LAST = [];
function emit(name, html) { fs.writeFileSync(name + '.html', html); files.push(name); REG[name] = LAST; }

for (const fam of ['ofis', 'platform']) {
  const ofis = fam === 'ofis', email = E[fam];
  const loginHref = `${fam}-giris.html`, forgotHref = `${fam}-sifremi-unuttum.html`;

  /* ===== giris ===== */
  {
    const info = ofis ? 'Ofis paneli ayrı bir giriş gerektirir. Ofis hesabınızla giriş yapın; açık olan diğer oturum kapanır.' : 'Bu alan yalnızca platform yöneticileri içindir. Ofis paneli oturumunuz platforma geçiş sağlamaz; giriş yaptığınızda o oturum kapanır.';
    const body = `<div id="f-wrap" class="stack"><p role="status" class="msg msg--info" data-in="oturum">${ic(I.info)}<span>${info}</span></p>
<form id="f" class="form" method="post" action="#" novalidate>
${field({ id: 'email', name: 'email', label: 'E-posta', type: 'email', ac: 'username', af: 1, spell: false })}
<div>${field({ id: 'password', name: 'password', label: 'Şifre', type: 'password', ac: 'current-password', min: 6, pw: 1, eye: 1 })}
<div class="row-end"><a class="link" href="${forgotHref}">Şifremi unuttum</a></div></div>
${alertSlot}${btn('Giriş yap', I.login)}</form></div>`;
    const f = { email };
    emit(`${fam}-giris`, shell(fam, 'giris', 'Giriş', ofis ? 'Yönetim paneli' : 'Platform yönetimi', ofis ? 'Devam etmek için hesabınızla giriş yapın.' : 'Platform yöneticisi hesabınızla giriş yapın.', body, {
      kind: 'login', after: 'hata', busy: 'Giriş yapılıyor…',
      states: { varsayilan: {}, hata: { fill: f, alert: ['danger', 'E-posta veya şifre hatalı.'], invalid: ['email', 'password'] }, 'cok-deneme': { fill: f, alert: ['danger', 'Çok fazla deneme yapıldı. Lütfen birkaç dakika sonra tekrar deneyin.'] }, yukleniyor: { fill: { email, password: 'ornek-sifre-1' }, busy: 1 }, oturum: {} },
    }, [['varsayilan', 'Varsayılan'], ['hata', 'Hata'], ['cok-deneme', 'Çok deneme'], ['yukleniyor', 'Yükleniyor'], ['oturum', 'Açık oturum notu']]));
  }

  /* ===== sifremi-unuttum ===== */
  {
    const form = `<form id="f" class="form" method="post" action="#" novalidate data-in="varsayilan hata yukleniyor gecersiz-eposta baglanti">
${field({ id: 'email', name: 'email', label: 'E-posta', type: 'email', ac: 'email', af: 1, spell: false })}
${alertSlot}${btn('Bağlantı gönder', I.send)}<a class="link link--muted link--c" href="${loginHref}">Giriş sayfasına dön</a></form>`;
    const body = `<div class="stack"><p role="alert" class="msg msg--warn" data-in="baglanti">${ic(I.info)}<span>Bağlantının süresi dolmuş veya daha önce kullanılmış. Lütfen yeni bir bağlantı isteyin.</span></p>${form}
<div role="status" class="done" data-in="gonderildi">${ic(I.mail, 'big')}<p>${RESET_SENT}</p><a class="link" href="${loginHref}">Giriş sayfasına dön</a></div></div>`;
    emit(`${fam}-sifremi-unuttum`, shell(fam, 'unuttum', 'Şifremi unuttum', 'Şifrenizi mi unuttunuz?', (ofis ? '' : 'Platform yöneticisi ') + (ofis ? 'Hesabınızın' : 'hesabınızın') + ' e-posta adresini girin; şifre yenileme bağlantısı gönderelim.', body, {
      kind: 'reset', after: 'gonderildi', busy: 'Bağlantı gönderiliyor…',
      states: { varsayilan: {}, 'gecersiz-eposta': { fill: { email: 'ayse.demir@elvankent' }, alert: ['danger', 'Geçerli bir e-posta adresi girin.'], invalid: ['email'] }, hata: { fill: { email }, alert: ['danger', 'Çok fazla istek gönderildi. Lütfen biraz sonra tekrar deneyin.'] }, baglanti: {}, yukleniyor: { fill: { email }, busy: 1 }, gonderildi: {} },
    }, [['varsayilan', 'Varsayılan'], ['gecersiz-eposta', 'Geçersiz e-posta'], ['hata', 'Çok istek'], ['baglanti', 'Süresi dolmuş bağlantı'], ['yukleniyor', 'Yükleniyor'], ['gonderildi', 'Gönderildi']]));
  }

  /* ===== sifre-yenile ===== */
  {
    const pwFields = (extra) => `${field({ id: 'password', name: 'password', label: 'Yeni şifre', type: 'password', ac: 'new-password', min: 10, pw: 1, eye: 1, strength: 1, hint: 'En az 10 karakter; harf ve rakam içermeli.', af: extra })}
${field({ id: 'confirm', name: 'confirm', label: 'Yeni şifre (tekrar)', type: 'password', ac: 'new-password', min: 10, pw: 1 })}`;
    const doneHref = ofis ? 'ofis-giris.html' : 'platform-giris.html', doneLbl = ofis ? 'Panele devam et' : 'Platform girişine git';
    const body = `<div class="stack"><form id="f" class="form" method="post" action="#" novalidate data-in="varsayilan orta guclu zayif hata oturum-doldu yukleniyor">${pwFields(1)}${alertSlot}${btn('Şifreyi kaydet', I.key)}</form>
<div role="status" class="done done--row" data-in="basarili">${ic(I.check)}<div><p>Şifreniz güncellendi.</p><a class="link" href="${doneHref}">${doneLbl}</a></div></div>
<div class="center-note" data-in="gecersiz"><p>Şifre yenileme bağlantısının süresi dolmuş veya geçersiz.</p><a class="link" href="${fam}-sifremi-unuttum.html">Yeni bağlantı iste</a></div></div>`;
    const ok = { password: 'EvPlan2026x', confirm: 'EvPlan2026x' };
    emit(`${fam}-sifre-yenile`, shell(fam, 'yenile', 'Yeni şifre belirle', 'Yeni şifre belirleyin', email, body, {
      kind: 'pass', after: 'basarili', busy: 'Şifre kaydediliyor…', afterNote: 'Prototip: gönderim kapalı, örnek sonuç gösteriliyor.',
      states: {
        varsayilan: {}, orta: { fill: ok }, guclu: { fill: { password: 'Ev-Plan-2026-Gunes', confirm: 'Ev-Plan-2026-Gunes' } },
        zayif: { fill: { password: 'kalem', confirm: 'kalem' }, alert: ['danger', 'Şifre en az 10 karakter olmalıdır.'], invalid: ['password'] },
        hata: { fill: { password: 'EvPlan2026x', confirm: 'EvPlan2026y' }, alert: ['danger', 'Şifreler birbiriyle eşleşmiyor.'], invalid: ['confirm'] },
        'oturum-doldu': { fill: ok, alert: ['danger', 'Oturumunuzun süresi dolmuş. Lütfen şifre yenileme bağlantısını tekrar isteyin.'] },
        yukleniyor: { fill: ok, busy: 1 }, basarili: {}, gecersiz: { desc: '' },
      },
    }, [['varsayilan', 'Varsayılan'], ['orta', 'Güç: Orta'], ['guclu', 'Güç: Güçlü'], ['zayif', 'Kısa şifre hatası'], ['hata', 'Eşleşmiyor'], ['oturum-doldu', 'Oturum doldu'], ['yukleniyor', 'Yükleniyor'], ['basarili', 'Başarılı'], ['gecersiz', 'Geçersiz bağlantı']]));
  }

  /* ===== davet (yalnız ofis) ===== */
  if (ofis) {
    const bad = (id, t) => `<div class="center-note" data-in="${id}" data-testid="invitation-invalid"><p role="alert">${t}</p><a class="link" href="ofis-giris.html">Giriş sayfasına git</a></div>`;
    const body = `<div class="stack"><p class="msg msg--info" role="status" data-in="kontrol">${ic(I.info)}<span>Davet kontrol ediliyor…</span></p>
<form id="f" class="form" method="post" action="#" novalidate data-testid="activation-form" data-in="varsayilan hata yukleniyor zayif">
<div class="who"><p>${OFFICE}</p><p data-testid="invitation-email">${E.ofis}</p></div>
${field({ id: 'password', name: 'password', label: 'Yeni şifre', type: 'password', ac: 'new-password', min: 10, pw: 1, eye: 1, hint: 'En az 10 karakter; harf ve rakam içermeli.', af: 1 })}
${field({ id: 'confirm', name: 'confirm', label: 'Yeni şifre (tekrar)', type: 'password', ac: 'new-password', min: 10, pw: 1 })}
${alertSlot}${btn('Hesabımı etkinleştir', I.key)}</form>
${bad('gecersiz', INVALID)}${bad('sinirli', RATE)}${bad('kullanilamiyor', UNAV)}</div>`;
    const ok = { password: 'EvPlan2026x', confirm: 'EvPlan2026x' };
    emit('ofis-davet', shell('ofis', 'davet', 'Hesabınızı etkinleştirin', 'Hesabınızı etkinleştirin', 'Yönetim paneli için şifrenizi belirleyin.', body, {
      kind: 'pass', after: 'varsayilan', busy: 'Hesap etkinleştiriliyor…', afterNote: 'Prototip: gönderim kapalı. Gerçekte /admin paneline yönlendirilir.',
      states: { kontrol: {}, varsayilan: {}, zayif: { fill: { password: 'kalem', confirm: 'kalem' }, alert: ['danger', 'Şifre en az 10 karakter olmalıdır.'], invalid: ['password'] }, hata: { fill: { password: 'EvPlan2026x', confirm: 'EvPlan2026y' }, alert: ['danger', 'Şifreler birbiriyle eşleşmiyor.'], invalid: ['confirm'] }, yukleniyor: { fill: ok, busy: 1 }, gecersiz: {}, sinirli: {}, kullanilamiyor: {} },
    }, [['kontrol', 'Kontrol ediliyor'], ['varsayilan', 'Varsayılan'], ['zayif', 'Kısa şifre'], ['hata', 'Eşleşmiyor'], ['yukleniyor', 'Yükleniyor'], ['gecersiz', 'Geçersiz davet'], ['sinirli', 'Çok deneme'], ['kullanilamiyor', 'Kullanılamıyor']]));
  }

  /* ===== dogrulama (MFA) ===== */
  {
    const reset = ofis ? 'Telefonunuza erişemiyorsanız ofis sahibinden iki adımlı doğrulamanızı sıfırlamasını isteyin.' : 'Telefonunuza erişemiyorsanız doğrulama faktörü Supabase › Authentication › Users bölümünden sıfırlanabilir.';
    const kod = ['kod', 'kod-hata', 'kod-sinir', 'kod-yukleniyor'];
    // sahte QR: yalnız yer tutucu desen (taranamaz)
    let seed = 7; const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
    let cells = ''; const N = 25, c = 6;
    const fin = (x, y) => `<rect x="${x * c}" y="${y * c}" width="${7 * c}" height="${7 * c}" fill="currentColor"/><rect x="${(x + 1) * c}" y="${(y + 1) * c}" width="${5 * c}" height="${5 * c}" fill="#fff"/><rect x="${(x + 2) * c}" y="${(y + 2) * c}" width="${3 * c}" height="${3 * c}" fill="currentColor"/>`;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const inF = (x < 8 && y < 8) || (x > 16 && y < 8) || (x < 8 && y > 16); if (!inF && rnd() > 0.52) cells += `<rect x="${x * c}" y="${y * c}" width="${c}" height="${c}"/>`; }
    const qr = `<svg class="qr__box" viewBox="0 0 150 150" role="img" aria-label="Doğrulama uygulaması için QR kodu" style="color:#000"><g fill="currentColor">${cells}</g>${fin(0, 0)}${fin(18, 0)}${fin(0, 18)}</svg>`;
    const body = `<form id="f" class="form" method="post" action="#" novalidate>
<div class="stack" data-in="${kod.join(' ')}">${field({ id: 'mfa-code', name: 'code', label: 'Doğrulama kodu', ac: 'one-time-code', code: 1, af: 1, err: 1, swap: 1, hint: 'Telefonunuzdaki doğrulama uygulamasında görünen 6 haneli kod. Kod 30 saniyede bir yenilenir.' })}
${btn('Doğrula ve devam et', I.shield)}<p class="small">${reset}</p></div>
<div class="stack" data-in="kurulum"><p class="msg msg--warn">${ic(I.info)}<span>Ofisinizin güvenlik politikası gereği panele devam etmeden önce iki adımlı doğrulamayı kurmanız gerekiyor.</span></p>
<ol class="steps"><li>Telefonunuza bir doğrulama uygulaması kurun (ör. Google Authenticator, Microsoft Authenticator veya parola yöneticiniz).</li><li>Bir sonraki adımda gösterilecek QR kodunu uygulamayla taratın.</li><li>Uygulamada görünen 6 haneli kodu girin.</li></ol>
<button type="button" class="btn" data-go="kurulum-qr">${ic(I.key)}<span>Kuruluma başla</span></button></div>
<div class="stack" data-in="kurulum-qr kurulum-hata"><div class="qr">${qr}<details><summary>QR kodunu tarayamıyorum</summary><p class="small">Uygulamada “anahtarı elle gir” seçeneğine bu kodu yazın:</p><div class="key"><code>JBSW Y3DP EHPK 3PXP</code><button type="button" id="copy" aria-label="Anahtarı kopyala">${ic(I.copy)}</button></div></details><p class="small">Prototip: QR bir yer tutucudur, taranamaz.</p></div>
${field({ id: 'mfa-setup-code', name: 'code', label: 'Uygulamadaki kod', ac: 'one-time-code', code: 1, err: 1 })}
${btn('Kurulumu tamamla', I.shield)}</div>
<p role="status" class="msg msg--ok" data-in="kurulum-tamam">${ic(I.check)}<span>İki adımlı doğrulama açıldı.</span></p>
<div data-in="kod kod-hata kod-sinir kod-yukleniyor kurulum kurulum-qr kurulum-hata kurulum-tamam" class="row-end" style="justify-content:center"><button type="button" class="link link--muted" data-href="${fam}-giris.html">Farklı hesapla giriş yap</button></div></form>`;
    const kodDesc = 'Hesabınız iki adımlı doğrulama ile korunuyor.', kurDesc = 'Şifrenize ek olarak telefonunuzdaki uygulamanın ürettiği kod istenir.';
    const kT = { title: 'Doğrulama kodu', desc: kodDesc }, uT = { title: 'İki adımlı doğrulama', desc: kurDesc };
    emit(`${fam}-dogrulama`, shell(fam, 'dogrulama', 'İki adımlı doğrulama', 'Doğrulama kodu', kodDesc, body, {
      kind: 'mfa', place: 'field', after: 'kod', busy: 'Kod doğrulanıyor…', afterNote: 'Prototip: gönderim kapalı. Gerçekte kullanıcı panele yönlendirilir.',
      states: {
        kod: kT, 'kod-hata': Object.assign({ alert: ['danger', 'Kod hatalı veya süresi dolmuş. Uygulamadaki güncel kodu girin.'], invalid: ['code'] }, kT),
        'kod-sinir': Object.assign({ alert: ['danger', 'Çok fazla deneme yapıldı. Lütfen biraz bekleyin.'], invalid: ['code'] }, kT), 'kod-yukleniyor': Object.assign({ fill: { code: '482 913' }, busy: 1 }, kT),
        kurulum: uT, 'kurulum-qr': uT, 'kurulum-tamam': uT, 'kurulum-hata': Object.assign({ alert: ['danger', 'Kod doğrulanamadı. Telefonunuzun saatinin doğru olduğundan emin olup yeni kodu girin.'], invalid: ['code'] }, uT),
      }, def: 'kod',
    }, [['kod', 'Kod iste'], ['kod-hata', 'Hatalı kod'], ['kod-sinir', 'Çok deneme'], ['kod-yukleniyor', 'Yükleniyor'], ['kurulum', 'Kurulum girişi'], ['kurulum-qr', 'Kurulum: QR'], ['kurulum-hata', 'Kurulum hatası'], ['kurulum-tamam', 'Kurulum tamam']]));
  }
}

/* ===== dizin ===== */
const PG = {
  giris: ['giris', '/admin/giris · /platform/giris', ['varsayilan', 'hata', 'cok-deneme', 'yukleniyor', 'oturum']],
  'sifremi-unuttum': ['sifremi-unuttum', 'e-posta isteği + gönderildi', ['varsayilan', 'gecersiz-eposta', 'hata', 'baglanti', 'yukleniyor', 'gonderildi']],
  'sifre-yenile': ['sifre-yenile', 'yeni şifre + güç ölçer', ['varsayilan', 'orta', 'guclu', 'zayif', 'hata', 'oturum-doldu', 'yukleniyor', 'basarili', 'gecersiz']],
  davet: ['davet', 'davetle hesap etkinleştirme', ['kontrol', 'varsayilan', 'zayif', 'hata', 'yukleniyor', 'gecersiz', 'sinirli', 'kullanilamiyor']],
  dogrulama: ['dogrulama', 'iki adımlı doğrulama', ['kod', 'kod-hata', 'kod-sinir', 'kod-yukleniyor', 'kurulum', 'kurulum-qr', 'kurulum-hata']],
};
const NAMES = { giris: 'Giriş', 'sifremi-unuttum': 'Şifremi unuttum', 'sifre-yenile': 'Yeni şifre belirle', davet: 'Hesabı etkinleştir (davet)', dogrulama: 'İki adımlı doğrulama' };
const fam = (f, title, d) => `<section class="ix__fam"><h2>${title}</h2><p class="d">${d}</p><div class="ix__list">${Object.keys(PG).filter((k) => files.includes(`${f}-${k}`)).map((k) => `<article class="ix__card"><h3><a href="${f}-${k}.html">${NAMES[k]}</a></h3><p>${PG[k][1]}</p><div class="ix__st">${REG[`${f}-${k}`].map(([s, l]) => `<a href="${f}-${k}.html?durum=${s}">${l}</a>`).join('')}</div></article>`).join('')}</div></section>`;
fs.writeFileSync('index.html', `<!doctype html>
<html lang="tr" data-motion="2"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="theme-color" content="#ffffff"><title>KARAYS giriş ekranları · Gün Işığı</title><link rel="stylesheet" href="giris.css"></head>
<body><main class="ix"><img src="../shared/brand/karays-logo-yatay.webp" alt="KARAYS" width="135" height="44" style="margin-bottom:2rem">
<h1>Giriş ekranları</h1><p class="lead">İki aile: ofis çalışanlarının kendi alan adlarında gördüğü beyaz etiketli giriş ve KARAYS platform yöneticisi girişi. Her sayfada üstteki çubuktan durumlar, ofis sayfalarında dört ofis rengi ve hareket seviyesi (0–3) denenir. Gönderim kapalıdır.</p>
${fam('ofis', 'Ofis girişi', 'Ofisin kendi renginde, ofis adı ve baş harf işaretiyle; “KARAYS altyapısıyla çalışır” yalnız küçük, sönük bir satırdır.')}
${fam('platform', 'KARAYS platform girişi', 'KARAYS markası ve gerçek logo; gün ışığı, plan paftası çizgileri ve kesik köşeli parseller. Platformda davet akışı yoktur.')}
</main><script src="giris.js"></script></body></html>
`);
console.log(files.length + ' sayfa + index');
