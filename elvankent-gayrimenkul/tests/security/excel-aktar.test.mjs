/**
 * EXS · Excel aktarımı (scripts/excel-aktar.mjs) yerel veritabanıyla, komut satırından. Dosyalar çalışma anında üretilir.
 *
 *   EXS-01  kuru çalışma hiçbir şey yazmaz; hatalı, eksik ve yinelenen satırları listeler; rapor BOM'lu ve formül korumalı
 *   EXS-02  korumalar: hatalı satır, yanlış ofis, kapalı ofis, paket sınırı, depo içine çıktı; hiçbir şey yazılmaz
 *   EXS-03  yazma: ilan taslak, KVKK alanı boş, yer listesi ve öteki ofis aynı; bildirim ve eşleşme üretilmez
 *   EXS-04  ikinci çalıştırma 0 yeni kayıt; panelde değişen ve çöpe atılan kayıt da yeniden yazılmaz
 *   EXS-05  geri alma yalnız değişmemiş kayıtları siler; yeniden çalıştırmak güvenli; başka ofisin dosyası reddedilir
 *   EXS-06  yarıda kesilen aktarımdan kayıt kalmaz
 *   EXS-07  aynı anda çalışan iki aktarım tek kopya üretir (CSV)
 *   EXS-08  paket sınırını veritabanı da uygular
 *   EXS-09  yalnız site ve ilan kipi: müşteri satırı ya da açık adres varsa hiçbir şey yazılmaz; adressiz ilan yazılır
 */
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeWorld, missing, ok, psql, service } from '../support/security-org.mjs';
import { csvYaz, ILAN_BASLIK, ilanSatiri, MUSTERI_BASLIK, musteriSatiri, xlsxYaz } from '../support/xlsx-yaz.mjs';

const W = makeWorld('excel');
const klasor = mkdtempSync(path.join(tmpdir(), 'excel-aktar-'));
const BETIK = fileURLToPath(new URL('../../scripts/excel-aktar.mjs', import.meta.url));
let A;
let B;
let yer;
let sayac = 0;

const baslat = (args) => spawn(process.execPath, [BETIK, ...args], { cwd: klasor, env: process.env });
const kos = (args) =>
  new Promise((resolve) => {
    const p = baslat(args);
    let cikti = '';
    for (const a of [p.stdout, p.stderr]) a.setEncoding('utf8').on('data', (d) => (cikti += d));
    p.on('close', (kod) => resolve({ kod, cikti }));
  });
const kimlikli = (o) => [`--kisa-ad=${o.slug}`, `--kimlik=${o.id}`];
const dosya = (icerik, uzanti = 'xlsx') => {
  const yol = path.join(klasor, `kaynak-${++sayac}.${uzanti}`);
  writeFileSync(yol, icerik);
  return yol;
};
const kitap = (ilanlar, musteriler) => dosya(xlsxYaz({ İlanlar: [ILAN_BASLIK, ...ilanlar], Müşteriler: [MUSTERI_BASLIK, ...musteriler] }));
const aktar = (o, yol, ...ek) => kos([`--dosya=${yol}`, ...kimlikli(o), ...ek]);
const islemDosyasi = (r) => /^İşlem dosyası[^:]*: (.+)$/m.exec(r.cikti)?.[1];

/** Bir koşula uyan bütün satırların tablo başına özeti; betiğin kendi kodunu kullanmaz */
const ozet = (tablolar, kosul) =>
  Object.fromEntries(psql(tablolar.map((t) => `select '${t}', count(*) || ':' || coalesce(md5(string_agg(md5(t::text), '' order by md5(t::text))), '') from public.${t} t where ${kosul};`).join('\n')).split('\n').map((s) => s.split('|')));
let ofisTablolari;
const ofisOzeti = (o) => ozet(ofisTablolari, `organization_id = '${o.id}'`);
const genelOzet = () => ozet(['cities', 'districts', 'neighborhoods', 'property_types', 'plans', 'location_data_log'], 'true');
const ilanlar = async (o) => ok(await service.from('properties').select('id, title, status, published_at, price, currency, deleted_at, district_id, neighborhood_id, reference_no').eq('organization_id', o.id).order('reference_no'));
const musteriler = async (o) => ok(await service.from('customers').select('*, customer_contacts(kind, value)').eq('organization_id', o.id).order('full_name'));

before(async () => {
  if (missing) return;
  await W.start();
  A = await W.org('a', { sahip: 'owner', danisman: 'agent' }, { plan_id: 'kurumsal' });
  B = await W.org('b', { sahip: 'owner' });
  for (const o of [A, B]) o.slug = ok(await service.from('organizations').select('slug').eq('id', o.id).single()).slug;
  ok(await service.from('profiles').update({ full_name: 'Işık Danışman' }).eq('id', A.u.danisman.id));
  const m = ok(await service.from('neighborhoods').select('name, districts(name, cities(name))').order('id').limit(1).single());
  yer = { İl: m.districts.cities.name, İlçe: m.districts.name, Mahalle: m.name };
  ofisTablolari = psql("select string_agg(c.table_name, ',' order by c.table_name) from information_schema.columns c join information_schema.tables t using (table_schema, table_name) where c.table_schema = 'public' and c.column_name = 'organization_id' and t.table_type = 'BASE TABLE'").split(',');
  assert.ok(ofisTablolari.length > 30);
  // Öteki ofis: aynı telefon ve aynı portföy numarası orada da var; iki ofis birbirini etkilememeli
  const r = await aktar(B, kitap([ilanSatiri('P-1', yer)], [musteriSatiri(1)]), '--yaz');
  assert.equal(r.kod, 0, r.cikti);
  // A'da her ilana uyan bir arama ölçütü: yayınlanan ilan eşleşme ve bildirim üretirdi
  const c = ok(await service.from('customers').insert({ organization_id: A.id, full_name: 'Elle Girilmiş', phone: '0555 999 00 01', assigned_to: A.u.danisman.id }).select('id').single());
  ok(await service.from('search_criteria').insert({ organization_id: A.id, customer_id: c.id, title: 'Her satılık', listing_type: 'sale', location_any: true, budget_any: true, m2_any: true }));
});
after(async () => {
  rmSync(klasor, { recursive: true, force: true });
  await W.stop();
});
const it = (ad, fn) => test(ad, async (t) => (missing ? t.skip('Supabase anahtarları ya da DB_URL tanımlı değil') : fn(t)));

describe('EXS Excel aktarımı', { concurrency: false }, () => {
  const ILK_ILAN = () => [ilanSatiri('P-1', yer), ilanSatiri('P-2', { ...yer, 'İlan Türü': 'Kiralık', Fiyat: '45.000', Mahalle: null }), ilanSatiri('P-3', yer), ilanSatiri('P-4', { ...yer, Fiyat: null })];
  const ILK_MUSTERI = () => [musteriSatiri(1, { 'Telefon 2': '0555 800 00 01', 'Sorumlu Danışman': 'Işık Danışman', 'İlk Kayıt Tarihi': new Date('2024-03-15T00:00:00Z') }), musteriSatiri(2, { 'E-posta': 'IKI@example.test', Not: "O'nun notu \\ $$ :degisken\nikinci satır" }), musteriSatiri(3)];
  let ilkIslem;

  it('EXS-01 kuru çalışma', async () => {
    const once = [ofisOzeti(A), ofisOzeti(B), genelOzet()];
    const yol = kitap(
      [ilanSatiri('P-1', yer), ilanSatiri('P-1', yer), ilanSatiri('=1+1', { ...yer, Fiyat: 'Görüşülür' }), ilanSatiri('P-9', { ...yer, Mahalle: 'Olmayan Mahalle' }), ilanSatiri('P-8', { ...yer, Durum: 'Satıldı' })],
      [musteriSatiri(1), musteriSatiri(2, { Telefon: '+90 555 700 00 01' }), musteriSatiri(3, { Telefon: null }), musteriSatiri(4, { Telefon: '0555 999 00 01' })],
    );
    const r = await aktar(A, yol);
    assert.equal(r.kod, 3, r.cikti);
    assert.match(r.cikti, /KURU ÇALIŞMA: hiçbir şey yazılmadı/);
    assert.match(r.cikti, /İlan: yazılacak 1 · hatalı 2 · dosyada yinelenen 1 · ofiste zaten var 0 · paket sınırını aşıyor 0 · atlandı 1/);
    assert.match(r.cikti, /Müşteri: yazılacak 1 · hatalı 1 · dosyada yinelenen 1 · ofiste zaten var 1/);
    assert.deepEqual([ofisOzeti(A), ofisOzeti(B), genelOzet()], once);
    const rapor = readFileSync(/^Rapor: (.+)$/m.exec(r.cikti)[1], 'utf8');
    assert.equal(rapor.charCodeAt(0), 0xfeff);
    assert.match(rapor, /^İlanlar;4;Hatalı;'=1\+1;Fiyat;/m);
    assert.match(rapor, /^İlanlar;5;Hatalı;P-9;Mahalle;/m);
    assert.match(rapor, /^Müşteriler;4;Hatalı;;Telefon;/m);
    assert.doesNotMatch(rapor, /Kurgusal Kişi|0555/);
  });

  it('EXS-02 korumalar', async () => {
    const sinir = ok(await service.from('plans').select('max_properties').eq('id', 'baslangic').single()).max_properties;
    const C = await W.org('c', { sahip: 'owner' }, { plan_id: 'baslangic' });
    C.slug = ok(await service.from('organizations').select('slug').eq('id', C.id).single()).slug;
    const once = [ofisOzeti(A), ofisOzeti(B), ofisOzeti(C)];
    const temiz = kitap([ilanSatiri('P-1', yer)], [musteriSatiri(50)]);
    const dolu = kitap(Array.from({ length: sinir + 1 }, (_, i) => ilanSatiri(`S-${i}`, yer)), []);
    const bozuk = kitap([ilanSatiri('P-1', yer), ilanSatiri('P-2', { ...yer, Fiyat: '?' })], []);
    const olgular = [
      [aktar(A, bozuk, '--yaz'), /1 hatalı satır var/],
      [aktar(C, dolu, '--yaz', '--hatalilari-atla'), /ilan sınırı aşılıyor: 1 ilana yer yok/],
      [kos([`--dosya=${temiz}`, `--kisa-ad=${B.slug}`, `--kimlik=${A.id}`, '--yaz']), /aynı ofisi göstermiyor/],
      [aktar(A, temiz, '--yaz', `--cikti=${path.dirname(BETIK)}`), /deponun içinde/],
    ];
    for (const [is, ileti] of olgular) {
      const r = await is;
      assert.equal(r.kod, 2, r.cikti);
      assert.match(r.cikti, ileti);
    }
    ok(await service.from('organizations').update({ status: 'suspended' }).eq('id', C.id));
    const r = await aktar(C, temiz, '--yaz');
    assert.equal(r.kod, 2);
    assert.match(r.cikti, /ofis etkin değil/);
    ok(await service.from('organizations').update({ status: 'active' }).eq('id', C.id));
    assert.deepEqual([ofisOzeti(A), ofisOzeti(B)], once.slice(0, 2));
    assert.equal((await ilanlar(C)).length + (await musteriler(C)).length, 0);
    assert.equal(readdirSync(klasor).filter((x) => x.startsWith(`aktarim-islem-${A.slug}`)).length, 0);
  });

  it('EXS-03 yazma', async () => {
    const once = [ofisOzeti(B), genelOzet()];
    const r = await aktar(A, kitap([...ILK_ILAN(), ilanSatiri('P-5', { ...yer, Fiyat: '?' })], ILK_MUSTERI()), '--yaz', '--hatalilari-atla');
    assert.equal(r.kod, 0, r.cikti);
    ilkIslem = islemDosyasi(r);
    const i = await ilanlar(A);
    assert.deepEqual(i.map((x) => [x.title, x.status, x.published_at, x.price, x.neighborhood_id !== null]), [
      ['Kurgusal satılık daire P-1', 'draft', null, 4500000, true],
      ['Kurgusal satılık daire P-2', 'draft', null, 45000, false],
      ['Kurgusal satılık daire P-3', 'draft', null, 4500000, true],
      ['Kurgusal satılık daire P-4', 'draft', null, null, true],
    ]);
    assert.ok(i.every((x) => /^[A-Z]+-\d{4}-\d{4}$/.test(x.reference_no) && x.district_id));
    assert.equal(ok(await service.from('property_locations').select('address').eq('property_id', i[0].id).single()).address, 'Kurgu Sk. No:P-1');
    const m = (await musteriler(A)).filter((x) => x.full_name.startsWith('Kurgusal'));
    assert.deepEqual(m.map((x) => [x.kvkk_consent_at, x.marketing_consent_at, x.created_by, x.source]), Array(3).fill([null, null, null, 'manual']));
    assert.deepEqual([m[0].assigned_to, m[0].customer_contacts, Date.parse(m[0].created_at)], [A.u.danisman.id, [{ kind: 'phone', value: '0555 800 00 01' }], Date.parse('2024-03-15T00:00:00+03:00')]);
    assert.deepEqual([m[1].email, m[1].notes, m[1].assigned_to], ['iki@example.test', "O'nun notu \\ $$ :degisken\nikinci satır", null]);
    for (const t of ['notifications', 'notification_deliveries', 'match_events', 'tasks', 'leads']) assert.equal(ok(await service.from(t).select('*').eq('organization_id', A.id)).length, 0, t);
    assert.deepEqual([ofisOzeti(B), genelOzet()], once);
    // Rastgele kimlik ve özetler çıkarılır: onaltılık dizide "0555" rastlantıyla geçebilir
    assert.doesNotMatch(readFileSync(ilkIslem, 'utf8').replace(/[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}|\b[0-9a-f]{32,}\b|exceltest-[0-9a-f]{6}/g, ''), /Kurgusal|0555|example/, 'işlem dosyasında kişisel veri yok');
  });

  it('EXS-04 ikinci çalıştırma', async () => {
    const [m] = (await musteriler(A)).filter((x) => x.full_name === 'Kurgusal Kişi 1');
    ok(await service.from('customers').update({ phone: '0555 123 45 67', full_name: 'Adı Değişti' }).eq('id', m.id));
    ok(await service.from('properties').update({ deleted_at: new Date().toISOString() }).eq('id', (await ilanlar(A))[2].id));
    const once = ofisOzeti(A);
    const r = await aktar(A, kitap(ILK_ILAN(), ILK_MUSTERI()), '--yaz');
    assert.equal(r.kod, 0, r.cikti);
    assert.match(r.cikti, /Yeni kayıt yok: 0 ilan, 0 müşteri yazıldı/);
    assert.match(r.cikti, /İlan: yazılacak 0 .* ofiste zaten var 4/);
    assert.deepEqual(ofisOzeti(A), once);
  });

  it('EXS-05 geri alma', async () => {
    // Dokunulanlar: 1. müşteri ve 3. ilan (EXS-04), 2. ilanın yalnız adresi, 2. müşteriye bağlanan talep. Kalanlar: P-1, P-4, 3. müşteri
    const i = await ilanlar(A);
    ok(await service.from('property_locations').update({ address: 'Panelde düzeltildi' }).eq('property_id', i[1].id));
    const m2 = (await musteriler(A)).find((x) => x.full_name === 'Kurgusal Kişi 2');
    ok(await service.from('leads').insert({ organization_id: A.id, customer_id: m2.id, message: 'yeni talep' }));
    const oteki = [ofisOzeti(B), genelOzet()];
    const once = ofisOzeti(A);
    const geri = (o, ...ek) => kos([`--geri-al=${ilkIslem}`, ...kimlikli(o), ...ek]);
    const yanlis = await geri(B, '--yaz');
    assert.equal(yanlis.kod, 2);
    assert.match(yanlis.cikti, /başka bir ofisin/);
    const kuru = await geri(A);
    assert.equal(kuru.kod, 0, kuru.cikti);
    assert.match(kuru.cikti, /İlan: silinecek 2 · değiştiği için bırakılan 2/);
    assert.deepEqual(ofisOzeti(A), once, 'kuru geri alma silmez');
    const r = await geri(A, '--yaz');
    assert.equal(r.kod, 0, r.cikti);
    assert.match(r.cikti, /İlan: silinen 2 · değiştiği için bırakılan 2 · zaten olmayan 0/);
    assert.match(r.cikti, /Müşteri: silinen 1 · değiştiği için bırakılan 2 · zaten olmayan 0/);
    assert.deepEqual((await ilanlar(A)).map((x) => x.id), [i[1].id, i[2].id]);
    assert.deepEqual((await musteriler(A)).map((x) => x.full_name).sort(), ['Adı Değişti', 'Elle Girilmiş', 'Kurgusal Kişi 2']);
    const tekrar = await geri(A, '--yaz');
    assert.match(tekrar.cikti, /İlan: silinen 0 · değiştiği için bırakılan 2 · zaten olmayan 2/);
    assert.deepEqual([ofisOzeti(B), genelOzet()], oteki);
    // Geri alınan satırlar yeniden aktarılabilir; bırakılanlar kopyalanmaz
    const yine = await aktar(A, kitap(ILK_ILAN(), ILK_MUSTERI()), '--yaz');
    assert.match(yine.cikti, /✓ 2 ilan \(taslak\) ve 1 müşteri yazıldı/);
  });

  it('EXS-06 yarıda kesilen aktarım', async () => {
    const once = ofisOzeti(A);
    // İlanlar yazıldıktan sonra betik ikinci telefon tablosunda bekletilir ve orada öldürülür
    const kilit = spawn('psql', [process.env.DB_URL, '-X', '-q', '-A', '-t', '-v', 'ON_ERROR_STOP=1']);
    const kilitlendi = new Promise((resolve) => kilit.stdout.once('data', resolve));
    kilit.stdin.write('begin; lock table public.customer_contacts in access exclusive mode; select 1;\n');
    await kilitlendi;
    const p = baslat([`--dosya=${kitap([ilanSatiri('K-1', yer)], [musteriSatiri(60, { 'Telefon 2': '0555 800 00 60' })])}`, ...kimlikli(A), '--yaz']);
    const bekleyen = () => Number(psql("select count(*) from pg_stat_activity where application_name = 'karays-excel-aktar' and wait_event_type = 'Lock' and query like 'insert into public.customer_contacts%'"));
    const son = Date.now() + 30_000;
    while (!bekleyen()) assert.ok(Date.now() < son && p.exitCode === null, 'betik kilitte beklemedi');
    const oldu = new Promise((resolve) => p.on('close', resolve));
    p.kill('SIGKILL');
    await oldu;
    kilit.stdin.end('rollback;\n');
    await new Promise((resolve) => kilit.on('close', resolve));
    while (Number(psql("select count(*) from pg_stat_activity where application_name = 'karays-excel-aktar'"))) assert.ok(Date.now() < son, 'oturum kapanmadı');
    assert.deepEqual(ofisOzeti(A), once);
  });

  it('EXS-07 aynı anda iki aktarım', async () => {
    const [i, m] = [dosya(csvYaz([ILAN_BASLIK, ilanSatiri('C-1', yer), ilanSatiri('C-2', yer)]), 'csv'), dosya(csvYaz([MUSTERI_BASLIK, musteriSatiri(70), musteriSatiri(71)]), 'csv')];
    const once = [(await ilanlar(A)).length, (await musteriler(A)).length];
    const r = await Promise.all([1, 2].map(() => kos([`--ilanlar=${i}`, `--musteriler=${m}`, ...kimlikli(A), '--yaz'])));
    assert.deepEqual(r.map((x) => x.kod), [0, 0], r.map((x) => x.cikti).join('\n'));
    assert.equal(r.filter((x) => /✓ 2 ilan \(taslak\) ve 2 müşteri/.test(x.cikti)).length, 1);
    assert.deepEqual([(await ilanlar(A)).length, (await musteriler(A)).length], [once[0] + 2, once[1] + 2]);
  });

  it('EXS-08 paket sınırını veritabanı da uygular', () => {
    // Betiğin sayımı ile yazması arasında panelden ilan eklenirse son söz tetikleyicidedir: betik onu kapatmaz ve atlatmaz
    const betik = readFileSync(BETIK, 'utf8');
    assert.doesNotMatch(betik, /disable trigger|session_replication_role|set local role/i);
    const sonuc = psql(`
      begin;
      update public.subscriptions set plan_id = 'baslangic' where organization_id = '${A.id}';
      do $$ declare v int; t record;
      begin
        select max_properties into v from public.plans where id = 'baslangic';
        select id, category into t from public.property_types order by id limit 1;
        insert into public.properties (organization_id, title, listing_type, property_type_id, category, slug, reference_no, status)
          select '${A.id}', 'Sınır sınaması', 'sale', t.id, t.category, '', '', 'draft' from generate_series(1, v + 1);
        raise exception 'sınır uygulanmadı';
      exception when sqlstate 'P0001' then
        if sqlerrm <> 'plan_limit_properties' then raise; end if;
      end $$;
      select 'durdu';
      rollback;`);
    assert.equal(sonuc, 'durdu');
  });

  it('EXS-09 yalnız site ve ilan kipi', async () => {
    const D = await W.org('kip', { sahip: 'owner' }, { plan_id: 'kurumsal' });
    D.slug = ok(await service.from('organizations').select('slug').eq('id', D.id).single()).slug;
    ok(await service.from('org_feature_grants').insert({ organization_id: D.id, feature_key: 'org.site_only', enabled: true, reason: 'Excel testi' }));
    const adressiz = { ...yer, 'Açık Adres (gizli)': null };
    for (const [ad, yol, neden] of [
      ['müşteri satırı', kitap([ilanSatiri('K-1', adressiz)], [musteriSatiri(80)]), /müşteri aktarılamaz/],
      ['açık adres', kitap([ilanSatiri('K-1', yer)], []), /açık adres kaydedilmez, 1 ilanda/],
    ]) {
      const kuru = await aktar(D, yol);
      assert.equal(kuru.kod, 3, `${ad}: ${kuru.cikti}`);
      assert.match(kuru.cikti, neden);
      const r = await aktar(D, yol, '--yaz');
      assert.equal(r.kod, 2, `${ad}: ${r.cikti}`);
      assert.match(r.cikti, neden);
      assert.equal((await ilanlar(D)).length + (await musteriler(D)).length, 0, ad);
    }
    // Şablonun boş müşteri sayfası engel değildir; ilan taslak yazılır
    const r = await aktar(D, kitap([ilanSatiri('K-1', adressiz)], []), '--yaz');
    assert.equal(r.kod, 0, r.cikti);
    assert.equal((await ilanlar(D)).length, 1);
    assert.equal((await musteriler(D)).length, 0);
  });
});
