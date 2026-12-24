/**
 * P5-2 · Talep Radar ekranı (birim). Veritabanı davranışı tests/security/demand-radar.test.mjs; ekran tests/e2e/demand-radar.spec.ts.
 *
 *   TU-03  adres süzgeçleri: geçersiz tur → satılık (asla karışık değil); ilce il olmadan reddedilir; varsayılanlar; bilinmeyen
 *          değerler süzgeç dışı + not; veritabanına yalnız dolu anahtarlar gider; adres üretimi varsayılanları yazmaz
 *   TU-07  sekme karar sırası: not_installed paket (Upgrade) kartından önce; sonra paket, yetki, askı, süzgeç, hata
 *   TU-08  CSV: bastırılmış hücre HİÇBİR durumda sayı yazılmaz ("<5"), sayı alanı yanlışlıkla dolu gelse bile; kişi alanı yok
 *   TU-09  harita: bastırılmış ve 0 hücre çizilmez; koordinatsız bölge ayrı listede; yarıçap √ ile ve üst sınırlı
 *   TU-10  sayfa / CSV / harita kaynak sözleşmesi (RPC önce; ekip CSV kalıbı; /api/tiles; sabit notlar; belge satırları)
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  RADAR_CSV_SUPPRESSED,
  RADAR_MAP_MAX_RADIUS,
  csvCriteria,
  csvCustomers,
  parseRadarQuery,
  RADAR_CSV_COLUMNS,
  radarCircleRadius,
  radarInTurkey,
  radarCsvRows,
  radarHref,
  radarMapPoints,
  radarRpcFilters,
  radarView,
} from '@/modules/crm/radar-view';
import { toCsv } from '@/modules/export/csv';
import { turkceKaynak } from '../support/turkce-kaynak.mjs';
import { RADAR_HARITASI } from '@/i18n/tr/panel/radar-haritasi';
import { TALEP_RADAR } from '@/i18n/tr/panel/talep-radar';

const root = new URL('../../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');

describe('TU-03 adres süzgeçleri', () => {
  test('varsayılanlar: satılık, TRY, ofis, genel', () => {
    const q = parseRadarQuery({});
    assert.deepEqual(q.filters, { listing_type: 'sale', category: null, city_id: null, district_id: null, currency: 'TRY', scope: 'office' });
    assert.equal(q.section, 'genel');
    assert.deepEqual(q.notices, []);
    assert.deepEqual(radarRpcFilters(q.filters), { listing_type: 'sale', currency: 'TRY', scope: 'office' });
  });
  test('geçersiz tur → satılık (karışık yok), not düşülür', () => {
    for (const tur of ['hepsi', 'sale', 'satilik,kiralik', '', 'SATILIK', 'toString', '__proto__']) {
      const q = parseRadarQuery({ tur });
      assert.equal(q.filters.listing_type, 'sale', tur);
      assert.ok(
        q.notices.some((n) => /ilan türü/.test(n)),
        tur,
      );
    }
    assert.equal(parseRadarQuery({ tur: 'kiralik' }).filters.listing_type, 'rent');
    assert.equal(parseRadarQuery({ tur: ['kiralik', 'satilik'] }).filters.listing_type, 'rent', 'yalnız ilk değer');
  });
  test('ilce il olmadan reddedilir', () => {
    const q = parseRadarQuery({ ilce: '12' });
    assert.equal(q.filters.district_id, null);
    assert.equal(q.filters.city_id, null);
    assert.ok(q.notices.some((n) => /önce il/.test(n)));
    assert.equal('district_id' in radarRpcFilters(q.filters), false);
    const ok = parseRadarQuery({ il: '6', ilce: '12' });
    assert.equal(ok.filters.city_id, 6);
    assert.equal(ok.filters.district_id, 12);
    assert.deepEqual(radarRpcFilters(ok.filters), { listing_type: 'sale', currency: 'TRY', scope: 'office', city_id: 6, district_id: 12 });
  });
  test('geçersiz kimlik / kategori / para birimi / kapsam', () => {
    const q = parseRadarQuery({ il: '6; drop', kategori: 'villa', pb: 'BTC', kapsam: 'herkes', bolum: 'harita' });
    assert.equal(q.filters.city_id, null);
    assert.equal(q.filters.category, null);
    assert.equal(q.filters.currency, 'TRY');
    assert.equal(q.filters.scope, 'office');
    assert.equal(q.section, 'genel', 'bilinmeyen bölüm: genel');
    assert.equal(q.notices.length, 5, 'il, kategori, para birimi, kapsam, bölüm');
    assert.ok(q.notices.includes('Geçersiz kapsam; ofis geneli gösteriliyor.'));
    assert.ok(q.notices.includes('Geçersiz bölüm; genel görünüm gösteriliyor.'));
    for (const il of ['0', '-1', '1e3', '01', '1234567890']) assert.equal(parseRadarQuery({ il }).filters.city_id, null, il);
    const full = parseRadarQuery({ tur: 'kiralik', kategori: 'konut', pb: 'USD', kapsam: 'benim', bolum: 'egilim', donem: '90' });
    assert.deepEqual(full.filters, { listing_type: 'rent', category: 'konut', city_id: null, district_id: null, currency: 'USD', scope: 'mine' });
    assert.equal(full.section, 'egilim');
  });
  test('adres: varsayılanlar yazılmaz, patch uygulanır', () => {
    const q = parseRadarQuery({ il: '6', kategori: 'konut', bolum: 'profil' });
    assert.equal(radarHref(q), '/admin/analitik?sekme=talep&bolum=profil&kategori=konut&il=6');
    assert.equal(radarHref(q, { ilce: '12', bolum: null }), '/admin/analitik?sekme=talep&kategori=konut&il=6&ilce=12');
    assert.equal(radarHref(parseRadarQuery({})), '/admin/analitik?sekme=talep');
    const t = parseRadarQuery({ bolum: 'egilim', bas: '2026-01-01', bit: '2026-03-01' });
    assert.equal(radarHref(t), '/admin/analitik?sekme=talep&bolum=egilim&bas=2026-01-01&bit=2026-03-01');
    assert.equal(radarHref(t, {}, false), '/admin/analitik?sekme=talep&bolum=egilim');
  });
});

describe('TU-07 sekme karar sırası', () => {
  test('not_installed her şeyden önce (paket kartı değil)', () => {
    assert.equal(radarView('not_installed', false), 'pending');
    assert.equal(radarView('not_installed', true), 'pending');
  });
  test('paket → yetki → askı → süzgeç → hata', () => {
    assert.equal(radarView('feature_unavailable', true), 'upgrade');
    assert.equal(radarView('forbidden', true), 'forbidden');
    assert.equal(radarView('subscription_suspended', true), 'suspended');
    assert.equal(radarView('invalid_filter', true), 'invalid_filter');
    assert.equal(radarView('invalid_range', true), 'invalid_range');
    assert.equal(radarView('failed', true), 'failed');
    assert.equal(radarView(null, true), 'ok');
    assert.equal(radarView(null, false), 'forbidden', 'yerel yetki yoksa içerik yok');
  });
  test('sayfa önce RPC çağırır, sonra karar verir (hasFeature ile erken çıkış yok)', async () => {
    const page = await turkceKaynak('src/app/admin/(panel)/analitik/page.tsx');
    const tab = page.slice(page.indexOf('async function DemandTab'));
    assert.ok(tab.indexOf('getDemandRadar(') > 0 && tab.indexOf('getDemandRadar(') < tab.indexOf('radarView('));
    assert.ok(tab.indexOf('getDemandTrend(') < tab.indexOf('radarView('));
    assert.doesNotMatch(tab.slice(0, tab.indexOf('radarView(')), /hasFeature\(/, 'RPC öncesi paket denetimi yok');
    assert.match(page, /key: 'talep', label: 'Talep Radar', show: ctx\.can\('leads\.read'\)/, 'editör (leads.read yok) sekmeyi görmez');
  });
});

const cell = (customers, criteria = customers) =>
  customers >= 1 && customers <= 4 ? { customers: null, criteria: null, suppressed: true } : { customers, criteria, suppressed: false };
const count = (customers) => (customers >= 1 && customers <= 4 ? { customers: null, suppressed: true } : { customers, suppressed: false });
function snapshot() {
  return {
    meta: { as_of: '2026-12-17T09:00:00Z', today: '2026-12-17', data_since: '2026-09-01T07:00:00Z', scope: 'office', k: 5, level: 'district', filters: {} },
    totals: { ...cell(18, 19), on_hold: cell(1) },
    regions: [
      { id: 1, name: 'D1', supply: 2, demand_supply: 5, no_supply: false, ...count(10) },
      { id: 2, name: 'D2', supply: 0, demand_supply: null, no_supply: true, ...count(5) },
      // Savunma: bastırılmış hücrede sayı alanı yanlışlıkla dolu gelse bile yazılmaz
      { id: 3, name: 'D3', supply: 1, demand_supply: null, no_supply: false, customers: 3, suppressed: true },
    ],
    upper: { level: 'city', id: 6, name: 'Ankara', supply_unspecified: 0, ...count(2) },
    buckets: { location_any: count(3), location_unknown: count(4) },
    profile: {
      budget: {
        currency: 'TRY',
        bands: [
          { min: 0, max: 2000000, ...cell(0) },
          { min: 2000000, max: 4000000, ...cell(6, 7) },
          { min: 4000000, max: 6000000, customers: 2, criteria: 2, suppressed: true },
        ],
        min_only: cell(0),
        any: cell(0),
        unspecified: cell(3),
        other_currencies: [{ currency: null, insufficient: true }],
        stats: { median: 3000000, p90: null },
      },
      property_types: {
        items: [
          { id: 1, ...count(8) },
          { id: 2, ...count(2) },
        ],
        any: count(0),
        unspecified: count(0),
      },
      rooms: {
        items: [
          { rooms: 3, ...count(8) },
          { rooms: 2, ...count(2) },
        ],
        any: count(0),
        unspecified: count(2),
      },
      features: { required: [{ id: 5, ...count(4) }], preferred: [{ id: 6, ...count(7) }] },
      m2: {
        bands: [
          { min: 0, max: 75, ...cell(0) },
          { min: 75, max: 100, ...cell(9) },
        ],
        min_only: cell(0),
        any: cell(0),
        unspecified: cell(1),
      },
      sources: { panel: cell(15, 16), web: cell(3), lead: cell(0) },
    },
  };
}

describe('TU-08 CSV bastırılmış sayı yazmaz', () => {
  test('hücre yardımcıları', () => {
    assert.equal(csvCustomers({ customers: 3, suppressed: true }), RADAR_CSV_SUPPRESSED);
    assert.equal(csvCustomers({ customers: null, suppressed: false }), RADAR_CSV_SUPPRESSED);
    assert.equal(csvCustomers({ customers: 0, suppressed: false }), 0, '0 gerçek sıfırdır');
    assert.equal(csvCriteria({ customers: 6, criteria: 2, suppressed: true }), RADAR_CSV_SUPPRESSED);
    assert.equal(RADAR_CSV_SUPPRESSED, '<5');
  });
  test('satırlar: her bastırılmış hücre "<5"; 1–4 arası hiçbir sayı yok; kişi alanı yok', () => {
    const rows = radarCsvRows(snapshot(), { typeName: (id) => `Tür ${id}`, featureName: (id) => `Özellik ${id}` });
    const csv = toCsv(
      [
        { key: 'section', label: 'Bölüm' },
        { key: 'item', label: 'Satır' },
        { key: 'customers', label: 'Müşteri' },
        { key: 'criteria', label: 'Kriter' },
        { key: 'supply', label: 'Arz' },
        { key: 'ratio', label: 'Oran' },
      ],
      rows,
    );
    const byItem = (item) => rows.find((r) => r.item === item);
    assert.equal(byItem('D3').customers, '<5');
    assert.equal(byItem('4 M – 6 M').customers, '<5');
    assert.equal(byItem('4 M – 6 M').criteria, '<5');
    assert.equal(byItem('Beklemede').customers, '<5');
    assert.equal(byItem('Konum fark etmez').customers, '<5');
    assert.equal(byItem('D1').customers, 10);
    assert.equal(byItem('D2').ratio, 'Portföyde ilan yok');
    assert.equal(byItem('D3').ratio, '', 'bastırılmış bölgede oran yok');
    assert.equal(byItem('Ankara geneli (alt bölgesi belirtilmemiş)').customers, '<5');
    assert.equal(byItem('Diğer para birimleri: yetersiz veri').customers, '<5');
    // İstatistik tutarı ayrı "Değer" sütununda (para birimi satır adında); müşteri sütunu boş
    assert.equal(byItem('Üst sınır medyanı (TRY)').value, 3000000);
    assert.equal(byItem('Üst sınır medyanı (TRY)').customers, '');
    assert.equal(byItem('Üst sınır %90 (TRY)').value, 'yetersiz veri');
    assert.equal(byItem('Üst sınır %90 (TRY)').customers, '');
    assert.ok(!rows.some((r) => r.value !== undefined && !/^Üst sınır/.test(r.item)), 'değer yalnız istatistik satırlarında');
    assert.deepEqual(
      RADAR_CSV_COLUMNS.map((c) => c.key),
      ['section', 'item', 'customers', 'criteria', 'supply', 'ratio', 'value'],
    );
    // Müşteri ve kriter sütunlarında 1–4 sayısı hiçbir satırda yok
    for (const r of rows) {
      for (const k of ['customers', 'criteria']) {
        if (typeof r[k] === 'number') assert.ok(r[k] === 0 || r[k] >= 5, `${r.section} / ${r.item} / ${k} = ${r[k]}`);
      }
    }
    for (const line of csv.split('\r\n').slice(1)) {
      const cols = line.split(';');
      for (const v of cols.slice(2, 4)) assert.doesNotMatch(v, /^[1-4]$/, line);
    }
    assert.doesNotMatch(csv, /customer_id|full_name|phone|email|notes/);
  });
  test('rota: ekip CSV kalıbı (köken, izin + paket, denetim, no-store, formül koruması, başlık notları)', async () => {
    const route = await turkceKaynak('src/app/api/admin/analitik/talep/route.ts');
    assert.match(route, /sec-fetch-site/);
    assert.match(route, /canExportDemandRadar\(ctx\)/);
    assert.match(route, /action: 'data\.exported'/);
    assert.match(route, /action: 'auth\.forbidden'/);
    assert.match(route, /'Cache-Control': 'private, no-store'/);
    assert.match(route, /csvCell\(h\)/);
    assert.match(route, /Arz = ofisinizin yayındaki ilanları \(piyasa değil\)/);
    assert.match(route, /t\('csv\.referans', \{ zaman: data\.meta\.as_of \}\)/);
    assert.match(TALEP_RADAR.tr['csv.referans'], /Referans zamanı/);
    assert.match(route, /t\('csv\.anonimlik', \{ k: RADAR_K/);
    assert.match(TALEP_RADAR.tr['csv.anonimlik'], /k-anonimlik/);
    const radar = read('src/modules/crm/radar.ts');
    assert.match(radar, /canSeeDemandRadar\(ctx\) && ctx\.hasFeature\('export\.advanced'\) && ctx\.can\('data\.export'\)/);
  });
});

describe('TU-09 harita noktaları', () => {
  test('bastırılmış ve 0 çizilmez; koordinatsız ayrı', () => {
    const regions = [
      { id: 1, name: 'A', customers: 10, suppressed: false },
      { id: 2, name: 'B', customers: null, suppressed: true },
      { id: 3, name: 'C', customers: 0, suppressed: false },
      { id: 4, name: 'D', customers: 7, suppressed: false },
      { id: 5, name: 'E', customers: 3, suppressed: true },
    ];
    const coords = (id) => (id === 4 ? { lat: null, lng: null } : { lat: 39.9, lng: 32.8 });
    const { points, missing } = radarMapPoints(regions, coords);
    assert.deepEqual(
      points.map((p) => p.id),
      [1],
    );
    assert.deepEqual(missing, [{ id: 4, name: 'D' }]);
  });
  test('0/0 ve Türkiye dışı koordinat çizilmez, "konumu tanımsız" listesine girer', () => {
    const regions = [1, 2, 3, 4, 5].map((id) => ({ id, name: `R${id}`, customers: 9, suppressed: false }));
    const c = {
      1: { lat: 39.93, lng: 32.85 },
      2: { lat: 0, lng: 0 },
      3: { lat: 51.5, lng: -0.12 },
      4: { lat: 32.85, lng: 39.93 },
      5: { lat: 41.0, lng: 28.97 },
    };
    const { points, missing } = radarMapPoints(regions, (id) => c[id]);
    assert.deepEqual(
      points.map((p) => p.id),
      [1, 5],
    );
    assert.deepEqual(
      missing.map((m) => m.id),
      [2, 3, 4],
      'enlem / boylam ters girilmiş olan da çizilmez',
    );
    assert.equal(radarInTurkey(0, 0), false);
    assert.equal(radarInTurkey(Number.NaN, 30), false);
    for (const [lat, lng] of [
      [36.2, 36.16],
      [41.68, 26.56],
      [39.92, 44.04],
      [42.02, 35.15],
    ])
      assert.ok(radarInTurkey(lat, lng), `${lat},${lng}`);
  });
  test('yarıçap ∝ √müşteri, üst sınırlı', () => {
    assert.ok(Math.abs(radarCircleRadius(16) / radarCircleRadius(4) - 2) < 0.01);
    assert.ok(radarCircleRadius(5) > 0);
    assert.equal(radarCircleRadius(1_000_000), RADAR_MAP_MAX_RADIUS);
  });
  test('harita bileşeni: ortak yükleme düzeni, /api/tiles, atıf; ücretli sağlayıcı yok', async () => {
    const map = await turkceKaynak('src/components/admin/radar/demand-map.tsx');
    const leaflet = await turkceKaynak('src/components/admin/radar/demand-map-leaflet.tsx');
    assert.match(map, /IntersectionObserver/);
    assert.match(map, /ssr: false/);
    assert.match(map, /t\('konumsuz', \{ n: missing\.length \}\)/);
    assert.equal(RADAR_HARITASI.tr.konumsuz, 'Haritada konumu tanımsız bölgeler ({n})');
    assert.match(leaflet, /'\/api\/tiles\/\{z\}\/\{x\}\/\{y\}'/);
    assert.match(leaflet, /textContent/, 'ipucu metni HTML olarak yorumlanmaz');
    assert.doesNotMatch(map + leaflet, /mapbox|googleapis|api_key|access_token/i);
    assert.match((await turkceKaynak('src/app/admin/(panel)/analitik/page.tsx')), /publicMapConfig\(\)/);
  });
});

describe('TU-10 ekran sözleşmesi ve belgeler', () => {
  test('dayanıklılık: referans veri yoksa seçili il / ilçe korunur; CSV RPC sonrası hata sabit 500; kapsam / bölüm 400', async () => {
    const page = await turkceKaynak('src/app/admin/(panel)/analitik/page.tsx');
    assert.match(page, /Yer adları şu anda yüklenemedi/);
    assert.match(page, /name: t\('ilNo', \{ no: q\.filters\.city_id \}\)/);
    assert.match(page, /name: t\('ilceNo', \{ no: q\.filters\.district_id \}\)/);
    assert.deepEqual([TALEP_RADAR.tr.ilNo, TALEP_RADAR.tr.ilceNo], ['İl #{no}', 'İlçe #{no}']);
    const route = await turkceKaynak('src/app/api/admin/analitik/talep/route.ts');
    const after = route.slice(route.indexOf('const data = res.data;'));
    assert.ok(after.indexOf('try {') >= 0 && after.indexOf('try {') < after.indexOf('getCrmMode('), 'getCrmMode try içinde');
    assert.match(after, /catch \([^)]*\) \{[\s\S]*'Dışa aktarma başarısız oldu\.', \{ status: 500 \}/);
    assert.match(route, /if \(q\.notices\.length\) return new Response\(q\.notices\.join\(' '\), \{ status: 400 \}\)/);
    assert.ok(parseRadarQuery({ kapsam: 'herkes' }).notices.length === 1, 'CSV geçersiz kapsamı 400 ile reddeder');
    assert.deepEqual(parseRadarQuery({ kapsam: 'ofis' }).notices, []);
  });
  test('renkler belirteçle (ham beyaz yok)', async () => {
    const v = (await turkceKaynak('src/components/admin/radar/radar-sections.tsx')) + (await turkceKaynak('src/components/admin/radar/demand-map-leaflet.tsx'));
    assert.doesNotMatch(v, /text-white|bg-white/);
  });
  test('sabit notlar ve bastırılmış hücre bağlantı değil', async () => {
    const v = await turkceKaynak('src/components/admin/radar/radar-sections.tsx');
    for (const s of [
      'Referans zamanı:',
      'Görünürlüğünüz:',
      'Arz = ofisinizin yayındaki ilanları (piyasa değil).',
      'Kırılım toplamları toplanmaz',
    ])
      assert.ok(v.includes(s), s);
    assert.match(v, /const href = !r\.suppressed \? drill\(r\.id\) : null;/);
    assert.match(v, /t\('not\.gizliBaslik', \{ k: RADAR_K \}\)/);
    assert.match(TALEP_RADAR.tr['not.gizliBaslik'], /hücreler gösterilmez/);
    assert.match(v, /t\('sonDonemSatiri', \{/);
    assert.match(TALEP_RADAR.tr.sonDonemSatiri, /^Son tamamlanan dönem:/);
    assert.match(v, /motion-reduce:transition-none/);
  });
  test('belgeler', () => {
    assert.match(read('docs/LEGAL_DATA_MAP.md'), /Talep Radar: kriterlerden ofis içi anonim toplu istatistik/);
    assert.match(read('docs/MODULLER.md'), /## \d+\. Talep Radar/);
  });
});
