/**
 * EXK · Excel aktarımının okuyucusu ve kuralları (scripts/excel-oku.mjs, excel-kurallar.mjs, excel-aktar.mjs › korumalar).
 * Veritabanıyla çalışan yarısı: tests/security/excel-aktar.test.mjs
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bayraklar, gizle, hedefReddi } from '../../scripts/excel-aktar.mjs';
import { basliklar, fiyat, ilanKimligi, musteriKimligi, planla, raporSatirlari, tamSayi, tarihOku } from '../../scripts/excel-kurallar.mjs';
import { csvOku, seriTarih, SINIR, tarihBicimi, xlsxOku, xml } from '../../scripts/excel-oku.mjs';
import { csvYaz, ILAN_BASLIK, ilanSatiri, MUSTERI_BASLIK, musteriSatiri, xlsxYaz, zipYaz } from '../support/xlsx-yaz.mjs';

const OFIS = '11111111-1111-4111-8111-111111111111';
const SIMDI = new Date('2026-06-15T12:00:00Z');
const durumu = (d = {}) => ({
  ofis: { id: OFIS },
  paket: { sinir: 300, kullanilan: 0 },
  tipler: [{ id: 1, slug: 'daire', name: 'Daire', category: 'konut' }, { id: 6, slug: 'dukkan', name: 'Dükkan / Mağaza', category: 'ticari' }],
  iller: [{ id: 6, slug: 'ankara', name: 'Ankara' }],
  ilceler: [{ id: 60, city_id: 6, slug: 'etimesgut', name: 'Etimesgut' }, { id: 61, city_id: 7, slug: 'sincan', name: 'Sincan' }],
  mahalleler: [{ id: 600, district_id: 60, slug: 'elvankent', name: 'Elvankent' }],
  uyeler: [{ id: 'u1', ad: 'Işıl Danışman' }, { id: 'u2', ad: 'Aynı Ad' }, { id: 'u3', ad: 'aynı ad' }],
  ilanlar: [],
  musteriler: [],
  kisiselVeriSilinen: [],
  ...d,
});
const oku = (satirlar, baslik) => xlsxOku(xlsxYaz({ S: [baslik, ...satirlar] }))[0].satirlar();
const ilanlar = (satirlar, d, secim) => planla({ ilan: oku(satirlar, ILAN_BASLIK) }, durumu(d), { simdi: SIMDI, ...secim });
const musteriler = (satirlar, d, baslik = MUSTERI_BASLIK) => planla({ musteri: oku(satirlar, baslik) }, durumu(d), { simdi: SIMDI });
const M = (v) => ({ t: 'metin', v });
const S = (v) => ({ t: 'sayi', v });

describe('EXK okuyucu', () => {
  test('EXK-01 xlsx: metin, sayı, tarih, ortak metin, boş satır, Türkçe harf; satır numarası Excel\'deki', () => {
    for (const ortakMetin of [false, true]) {
      const [a, b] = xlsxOku(xlsxYaz({ 'İlanlar': [['Şöğüç <&>'], [null], [4500000.5, new Date('2024-02-29'), { ham: '<v>45</v>', stil: 2 }]], 'Müşteriler': [['x']] }, { ortakMetin }));
      assert.deepEqual([a.ad, b.ad], ['İlanlar', 'Müşteriler']);
      const s = a.satirlar();
      assert.deepEqual(s.map((x) => x.no), [1, 3]);
      assert.deepEqual([...s[0].hucreler], [[0, M('Şöğüç <&>')]]);
      assert.deepEqual([...s[1].hucreler.values()], [S(4500000.5), { t: 'tarih', v: '2024-02-29' }, S(45)]);
    }
  });

  test('EXK-02 xlsx: formül çalıştırılmaz, kayıtlı sonucu da alınmaz; Excel hatası ve doğru/yanlış hata olur', () => {
    const h = [...xlsxOku(xlsxYaz({ S: [[{ ham: '<f>1+1</f><v>2</v>' }, { ham: '<v>#N/A</v>', tip: 'e' }, { ham: '<v>1</v>', tip: 'b' }]] }))[0].satirlar()[0].hucreler.values()];
    assert.deepEqual(h.map((x) => x.t), ['hata', 'hata', 'hata']);
    assert.match(h[0].v, /formül/);
  });

  test('EXK-03 xlsx: varlık tanımı, sıkışma bombası, bozuk ve birleştirilmiş dosya reddedilir', () => {
    const kitap = (x) => ({ parcalar: { 'xl/workbook.xml': x } });
    assert.throws(() => xlsxOku(xlsxYaz({ S: [['a']] }, kitap('<!DOCTYPE x [<!ENTITY a "b">]><workbook/>'))), /varlık tanımı/);
    assert.throws(() => [...xml('<a>&gizli;</a>')], /XML varlığı/);
    assert.throws(() => xlsxOku(zipYaz([{ ad: 'xl/_rels/workbook.xml.rels', icerik: Buffer.alloc(61 << 20) }])), /çok büyük/);
    assert.throws(() => xlsxOku(zipYaz([{ ad: 'xl/_rels/workbook.xml.rels', icerik: Buffer.alloc(1 << 20), boy: 10 }])), /bozuk/, 'başlıkta küçük yazılmış boyut');
    assert.throws(() => xlsxOku(Buffer.from('xlsx değil')), /geçerli bir \.xlsx değil/);
    assert.throws(() => xlsxOku(xlsxYaz({ S: [['a']] }, { ek: '<mergeCells><mergeCell ref="A1:B1"/></mergeCells>' }))[0].satirlar(), /birleştirilmiş/);
  });

  test('EXK-29 hücre uzunluğu sınırı ve bozuk uzun etikette hızlı hata', () => {
    const uzun = 'x'.repeat(SINIR.hucre + 1);
    for (const s of [xlsxOku(xlsxYaz({ S: [[uzun]] }))[0].satirlar(), xlsxOku(xlsxYaz({ S: [[uzun]] }, { ortakMetin: true }))[0].satirlar(), csvOku(Buffer.from(uzun))]) {
      const h = s[0].hucreler.get(0);
      assert.equal(h.t, 'hata');
      assert.match(h.v, /çok uzun/);
    }
    assert.equal(csvOku(Buffer.from('x'.repeat(SINIR.hucre)))[0].hucreler.get(0).t, 'metin');
    // Eşittirsiz uzun etiket karesel aranırsa bu iş onlarca saniye işlemci süresi ister; doğrusal hâli milisaniyelerdir
    const sure = (n) => {
      const t = process.cpuUsage();
      for (let i = 0; i < 20; i++) assert.throws(() => [...xml(`<a ${'b'.repeat(n)}>`)], /bozuk/);
      const g = process.cpuUsage(t);
      return g.user + g.system;
    };
    sure(60_000);
    assert.ok(sure(60_000) < 2_000_000, 'bozuk etiket yavaş çözülüyor');
    assert.throws(() => [...xml(`<a b="${'c'.repeat(70_000)}">`)], /çok uzun/);
    assert.throws(() => tarihBicimi(164, '['.repeat(300)), /bozuk/);
  });

  test('EXK-04 tarih biçimi ve seri numarası', () => {
    for (const [no, kod, beklenen] of [[14, undefined, true], [0, undefined, false], [4, undefined, false], [164, 'yyyy-mm-dd', true], [165, '#,##0.00 "gün"', false], [166, '[Red]0', false], [167, '[$-41F]d mmmm yyyy', true], [168, 'General', false], [49, '@', false]]) {
      assert.equal(tarihBicimi(no, kod), beklenen, `${no} ${kod}`);
    }
    assert.equal(seriTarih(45351), '2024-02-29');
    assert.equal(seriTarih(45351 - 1462, true), '2024-02-29');
    assert.equal(seriTarih(0.5), null);
  });

  test('EXK-05 csv: BOM, iki ayraç, tırnak içinde ayraç ve satır sonu; UTF-8 olmayan dosya reddedilir', () => {
    const duz = (b) => csvOku(b).map((s) => [s.no, ...[...s.hucreler].map(([i, h]) => `${i}:${h.v}`)]);
    assert.deepEqual(duz(csvYaz([['a', 'b'], ['x;"y"', null], ['iki\nsatır', 'z'], [null, null], ['son', null]])), [[1, '0:a', '1:b'], [2, '0:x;"y"'], [3, '0:iki\nsatır', '1:z'], [5, '0:son']]);
    assert.deepEqual(duz(Buffer.from('a,b\n1,"2,3"')), [[1, '0:a', '1:b'], [2, '0:1', '1:2,3']]);
    assert.throws(() => csvOku(Buffer.from([0x61, 0x3b, 0xfe, 0x0a])), /UTF-8 değil/);
    assert.throws(() => csvOku(Buffer.from('a;"b')), /tırnak kapanmamış/);
  });
});

describe('EXK değerler', () => {
  test('EXK-06 fiyat: açık yazım okunur; küsurat, kısaltma ve olamayacak kadar küçük değer hatadır, değer tahmin edilmez', () => {
    for (const [h, v] of [[S(4500000), 4500000], [M('4500000'), 4500000], [M('4.500.000'), 4500000], [M('4.500.000 TL'), 4500000], [M('4.500.000,00 ₺'), 4500000], [M('4500000.00'), 4500000], [S(1000), 1000]]) assert.equal(fiyat(h, 'TRY').v, v, h.v);
    for (const h of ['4,5 milyon', '4.5', '3,5', '4,500,000', '45,000', '1.2345', '4500 USD', 'Görüşülür', '4-5', '0', '-5', '4 500 000', '45000,50', '1.000.00', '45', '999', '45,00'].map(M).concat(S(0), S(-1), S(1.005), S(3.5), S(1500.5), S(4500000.5), S(45), S(999), { t: 'tarih', v: '2024-01-01' })) {
      for (const tur of ['sale', 'rent']) assert.ok(fiyat(h, 'TRY', tur).hata, String(h.v));
    }
    assert.match(fiyat(M('45.000'), 'TRY', 'rent').uyari, /45000 olarak okundu/, 'binlik nokta raporda görünür');
    assert.match(fiyat(S(45), 'TRY', 'rent').hata, /Excel.*noktayı ondalık/);
    assert.match(fiyat(S(3.5), 'TRY', 'sale').hata, /milyon/);
    for (const x of [fiyat(S(45), 'TRY'), fiyat(S(3.5), 'TRY')]) assert.doesNotMatch(x.hata, /45000|45\.000|3500000|3\.500\.000/, 'değer önerilmez');
    // Alt sınır 1.000; yalnız dövizle kirada 100
    assert.equal(fiyat(S(450), 'EUR', 'rent').v, 450);
    for (const [h, birim, tur] of [[S(99), 'EUR', 'rent'], [S(450), 'EUR', 'sale'], [S(450), 'TRY', 'rent']]) assert.ok(fiyat(h, birim, tur).hata);
    assert.match(fiyat(S(99999), 'TRY', 'sale').uyari, /satılık için çok düşük/);
    for (const r of [fiyat(S(100000), 'TRY', 'sale'), fiyat(S(20000), 'TRY', 'rent'), fiyat(S(50000), 'USD', 'sale')]) assert.equal(r.uyari, undefined);
  });

  test('EXK-07 tam sayı: aralık, ondalık ve binlik nokta hatadır; m² eki yalnız alanda', () => {
    const m2 = /\s*(m2|m²)$/i;
    assert.equal(tamSayi(M('145 m²'), m2).v, 145);
    assert.equal(tamSayi(S(145), m2).v, 145);
    for (const h of [M('145 m²'), M('5-10'), M('1.250'), M('12,5'), S(12.5), S(1.25), S(-3), M('beş'), M(`1${' '.repeat(30000)}x`)]) assert.ok(tamSayi(h).hata, String(h.v));
  });

  test('EXK-08 tarih: gün/ay sırası belirsizse, ileriyse ya da yoksa hata', () => {
    const bugun = '2026-06-15';
    for (const [v, b] of [['15.03.2024', '2024-03-15'], ['5.3.2024', '2024-03-05'], ['2024-03-15', '2024-03-15'], ['15/03/2024', '2024-03-15'], ['5 Ağustos 2024', '2024-08-05'], ['15.06.2026', bugun]]) assert.equal(tarihOku(M(v), bugun).v, b);
    for (const v of ['03/04/2024', '16.06.2026', '31.02.2024', '15.13.2024', 'dün', '2024', '01.01.1900']) assert.ok(tarihOku(M(v), bugun).hata, v);
    assert.ok(tarihOku(S(45351), bugun).hata);
  });
});

describe('EXK ilan', () => {
  test('EXK-09 geçerli satır: uygulamanın alanlarına çevrilir; durum kayda girmez', () => {
    const p = ilanlar([ilanSatiri('p-1', { Mahalle: 'elvankent Mah.', 'Oda Sayısı': '3 + 1', 'Salon Sayısı': null, Kat: 'Bahçe', 'Para Birimi': 'TL' })]);
    assert.deepEqual(p.satirlar[0].hatalar, []);
    const { id, ...k } = p.satirlar[0].kayit;
    assert.match(id, /^[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    assert.deepEqual(k, { title: 'Kurgusal satılık daire p-1', description: 'Güney cepheli, geniş salonlu kurgusal daire. Ulaşıma ve çarşıya yakın.', price: 4500000, gross_m2: 145, net_m2: 120, room_count: 3, living_room_count: 1, building_age: 5, floor: 'bahce', total_floors: 8, listing_type: 'sale', property_type_id: 1, category: 'konut', currency: 'TRY', city_id: 6, district_id: 60, neighborhood_id: 600, address: 'Kurgu Sk. No:p-1' });
    assert.equal(p.sayilar.ilan.yeni, 1);
  });

  test('EXK-09b köy, aynı adlı mahalle ve semt: yazılan tür belirler, belirsiz ad hata verir', () => {
    const yerler = {
      mahalleler: [{ id: 1, district_id: 60, slug: 'ova-koy', name: 'Ova', kind: 'koy' }, { id: 2, district_id: 60, slug: 'ova-besni', name: 'Ova (Besni)', kind: 'mahalle' }, { id: 3, district_id: 60, slug: 'dere', name: 'Dere', kind: 'koy' }, { id: 4, district_id: 60, slug: 'elvan', name: 'Elvan', kind: 'mahalle' }, { id: 5, district_id: 60, slug: 'altay', name: 'Altay', kind: 'mahalle' }, { id: 6, district_id: 60, slug: 'orta-koy', name: 'Orta Köy', kind: 'mahalle' }, { id: 7, district_id: 60, slug: 'yeni', name: 'Yeni', kind: 'mahalle' }, { id: 8, district_id: 60, slug: 'yeni-mahalle', name: 'Yeni Mahalle', kind: 'mahalle' }],
      semtler: [{ neighborhood_id: 4, slug: 'elvankent' }, { neighborhood_id: 4, slug: 'genis-semt' }, { neighborhood_id: 5, slug: 'genis-semt' }],
    };
    const bul = (Mahalle) => {
      const s = ilanlar([ilanSatiri('p-1', { Mahalle })], yerler).satirlar[0];
      return s.kayit?.neighborhood_id ?? s.hatalar.map((h) => /yok|birden çok/.exec(JSON.stringify(h))?.[0])[0];
    };
    assert.deepEqual(['Ova Mahallesi', 'Ova Köyü', 'Ova', 'Dere Mah.', 'Dere', 'Elvankent', 'Geniş Semt', 'Orta Mahallesi', 'Orta Köyü', 'Yeni', 'Yeni Mahalle'].map(bul), [2, 1, 'birden çok', 'yok', 3, 4, 'birden çok', 'yok', 6, 7, 8]);
  });

  test('EXK-10 her hata kendi satır numarası ve sütunuyla listelenir', () => {
    const olgular = [
      [{ 'Portföy No': null }, 'Portföy No', /boş/], [{ 'İlan Türü': 'Devren' }, 'İlan Türü', /listede yok/], [{ 'Emlak Tipi': 'Dükkan' }, null], [{ 'Emlak Tipi': 'Arsa' }, 'Emlak Tipi', /listede yok/],
      [{ Başlık: 'ab' }, 'Başlık', /en az 3/], [{ Başlık: 'x'.repeat(121) }, 'Başlık', /en fazla 120/], [{ Fiyat: 'Görüşülür' }, 'Fiyat', /okunamadı/], [{ 'Para Birimi': null }, 'Para Birimi', /boş/], [{ 'Para Birimi': 'GBP' }, 'Para Birimi', /listede yok/],
      [{ İl: 'Ankra' }, 'İl', /yer listesinde yok/], [{ İlçe: 'Merkez' }, 'İlçe', /ilçe listesinde yok/], [{ İlçe: 'Sincan' }, 'İlçe', /bu ilin/], [{ Mahalle: 'Elvenkent' }, 'Mahalle', /mahalle listesinde yok/], [{ İl: null }, 'İl', /boş, ama/],
      [{ 'Brüt m²': 0 }, 'Brüt m²', /10 m²'den küçük/], [{ 'Bina Yaşı': '5-10' }, 'Bina Yaşı', /tek bir tam sayı/], [{ 'Oda Sayısı': '3+1', 'Salon Sayısı': 2 }, 'Salon Sayısı', /aynı değil/], [{ Kat: '-1' }, 'Kat', /listede yok/], [{ Kat: '0' }, 'Kat', /Zemin/], [{ Durum: null }, 'Durum', /boş/],
      [{ Açıklama: { ham: '<f>A1</f><v>9</v>' } }, 'Açıklama', /formül/],
    ];
    const p = ilanlar(olgular.map(([d], i) => ilanSatiri(`P-${i}`, d)));
    olgular.forEach(([d, sutun, neden], i) => {
      const s = p.satirlar[i];
      assert.equal(s.no, i + 2);
      if (!sutun) return assert.equal(s.sonuc, 'yeni', JSON.stringify(d));
      assert.equal(s.sonuc, 'hata', JSON.stringify(d));
      assert.deepEqual(s.hatalar.map((x) => x.sutun), [sutun], JSON.stringify(s.hatalar));
      assert.match(s.hatalar[0].m, neden);
    });
  });

  test('EXK-11 mahallesiz ilan yalnız açık bayrakla; boş fiyat ve yer uyarıdır', () => {
    const satir = ilanSatiri('P-1', { Mahalle: 'Yok Mahallesi' });
    assert.equal(ilanlar([satir]).satirlar[0].sonuc, 'hata');
    const [s] = ilanlar([satir], {}, { mahallesizKabul: true }).satirlar;
    assert.deepEqual([s.sonuc, s.kayit.district_id, s.kayit.neighborhood_id], ['yeni', 60, null]);
    assert.match(s.uyarilar[0].m, /mahallesiz yazılır/);
    assert.equal(ilanlar([ilanSatiri('P-1', { İlçe: 'Yok' })], {}, { mahallesizKabul: true }).satirlar[0].sonuc, 'hata', 'bayrak ilçeyi kapsamaz');
    const [b] = ilanlar([ilanSatiri('P-1', { Fiyat: null, İl: null, İlçe: null })]).satirlar;
    assert.deepEqual([b.sonuc, b.kayit.price, b.kayit.city_id, b.uyarilar.map((x) => x.sutun)], ['yeni', null, null, ['İl', 'Fiyat']]);
  });

  test('EXK-27 binlik noktası ondalık sayılmış m² ve öteki sayılar sessizce geçmez', () => {
    const bir = (d) => ilanlar([ilanSatiri('P-1', d)]).satirlar[0];
    // "1.250" → 1,25 ve "5.000" → 5: ilki tam sayı değil, ikincisi alan olamayacak kadar küçük
    for (const d of [{ 'Brüt m²': 1.25 }, { 'Brüt m²': 5, 'Net m²': null }, { 'Net m²': 9 }, { 'Oda Sayısı': 3.1 }, { 'Salon Sayısı': 1.5 }, { 'Bina Yaşı': 2015 }, { 'Kat Sayısı': 8.5 }, { Kat: 3.5 }]) assert.equal(bir(d).sonuc, 'hata', JSON.stringify(d));
    assert.match(bir({ 'Brüt m²': 5 }).hatalar[0].m, /10 m².*Excel/);
    const arsa = ilanlar([ilanSatiri('P-1', { 'Emlak Tipi': 'Tarla', 'Brüt m²': 25, 'Net m²': null })], { tipler: [{ id: 13, slug: 'tarla', name: 'Tarla', category: 'arsa' }] }).satirlar[0];
    assert.equal(arsa.sonuc, 'yeni');
    assert.ok(arsa.uyarilar.some((x) => x.sutun === 'Brüt m²' && /arsa için çok küçük/.test(x.m)));
    assert.ok(basliklar('ilan', oku([], [...ILAN_BASLIK, 'Aidat', 'Depozito'])[0]).okunmayan.join() === 'Fotoğraf Var mı,Aidat,Depozito', 'aidat ve depozito aktarılmaz');
  });

  test('EXK-28 gizli ya da süzülmüş satır aktarılır ve sayısı raporda uyarı olur', () => {
    const p = planla({ ilan: xlsxOku(xlsxYaz({ S: [ILAN_BASLIK, ilanSatiri('P-1'), ilanSatiri('P-2'), ilanSatiri('P-3')] }, { gizli: [3, 4] }))[0].satirlar() }, durumu(), { simdi: SIMDI });
    assert.equal(p.sayilar.ilan.yeni, 3);
    const [r] = raporSatirlari(p).filter((x) => x.sonuc === 'Uyarı');
    assert.equal(r.sayfa, 'İlanlar');
    assert.match(r.aciklama, /^2 gizli ya da süzülmüş satır var \(3, 4\); .*aktarılır/);
    assert.ok(p.notlar.some((x) => /2 gizli/.test(x)));
    assert.equal(raporSatirlari(ilanlar([ilanSatiri('P-1')])).filter((x) => x.sonuc === 'Uyarı').length, 0);
  });

  test('EXK-12 yinelenen numara: aynı içerik bir kez yazılır, farklı içerikte ikisi de hatadır', () => {
    const p = ilanlar([ilanSatiri('P-1'), ilanSatiri('P-1'), ilanSatiri('P-2'), ilanSatiri('p-2 ', { Fiyat: 1 }), ilanSatiri('P-3', { Durum: 'Satıldı' }), ilanSatiri('P-3')]);
    assert.deepEqual(p.satirlar.map((s) => s.sonuc), ['yeni', 'dosyada', 'hata', 'hata', 'hata', 'hata']);
    assert.match(p.satirlar[2].hatalar[0].m, /satır 5/);
  });

  test('EXK-13 durumu Yayında olmayan ve şablonun örnek satırı atlanır', () => {
    const ornek = ilanSatiri('P-1001', { Başlık: 'Etimesgut Elvankent satılık 3+1 daire', 'Açık Adres (gizli)': 'Kurgu Sk. No:12' });
    const p = ilanlar([ilanSatiri('P-1', { Durum: 'Satıldı', Fiyat: 'bozuk' }), ilanSatiri('P-2', { Durum: 'Beklemede' }), ornek]);
    assert.deepEqual(p.satirlar.map((s) => s.sonuc), ['atlandi', 'atlandi', 'atlandi']);
  });

  test('EXK-14 paket sınırı: yalnız yeni ilan sayılır, sığmayan işaretlenir', () => {
    const satirlar = ['P-1', 'P-2', 'P-3', 'P-4'].map((x) => ilanSatiri(x));
    const p = ilanlar(satirlar, { paket: { sinir: 12, kullanilan: 10 }, ilanlar: [{ id: ilanKimligi(OFIS, 'P-1'), silinmis: true }] });
    assert.deepEqual(p.satirlar.map((s) => s.sonuc), ['ofiste', 'yeni', 'yeni', 'sinir']);
    assert.match(p.satirlar[0].neden, /çöp kutusunda/);
    assert.equal(ilanlar(satirlar, { paket: { sinir: null, kullanilan: 9999 } }).sayilar.ilan.yeni, 4);
    assert.equal(ilanlar(satirlar, { paket: { sinir: 5, kullanilan: 9 } }).sayilar.ilan.sinir, 4);
  });
});

describe('EXK müşteri', () => {
  test('EXK-15 KVKK ve pazarlama izni yalnız dosyada açık tarih varsa dolar', () => {
    const [s] = musteriler([musteriSatiri(1, { 'İlk Kayıt Tarihi': '15.03.2024' })]).satirlar;
    assert.deepEqual([s.sonuc, s.kayit.kvkk_consent_at, s.kayit.marketing_consent_at, s.kayit.created_at], ['yeni', null, null, '2024-03-15T00:00:00+03:00']);
    const p = musteriler([[...musteriSatiri(1), '01.02.2024', null], [...musteriSatiri(2), 'Evet', null], [...musteriSatiri(3), null, '16.06.2026'], [...musteriSatiri(4), null, null]], {}, [...MUSTERI_BASLIK, 'KVKK Onay Tarihi', 'Pazarlama İzni']);
    assert.deepEqual(p.satirlar.map((x) => x.sonuc), ['yeni', 'hata', 'hata', 'yeni']);
    assert.deepEqual([p.satirlar[0].kayit.kvkk_consent_at, p.satirlar[0].kayit.marketing_consent_at, p.satirlar[3].kayit.kvkk_consent_at], ['2024-02-01T00:00:00+03:00', null, null]);
  });

  test('EXK-16 telefon ve e-posta: uygulamanın biçimi; eksik ya da iki numara hata; e-posta küçük harf', () => {
    const iyi = ['0555 000 00 03', '05550000003', '+90 555 000 00 03', '905550000003', '(0555) 000-00-03', 5550000003, '+49 30 1234567'];
    for (const t of iyi) assert.equal(musteriler([musteriSatiri(1, { Telefon: t })]).satirlar[0].sonuc, 'yeni', String(t));
    for (const t of ['555 007', '0555 00 12 34', '0555 000 11 22 / 0555 000 11 23', '1555 000 00 03 11', 'yok', '+90 532 123 45', '9053212345', 9053212345, '0905 321 23 45', '+90 532 123 45 6', '90 532 123 45 678', '+49 30 123456']) assert.equal(musteriler([musteriSatiri(1, { Telefon: t })]).satirlar[0].sonuc, 'hata', String(t));
    assert.equal(musteriler([musteriSatiri(1, { Telefon: '0555 700 00 01', 'Telefon 2': '+90 532 123 45' })]).satirlar[0].hatalar[0].sutun, 'Telefon 2');
    assert.equal(musteriler([musteriSatiri(1, { Telefon: null })]).satirlar[0].hatalar[0].sutun, 'Telefon');
    assert.equal(musteriler([musteriSatiri(1, { 'E-posta': `${'a'.repeat(160)}@b.test` })]).satirlar[0].hatalar[0].m, 'çok uzun');
    assert.equal(musteriler([musteriSatiri(1, { 'E-posta': 'a at b.test' })]).satirlar[0].hatalar[0].sutun, 'E-posta');
    assert.equal(musteriler([musteriSatiri(1, { Telefon: null, 'E-posta': 'KISI@Example.TEST' })]).satirlar[0].kayit.email, 'kisi@example.test');
  });

  test('EXK-17 yinelenen: telefon başka yazımla ya da aynı e-posta; ofiste var olan ayrı listelenir', () => {
    const p = musteriler(
      [musteriSatiri(1, { Telefon: '0555 000 00 03', 'E-posta': 'a@example.test' }), musteriSatiri(2, { Telefon: '+905550000003' }), musteriSatiri(3, { 'E-posta': 'A@example.test' }), musteriSatiri(4), musteriSatiri(5, { Telefon: null, 'E-posta': 'var@example.test' }), musteriSatiri(6)],
      { musteriler: [{ id: 'x', telefon: '5557000004' }, { id: 'y', eposta: 'var@example.test' }, { id: 'z', telefon: '5557000006', silinmis: true }] },
    );
    assert.deepEqual(p.satirlar.map((s) => s.sonuc), ['yeni', 'dosyada', 'dosyada', 'ofiste', 'ofiste', 'yeni']);
  });

  test('EXK-18 aynı satır, panelde telefon değişse ya da kişisel veri silinse de yeniden yazılmaz', () => {
    const satir = musteriSatiri(1);
    const id = musteriKimligi(OFIS, { ad: 'Kurgusal Kişi 1', telefon: '5557000001', eposta: null });
    for (const d of [{ musteriler: [{ id, telefon: '5559999999' }] }, { musteriler: [{ id, silinmis: true }] }, { kisiselVeriSilinen: [id] }]) assert.equal(musteriler([satir], d).satirlar[0].sonuc, 'ofiste');
    assert.notEqual(id, musteriKimligi('22222222-2222-4222-8222-222222222222', { ad: 'Kurgusal Kişi 1', telefon: '5557000001', eposta: null }));
  });

  test('EXK-19 danışman adı tam eşleşmeli; ikinci telefon aynıysa yazılmaz', () => {
    const p = musteriler([musteriSatiri(1, { 'Sorumlu Danışman': 'IŞIL DANIŞMAN', 'Telefon 2': '+90 555 700 00 01' }), musteriSatiri(2, { 'Sorumlu Danışman': 'Işıl' }), musteriSatiri(3, { 'Sorumlu Danışman': 'Aynı Ad' }), musteriSatiri(4, { 'Telefon 2': '0555 800 00 00', 'Müşteri Tipi': 'Kiracı' }), musteriSatiri(5, { 'Telefon 2': '0555 800 00 00', 'Müşteri Tipi': 'Ev sahibi' })]);
    assert.deepEqual(p.satirlar.map((s) => s.sonuc), ['yeni', 'hata', 'hata', 'hata', 'yeni']);
    assert.deepEqual([p.satirlar[0].kayit.assigned_to, p.satirlar[0].kayit.phone2, p.satirlar[4].kayit.phone2, p.satirlar[4].kayit.customer_type], ['u1', null, '0555 800 00 00', 'landlord']);
  });

  test('EXK-20 raporda müşterinin adı, telefonu ve e-postası yok', () => {
    const p = musteriler([musteriSatiri(1, { 'Ad Soyad': 'Gizli Ad', Telefon: '0555 12', 'E-posta': 'gizli at x', 'Sorumlu Danışman': 'Yok Kişi' }), musteriSatiri(2), musteriSatiri(2, { 'Ad Soyad': 'Gizli Ad' })]);
    const r = JSON.stringify(raporSatirlari(p));
    assert.doesNotMatch(r, /Gizli|0555|gizli|5557|Yok Kişi/);
    assert.match(r, /3\. satırla aynı telefon/);
  });

  test('EXK-30 müşteri sayfasındaki hiçbir hata hücre değerini göstermez', () => {
    const p = musteriler(MUSTERI_BASLIK.map((b, i) => musteriSatiri(i + 1, { [b]: b === 'Ad Soyad' ? 'Z' : b === 'Not' ? 'Zgizli'.repeat(800) : b === 'Bölge' ? 'Zgizli'.repeat(30) : 'Zgizli 0532' })));
    assert.deepEqual(p.satirlar.map((s) => s.sonuc), MUSTERI_BASLIK.map(() => 'hata'));
    assert.doesNotMatch(JSON.stringify([raporSatirlari(p), p.notlar]), /Zgizli|0532 0|"Z/);
    assert.match(p.satirlar[4].hatalar[0].m, /listede yok \(Alıcı, /);
  });

  test('EXK-21 müşteri kuralları uygulamanın kaydetme eylemiyle aynı', () => {
    // customerSchema 'use server' dosyasında olduğu için dışa açılamıyor; değişirse burası düşer ve excel-kurallar.mjs güncellenir
    const kaynak = readFileSync(new URL('../../src/app/actions/admin-crm.ts', import.meta.url), 'utf8');
    assert.ok(kaynak.includes(".object({\n    full_name: z.string().trim().min(2, { error: 'Ad soyad en az 2 karakter olmalıdır.' }).max(100).transform(clean),\n    phone: phoneField.nullable().optional(),\n    email: emailField.nullable().optional(),\n    notes: optionalText(4000),\n  })"));
    assert.ok(kaynak.includes("replace(/\\D/g, '').slice(-10)"));
  });
});

describe('EXK başlıklar ve korumalar', () => {
  test('EXK-22 eksik ya da iki kez geçen sütun durdurur; tanınmayan sütun bildirilir', () => {
    const b = (x) => basliklar('musteri', oku([], x)[0]);
    assert.throws(() => b(['Telefon']), /eksik sütun: Ad Soyad/);
    assert.throws(() => b(['Ad Soyad', 'Telefon', 'TELEFON']), /iki kez/);
    assert.deepEqual(b(['Ad Soyad', 'Mal Sahibi']).okunmayan, ['Mal Sahibi']);
    assert.throws(() => basliklar('ilan', undefined), /eksik sütun/);
  });

  test('EXK-23 bayraklar', () => {
    const k = ['--kisa-ad=a', `--kimlik=${OFIS}`];
    assert.equal(bayraklar(['--dosya=x.xlsx', ...k]).yaz, undefined, 'yazma varsayılan değil');
    assert.equal(bayraklar(['--ilanlar=a.csv', '--musteriler=b.csv', '--yaz', ...k]).yaz, true);
    for (const a of [k, ['--dosya=x'], ['--dosya=x', '--kisa-ad=a'], ['--dosya=x', '--ilanlar=y', ...k], ['--dosya=x', '--geri-al=y', ...k], ['--geri-al=y', '--hatalilari-atla', ...k], ['--dosya=x', '--yaz=1', ...k], ['--dosya', ...k], ['--dosya=x', '--zorla', ...k], ['--dosya=x', '--dosya=y', ...k], ['--dosya=x', '--kisa-ad=a', '--kimlik=1']]) assert.throws(() => bayraklar(a), undefined, a.join(' '));
  });

  test('EXK-24 hedef: yerel onaysız; uzak hedef aynı proje, https ve tam onay ister; tünel reddedilir', () => {
    const yerel = { NEXT_PUBLIC_SUPABASE_URL: 'http://127.0.0.1:54321', DB_URL: 'postgresql://postgres:postgres@127.0.0.1:54322/postgres' };
    const uzak = { NEXT_PUBLIC_SUPABASE_URL: 'https://ornekproje.supabase.co', DB_URL: 'postgresql://postgres.ornekproje:x@havuz.example.com:5432/postgres' };
    assert.equal(hedefReddi(yerel), null);
    assert.match(hedefReddi(uzak), /--canli-onay=ornekproje\.supabase\.co/);
    assert.match(hedefReddi(uzak, 'baska.supabase.co'), /--canli-onay/);
    assert.equal(hedefReddi(uzak, 'ornekproje.supabase.co'), null);
    const onayli = (d) => hedefReddi({ ...uzak, ...d }, 'ornekproje.supabase.co');
    assert.match(onayli({ DB_URL: 'postgresql://postgres.baska:x@havuz.example.com/postgres' }), /ayrı projeleri/);
    assert.match(onayli({ DB_URL: yerel.DB_URL }), /ayrı yerleri/);
    assert.match(onayli({ DB_URL: `${uzak.DB_URL}?sslmode=disable` }), /sslmode/);
    assert.match(hedefReddi({ ...yerel, DB_URL: 'postgresql://postgres:canli@127.0.0.1:6000/postgres' }, '127.0.0.1:54321'), /tünel/);
    assert.match(hedefReddi({ ...yerel, DB_URL: '' }), /tanımlı değil/);
  });

  test('EXK-25 hata iletisinde bağlantı bilgisi görünmez', () => {
    const DB_URL = 'postgresql://postgres.p:cok-gizli@h.example.com/postgres';
    const g = gizle(`${DB_URL} · connection to server at "h.example.com" (10.1.2.3) failed for user "postgres.p"`, { DB_URL });
    assert.doesNotMatch(g, /cok-gizli|10\.1\.2\.3|h\.example|postgres\.p/);
  });

  test('EXK-26 betik ilanı yalnız taslak yazar; yer listesine, bildirime ve üretim bayraklarına dokunmaz', () => {
    const k = readFileSync(new URL('../../scripts/excel-aktar.mjs', import.meta.url), 'utf8');
    assert.deepEqual([...k.matchAll(/insert into public\.(\w+)/g)].map((m) => m[1]), ['properties', 'property_locations', 'customers', 'customer_contacts']);
    assert.doesNotMatch(k, /update public\.|session_replication_role|disable trigger/i);
  });
});
