/**
 * Talep Radar sayısından müşteri listesine (birim). Sayı = liste eşitliği ve yetki: tests/security/demand-radar-list.test.mjs;
 * ekran: tests/e2e/radar-list.spec.ts.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { RADAR_LIST_PATH, parseRadarCell, radarCellLabel, radarCellLinkable, radarListHref, radarListNote } from '@/modules/crm/radar-list';
import { parseRadarQuery, radarHref } from '@/modules/crm/radar-view';
import { canListRadarCustomers, getRadarCustomers } from '@/modules/crm/radar';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const names = { region: (id) => `B${id}`, upper: 'Ankara', type: (id) => `T${id}`, feature: (id) => `Ö${id}`, day: (d) => (assert.match(d, /^\d{4}-\d{2}-\d{2}$/), d) };

describe('hücre adı ve adres', () => {
  test('tanınmayan hücre reddedilir', () => {
    for (const ok of ['etkin', 'bolge:6', 'butce:0', 'butce:en_az', 'butce:USD', 'm2:75', 'tur:yok', 'oda:0', 'kaynak:web', 'yeni', 'yeni:2026-12-07', 'bolge_karsilanmamis:3'])
      assert.equal(parseRadarCell(ok), ok);
    for (const bad of [undefined, '', 'etkin:1', 'bolge', 'bolge:-1', 'bolge:1234567890', 'butce:XYZ', 'kaynak:portal', 'yeni:dun', 'toString', "bolge:1' or 1=1", 'bolge:1\n'])
      assert.equal(parseRadarCell(bad), null, String(bad));
  });
  test('Radar bölümlerindeki bütün hücre adları tanınır', () => {
    const src = read('src/components/admin/radar/radar-sections.tsx') + read('src/components/admin/radar/radar-gap.tsx');
    const found = [...src.matchAll(/(?:cardHref\(list, |list\?\.\(|list: )(['`])(.+?)\1/g)].map((m) => m[2]);
    assert.ok(found.length >= 33, `${found.length} hücre`);
    for (const raw of found) {
      const forms = raw.includes('${k}') ? (raw.startsWith('kaynak') ? ['panel', 'web', 'lead'] : ['zorunlu', 'tercih']).map((k) => raw.replace('${k}', k)) : [raw];
      for (const f of forms) {
        const cell = f.replace(/\$\{s\.start\}/, '2026-12-07').replace(/\$\{o\.currency\}/, 'USD').replace(/\$\{[^}]+\}/, '3');
        assert.equal(parseRadarCell(cell), cell, raw);
      }
    }
  });
  test('adres bütün süzgeçleri taşır ve aynı Radar görünümüne geri döner', () => {
    const q = parseRadarQuery({ bolum: 'profil', tur: 'kiralik', kategori: 'konut', il: '6', ilce: '12', pb: 'USD', kapsam: 'benim' });
    const u = new URL(radarListHref(q, 'butce:0', { from: '2026-01-01', to: '2026-02-01' }, 3), 'http://x');
    assert.equal(u.pathname, RADAR_LIST_PATH);
    assert.deepEqual(Object.fromEntries(u.searchParams), { bolum: 'profil', tur: 'kiralik', kategori: 'konut', il: '6', ilce: '12', pb: 'USD', kapsam: 'benim', hucre: 'butce:0', sayfa: '3' });
    const again = parseRadarQuery(Object.fromEntries(u.searchParams));
    assert.deepEqual(again.filters, q.filters);
    assert.equal(radarHref(again), radarHref(q));
  });
  test('seçili dönem eğilim dışındaki sayılarda da kaybolmaz', () => {
    const period = { from: '2026-10-03', to: '2026-12-31' };
    for (const sp of [{ bolum: 'profil', donem: '90' }, { bolum: 'bosluk', bas: '2026-05-01', bit: '2026-09-30' }]) {
      const q = parseRadarQuery(sp);
      const u = new URL(radarListHref(q, 'butce:2000000', period, 2), 'http://x');
      assert.deepEqual(Object.fromEntries(u.searchParams), { ...sp, hucre: 'butce:2000000', sayfa: '2' });
      assert.equal(radarHref(parseRadarQuery(Object.fromEntries(u.searchParams))), radarHref(q));
    }
  });
  test('eğilim hücresi dönemi sabit tarihle taşır', () => {
    const u = new URL(radarListHref(parseRadarQuery({ bolum: 'egilim', donem: '90' }), 'yeni:2026-12-07', { from: '2026-10-01', to: '2026-12-29' }), 'http://x');
    assert.deepEqual(Object.fromEntries(u.searchParams), { bolum: 'egilim', hucre: 'yeni:2026-12-07', bas: '2026-10-01', bit: '2026-12-29' });
  });
  test('yalnız görünür ve sıfırdan büyük sayı bağlantıdır', () => {
    assert.equal(radarCellLinkable({ customers: 5, suppressed: false }), true);
    assert.equal(radarCellLinkable({ customers: 0, suppressed: false }), false);
    assert.equal(radarCellLinkable({ customers: null, suppressed: true }), false);
    assert.equal(radarCellLinkable({ customers: 3, suppressed: true }), false, 'sayı alanı dolu gelse bile');
    assert.equal(radarCellLinkable(null), false);
  });
  test('okunur ad', () => {
    const f = parseRadarQuery({ il: '6' }).filters;
    assert.equal(radarCellLabel('bolge:12', f, names), 'Bölge: B12');
    assert.equal(radarCellLabel('ust', f, names), 'Ankara geneli (ilçesi belirtilmemiş)');
    assert.equal(radarCellLabel('butce:2000000', f, names), 'Bütçe üst sınırı: 2 M – 4 M');
    assert.equal(radarCellLabel('butce:20000000', f, names), 'Bütçe üst sınırı: 20 M ve üzeri');
    assert.equal(radarCellLabel('butce:0', { ...f, currency: 'USD' }, names), 'Bütçe üst sınırı belirtilmiş (USD)');
    assert.equal(radarCellLabel('m2:75', f, names), 'Metrekare (en çok): 75 m² – 100 m²');
    assert.equal(radarCellLabel('oda:3', f, names), 'Oda sayısı: 3+1');
    assert.equal(radarCellLabel('tur:yok', f, names), 'Emlak türü: belirtilmemiş');
    assert.equal(radarCellLabel('yeni:2026-12-07', f, names), 'Yeni talep · 2026-12-07 ile başlayan dönem');
  });
});

describe('görünürlük metni', () => {
  test('danışmana kuralı anlatır; gizli kayıt olup olmadığını ve sayısını söylemez', () => {
    const own = radarListNote({ seesAll: false, scope: 'own' }, 'office');
    assert.match(own, /Yalnız görme yetkiniz olan kayıtlar listelenir: size atanmış müşteriler\./);
    assert.match(own, /bu listeden yüksek olabilir/);
    assert.doesNotMatch(own, /\d/);
    assert.match(radarListNote({ seesAll: false, scope: 'own_pool' }, 'office'), /sorumlusu olmayan/);
    assert.match(radarListNote({ seesAll: true, scope: 'own' }, 'office'), /ofisin bütün müşterilerinden/);
    assert.match(radarListNote({ seesAll: true, scope: 'own' }, 'mine'), /Yalnız size atanmış/);
  });
});

describe('veritabanı güncellemesi yokken', () => {
  const ctx = (reply, feature = true) => {
    const calls = [];
    return { calls, org: { id: 'o' }, hasFeature: () => feature, supabase: { rpc: async (fn, args) => (calls.push([fn, args]), reply) } };
  };
  const missing = { data: null, error: { code: 'PGRST202', message: 'Could not find the function' } };
  test('sayılar bağlantısız kalır, "yok" yanıtı saklanmaz, liste sayfası güncelleme der', async () => {
    const no = ctx(missing);
    assert.equal(await canListRadarCustomers(no), false);
    assert.equal(await canListRadarCustomers(no), false);
    assert.equal(no.calls.length, 2, 'yeniden sorulur');
    assert.deepEqual(await getRadarCustomers(no, { listing_type: 'sale' }, 'etkin', null, 1), { data: null, error: 'not_installed' });
  });
  test('müşteri paketi yoksa sorulmaz; kuruluysa bir kez sorulur', async () => {
    const off = ctx({ data: null, error: null }, false);
    assert.equal(await canListRadarCustomers(off), false);
    assert.equal(off.calls.length, 0);
    const yes = ctx({ data: null, error: null });
    assert.equal(await canListRadarCustomers(yes), true);
    assert.equal(await canListRadarCustomers(yes), true);
    assert.equal(yes.calls.length, 1);
  });
  test('sayfa: iki izin de sunucuda istenir; toplam ve kayıtlar açan kişinin oturumuyla okunur', () => {
    const page = read('src/app/admin/(panel)/analitik/talep-listesi/page.tsx');
    assert.match(page, /requirePagePermission\('analytics\.read'\)/);
    assert.match(page, /requirePagePermission\('leads\.read'\)/);
    assert.doesNotMatch(page, /service|admin-client|createServiceClient/);
    assert.match(page, /listCustomersV2\(ctx, \{ page: 1, ids \}\)/);
  });
});
