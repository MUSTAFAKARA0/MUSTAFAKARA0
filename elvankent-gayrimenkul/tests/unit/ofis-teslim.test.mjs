/**
 * Ofis teslim ve silme betiklerinin saf kuralları (scripts/ofis-ortak.mjs) ve bağlantı kurmadan duran yolları.
 * Veritabanıyla bütünleşik test: tests/security/ofis-teslim.test.mjs
 */
import { after, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { bayraklar, gizle, gizlilikNotu, hedefReddi, kimlikBosalt, kabukAdi, kapsamBelirle, kurulumFarki, ofisKosulu, paketDogrula, pgOrtami, saklananTanimi, silmeIzni, teslimKarari, tutarsizKosulu, yedekReddi } from '../../scripts/ofis-ortak.mjs';

const KIMLIK = '11111111-1111-4111-8111-111111111111';
const jwt = (iss) => `e30.${Buffer.from(JSON.stringify({ iss, role: 'service_role' })).toString('base64url')}.imza`;
const YEREL = { NEXT_PUBLIC_SUPABASE_URL: 'http://127.0.0.1:54321', SUPABASE_SERVICE_ROLE_KEY: jwt('supabase-demo'), DB_URL: 'postgresql://postgres:postgres@127.0.0.1:54322/postgres' };
const REF = 'abcdefghijklmnopqrst';
const UZAK = { NEXT_PUBLIC_SUPABASE_URL: `https://${REF}.supabase.co`, SUPABASE_SERVICE_ROLE_KEY: jwt('supabase'), DB_URL: `postgresql://postgres:gizli@db.${REF}.supabase.co:5432/postgres` };

const sutun = (ad, tip = 'text', okunur = true) => ({ ad, tip, okunur });
const tablo = (ad, sutunlar, ek = {}) => ({ sema: 'public', ad, sutunlar, pk: ['id'], politikalar: ['(organization_id IN ( SELECT member_org_ids()))'], ...ek });
const fk = (t, s, hedef, sil = 'c', hedefSema = 'public') => ({ sema: 'public', tablo: t, sutunlar: [s], hedefSema, hedef, hedefSutunlar: ['id'], sil });
const KATALOG = {
  tablolar: [
    tablo('organizations', [sutun('id', 'uuid'), sutun('slug')]),
    tablo('properties', [sutun('id', 'uuid'), sutun('organization_id', 'uuid'), sutun('title')]),
    tablo('fiyat_izi', [sutun('id', 'uuid'), sutun('property_id', 'uuid')]),
    tablo('fiyat_izi_alt', [sutun('id', 'uuid'), sutun('iz_id', 'uuid')]),
    tablo('cities', [sutun('id', 'int4'), sutun('name')]),
    tablo('profiles', [sutun('id', 'uuid')]),
  ],
  baglar: [fk('properties', 'organization_id', 'organizations'), fk('fiyat_izi', 'property_id', 'properties'), fk('fiyat_izi_alt', 'iz_id', 'fiyat_izi'), fk('profiles', 'id', 'users', 'c', 'auth')],
};

describe('OTS-U · kapsam şemadan bulunur', () => {
  test('OTS-U01 · ofis sütunu taşıyan ve ona dolaylı bağlı tablolar bulunur; genel ve hesap tabloları ayrılır', () => {
    const k = kapsamBelirle(KATALOG);
    assert.deepEqual(k.kapsam.map((t) => [t.ad, t.tur]), [['fiyat_izi', 'dolayli'], ['fiyat_izi_alt', 'dolayli'], ['organizations', 'kok'], ['properties', 'dogrudan']]);
    assert.deepEqual(k.genel, ['cities']);
    assert.deepEqual(k.bilinmeyen, []);
    const kosul = ofisKosulu(k, 'fiyat_izi_alt', 't', KIMLIK);
    assert.match(kosul, /"fiyat_izi"/);
    assert.match(kosul, /"properties"/);
    assert.match(kosul, new RegExp(KIMLIK));
  });

  test('OTS-U02 · tanınmayan tablo, tanınmayan şema ve belirsiz ofis sütunu sessiz geçilmez', () => {
    const ek = (t, baglar = []) => kapsamBelirle({ tablolar: [...KATALOG.tablolar, t], baglar: [...KATALOG.baglar, ...baglar] }).bilinmeyen.join(' ');
    assert.match(ek(tablo('yeni_tablo', [sutun('id')])), /yeni_tablo/);
    assert.match(ek({ ...tablo('gizli', [sutun('id')]), sema: 'ozel' }), /ozel\.gizli/);
    assert.match(ek(tablo('devir', [sutun('organization_id', 'uuid'), sutun('eski', 'uuid')]), [fk('devir', 'organization_id', 'organizations'), fk('devir', 'eski', 'organizations')]), /devir/);
    assert.match(ek(tablo('serbest', [sutun('organization_id', 'uuid')])), /serbest/, 'ofis satırıyla birlikte silinmeyen tablo');
  });
});

describe('OTS-U · teslim edilmeyen alanlar', () => {
  test('OTS-U03 · ofis üyesinin okuyamadığı sütun, sır adlı sütun ve bytea dışarıda kalır; nedeni yazılır', () => {
    const k = teslimKarari(tablo('collections', [sutun('id', 'uuid'), sutun('title'), sutun('token'), sutun('token_hash', 'bytea', false), sutun('ip_hash'), sutun('user_agent'), sutun('visitor_key', 'bytea')]));
    assert.equal(k.dahil, true);
    assert.deepEqual(k.sutunlar, ['id', 'title']);
    assert.deepEqual(k.haric.map((h) => h.ad), ['token', 'token_hash', 'ip_hash', 'user_agent', 'visitor_key']);
    assert.ok(k.haric.every((h) => h.neden));
  });

  test('OTS-U04 · yalnız platform yöneticisinin okuduğu ya da politikası olmayan tablo teslim edilmez', () => {
    assert.equal(teslimKarari(tablo('platform_org_notes', [sutun('body')], { politikalar: ['is_super_admin()'] })).dahil, false);
    assert.equal(teslimKarari(tablo('kuyruk', [sutun('path')], { politikalar: [] })).dahil, false);
    assert.equal(teslimKarari(tablo('sayac', [sutun('n', 'int4', false)])).dahil, false);
    assert.equal(teslimKarari(tablo('x', [sutun('n')], { politikalar: ['(is_super_admin() OR has_org_permission(organization_id, \'a\'))'] })).dahil, true);
  });
});

describe('OTS-U · hedef ve bayrak korumaları', () => {
  test('OTS-U05 · yerel kurulum onaysız çalışır; uzak hedef tam ana makine adını ister', () => {
    assert.equal(hedefReddi(YEREL), null);
    assert.match(hedefReddi(UZAK), /--canli-onay=/);
    assert.ok(hedefReddi(UZAK, 'baska.supabase.co'));
    assert.equal(hedefReddi(UZAK, `${REF}.supabase.co`), null);
  });

  test('OTS-U06 · veritabanı ile depo adresi ayrı projedeyse onayla bile durur', () => {
    assert.ok(hedefReddi({ ...YEREL, DB_URL: UZAK.DB_URL }));
    assert.ok(hedefReddi({ ...UZAK, DB_URL: YEREL.DB_URL }, `${REF}.supabase.co`));
    assert.ok(hedefReddi({ ...UZAK, DB_URL: UZAK.DB_URL.replaceAll(REF, 'z'.repeat(20)) }, `${REF}.supabase.co`));
    assert.equal(hedefReddi({ ...UZAK, DB_URL: `postgresql://postgres.${REF}:gizli@aws-0.pooler.supabase.com:5432/postgres` }, `${REF}.supabase.co`), null);
    for (const ad of ['DB_URL', 'NEXT_PUBLIC_SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY']) assert.match(hedefReddi({ ...YEREL, [ad]: '' }), new RegExp(ad));
  });

  test('OTS-U14 · yerel muafiyet yalnız depodaki yerel yığınların veritabanı adresine tanınır', () => {
    assert.equal(hedefReddi({ ...YEREL, DB_URL: 'postgresql://postgres:postgres@localhost:55322/postgres' }), null);
    for (const vt of ['postgres:postgres@127.0.0.1:6543/postgres', 'postgres:baska@127.0.0.1:54322/postgres', `postgres.${REF}:postgres@127.0.0.1:54322/postgres`, 'postgres:postgres@127.0.0.1:54322/baska', 'postgres:postgres@127.0.0.1/postgres'])
      assert.match(hedefReddi({ ...YEREL, DB_URL: `postgresql://${vt}` }), /--canli-onay=/, vt);
  });

  test('OTS-U15 · yerel olmayan hedefte bağlantı şifreli olur; zayıf sslmode reddedilir', () => {
    assert.equal(pgOrtami(UZAK.DB_URL).PGSSLMODE, 'require');
    assert.equal(pgOrtami(YEREL.DB_URL).PGSSLMODE, undefined);
    assert.equal(pgOrtami(`${UZAK.DB_URL}?sslmode=verify-full`).PGSSLMODE, 'verify-full');
    for (const m of ['disable', 'allow', 'prefer', 'x']) assert.match(hedefReddi({ ...UZAK, DB_URL: `${UZAK.DB_URL}?sslmode=${m}` }, `${REF}.supabase.co`), /sslmode/, m);
  });

  test('OTS-U16 · veritabanı ile API ayrı kurulumsa fark bulunur', () => {
    const v = { varsayilan: { id: 'a', created_at: '2026-01-01T00:00:00.123456+00:00' }, sonKayit: { id: 5, created_at: '2026-01-02T00:00:00+00:00' } };
    assert.equal(kurulumFarki(v, structuredClone(v), true), null);
    assert.equal(kurulumFarki({ ...v, sonKayit: null }, { ...v, sonKayit: null }, true), null);
    assert.ok(kurulumFarki(v, { ...v, varsayilan: { ...v.varsayilan, id: 'b' } }, true));
    assert.ok(kurulumFarki(v, { ...v, varsayilan: { ...v.varsayilan, created_at: '2026-01-01T00:00:01+00:00' } }, true));
    assert.ok(kurulumFarki({ ...v, varsayilan: null }, { ...v, varsayilan: null }, true), 'okunamayan kimlik eşit sayılmaz');
    assert.ok(kurulumFarki(v, v, false), 'son işlem kaydı karşı tarafta yok');
  });

  test('OTS-U07 · tanınmayan, yinelenen, değersiz bayrak ve bozuk kimlik reddedilir', () => {
    const tanim = { 'kisa-ad': 'deger', kimlik: 'deger', 'gercekten-sil': 'anahtar' };
    const iyi = [`--kisa-ad=ornek`, `--kimlik=${KIMLIK}`];
    assert.deepEqual(bayraklar([...iyi, '--gercekten-sil'], tanim), { 'kisa-ad': 'ornek', kimlik: KIMLIK, 'gercekten-sil': true });
    for (const kotu of [['--sil'], ['ornek'], ['--gercekten-sil=evet'], ['--kisa-ad=ornek2']]) assert.throws(() => bayraklar([...iyi, ...kotu], tanim), kotu.join());
    for (const kotu of [[iyi[0]], [iyi[1]], ['--kisa-ad', iyi[1]], ['--kisa-ad=', iyi[1]], [iyi[0], '--kimlik=1'], ["--kisa-ad=a'b", iyi[1]]]) assert.throws(() => bayraklar(kotu, tanim), kotu.join());
  });

  test('OTS-U08 · parola komut satırına ya da çıktıya düşmez', () => {
    assert.deepEqual(pgOrtami('postgresql://kisi:p%40r@ornek.test:6543/vt?sslmode=require'), { PGHOST: 'ornek.test', PGPORT: '6543', PGUSER: 'kisi', PGPASSWORD: 'p@r', PGDATABASE: 'vt', PGSSLMODE: 'require' });
    assert.throws(() => pgOrtami('postgresql://a:b@ornek.test/vt?bilinmeyen=1'));
    const temiz = gizle('connection to server at "10.0.0.9", port 5432 failed for user "kisi" postgresql://a:gizli@x/y', { SUPABASE_SERVICE_ROLE_KEY: 'anahtar-degeri' });
    assert.doesNotMatch(`${temiz} ${gizle('x anahtar-degeri y', { SUPABASE_SERVICE_ROLE_KEY: 'anahtar-degeri' })}`, /10\.0\.0\.9|"kisi"|gizli@|anahtar-degeri/);
  });

  test('OTS-U09 · yedek beyanı: numara ve son 24 saat içinde tarih', () => {
    const simdi = new Date('2026-12-24T12:00:00Z');
    assert.equal(yedekReddi({ no: 'yedek-512', tarih: '2026-12-24T01:00:00Z', simdi }), null);
    assert.equal(yedekReddi({ no: 'a1', tarih: '2026-12-24T01:00:00Z', hazirlanma: '2026-12-24T00:59:00.000Z', simdi }), null);
    assert.match(yedekReddi({ no: 'a1', tarih: '2026-12-24T01:00:00Z', hazirlanma: '2026-12-24T01:01:00.000Z', simdi }), /paketten eski/);
    for (const y of [{}, { no: 'a1' }, { no: 'a1', tarih: 'dün' }, { no: 'a1', tarih: '2026-12-24' }, { no: 'a1', tarih: '2026-12-23T11:00:00Z' }, { no: 'a1', tarih: '2026-12-24T13:00:00Z' }, { tarih: '2026-12-24T01:00:00Z' }])
      assert.ok(yedekReddi({ ...y, simdi }), JSON.stringify(y));
  });
});

describe('OTS-U · paket doğrulaması', () => {
  const kok = mkdtempSync(path.join(tmpdir(), 'ofis-paket-'));
  after(() => rmSync(kok, { recursive: true, force: true }));
  const ozet = (x) => createHash('sha256').update(x).digest('hex');
  let n = 0;
  const kur = (degis = {}) => {
    const dir = path.join(kok, String(++n));
    mkdirSync(path.join(dir, 'tablolar'), { recursive: true });
    writeFileSync(path.join(dir, 'tablolar/a.csv'), 'veri');
    const icerik = { bicim: 'karays-ofis-teslim/1', hazirlanma: '2026-12-24T10:00:00.000Z', kaynak: '127.0.0.1:54321', ofis: { kimlik: KIMLIK, kisa_ad: 'ornek' }, tablolar: [], depo_dosyalari: [], ortak_dosyalar: [], eksik_dosyalar: [], paket_dosyalari: [{ yol: 'tablolar/a.csv', boyut: 4, sha256: ozet('veri') }], ...degis };
    const metin = JSON.stringify(icerik);
    writeFileSync(path.join(dir, 'icerik.json'), metin);
    writeFileSync(path.join(dir, 'icerik.json.sha256'), `${ozet(metin)}  icerik.json\n`);
    return dir;
  };
  const beklenen = { kimlik: KIMLIK, kisaAd: 'ornek', kaynak: '127.0.0.1:54321', simdi: new Date('2026-12-24T12:00:00Z') };

  test('OTS-U10 · sağlam ve taze paket geçer', async () => {
    assert.deepEqual((await paketDogrula(kur(), beklenen)).sorunlar, []);
  });

  test('OTS-U11 · eksik, bozuk, eski, gelecekten, başka ofisin ya da başka projenin paketi geçmez', async () => {
    const sorun = async (dir, b = beklenen) => (await paketDogrula(dir, b)).sorunlar.join(' ');
    assert.match(await sorun(path.join(kok, 'yok')), /icerik\.json/);
    const bozuk = kur();
    writeFileSync(path.join(bozuk, 'tablolar/a.csv'), 'verj');
    assert.match(await sorun(bozuk), /tablolar\/a\.csv/);
    const eksik = kur();
    rmSync(path.join(eksik, 'tablolar/a.csv'));
    assert.match(await sorun(eksik), /tablolar\/a\.csv/);
    const oynanmis = kur();
    writeFileSync(path.join(oynanmis, 'icerik.json'), '{}');
    assert.match(await sorun(oynanmis), /özet/);
    assert.match(await sorun(kur({ hazirlanma: '2026-12-23T11:00:00.000Z' })), /24 saat/);
    assert.match(await sorun(kur({ hazirlanma: '2026-12-25T11:00:00.000Z' })), /ileri/);
    assert.match(await sorun(kur(), { ...beklenen, kimlik: KIMLIK.replace(/^1/, '2') }), /ofis/);
    assert.match(await sorun(kur(), { ...beklenen, kisaAd: 'baska' }), /ofis/);
    assert.match(await sorun(kur(), { ...beklenen, kaynak: 'baska.test' }), /kaynak/);
    assert.match(await sorun(kur({ paket_dosyalari: [{ yol: '../disari', boyut: 1, sha256: 'x' }] })), /yol/);
    for (const k of ['paket_dosyalari', 'depo_dosyalari', 'ortak_dosyalar', 'eksik_dosyalar']) assert.match(await sorun(kur({ [k]: undefined })), /biçim/, k);
    // Depodan silinecek her dosyanın kopyası gerçekten pakette ve aynı içerikte olmalı
    const kayit = { kova: 'media', yol: 'a', boyut: 4, sha256: ozet('veri'), paket_yolu: 'tablolar/a.csv' };
    assert.equal(await sorun(kur({ depo_dosyalari: [kayit], ortak_dosyalar: [kayit] })), '');
    for (const liste of ['depo_dosyalari', 'ortak_dosyalar'])
      for (const degis of [{ paket_yolu: 'dosyalar/yok' }, { paket_yolu: undefined }, { sha256: ozet('x') }, { boyut: 5 }]) assert.match(await sorun(kur({ [liste]: [{ ...kayit, ...degis }] })), /pakette karşılığı yok/, JSON.stringify(degis));
  });
});

describe('OTS-U · saklanan ödeme bilgisi', () => {
  const KOLON = {
    organizations: ['id', 'slug', 'name', 'reference_prefix', 'status', 'created_at', 'yeni_alan'],
    subscription_payment_events: ['id', 'organization_id', 'subscription_id', 'provider', 'provider_event_id', 'status', 'period_end', 'amount', 'currency', 'applied', 'created_by', 'created_at', 'kind', 'occurred_at', 'payload_sha256', 'serbest_not'],
    org_billing_profiles: ['organization_id', 'legal_name', 'tax_kind', 'tax_number', 'tax_office', 'city', 'district', 'address_line', 'billing_email', 'updated_by', 'telefon'],
  };
  const kapsam = (kolon) => ({ kapsam: Object.entries(kolon).map(([ad, s]) => ({ ad, tur: ad === 'organizations' ? 'kok' : 'dogrudan', sutun: ad === 'organizations' ? 'id' : 'organization_id', sutunlar: s.map((x) => sutun(x)) })) });

  test('OTS-U17 · yalnız adı yazılan sütun kalır; yeni eklenen sütun kendiliğinden silinenlerdedir', () => {
    const t = Object.fromEntries(saklananTanimi(kapsam(KOLON), KIMLIK).map((x) => [x.tablo, x]));
    assert.deepEqual(Object.keys(t), ['organizations', 'subscription_payment_events', 'org_billing_profiles']);
    assert.deepEqual(t.organizations.kalanlar, ['id']);
    assert.deepEqual(t.organizations.giden, ['created_at', 'yeni_alan']);
    assert.deepEqual(t.subscription_payment_events.giden, ['subscription_id', 'created_by', 'payload_sha256', 'serbest_not']);
    assert.deepEqual(t.org_billing_profiles.giden, ['updated_by', 'telefon']);
    for (const x of Object.values(t)) {
      assert.equal(x.kalanlar.length + x.sabitler.length + x.giden.length, KOLON[x.tablo].length, x.tablo);
      assert.ok(x.kalanlar.every((c) => x.kalan[c]), 'her kalan sütunun nedeni yazılı');
    }
    assert.match(t.subscription_payment_events.kosul, /'succeeded'/);
    assert.doesNotMatch(t.subscription_payment_events.kosul, /failed|pending/);
    // Tutarı olmayan satır: "sil" seçilince koşuldan düşer; türü boş, tutarsız iptal kaydı hiç kalmaz
    const secim = saklananTanimi(kapsam(KOLON), KIMLIK, { tutarsiz: 'sil' }).find((x) => x.tablo === 'subscription_payment_events');
    assert.notEqual(secim.kosul, t.subscription_payment_events.kosul);
    assert.match(secim.kosul, /coalesce\(t\.amount, 0\) > 0\)?$/);
  });

  test('OTS-U19 · uzatma türü varsa: ücretsiz hiç kalmaz, havale seçimden bağımsız kalır, yalnız türsüz satır sorulur; geçerli değer son düzeltmedir', () => {
    const turlu = { ...KOLON, subscription_payment_events: [...KOLON.subscription_payment_events, 'extension_type', 'paid_on', 'document_no'] };
    const duzeltmeli = { ...turlu, subscription_extension_corrections: ['id', 'organization_id', 'event_id', 'seq', 'extension_type', 'amount', 'currency', 'paid_on', 'document_no', 'reason', 'created_by', 'created_at'] };
    for (const kolon of [turlu, duzeltmeli]) {
      const odeme = (tutarsiz) => saklananTanimi(kapsam(kolon), KIMLIK, { tutarsiz }).find((x) => x.tablo === 'subscription_payment_events');
      assert.match(odeme('sakla').kosul, /is distinct from 'free'$/);
      assert.match(odeme('sil').kosul, /= 'bank_transfer'/);
      assert.match(tutarsizKosulu(kapsam(kolon)), /is null/);
      assert.equal(/order by d\.seq desc limit 1/.test(odeme('sil').kosul), kolon === duzeltmeli, 'olmayan tablo sorgulanmaz');
      for (const c of ['amount', 'currency', 'paid_on', 'document_no', 'extension_type']) assert.ok(odeme('sakla').kalanlar.includes(c), c);
    }
    // Zincir ödeme satırıyla aynı koşulda, ondan sonra yazılır; düzelten kişi ve neden kalmaz
    const t = saklananTanimi(kapsam(duzeltmeli), KIMLIK);
    assert.deepEqual(t.map((x) => x.tablo), ['organizations', 'subscription_payment_events', 'subscription_extension_corrections', 'org_billing_profiles']);
    assert.deepEqual(t[2].giden, ['reason', 'created_by']);
    assert.match(t[2].kosul, /o\.id = t\.event_id and o\.organization_id = /);
    // İşlem kaydındaki tür kullanılmaz: tek kaynak ödeme satırı ve düzeltmeleridir
    assert.doesNotMatch(JSON.stringify(t), /audit_logs/);
    assert.doesNotMatch(tutarsizKosulu(kapsam(KOLON)), /extension_type/);
    assert.equal(silmeIzni(KIMLIK), `set local karays.ofis_silme = '${KIMLIK}';`);
  });

  test('OTS-U18 · eski şemada tür, zaman ve fatura tablosu olmadan da çalışır; ödeme tablosu yoksa saklanan yoktur', () => {
    const eski = { organizations: KOLON.organizations, subscription_payment_events: KOLON.subscription_payment_events.slice(0, 12) };
    const t = saklananTanimi(kapsam(eski), KIMLIK);
    assert.deepEqual(t.map((x) => x.tablo), ['organizations', 'subscription_payment_events']);
    assert.doesNotMatch(JSON.stringify(t.map((x) => [x.kosul, x.sabitler, x.kalanlar])), /kind|occurred_at|org_billing_profiles/);
    assert.deepEqual(saklananTanimi(kapsam({ organizations: KOLON.organizations }), KIMLIK), []);
    assert.equal(kabukAdi(KIMLIK), 'saklanan-111111111111');
    assert.match(kabukAdi(KIMLIK), /^[a-z0-9]+(-[a-z0-9]+)*$/);
  });
});

describe('OTS-U · betikler bağlantı kurmadan durur', () => {
  const kos = (ad, args, env) => spawnSync(process.execPath, [fileURLToPath(new URL(`../../scripts/${ad}.mjs`, import.meta.url)), ...args], { env: { PATH: process.env.PATH, ...env }, encoding: 'utf8' });
  test('OTS-U12 · uzak hedefte onay bayrağı yoksa 2 ile çıkar, sır yazmaz', () => {
    for (const [ad, ek] of [['ofis-teslim', [`--cikti=${path.join(tmpdir(), `ofis-yok-${process.pid}`)}`]], ['ofis-sil', []], ['ofis-sil', ['--gercekten-sil']], ['ofis-saklanan', ['--saklama-yili=10']], ['ofis-saklanan', ['--saklama-yili=10', '--gercekten-sil']]]) {
      const r = kos(ad, ['--kisa-ad=ornek', `--kimlik=${KIMLIK}`, ...ek], UZAK);
      assert.equal(r.status, 2, r.stderr);
      assert.match(r.stderr, /--canli-onay=/);
      assert.doesNotMatch(r.stdout + r.stderr, /gizli|imza/);
    }
  });

  test('OTS-U20 · tanınmayan --tutarsiz-odeme değeri hedefe bakılmadan, kuru çalışmada da en başta durur', () => {
    for (const env of [UZAK, YEREL])
      for (const ek of [[], ['--gercekten-sil'], ['--paket=/yok']]) {
        const r = kos('ofis-sil', ['--kisa-ad=ornek', `--kimlik=${KIMLIK}`, '--tutarsiz-odeme=evet', ...ek], env);
        assert.equal(r.status, 2, r.stderr);
        assert.match(r.stderr, /--tutarsiz-odeme=<sakla\|sil>/);
        assert.equal(r.stdout, '', 'başka hiçbir adıma geçilmedi');
      }
  });

  test('OTS-U13 · kısa ad ve kimlik birlikte yoksa; çıktı klasörü depo içindeyse durur', () => {
    assert.equal(kos('ofis-sil', ['--kisa-ad=ornek'], YEREL).status, 2);
    assert.equal(kos('ofis-teslim', [`--kimlik=${KIMLIK}`, `--cikti=${path.join(tmpdir(), `ofis-yok-${process.pid}`)}`], YEREL).status, 2);
    const r = kos('ofis-teslim', ['--kisa-ad=ornek', `--kimlik=${KIMLIK}`, `--cikti=${fileURLToPath(new URL('../../yedek', import.meta.url))}`], YEREL);
    assert.equal(r.status, 2);
    assert.match(r.stderr, /depo/);
  });
});

describe('OTS-U · okuma notu', () => {
  test('OTS-U22 · ofisin üyesi olmayan kişinin numarası bütün alanlarda boşalır; öteki değerler harfi harfine kalır', () => {
    const dis = '11111111-2222-4333-8444-555555555555';
    const uye = '99999999-2222-4333-8444-555555555555';
    const yabanci = new Set([dis]);
    const satir = `{"id": 9007199254740993, "yeni_sutun": "${dis}", "uye": "${uye}", "ic": {"kisi": "${dis}", "liste": ["${dis}", "${uye}"], "${dis}": 1}, "metin": "a:${dis} \\"${uye}\\"", "fiyat": 1.50}`;
    assert.equal(kimlikBosalt(satir, yabanci), `{"id": 9007199254740993, "yeni_sutun": null, "uye": "${uye}", "ic": {"kisi": null, "liste": [null, "${uye}"], "KARAYS": 1}, "metin": "a:KARAYS \\"${uye}\\"", "fiyat": 1.50}`);
    assert.equal(kimlikBosalt(satir, new Set()), satir);
    assert.doesNotThrow(() => JSON.parse(kimlikBosalt(satir, yabanci)));
    assert.equal(JSON.parse(kimlikBosalt(JSON.stringify({ n: `"${dis}"` }), yabanci)).n, '"KARAYS"');
    // Metin tırnak ve numarayla biterse ya da numarayla başlayıp tırnakla sürerse değer değil, metin sayılır
    for (const [not, beklenen] of [[`kayit "${dis}`, 'kayit "KARAYS'], [`"${dis}`, '"KARAYS'], [`kayit \\"${dis}`, 'kayit \\"KARAYS'], [`${dis}" kayit`, 'KARAYS" kayit'], [`kayit \\${dis}`, 'kayit \\KARAYS']])
      assert.deepEqual(JSON.parse(kimlikBosalt(JSON.stringify({ n: not, sonra: dis }), yabanci)), { n: beklenen, sonra: null });
  });

  test('OTS-U21 · kipte müşteriden söz etmez; kipsiz ofiste metin aynen', () => {
    assert.equal(gizlilikNotu(false), 'Bu klasör müşterilerinizin kişisel verilerini içerir. Güvenli bir yerde saklayın.');
    assert.equal(gizlilikNotu(true), 'Bu klasör ofisinizin kayıtlarını ve üyelerinizin kişisel verilerini içerir. Güvenli bir yerde saklayın.');
  });
});
