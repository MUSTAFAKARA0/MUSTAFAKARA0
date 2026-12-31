/**
 * Panelden Excel / CSV ile ilan alma: komut satırıyla ortak dosyalara eklenen seçenekler ve ekranın sınırları.
 * Gerçek veritabanıyla uç: tests/security/ilan-aktar-panel.test.mjs · ekran: tests/e2e/listing-import.spec.ts
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describeAudit } from '@/modules/audit/labels';
import { IMPORT_MAX_BYTES, IMPORT_MAX_ROWS } from '@/modules/properties/listing-import-view';
import { gerekenIlceler, kabulEdilenler, planla, SONUC } from '../../scripts/excel-kurallar.mjs';
import { csvMetni, csvOku, PANEL_SINIR, SINIR, xlsxOku } from '../../scripts/excel-oku.mjs';
import { csvYaz, ILAN_BASLIK, ilanSatiri, xlsxYaz, zipYaz } from '../support/xlsx-yaz.mjs';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const durumu = {
  ofis: { id: '11111111-1111-4111-8111-111111111111' },
  paket: { sinir: 300, kullanilan: 0 },
  tipler: [{ id: 1, slug: 'daire', name: 'Daire', category: 'konut' }],
  iller: [{ id: 6, slug: 'ankara', name: 'Ankara' }, { id: 7, slug: 'izmir', name: 'İzmir' }],
  ilceler: [{ id: 60, city_id: 6, slug: 'etimesgut', name: 'Etimesgut' }, { id: 61, city_id: 7, slug: 'etimesgut', name: 'Etimesgut' }],
  mahalleler: [{ id: 600, district_id: 60, slug: 'elvankent', name: 'Elvankent' }],
  uyeler: [], ilanlar: [], musteriler: [], kisiselVeriSilinen: [],
};
const satirlar = (...s) => csvOku(csvYaz([ILAN_BASLIK, ...s]));
const plan = (secim, ...s) => planla({ ilan: satirlar(...s) }, durumu, { simdi: new Date('2026-06-15T12:00:00Z'), ...secim }).satirlar;
/** Yalnız Türkçe harfleri ve ASCII'yi Windows-1254'e çevirir */
const w1254 = (s) => Buffer.from([...s].map((c) => ({ ğ: 0xf0, Ğ: 0xd0, ı: 0xfd, İ: 0xdd, ş: 0xfe, Ş: 0xde })[c] ?? c.charCodeAt(0)));

/** Aynı numaranın yaygın başka yazımları */
const YAZIMLAR = ['0555.000.00.01', '0(555)0000001', '0555/000 00 01', '00905550000001', '0090 555 000 00 01', '0555 00 00 001', '0 555 0 000 001', '0555 – 000 00 01', '0555—0000001', '312 000 00 01', '5550000001', 'x@örnek.com', 'x@posta.a.example.com'].map((x) => `Kurgu Sk. No:3 ${x}`);

describe('IA okuyucu seçenekleri', () => {
  test('IA-01 csv: Windows-1254 yalnız istenince; komut satırı UTF-8 ister, ikili ve UTF-16 dosya iki yolda da reddedilir', () => {
    const b = w1254('Başlık;İlçe\r\nGeniş, ışıklı köşe;Çubuk ĞÜŞİÖÇ\r\n');
    assert.throws(() => csvOku(b), /UTF-8 değil/);
    assert.equal(csvMetni(b, { turkce: true }).kodlama, 'windows-1254');
    assert.deepEqual(csvOku(b, { turkce: true }).map((s) => [...s.hucreler.values()].map((h) => h.v)), [['Başlık', 'İlçe'], ['Geniş, ışıklı köşe', 'Çubuk ĞÜŞİÖÇ']]);
    assert.equal(csvMetni(Buffer.from('\ufeffşğı;x'), { turkce: true }).kodlama, 'utf-8');
    for (const x of [Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from('a;b', 'utf16le')]), Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 1, 2])]) assert.throws(() => csvOku(x, { turkce: true }), /UTF-8 değil/);
  });

  test('IA-02 panel sınırları: boyut, açılmış boyut, satır; komut satırının sınırları değişmez', () => {
    assert.deepEqual([PANEL_SINIR.dosya, PANEL_SINIR.satir], [IMPORT_MAX_BYTES, IMPORT_MAX_ROWS]);
    assert.ok(PANEL_SINIR.acik < SINIR.acik && IMPORT_MAX_BYTES < 4.5e6, 'barındırma hizmetinin istek sınırının altında');
    const tablo = (n) => [['a'], ...Array.from({ length: n }, (_, i) => [`x${i}`])];
    const [tam, fazla] = [tablo(500), tablo(501)];
    assert.equal(xlsxOku(xlsxYaz({ S: tam }), PANEL_SINIR)[0].satirlar().length, 501);
    assert.equal(csvOku(csvYaz(tam), { sinir: PANEL_SINIR }).length, 501);
    assert.throws(() => xlsxOku(xlsxYaz({ S: fazla }), PANEL_SINIR)[0].satirlar(), /en fazla 500/);
    assert.throws(() => csvOku(csvYaz(fazla), { sinir: PANEL_SINIR }), /en fazla 500/);
    assert.equal(csvOku(csvYaz(fazla)).length, 502);
    assert.throws(() => csvOku(Buffer.alloc(IMPORT_MAX_BYTES + 1, 97), { sinir: PANEL_SINIR }), /en fazla 4 MB/);
    assert.throws(() => xlsxOku(zipYaz([{ ad: 'xl/_rels/workbook.xml.rels', icerik: Buffer.alloc(31 << 20) }]), PANEL_SINIR), /açıldığında çok büyük/);
  });
});

describe('IA kural seçenekleri', () => {
  test('IA-03 telefon ve e-posta: adres ve başlıkta hata, açıklamada uyarı; komut satırında denetlenmez', () => {
    const s = (d) => plan({ iletisimDenetle: true }, ilanSatiri('P-1', { Mahalle: 'Elvankent', ...d }))[0];
    for (const v of ['Kurgu Sk. No:3 0555 000 00 01', 'Kurgu Sk. (0312) 000 00 01', '+90 555 000 0001', 'kisi@example.test', ...YAZIMLAR]) {
      const r = s({ 'Açık Adres (gizli)': v });
      assert.equal(r.sonuc, 'hata', v);
      assert.match(r.hatalar[0].m, /kişi bilgisi alınmaz/);
      assert.doesNotMatch(r.hatalar[0].m, /0001|00 01|example/, 'hücre değeri iletide yok');
    }
    for (const v of ['Kurgu Mah. 1555. Sk. No:120/14', 'Etimesgut 06790 No: 5', '2023 ada 15 parsel, 145 m2, 4500000 TL']) assert.equal(s({ 'Açık Adres (gizli)': v }).sonuc, 'yeni', v);
    for (const v of ['Kiralık daire 5000 TL, 120 m2, 3+1', 'Satılık 500.000.000 2+1 daire', '05.03.2024-10.04.2024 arası satılık', '2023 ada 0215/12 parsel 1450 m2 arsa']) assert.equal(s({ Başlık: v }).sonuc, 'yeni', v);
    const b = s({ Başlık: 'Sahibi Kurgu Kisi 0555 000 00 01 daire' });
    assert.deepEqual([b.sonuc, b.hatalar[0].sutun], ['hata', 'Başlık'], 'başlık işlem kaydına da yazılır');
    assert.doesNotMatch(b.hatalar[0].m, /00 01/);
    const a = s({ Açıklama: 'Güney cepheli geniş daire, sahibinden bilgi için 0555 000 00 01 numarasını arayın.' });
    assert.equal(a.sonuc, 'yeni');
    assert.ok(a.uyarilar.some((u) => u.sutun === 'Açıklama' && /mal sahibinin/.test(u.m)));
    assert.equal(plan({}, ilanSatiri('P-1', { 'Açık Adres (gizli)': '0555 000 00 01' }))[0].sonuc, 'yeni');
  });

  test('IA-04 uzun metinde iletişim denetimi hızlıdır', () => {
    const t = process.cpuUsage();
    plan({ iletisimDenetle: true }, ...Array.from({ length: 200 }, (_, i) => ilanSatiri(`P-${i}`, { Açıklama: `${'5 '.repeat(2400)}${'a.'.repeat(2400)}` })));
    const g = process.cpuUsage(t);
    assert.ok(g.user + g.system < 3_000_000);
  });

  test('IA-05 kipte dolu açık adres hatadır; boşsa ilan alınır', () => {
    const [dolu, bos] = plan({ adresYasak: 'adres kaydedilmez' }, ilanSatiri('P-1'), ilanSatiri('P-2', { 'Açık Adres (gizli)': null }));
    assert.deepEqual([dolu.sonuc, dolu.hatalar[0].m, bos.sonuc], ['hata', 'adres kaydedilmez', 'yeni']);
  });

  test('IA-06 mahalle listesi yalnız dosyada geçen ilçeler için istenir', () => {
    const t = (...s) => gerekenIlceler(satirlar(...s), durumu);
    assert.deepEqual(t(ilanSatiri('P-1', { Mahalle: 'Elvankent' }), ilanSatiri('P-2', { Mahalle: 'x', İlçe: 'ETİMESGUT' })), [60]);
    assert.deepEqual(t(ilanSatiri('P-1'), ilanSatiri('P-2', { Mahalle: 'x', İlçe: 'Yok' }), ilanSatiri('P-3', { Mahalle: 'x', İl: null })), []);
  });

  test('IA-07 mahalle hatasında panelin önerisi; komut satırında bayrak adı', () => {
    const s = ilanSatiri('P-1', { Mahalle: 'Olmayan' });
    assert.match(plan({}, s)[0].hatalar[0].m, /--mahallesiz-kabul/);
    const p = plan({ mahallesizIpucu: 'seçeneği işaretleyin' }, s)[0].hatalar[0].m;
    assert.match(p, /seçeneği işaretleyin/);
    assert.doesNotMatch(p, /--/);
  });

  test('IA-10 listede olmayan değerde kabul edilenler söylenir; önce yakın adlar', () => {
    const tipler = [...durumu.tipler, { id: 2, slug: 'konut-arsasi', name: 'Konut İmarlı Arsa', category: 'arsa' }, { id: 3, slug: 'ticari-arsa', name: 'Ticari İmarlı Arsa', category: 'arsa' }];
    const hata = (d) => planla({ ilan: satirlar(ilanSatiri('P-1', d)) }, { ...durumu, tipler }, { simdi: new Date('2026-06-15T12:00:00Z') }).satirlar[0].hatalar[0]?.m;
    assert.equal(hata({ 'Emlak Tipi': 'Arsa' }), '"Arsa" listede yok; yakın değerler: Konut İmarlı Arsa, Ticari İmarlı Arsa');
    assert.equal(hata({ 'Emlak Tipi': 'Kulübe' }), '"Kulübe" listede yok (Daire, Konut İmarlı Arsa, Ticari İmarlı Arsa)');
    assert.equal(hata({ 'İlan Türü': 'Devren' }), '"Devren" listede yok (Satılık, Kiralık)');
    assert.equal(hata({ Durum: 'Aktif' }), '"Aktif" listede yok (Yayında, Satıldı, Kiralandı, Beklemede)');
    assert.match(hata({ Kat: '5. Kat' }), /"5\. Kat" listede yok \(yalnız rakam: 1, 2, 3 …; ya da .*Zemin/);
    // Ekrandaki listenin her değeri gerçekten kabul edilir
    const liste = kabulEdilenler(tipler);
    assert.deepEqual(liste.map((x) => x.sutun), ['İlan Türü', 'Emlak Tipi', 'Para Birimi', 'Kat', 'Durum']);
    for (const { sutun, degerler } of liste) for (const v of degerler) assert.equal(hata({ [sutun]: v }), undefined, `${sutun}: ${v}`);
  });

  test('IA-11 çöp kutusundaki ilanda panel ne yapılacağını söyler; komut satırı iletisi değişmez', () => {
    const [{ kayit }] = plan({}, ilanSatiri('P-1'));
    const cop = { ...durumu, ilanlar: [{ id: kayit.id, silinmis: true }] };
    const neden = (secim) => planla({ ilan: satirlar(ilanSatiri('P-1')) }, cop, { simdi: new Date('2026-06-15T12:00:00Z'), ...secim }).satirlar[0].neden;
    assert.equal(neden({}), 'daha önce aktarılmış (şimdi çöp kutusunda)');
    assert.equal(neden({ copIpucu: 'kalıcı silin' }), 'daha önce aktarılmış (şimdi çöp kutusunda); kalıcı silin');
  });
});

describe('IA bağlar', () => {
  test('IA-08 kurallar tek yerde; ekran sunucu kodunu içe aktarmaz; sonuç adları tam', async () => {
    const modul = read('src/modules/properties/listing-import.ts');
    assert.match(modul, /from '@\/\.\.\/scripts\/excel-kurallar\.mjs'/);
    assert.match(modul, /from '@\/\.\.\/scripts\/excel-oku\.mjs'/);
    assert.doesNotMatch(read('src/components/admin/listings/listing-import.tsx'), /properties\/listing-import'|scripts\//);
    const { IMPORT_RESULT_LABELS } = await import('@/modules/properties/listing-import-view');
    assert.deepEqual(Object.keys(IMPORT_RESULT_LABELS).sort(), Object.keys(SONUC).sort());
  });

  test('IA-09 işlem kaydı: yalnız sayı', () => {
    const r = describeAudit({ action: 'property.imported', target_type: 'property', target_label: null, metadata: { added: 12, format: 'xlsx' } });
    assert.equal(r.text, 'Excel / CSV dosyasından 12 taslak ilan ekledi');
  });
});
