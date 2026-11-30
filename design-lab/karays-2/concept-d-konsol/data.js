/* KARAYS Konsol · örnek veri + parça çizicileri. Hem tarayıcıda hem build.cjs içinde çalışır (UMD). Tüm değerler "örnek veri". */
(function (root) {
  var ST = {
    attention: 'Dikkat', invited: 'Davet bekliyor', setup: 'Kurulumda', ready: 'Yayına hazır', live: 'Yayında', suspended: 'Askıda'
  };
  var FILTERS = ['attention', 'invited', 'setup', 'ready', 'live', 'suspended']; // modules/platform/customers.ts CUSTOMER_FILTERS
  var SITE = { active: 'Ziyaretçiye açık', draft: 'Taslak (kapalı)', maintenance: 'Bakımda' };
  var SUB = { trialing: ['Deneme', 'info'], active: ['Aktif', 'ok'], past_due: ['Ödeme gecikmiş', 'warn'], cancelled: ['İptal', 'bad'], expired: ['Süresi doldu', 'bad'] };
  var INV = { not_sent: 'davet gönderilmedi', pending: 'davet gönderildi', expired: 'davetin süresi doldu' };

  /* Elvankent: ofis paneli örneğiyle tutarlı (12 aktif ilan, 14 talep). Diğerleri yalnız "kurgusal düzen denemesi" modunda. */
  var BASE = [{
    id: 'elvankent', name: 'Elvankent Gayrimenkul', slug: 'elvankent', created: '2 ay önce', first: true, key: 'live', issues: [],
    done: 7, total: 8, owner: 'sahip@elvankent.example', ownerNote: '', site: 'active', ver: 2, domain: '', waiting: 0,
    plan: 'Kurumsal', sub: 'active', props: 12, pub: 12, act: 'Bugün', members: 3, bytes: '412 MB', leads: 14, draft: false
  }];
  var EXTRA = [
    { id: 'atlas', name: 'Örnek Ofis Atlas', slug: 'atlas', created: '5 ay önce', key: 'attention', issues: ['Ödeme gecikmede'], done: 7, total: 8, owner: 'sahip@atlas.example', site: 'active', ver: 3, domain: 'atlas.example', waiting: 0, plan: 'Kurumsal', sub: 'past_due', props: 31, pub: 28, act: '3 gün önce', members: 5, bytes: '1,3 GB', leads: 22, draft: true },
    { id: 'bulut', name: 'Örnek Ofis Bulut', slug: 'bulut', created: '1 hafta önce', key: 'invited', issues: [], done: 0, total: 7, owner: 'sahip@bulut.example', ownerNote: 'davet gönderildi', site: 'draft', ver: 0, domain: '', waiting: 0, plan: 'Başlangıç', sub: 'trialing', props: 0, pub: 0, act: '—', members: 1, bytes: '0 MB', leads: 0, draft: false },
    { id: 'cinar', name: 'Örnek Ofis Çınar', slug: 'cinar', created: '3 hafta önce', key: 'setup', issues: [], done: 4, total: 7, owner: 'sahip@cinar.example', site: 'draft', ver: 0, domain: '', waiting: 0, plan: 'Başlangıç', sub: 'trialing', props: 3, pub: 0, act: '2 gün önce', members: 2, bytes: '86 MB', leads: 0, draft: true },
    { id: 'defne', name: 'Örnek Ofis Defne', slug: 'defne', created: '2 ay önce', key: 'ready', issues: [], done: 8, total: 8, owner: 'sahip@defne.example', site: 'draft', ver: 1, domain: '', waiting: 1, plan: 'Kurumsal', sub: 'active', props: 9, pub: 9, act: 'Dün', members: 2, bytes: '240 MB', leads: 3, draft: false },
    { id: 'efe', name: 'Örnek Ofis Efe', slug: 'efe', created: '8 ay önce', key: 'suspended', issues: [], done: 7, total: 7, owner: 'sahip@efe.example', site: 'maintenance', ver: 2, domain: '', waiting: 0, plan: 'Profesyonel', sub: 'cancelled', props: 14, pub: 14, act: '3 ay önce', members: 2, bytes: '310 MB', leads: 0, draft: false }
  ];

  var ic = function (n, c) { return '<svg class="i ' + (c || '') + '" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><use href="#i-' + n + '"/></svg>'; };
  var num = function (n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '.'); };
  var esc = function (s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  var badge = function (k) { return '<span class="b b--' + k + '">' + ST[k] + '</span>'; };
  var sub = function (s) { var v = SUB[s]; return v ? '<span class="b b--' + v[1] + '">' + v[0] + '</span>' : ''; };
  var sum = function (o, k) { return o.reduce(function (a, x) { return a + (+x[k] || 0); }, 0); };
  var cnt = function (o, k) { return o.filter(function (x) { return x.key === k; }).length; };

  function metrics(o) {
    var act = o.filter(function (x) { return x.key !== 'suspended'; });
    var plans = {};
    o.forEach(function (x) { if (x.sub !== 'cancelled') plans[x.plan] = (plans[x.plan] || 0) + 1; });
    return {
      n: o.length, active: act.length, users: sum(o, 'members'), props: sum(o, 'props'), pub: sum(o, 'pub'), leads: sum(o, 'leads'),
      storage: o.length === 1 ? o[0].bytes : o.length ? '2,4 GB' : '0 MB',
      live: cnt(o, 'live'), attention: cnt(o, 'attention'), invited: cnt(o, 'invited'), setup: cnt(o, 'setup'), ready: cnt(o, 'ready'), suspended: cnt(o, 'suspended'),
      waiting: o.filter(function (x) { return x.waiting > 0; }).length,
      liveSites: o.filter(function (x) { return x.key !== 'suspended' && x.site === 'active'; }).length,
      paused: o.filter(function (x) { return x.key !== 'suspended' && x.site !== 'active'; }).length,
      drafts: o.filter(function (x) { return x.draft; }), withDomain: o.filter(function (x) { return x.domain; }).length, plans: plans
    };
  }

  var R = {};
  R.map = function (o) {
    var h = o.map(function (x, i) {
      var w = x.props >= 20 ? ' parcel--w' : i === 0 && o.length === 1 ? ' parcel--xl' : '';
      return '<a class="parcel' + w + '" data-k="' + x.key + '" style="--i:' + i + '" href="organizasyon-detay.html' + (x.id === 'elvankent' ? '' : '?o=' + x.id) + '"><span class="parcel__in">' +
        '<span class="parcel__top"><span class="mono">' + esc(x.slug) + '</span>' + (x.first ? '<span class="b b--tag">İlk müşteri</span>' : '') + '</span>' +
        '<h3>' + esc(x.name) + '</h3><span>' + badge(x.key) + '</span>' +
        '<dl><div><dt>Site</dt><dd>' + SITE[x.site] + (x.ver ? ' · v' + x.ver : ' · yayınlanmadı') + '</dd></div>' +
        '<div><dt>İlan (yayında)</dt><dd class="num">' + x.props + ' (' + x.pub + ')</dd></div>' +
        '<div><dt>Kurulum</dt><dd class="num">' + x.done + '/' + x.total + '</dd></div>' +
        '<div><span class="bar" aria-hidden="true"><i style="width:' + Math.round(x.done / x.total * 100) + '%"></i></span></div></dl></span></a>';
    }).join('');
    var g = o.length === 1 ? 2 : 1;
    for (var k = 0; k < g; k++) h += '<button type="button" class="parcel parcel--ghost" data-todo="Yeni organizasyon formu bu prototipte kapalı."><span><b>Boş parsel</b>Yeni organizasyon eklendiğinde burada görünür.</span></button>';
    return h;
  };
  R.ruler = function (o) {
    var m = metrics(o);
    var c = function (k, v, h, href) { var t = '<span class="k">' + k + ' <i class="ex">örnek</i></span><span class="v num">' + v + '</span><span class="h">' + h + '</span>'; return href ? '<a href="' + href + '">' + t + '</a>' : '<div>' + t + '</div>'; };
    return c('Müşteri ofisi', m.n, m.active + ' aktif · ' + (m.n - m.active) + ' pasif', 'organizasyonlar.html') +
      c('Kullanıcı hesabı', m.users, m.users + ' aktif üyelik', '#') + c('İlan', m.props, m.pub + ' yayında') +
      c('Depolama', m.storage, 'orijinaller + boyutlar') + c('Talep (30 gün)', m.leads, 'ofislerin kendi müşteri talepleri');
  };
  R.ops = function (o) {
    var m = metrics(o);
    var it = [['Dikkat', m.attention, 'durum=attention', 'süresi dolan davet, ödeme, bekleyen alan adı…', m.attention > 0], ['Davet bekliyor', m.invited, 'durum=invited', 'sahip hesabı etkinleşmedi'], ['Kurulumda', m.setup, 'durum=setup', 'kurulum adımları eksik'],
      ['Yayına hazır', m.ready, 'durum=ready', 'KARAYS teslimi bekliyor'], ['Yayında', m.live, 'durum=live', num(m.live) + ' yayınlanmış site açık'], ['Alan adı bekliyor', m.waiting, '', 'doğrulama veya yönlendirme'], ['Askıda', m.suspended, 'durum=suspended', 'askıda veya kapatılmış']];
    return it.map(function (x) { return '<li' + (x[4] ? ' class="w"' : '') + '><a href="' + (x[2] ? 'organizasyonlar.html?' + x[2] : '#') + '"><span class="k">' + x[0] + '</span><span class="v num">' + x[1] + '</span><span class="h">' + x[3] + '</span></a></li>'; }).join('');
  };
  R.plans = function (o) { var p = metrics(o).plans; return Object.keys(p).map(function (k) { return '<li>' + esc(k) + ' <b class="num">' + p[k] + '</b></li>'; }).join(''); };
  R.webs = function (o) {
    var m = metrics(o), d = m.drafts.slice(0, 5);
    return '<dl class="dl2"><div><dt>Yayında</dt><dd>' + m.liveSites + '</dd></div><div><dt>Bakımda / yayında değil</dt><dd>' + m.paused + '</dd></div><div><dt>Yayınlanmamış taslak</dt><dd>' + m.drafts.length + '</dd></div><div><dt>Özel alan adı bağlı</dt><dd>' + m.withDomain + ' / ' + m.n + '</dd></div></dl>' +
      (d.length ? '<ul class="mt" style="border-top:1px solid var(--line-2);padding-top:1rem">' + d.map(function (x) { return '<li style="min-height:2rem"><a class="rowlink" href="#">' + esc(x.name) + '</a> <span class="muted">· taslak bekliyor</span></li>'; }).join('') + '</ul>' : '');
  };
  R.names = function (o) { return o.length + ''; };
  R.rows = function (o) {
    return o.map(function (x) {
      var link = 'organizasyon-detay.html' + (x.id === 'elvankent' ? '' : '?o=' + x.id);
      return '<tr data-k="' + x.key + '" data-q="' + esc((x.name + ' ' + x.slug + ' ' + x.domain + ' ' + x.owner).toLowerCase()) + '">' +
        '<td class="nl" data-l="Müşteri"><div class="tdc"><a class="rowlink" href="' + link + '">' + esc(x.name) + '</a>' + (x.first ? ' <span class="b b--tag">İlk müşteri</span>' : '') + '<span class="sub2">' + esc(x.slug) + ' · ' + x.created + '</span></div></td>' +
        '<td data-l="Durum"><div class="tdc">' + badge(x.key) + (x.issues.length ? '<ul class="iss">' + x.issues.map(function (i) { return '<li>' + i + '</li>'; }).join('') + '</ul>' : '') + '</div></td>' +
        '<td data-l="Kurulum"><div class="tdc"><span class="num"><b>' + x.done + '/' + x.total + '</b></span><span class="bar" style="width:6rem;margin-top:.3rem" aria-hidden="true"><i style="width:' + Math.round(x.done / x.total * 100) + '%"></i></span></div></td>' +
        '<td data-l="Sahip"><div class="tdc">' + esc(x.owner) + (x.ownerNote ? '<span class="sub2">' + x.ownerNote + '</span>' : '') + '</div></td>' +
        '<td data-l="Site / alan adı"><div class="tdc">' + '<span class="nw">' + SITE[x.site] + '<span class="muted">' + (x.ver ? ' · v' + x.ver : ' · yayınlanmadı') + '</span></span><span class="sub2">' + (x.domain ? esc(x.domain) : x.waiting ? x.waiting + ' alan adı bekliyor' : 'özel alan adı yok') + '</span></div></td>' +
        '<td data-l="Plan"><div class="tdc"><b>' + esc(x.plan) + '</b> ' + sub(x.sub) + '</div></td>' +
        '<td class="r num" data-l="İlan (yayında)"><div class="tdc">' + '<span class="nw">' + x.props + ' <span class="muted">(' + x.pub + ')</span></span></div></td>' +
        '<td class="n muted" data-l="Son etkinlik"><div class="tdc">' + x.act + '</div></td>' +
        '<td class="ac" data-l=""><div class="tdc"><div class="act"><a href="' + link + '" aria-label="' + esc(x.name) + ' organizasyonunu aç" title="Organizasyonu aç">' + ic('arr', 'i--s') + '</a><a href="#" data-todo="Web Siteleri ekranı bu prototipte yok." aria-label="' + esc(x.name) + ' web sitesini yönet" title="Web sitesini yönet">' + ic('web', 'i--s') + '</a></div></div></td></tr>';
    }).join('');
  };
  R.ic = ic;
  var api = { ST: ST, FILTERS: FILTERS, SITE: SITE, BASE: BASE, EXTRA: EXTRA, R: R, metrics: metrics, esc: esc, ic: ic, badge: badge, sub: sub, num: num };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.KD = api;
})(typeof window !== 'undefined' ? window : globalThis);
