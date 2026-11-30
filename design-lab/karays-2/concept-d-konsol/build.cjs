// KARAYS Konsol · sayfa üretici: node build.cjs  → konsol.html, organizasyonlar.html, organizasyon-detay.html, talepler.html, kayitlar.html, index.html
const fs = require('fs');
const path = require('path');
const KD = require('./data.js');
const { R, ic, esc, badge, sub, ST, FILTERS, SITE } = KD;
const out = (f, s) => fs.writeFileSync(path.join(__dirname, f), s);

const NAV = [
  ['konsol.html', 'Genel bakış', 'grid', 'genel'], ['organizasyonlar.html', 'Organizasyonlar', 'org', 'org'], ['#', 'Web Siteleri', 'web', 'web'],
  ['talepler.html', 'KARAYS talepleri', 'inbox', 'talep'], ['#', 'Planlar ve abonelikler', 'plan', 'plan'], ['#', 'Tüm kullanıcılar', 'users', 'user'],
  ['kayitlar.html', 'Sistem kayıtları', 'log', 'kayit'], ['#', 'KARAYS ayarları', 'gear', 'ayar']
];
const SYMS = {
  grid: 'M4 4h7v7H4zM13 4h7v4h-7zM13 11h7v9h-7zM4 14h7v6H4z', org: 'M4 21V8l8-4 8 4v13M9 21v-6h6v6M8 11h.01M12 11h.01M16 11h.01M2 21h20',
  web: 'M3 5h18v14H3zM3 9h18M6 7h.01M9 7h.01M7 13h6M7 16h10', inbox: 'M3 13l3-8h12l3 8v6H3zM3 13h5l1 2h6l1-2h5', plan: 'M5 3h10l4 4v14H5zM15 3v4h4M8 12h8M8 16h6',
  users: 'M9 8a3 3 0 1 0 0 .01M3 20c0-3.5 2.7-5.5 6-5.5s6 2 6 5.5M16 7.5a2.5 2.5 0 1 1 0 5M17 15c2.4.4 4 2 4 4.5', log: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6zM9 12l2 2 4-4',
  gear: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 4v6M9 14v6', search: 'M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM15.5 15.5L21 21', menu: 'M4 7h16M4 12h16M4 17h16', close: 'M6 6l12 12M18 6L6 18',
  sun: 'M12 8a4 4 0 1 0 .01 0M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4', moon: 'M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5z',
  ext: 'M14 4h6v6M20 4l-9 9M18 14v6H4V6h6', plus: 'M12 5v14M5 12h14', arr: 'M5 12h14M13 6l6 6-6 6', back: 'M19 12H5M11 6l-6 6 6 6', check: 'M5 12.5l4.5 4.5L19 7', circ: 'M12 4a8 8 0 1 0 .01 0',
  mail: 'M3 6h18v12H3zM3 7l9 7 9-7', phone: 'M6 3h4l2 5-2.5 1.5a11 11 0 0 0 5 5L16 12l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 4 5a2 2 0 0 1 2-2z', pin: 'M12 21s7-6 7-11a7 7 0 1 0-14 0c0 5 7 11 7 11zM12 8a2.5 2.5 0 1 0 .01 0',
  user: 'M12 4a4 4 0 1 0 .01 0M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7', out: 'M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4M10 17l5-5-5-5M15 12H3', sl: 'M4 6h10M18 6h2M4 12h2M10 12h10M4 18h12M20 18h0M14 4v4M8 10v4M16 16v4',
  retry: 'M4 12a8 8 0 0 1 14-5.3L20 9M20 4v5h-5M20 12a8 8 0 0 1-14 5.3L4 15M4 20v-5h5'
};
const sprite = '<svg width="0" height="0" style="position:absolute" aria-hidden="true" focusable="false">' + Object.entries(SYMS).map(([k, d]) => `<symbol id="i-${k}" viewBox="0 0 24 24"><path d="${d}"/></symbol>`).join('') + '</svg>';

const parc = '<svg class="parc" viewBox="0 0 120 88" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" aria-hidden="true"><path d="M8 8h70l14 14v58H8z"/><path d="M22 24h44l8 8v34H22z" stroke-dasharray="4 4" opacity=".7"/><path d="M92 40h22M92 52h22M8 8v0" opacity=".5"/><path d="M100 14v14M96 20l4-6 4 6" /></svg>';

function shell({ file, title, nav, h1Id, body, lab, states }) {
  const navH = NAV.map(([href, label, icon, key]) => {
    const cur = key === nav, dead = href === '#';
    const extra = key === 'talep' ? '<span class="cnt" aria-label="2 yeni (örnek veri)">2</span>' : dead ? '<span class="sr"> (bu prototipte yok)</span>' : '';
    return `<a href="${href}"${cur ? ' aria-current="page"' : ''}${dead ? ' aria-disabled="true" style="opacity:.8" data-todo="Bu ekran bu prototipte yok."' : ''}>${ic(icon)}<span>${label}</span>${extra}</a>`;
  }).join('\n');
  return `<!doctype html>
<html lang="tr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title} · KARAYS Platform yönetimi (prototip)</title>
<meta name="description" content="KARAYS platform konsolu tasarım prototipi. Tüm değerler örnek veridir.">
<script>(function(d){d.classList.add('js');var l=2,f=0,t='light';try{var s=localStorage.getItem('karays-motion');if(s!==null&&+s>=0&&+s<=3)l=+s;var h=localStorage.getItem('karays-theme');if(h==='dark'||h==='light')t=h}catch(e){}
if(matchMedia('(prefers-reduced-motion:reduce)').matches){l=0;f=1}else if(innerWidth<768||(navigator.hardwareConcurrency||8)<=4)l=Math.min(l,2);d.dataset.motion=l;d.dataset.theme=t;if(f)d.dataset.forced=1})(document.documentElement)</script>
<link rel="stylesheet" href="konsol.css">
</head>
<body>
<a class="skip" href="#main">İçeriğe geç</a>
${sprite}
<div class="scrim" id="scrim"></div>
<div class="shell">
<aside class="side" id="side" aria-label="Platform yönetimi">
  <div class="side__brand"><a class="plate" href="konsol.html" aria-label="KARAYS Platform yönetimi · Genel bakış"><img src="../shared/brand/karays-logo-yatay.webp" alt="KARAYS" width="88" height="29"></a></div>
  <span class="side__tag mono"><b>Platform yönetimi</b></span>
  <nav class="sn" aria-label="Platform menüsü">
${navH}
  </nav>
  <div class="side__foot"><img src="../shared/brand/karays-amblem.webp" alt="" width="28" height="30"><span>KARAYS<br>Gayrimenkul Teknolojileri</span></div>
</aside>
<div class="main">
<header class="top">
  <button class="ib burger" id="burger" type="button" aria-label="Menüyü aç" aria-expanded="false" aria-controls="side">${ic('menu')}</button>
  <a class="plate top__logo" href="konsol.html" aria-label="KARAYS"><img src="../shared/brand/karays-amblem.webp" alt="KARAYS" width="26" height="28" style="height:1.7rem;width:auto"></a>
  <form class="search" role="search" action="organizasyonlar.html" method="get">${ic('search', 'i--s')}<label class="sr" for="gq">Ofis adı, kısa ad, alan adı veya sahip e-postası ile ara</label><input id="gq" name="q" type="search" placeholder="Ofis, alan adı veya e-posta ara" autocomplete="off"><kbd aria-hidden="true">/</kbd></form>
  <span class="top__sp"></span>
  <div class="pop"><button class="ib" type="button" aria-expanded="false" aria-controls="viewbox">${ic('sl')}<span class="lbl">Görünüm</span></button>
    <div class="pop__box" id="viewbox" hidden role="group" aria-label="Görünüm ayarları">
      <h2>Hareket</h2><div class="seg" data-motion-set role="group" aria-label="Hareket seviyesi">${[0, 1, 2, 3].map((n) => `<button type="button" data-level="${n}" aria-pressed="false">${n}</button>`).join('')}</div>
      <p class="hint" id="motionNote"></p>
      <h2>Tema</h2><button type="button" class="ib" data-theme-toggle aria-pressed="false" aria-label="Koyu temaya geç"><span class="theme-ic">${ic('sun', 'sun')}${ic('moon', 'moon')}</span><span>Açık / koyu</span></button>
    </div></div>
  <a class="ib ib--ext" href="../concept-d-gunisigi/index.html" target="_blank" rel="noopener noreferrer" aria-label="KARAYS sitesi (yeni sekmede)">${ic('ext', 'i--s')}<span class="lbl">KARAYS sitesi</span></a>
  <div class="pop"><button class="ib" type="button" aria-expanded="false" aria-controls="userbox" aria-label="Hesap menüsü">${ic('user')}</button>
    <div class="pop__box" id="userbox" hidden><h2>Platform yöneticisi</h2><p class="pop__mail">yonetici@karays.example</p><p class="hint">Örnek hesap · prototip</p>
      <a class="pop__row" href="../concept-d-gunisigi/index.html" target="_blank" rel="noopener noreferrer">${ic('ext', 'i--s')} KARAYS sitesi</a>
      <button type="button" class="pop__row" data-todo="Çıkış bu prototipte kapalı.">${ic('out', 'i--s')} Çıkış</button></div></div>
</header>
<details class="lab" open><summary><b>Prototip · örnek veri</b></summary><div class="lab__in" role="group" aria-label="Prototip denetimleri">${lab || ''}</div></details>
<main class="page" id="main" tabindex="-1">
${body}
</main>
</div></div>
<div class="toast" id="toast" role="status" aria-live="polite"></div>
<span class="sr" id="live" role="status"></span>
<script src="data.js"></script>
<script src="konsol.js"></script>
</body></html>`;
}

const chipsState = (extra) => `<span class="lab__g" role="group" aria-label="Ekran durumu"><span>Ekran durumu</span>${[['normal', 'Normal'], ['loading', 'Yükleniyor'], ['error', 'Hata']].concat(extra ? [['empty', 'Boş']] : []).map(([k, l]) => `<button type="button" class="chip" data-set-state="${k}" aria-pressed="${k === 'normal'}">${l}</button>`).join('')}</span>`;
const chipsData = `<span class="lab__g" role="group" aria-label="Veri"><span>Veri</span><button type="button" class="chip" data-data-mode="single" aria-pressed="true">1 örnek ofis</button><button type="button" class="chip" data-data-mode="multi" aria-pressed="false">Kurgusal çoklu ofis</button></span>`;
const multiNote = '<p class="cad__note" data-multi-note hidden>Kurgusal düzen denemesi: “Örnek Ofis …” kayıtları gerçek müşteri değildir; yalnızca birden çok durumun nasıl göründüğünü gösterir.</p>';

function header(eyebrow, h1, desc, actions, back) {
  return `<div class="ph" data-rise>
  <div>${back ? `<a class="back" href="${back[0]}">${ic('back', 'i--s')} ${back[1]}</a>` : ''}<p class="eyebrow">${eyebrow}</p><h1 id="h1">${h1}</h1>${desc ? `<p>${desc}</p>` : ''}</div>
  ${actions ? `<div class="ph__a">${actions}</div>` : ''}</div>`;
}
const newOrg = `<button type="button" class="btn btn--pri" data-todo="Yeni organizasyon formu bu prototipte kapalı.">${ic('plus', 'i--s')} Yeni organizasyon</button>`;
const sk = (kind) => {
  const rows = [1, 2, 3, 4].map(() => '<div class="sk__row"><span class="sk__b" style="height:1.1rem"></span><span class="sk__b"></span><span class="sk__b"></span><span class="sk__b"></span><span class="sk__b"></span></div>').join('');
  const map = kind === 'dash' ? '<div class="sk__map"><span class="sk__b"></span><span class="sk__b"></span><span class="sk__b"></span></div>' : '';
  return `<div class="state state--loading" aria-hidden="true"><div class="sk"><div class="sk__brand"><img src="../shared/brand/karays-amblem.webp" alt="" width="32" height="34"><span class="mono">KARAYS · konsol yükleniyor</span></div><div class="sk__line"></div>${map}<div class="pn"><div class="pn__in"><div class="pn__h"><span class="sk__b" style="width:12rem"></span></div>${rows}</div></div></div></div>`;
};
const err = (home) => `<div class="state state--error"><div class="pn"><div class="pn__in"><div class="err" role="alert">${parc}<h2>Bu ekran şu anda yüklenemedi</h2><p>Geçici bir sorun oluştu. Kaydedilmiş verileriniz etkilenmedi. Tekrar deneyebilir veya ana ekrana dönebilirsiniz.</p><div class="err__a"><button type="button" class="btn btn--pri" data-retry>${ic('retry', 'i--s')} Tekrar dene</button><a class="btn btn--sec" href="konsol.html">${home || 'Genel bakışa dön'}</a></div></div></div></div></div>`;
const empty = (t, d) => `<div class="empty">${parc}<h2>${t}</h2>${d ? `<p>${d}</p>` : ''}</div>`;
const orgHead = '<tr><th scope="col">Müşteri</th><th scope="col">Durum</th><th scope="col">Kurulum</th><th scope="col">Sahip</th><th scope="col">Site / alan adı</th><th scope="col">Plan</th><th scope="col" class="r">İlan (yayında)</th><th scope="col">Son etkinlik</th><th scope="col"><span class="sr">İşlemler</span></th></tr>';
const orgTable = (filter) => `<div class="tw" tabindex="0" role="region" aria-label="Müşteri ofisleri tablosu (kaydırılabilir)"><table><caption class="sr">Müşteri ofisleri</caption><thead>${orgHead}</thead><tbody id="orgrows" data-r="rows"${filter ? ' data-filter="1"' : ''}>${R.rows(KD.BASE)}</tbody></table></div>`;

// ---------------------------------------------------------------- KAYIT VERİSİ
const AUDIT = [
  [0, '09:41', 'sahip@elvankent.example', 'Web sitesi değişikliklerini yayınladı (v2)', '', 'success', 'site', 'elvankent'],
  [0, '09:12', 'sahip@elvankent.example', 'EKG-2026-0007 ilanını güncelledi', 'Değişen alanlar: fiyat, açıklama', 'neutral', 'property', 'elvankent'],
  [0, '08:55', 'sahip@elvankent.example', 'Yönetim paneline giriş yaptı', '', 'success', 'auth', 'elvankent'],
  [0, '08:41', 'Ziyaretçi', 'Başarısız giriş denemesi', 'E-posta: bilinmeyen@ornek.example', 'danger', 'auth', 'platform'],
  [1, '17:30', 'yonetici@karays.example', 'KARAYS talebinin durumunu güncelledi', 'Yeni → İletişime geçildi', 'neutral', 'platform', 'platform'],
  [1, '16:02', 'yonetici@karays.example', 'Abonelik planını değiştirdi', 'Plan: Kurumsal', 'neutral', 'platform', 'elvankent'],
  [2, '11:20', 'sahip@elvankent.example', 'EKG-2026-0003 ilanının durumunu değiştirdi', 'Taslak → Yayında', 'neutral', 'property', 'elvankent'],
  [3, '14:05', 'yonetici@karays.example', 'Elvankent Gayrimenkul organizasyonunun durumunu değiştirdi', 'Askıda → Aktif', 'warning', 'platform', 'elvankent'],
  [5, '10:15', 'sahip@elvankent.example', 'Şirket / site ayarlarını güncelledi', 'Değişen alanlar: başlık', 'neutral', 'settings', 'elvankent'],
  [12, '09:00', 'sahip@elvankent.example', 'Oturumu kapattı', '', 'neutral', 'auth', 'elvankent'],
  [20, '15:45', 'yonetici@karays.example', 'Site özelliklerini (özellik bayrakları) değiştirdi', '', 'warning', 'site', 'elvankent'],
  [45, '13:10', 'yonetici@karays.example', 'Elvankent Gayrimenkul organizasyonunu oluşturdu', '', 'neutral', 'platform', 'elvankent']
];
const CATL = { auth: 'Oturum ve yetki', property: 'İlanlar', team: 'Kullanıcılar', settings: 'Ayarlar', content: 'İçerik', crm: 'Müşteri ilişkileri', media: 'Medya', data: 'Veri dışa aktarma', platform: 'Platform', site: 'Web sitesi' };
const ORGN = { elvankent: 'Elvankent Gayrimenkul', platform: 'Platform' };
const dstr = (age) => { const d = new Date(Date.UTC(2026, 10, 29 - age)); return String(d.getUTCDate()).padStart(2, '0') + '.' + String(d.getUTCMonth() + 1).padStart(2, '0') + '.2026'; };
function auditList(rows, withOrg) {
  return '<ol class="alog">' + rows.map((r) => `<li><span class="tone tone--${r[5]}" aria-hidden="true"></span><div><p><b>${esc(r[2])}</b> ${esc(r[3])}</p>${r[4] ? `<p class="d">${esc(r[4])}</p>` : ''}<p class="t"><time>${dstr(r[0])} ${r[1]}</time> <i class="ex">örnek</i> · ${CATL[r[6]]}${withOrg ? ' · ' + ORGN[r[7]] : ''}</p></div></li>`).join('') + '</ol>';
}
const tonel = { success: 'başarılı', warning: 'dikkat', danger: 'hata', neutral: 'bilgi' };

// ---------------------------------------------------------------- KONSOL
const m0 = KD.metrics(KD.BASE);
const legend = Object.keys(ST).map((k) => badge(k)).join('');
const dash = header('Platform yönetimi <span>· Genel bakış</span>', 'Genel bakış', 'KARAYS Gayrimenkul Teknolojileri — müşteri ofisleri, web siteleri, kullanım ve abonelik durumu.', newOrg) + `
<div data-stateroot id="content">
${sk('dash')}${err()}
<div class="state state--empty"><div class="pn"><div class="pn__in">${empty('Henüz müşteri ofisi yok', 'Yeni organizasyon eklendiğinde müşteri ofisleri burada parsel olarak görünür. (Prototip metni)')}</div></div></div>
<div data-normal>
<section class="cad" aria-labelledby="cad-h" data-rise style="--i:1"><div class="cad__in">
  <div class="cad__h"><div><h2 id="cad-h">Müşteri ofisleri (<span data-c="all">1</span>)</h2><p>Platform sahibi KARAYS; her müşteri ofisi kendi sitesiyle ayrı bir parsel. Üst şerit rengi ve rozet şekli durumu gösterir.</p></div><div class="legend" aria-label="Durum göstergesi">${legend}</div></div>
  <div class="cad__map" data-r="map">${R.map(KD.BASE)}</div>
  ${multiNote}<p class="cad__note">Örnek veri · yalnız gerçek alanlar: ad, kısa ad, müşteri durumu, site durumu, ilan, kurulum adımları.</p>
</div></section>
<div class="ruler" data-r="ruler" data-rise style="--i:2" role="group" aria-label="Özet ölçüler (örnek veri)">${R.ruler(KD.BASE)}</div>
<div class="pn" data-rise style="--i:3"><div class="pn__in"><div class="pn__h"><h2>Müşteri operasyonları</h2><p>Mevcut kayıtlardan hesaplanır: sahip hesabı, site, alan adı ve abonelik durumu</p></div>
  <div class="pn__b"><ul class="ops" data-r="ops" data-customer-metrics>${R.ops(KD.BASE)}</ul><p class="sub">Plan dağılımı (kapatılmış hariç)</p><ul class="plans" data-r="plans">${R.plans(KD.BASE)}</ul></div></div></div>
<div class="grid3">
  <div class="pn" data-rise style="--i:4"><div class="pn__in"><div class="pn__h"><h2>Web siteleri</h2><p>Yayın, bakım ve taslak durumu (örnek kayıtlar)</p></div><div class="pn__b" data-r="webs">${R.webs(KD.BASE)}</div></div></div>
  <div class="pn" data-rise style="--i:5"><div class="pn__in"><div class="pn__h"><h2>KARAYS talepleri</h2><p>KARAYS sayfasındaki formdan gelen emlak ofisi adayları</p></div><div class="pn__b"><p class="big num">2</p><p class="muted">yeni (henüz yanıtlanmamış) talep</p><p class="hint">Örnek veri</p><a class="btn btn--sec mt" href="talepler.html">Talepleri aç</a></div></div></div>
  <div class="pn" data-rise style="--i:6"><div class="pn__in"><div class="pn__h"><h2>Son işlemler</h2><p>Tüm platform ve müşteri ofislerinde</p></div><div class="pn__b pn__b--0">${auditList(AUDIT.slice(0, 6), true)}</div><div class="pn__f"><a class="lnk" href="kayitlar.html">Tüm kayıtlar ${ic('arr', 'i--s')}</a></div></div></div>
</div>
<div class="pn" data-rise style="--i:7"><div class="pn__in"><div class="pn__h"><h2>Müşteri ofisleri (organizasyonlar)</h2><p><a class="lnk" href="organizasyonlar.html">Tümünü gör</a></p></div><div class="pn__b pn__b--0">${orgTable(false)}</div></div></div>
</div></div>`;

// ---------------------------------------------------------------- ORGANİZASYONLAR
const fchips = `<a class="fc" data-f="" href="organizasyonlar.html" aria-current="page">Tümü <span class="num" data-c="all">1</span></a>` + FILTERS.map((k) => `<a class="fc" data-f="${k}" href="organizasyonlar.html?durum=${k}">${ST[k]} <span class="num" data-c="${k}">${KD.BASE.filter((o) => o.key === k).length}</span></a>`).join('');
const orgs = header('Platform yönetimi <span>· Müşteri defteri</span>', 'Organizasyonlar', 'Her müşteri ofisinin durumu: kurulumda, yayına hazır, yayında veya dikkat isteyen. Durum mevcut kayıtlardan (sahip hesabı, site, alan adı, abonelik) hesaplanır.', newOrg) + `
<nav class="fl" aria-label="Müşteri durumu filtresi" data-rise style="--i:1">${fchips}</nav>
<div data-stateroot id="content">
${sk('table')}${err('Genel bakışa dön')}
<div class="state state--empty"><div class="pn"><div class="pn__in">${empty('Bu filtrede müşteri yok')}</div></div></div>
<div class="pn" data-normal data-rise style="--i:2"><div class="pn__in">
  <form action="organizasyonlar.html" role="search" class="tb" data-local="orgs"><div style="flex:1;min-width:14rem;position:relative"><label class="sr" for="org-q">Ofis adı, kısa ad, alan adı veya sahip e-postası ile ara</label><input class="fld" id="org-q" name="q" placeholder="Ofis adı, kısa ad, alan adı veya sahip e-postası"></div><button class="btn btn--sec" type="submit">${ic('search', 'i--s')} Ara</button></form>
  <div data-if-rows>${orgTable(true)}</div>
  <div data-if-none hidden>${empty('Bu filtrede müşteri yok')}</div>
  ${multiNote}
  <div class="tfoot"><span>Tablodaki tüm değerler örnek veri · durum rozetleri renk + şekil ile ayrışır</span><span>Satırlarda ↑ ↓ ile gezin</span></div>
</div></div>
</div>`;

// ---------------------------------------------------------------- TALEPLER
const LEADS = [
  ['new', 'demo', 'Selin Örnek', 'Örnek Emlak Ofisi', '28.11.2026 18:20', 'selin@ornek-emlak.example', '+90 500 000 00 01', 'Ankara', 'Ofisimiz için demo görmek istiyoruz. Üç şubeli bir yapıdayız.'],
  ['new', 'info', 'Mert Örnek', 'Örnek Gayrimenkul', '27.11.2026 11:05', 'mert@ornek-gayrimenkul.example', '', 'İzmir', 'Planlar ve alan adı bağlama hakkında bilgi alabilir miyim?'],
  ['contacted', 'info', 'Ayşe Örnek', 'Örnek Konut', '24.11.2026 15:40', 'ayse@ornek-konut.example', '+90 500 000 00 03', 'Bursa', ''],
  ['closed', 'demo', 'Can Örnek', 'Örnek Arsa', '12.11.2026 10:15', 'can@ornek-arsa.example', '', 'Antalya', 'Şimdilik beklemede.']
];
const LS = { new: ['Yeni', 'info'], contacted: ['İletişime geçildi', 'warn'], qualified: ['Görüşme / teklif', 'ok'], closed: ['Kapandı', 'out'] };
const leadHtml = LEADS.map((l, i) => `<li><article class="lead" data-lead data-s="${l[0]}" aria-labelledby="ld${i}">
 <h2 id="ld${i}"><span>${l[2]}</span><span class="b b--${l[1] === 'demo' ? 'tag' : 'out'}">${l[1] === 'demo' ? 'Demo talebi' : 'Bilgi talebi'}</span><span class="b b--${LS[l[0]][1]}">${LS[l[0]][0]}</span></h2>
 <p class="meta">${l[3]} · ${l[4]} · örnek veri</p>
 <ul class="ct"><li>${ic('mail', 'i--s')}<a href="mailto:${l[5]}">${l[5]}</a></li>${l[6] ? `<li>${ic('phone', 'i--s')}<a href="tel:${l[6].replace(/[^+0-9]/g, '')}">${l[6]}</a></li>` : ''}<li>${ic('pin', 'i--s')} ${l[7]}</li></ul>
 ${l[8] ? `<p class="msg">${l[8]}</p>` : ''}
 <form data-local="lead" action="#"><div><label class="lab-t" for="st${i}">Durum</label><select class="fld" id="st${i}">${Object.entries(LS).map(([k, v]) => `<option value="${k}"${k === l[0] ? ' selected' : ''}>${v[0]}</option>`).join('')}</select></div><div><label class="lab-t" for="nt${i}">İç not <small>(isteğe bağlı)</small></label><input class="fld" id="nt${i}" maxlength="2000" placeholder="Yalnızca KARAYS ekibi görür"></div><button class="btn btn--pri" type="submit">Kaydet</button></form>
</article></li>`).join('');
const talepler = header('Platform yönetimi <span>· Aday ofisler</span>', 'KARAYS talepleri', 'KARAYS şirket sayfasındaki (/karay) Bilgi al / Demo talep et formundan gelen emlak ofisi adayları. Ofislerin kendi müşteri talepleriyle karışmaz.', '<a class="btn btn--ghost" href="../concept-d-gunisigi/index.html" target="_blank" rel="noopener noreferrer">Formu görüntüle ' + ic('ext', 'i--s') + '</a>') + `
<nav class="fl" aria-label="Talep filtresi" data-rise style="--i:1">${[['acik', 'Açık'], ['yeni', 'Yeni'], ['kapali', 'Kapananlar'], ['tumu', 'Tümü']].map(([k, l]) => `<a class="fc" data-lf="${k}" href="talepler.html?durum=${k}"${k === 'acik' ? ' aria-current="page"' : ''}>${l}</a>`).join('')}</nav>
<div data-stateroot id="content">${sk('list')}${err()}
<div class="state state--empty"><div class="pn"><div class="pn__in">${empty('Bu filtrede talep yok', 'KARAYS sayfasından gelen talepler burada listelenir.')}</div></div></div>
<div data-normal data-rise style="--i:2"><ul>${leadHtml}</ul><div data-if-none hidden class="pn"><div class="pn__in">${empty('Bu filtrede talep yok', 'KARAYS sayfasından gelen talepler burada listelenir.')}</div></div></div></div>`;

// ---------------------------------------------------------------- KAYITLAR
const logRows = AUDIT.map((r, i) => `<tr data-q="${esc((r[2] + ' ' + r[3] + ' ' + r[4]).toLowerCase())}" data-org="${r[7]}" data-cat="${r[6]}" data-age="${r[0]}"><td class="nl" data-l="Zaman"><div class="tdc"><time>${dstr(r[0])} ${r[1]}</time> <i class="ex">örnek</i></div></td><td data-l="Kim"><div class="tdc"><span class="who">${esc(r[2])}</span></div></td><td data-l="İşlem"><div class="tdc"><span class="tone tone--${r[5]}" role="img" aria-label="${tonel[r[5]]}"></span>${esc(r[3])}${r[4] ? `<span class="sub2">${esc(r[4])}</span>` : ''}</div></td><td data-l="Kategori"><div class="tdc"><span class="b b--out">${CATL[r[6]]}</span></div></td><td data-l="Organizasyon"><div class="tdc">${ORGN[r[7]]}</div></td></tr>`).join('');
const sel = (id, name, opts) => `<div><label class="sr" for="${id}">${opts[0]}</label><select class="fld" id="${id}" name="${name}">${opts[1]}</select></div>`;
const kayitlar = header('Platform yönetimi <span>· Denetim defteri</span>', 'Sistem kayıtları', 'Tüm organizasyonların ve platformun denetim kayıtları: giriş denemeleri, yetkisiz erişimler, veri değişiklikleri ve dışa aktarmalar.', '') + `
<div data-stateroot id="content">${sk('table')}${err()}
<div class="pn" data-normal data-rise style="--i:1"><div class="pn__in">
<form id="logf" class="tb tb--grid" action="kayitlar.html" aria-label="Kayıt filtreleri" data-local="log">
 <div><label class="sr" for="pl-q">Kayıtta ara</label><input class="fld" id="pl-q" name="q" placeholder="Hedef adında ara"></div>
 ${sel('pl-org', 'org', ['Organizasyon', '<option value="">Tüm organizasyonlar</option><option value="platform">Yalnızca platform</option><option value="elvankent">Elvankent Gayrimenkul</option>'])}
 ${sel('pl-kategori', 'kategori', ['Kategori', '<option value="">Tüm işlemler</option>' + Object.entries(CATL).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')])}
 ${sel('pl-tarih', 'tarih', ['Tarih', '<option value="">Tüm zamanlar</option><option value="1">Son 24 saat</option><option value="7">Son 7 gün</option><option value="30">Son 30 gün</option><option value="90">Son 90 gün</option>'])}
 <div style="display:flex;gap:.5rem"><button class="btn btn--pri" type="submit" style="flex:1">Filtrele</button><button class="btn btn--ghost" type="reset">Temizle</button></div>
</form>
<div data-if-rows><div class="tw" tabindex="0" role="region" aria-label="Sistem kayıtları (kaydırılabilir)"><table class="logt"><caption class="sr">Sistem kayıtları</caption><thead><tr><th scope="col">Zaman</th><th scope="col">Kim</th><th scope="col">İşlem</th><th scope="col">Kategori</th><th scope="col">Organizasyon</th></tr></thead><tbody id="logrows">${logRows}</tbody></table></div>
<p class="tfoot"><span id="logn">${AUDIT.length} kayıt</span><span>Örnek veri</span></p></div>
<div data-if-none hidden>${empty('Kayıt bulunamadı')}</div>
</div></div>
<div class="state state--empty"><div class="pn"><div class="pn__in">${empty('Kayıt bulunamadı')}</div></div></div></div>`;

// ---------------------------------------------------------------- ORGANİZASYON DETAY
const E = KD.BASE[0];
const STEPS = [['Firma bilgileri', 1, 1, 'Firma adı ve telefon veya e-posta'], ['Logo', 1, 1, 'Sitede ve panelde görünen logo'], ['İletişim ve adres', 1, 1, 'Telefon ve adres (il veya açık adres)'], ['Tasarım', 1, 1, 'Tasarım ailesi ve tema'], ['İlk ilan', 1, 1, 'En az bir yayındaki gerçek ilan (demo sayılmaz)'], ['Arama motoru (SEO)', 1, 1, 'Site başlığı veya açıklaması'], ['Değişiklikleri yayınla', 1, 1, 'Site yönetimi › Değişiklikleri yayınla'], ['Alan adı', 0, 1, 'Kendi alan adınızı bağlayın'], ['Site yayına açıldı', 1, 0, 'KARAYS ekibi kontrol ettikten sonra siteyi ziyaretçilere açar']];
const stepsH = STEPS.map((s) => `<li>${s[1] ? `<svg class="y" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7"/></svg><span class="sr">Tamamlandı:</span>` : `<svg class="n" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8"/></svg><span class="sr">Bekliyor:</span>`}<span><span${s[1] ? ' style="font-weight:700"' : ''}>${s[0]}</span>${s[2] ? '' : ' <span class="muted">(isteğe bağlı)</span>'}<small>${s[3]}</small></span></li>`).join('');
const chk = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7"/></svg>';
const mem = [['Elif Örnek', 'sahip@elvankent.example', 'Sahip'], ['Kaan Örnek', 'kaan@elvankent.example', 'Yönetici'], ['Deniz Örnek', 'deniz@elvankent.example', 'Danışman']];
const prog = (label, v) => `<div class="bar prog" role="progressbar" aria-label="${label}" aria-valuenow="${v}" aria-valuemin="0" aria-valuemax="100"><i style="width:${v}%"></i></div>`;
const detail = header('Platform yönetimi <span>· Organizasyon</span>', E.name, `<span style="display:flex;flex-wrap:wrap;gap:.5rem;align-items:center">${badge('live')}<span class="b b--tag">Varsayılan kiracı</span><span>${E.slug} · önek EKG · oluşturma 26.09.2026 <i class="ex">örnek</i></span></span>`,
  `<button type="button" class="btn btn--sec" data-todo="Siteyi açmak bu prototipte kapalı.">${ic('ext', 'i--s')} Siteyi aç</button>`, ['organizasyonlar.html', 'Organizasyonlar']) + `
<div data-stateroot id="content">${sk('list')}${err('Genel bakışa dön')}<div class="dgrid" data-normal>
<div class="stack">
 <section class="pn" data-rise style="--i:1" aria-labelledby="p1"><div class="pn__in"><div class="pn__h"><h2 id="p1">Müşteri durumu</h2><p>Kurulum adımları ofis panelindeki listeyle aynıdır. Kurulum bitince siteyi ziyaretçiye açmak KARAYS'ın teslim adımıdır (Web sitesi › Yayın durumu › Yayında).</p></div><div class="pn__b">
  <div style="display:flex;flex-wrap:wrap;gap:.5rem;align-items:center" data-customer-status="live">${badge('live')}<span class="muted">kurulum 7/8 · site: <span data-site-t="taslak" hidden>Taslak — ziyaretçiye kapalı</span><span data-site-t="yayinda">Ziyaretçiye açık</span><span data-site-t="bakim" hidden>Bakımda</span> · yayın v2 <i class="ex">örnek</i></span></div>
  <p class="sub">Site durumu <span class="lab__g" style="display:inline-flex;margin-left:.5rem;text-transform:none;letter-spacing:0" role="group" aria-label="Örnek site durumu"><span class="sr">Örnek site durumu:</span>${[['taslak', 'Taslak'], ['yayinda', 'Yayında'], ['bakim', 'Bakımda']].map(([k, l]) => `<button type="button" class="chip chip--l" data-site-set="${k}" aria-pressed="${k === 'yayinda'}">${l}</button>`).join('')}</span></p>
  <ol class="flow" aria-label="Site durumu: Taslak, Yayında">
   <li data-on data-line><span class="nd">${chk}</span><b>Taslak</b><small>ziyaretçiye kapalı</small></li>
   <li data-on data-now><span class="nd">${chk}</span><b><span data-site-t="yayinda">Yayında</span><span data-site-t="taslak" hidden>Yayında</span><span data-site-t="bakim" hidden>Bakımda</span></b><small>ziyaretçiye açık · bakımda kapalı</small></li></ol>
  <p style="display:flex;flex-wrap:wrap;gap:.6rem;align-items:center"><button type="button" class="btn btn--sec" data-todo="Önizleme bağlantısı oluşturma bu prototipte kapalı.">${ic('ext', 'i--s')} Önizleme bağlantısı</button><span class="hint">Taslağı yayınlamadan görmek için 1 saat geçerli ayrı bir bağlantı; site durumu değildir.</span></p>
  <div class="pv" aria-label="Sürüm geçmişi (örnek)"><span data-now>${ic('check', 'i--s')} v2 · yayında <i class="ex">örnek</i></span><span>v1 · önceki sürüm <i class="ex">örnek</i></span></div>
  <ul class="steps">${stepsH}</ul>
  <div class="mt"><a class="btn btn--sec" href="#" data-todo="Web Siteleri ekranı bu prototipte yok.">${ic('web', 'i--s')} Web sitesini yönet</a></div></div></div></section>
 <section class="pn" data-rise style="--i:2" aria-labelledby="p2"><div class="pn__in"><div class="pn__h"><h2 id="p2">Plan ve abonelik</h2><p>Plan değişikliği mevcut aboneliği kapatır ve yenisini başlatır; geçmiş korunur.</p></div><div class="pn__b">
  <p style="display:flex;gap:.6rem;align-items:center;margin-bottom:1rem"><b>Kurumsal</b>${sub('active')}</p>
  <form class="form2" data-local="plan" action="#"><div><label class="lab-t" for="org-plan">Plan</label><select class="fld" id="org-plan"><option>Başlangıç</option><option>Profesyonel</option><option selected>Kurumsal</option></select></div><div><label class="lab-t" for="org-sub">Abonelik durumu</label><select class="fld" id="org-sub"><option value="trialing">Deneme (14 gün; bitiş aşağıdan değiştirilir)</option><option value="active" selected>Aktif</option><option value="past_due">Ödeme gecikmiş</option></select></div><button class="btn btn--pri" type="submit">Uygula</button></form></div></div></section>
 <section class="pn" data-rise style="--i:3" aria-labelledby="p3"><div class="pn__in"><div class="pn__h"><h2 id="p3">Alan adları</h2><p>TXT ile doğrulanan ve KARAYS'a yönlendirilen (aktif) alan adında site açılır.</p></div><div class="pn__b">
  <div class="dom"><p>Özel alan adı bağlı değil. Site <code>elvankent.karays.example</code> adresinde yayınlanır.</p><span class="b b--out">örnek adres</span></div>
  <form class="form2" style="grid-template-columns:1fr auto" data-local="dom" action="#"><div><label class="lab-t" for="domain-host">Alan adı ekle</label><input class="fld" id="domain-host" placeholder="www.ornekemlak.com" autocomplete="off" spellcheck="false" maxlength="253" aria-describedby="dh"><p class="hint" id="dh" style="margin-top:.3rem">Yalnızca alan adı: ornekemlak.com veya www.ornekemlak.com</p></div><button class="btn btn--pri" type="submit" style="align-self:start;margin-top:1.45rem">${ic('plus', 'i--s')} Ekle</button></form></div></div></section>
 <section class="pn" data-rise style="--i:4" aria-labelledby="p4"><div class="pn__in"><div class="pn__h"><h2 id="p4">KARAYS notları</h2><p>Destek, satış ve teslim notları. Yalnızca KARAYS ekibi görür; notlar düzenlenmez ve silinmez.</p></div><div class="pn__b">
  <form data-local="note" action="#"><label class="lab-t" for="org-note">Yeni not</label><textarea class="fld" id="org-note" rows="3" maxlength="2000" placeholder="Görüşme, destek talebi, teslim notu… Yalnızca KARAYS ekibi görür."></textarea><button class="btn btn--sec mt" type="submit">Not ekle</button></form>
  <ul class="notes mt" data-org-notes><li><p><time>26.11.2026 14:30</time> · yonetici@karays.example · örnek veri</p><p style="margin-top:.2rem">Teslim görüşmesi yapıldı; site ziyaretçiye açıldı.</p></li></ul></div></div></section>
 <section class="pn" data-rise style="--i:5" aria-labelledby="p5"><div class="pn__in"><div class="pn__h"><h2 id="p5">Son işlemler</h2></div><div class="pn__b pn__b--0">${auditList(AUDIT.filter((r) => r[7] === 'elvankent').slice(0, 6), false)}</div></div></section>
</div>
<aside class="stack" aria-label="Hesap ayrıntıları">
 <section class="pn" data-rise style="--i:2" aria-labelledby="a1"><div class="pn__in"><div class="pn__h"><h2 id="a1">Hesap durumu</h2></div><div class="pn__b"><label class="lab-t" for="org-status">Durum</label><select class="fld" id="org-status" disabled><option>Aktif</option><option>Askıya alındı (site ve panel kapalı)</option><option>Kapatıldı</option></select><p class="hint" style="margin-top:.5rem">Varsayılan kiracı askıya alınamaz.</p></div></div></section>
 <section class="pn" data-rise style="--i:3" aria-labelledby="a2"><div class="pn__in"><div class="pn__h"><h2 id="a2">Sahip hesabı</h2><p>Şifre kimseye gösterilmez; sahip tek kullanımlık davet bağlantısıyla kendisi belirler.</p></div><div class="pn__b"><p class="hint">Sahip</p><p><b>sahip@elvankent.example</b></p><p class="hint mt">Davet kaydı yok; sahip mevcut hesabıyla giriş yapar.</p><button type="button" class="btn btn--sec mt" data-todo="Davet gönderimi bu prototipte kapalı.">Yeni davet</button></div></div></section>
 <section class="pn" data-rise style="--i:4" aria-labelledby="a3"><div class="pn__in"><div class="pn__h"><h2 id="a3">İlk kurulum</h2><p>Sahibin ilk girişteki kurulum akışı ve tek seferlik tasarım seçimi.</p></div><div class="pn__b"><p><span class="b b--out">Kurulum kaydı yok</span></p><dl class="kv mt"><div class="row"><dt>Sitedeki tasarım</dt><dd>Varsayılan</dd></div></dl></div></div></section>
 <section class="pn" data-rise style="--i:5" aria-labelledby="a4"><div class="pn__in"><div class="pn__h"><h2 id="a4">Kullanım</h2><p>Sınırlar Kurumsal plandan gelir (sınırsız kullanıcı ve ilan, 50 GB). Kullanım değerleri örnek.</p></div><div class="pn__b"><dl class="kv">
  <div><div class="row"><dt>Kullanıcı</dt><dd class="num">3 / sınırsız</dd></div></div>
  <div><div class="row"><dt>İlan</dt><dd class="num">12 / sınırsız</dd></div></div>
  <div><div class="row"><dt>Depolama</dt><dd class="num">412 MB <i class="ex">örnek</i> / 50 GB</dd></div>${prog('Depolama kullanımı', 1)}</div>
  <div class="row row--sep"><dt>Yayındaki ilan</dt><dd class="num">12</dd></div><div class="row"><dt>Talep (30 gün)</dt><dd class="num">14</dd></div><div class="row"><dt>Son etkinlik</dt><dd>Bugün</dd></div></dl></div></div></section>
 <section class="pn" data-rise style="--i:6" aria-labelledby="a5"><div class="pn__in"><div class="pn__h"><h2 id="a5">Üyeler</h2></div><div class="pn__b pn__b--0"><ul class="mem">${mem.map((m) => `<li><b>${m[0]} <i class="ex">örnek</i></b><span>${m[1]} · ${m[2]}</span></li>`).join('')}</ul></div></div></section>
</aside></div></div>`;

// ---------------------------------------------------------------- yaz
out('konsol.html', shell({ title: 'Genel bakış', nav: 'genel', body: dash, lab: chipsState(true) + chipsData }));
out('organizasyonlar.html', shell({ title: 'Organizasyonlar', nav: 'org', body: orgs, lab: chipsState(true) + chipsData }));
out('organizasyon-detay.html', shell({ title: E.name, nav: 'org', body: detail, lab: chipsState(false) }));
out('talepler.html', shell({ title: 'KARAYS talepleri', nav: 'talep', body: talepler, lab: chipsState(true) }));
out('kayitlar.html', shell({ title: 'Sistem kayıtları', nav: 'kayit', body: kayitlar, lab: chipsState(true) }));
//out('index.html', `<!doctype html><html lang="tr"><head><meta charset="utf-8"><meta http-equiv="refresh" content="0;url=konsol.html"><title>KARAYS Konsol</title></head><body><a href="konsol.html">Genel bakış</a></body></html>`);
console.log('ok');
