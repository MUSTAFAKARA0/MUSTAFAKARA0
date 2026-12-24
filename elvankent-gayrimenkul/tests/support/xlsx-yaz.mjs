/** Testler için küçük .xlsx üretir (dosya depoda tutulmaz). Hücre: metin, sayı, null, Date (tarih biçimli) ya da { ham: '<c …/>' iç XML'i, tip, stil } */
import { crc32, deflateRawSync } from 'node:zlib';

const kac = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function zipYaz(girdiler) {
  const yerel = [];
  const merkez = [];
  let yer = 0;
  for (const { ad, icerik, boy, sikistir = true } of girdiler) {
    const ham = Buffer.from(icerik);
    const veri = sikistir ? deflateRawSync(ham) : ham;
    const isim = Buffer.from(ad);
    const b = Buffer.alloc(30);
    b.writeUInt32LE(0x04034b50, 0);
    b.writeUInt16LE(sikistir ? 8 : 0, 8);
    b.writeUInt32LE(crc32(ham), 14);
    b.writeUInt32LE(veri.length, 18);
    b.writeUInt32LE(boy ?? ham.length, 22);
    b.writeUInt16LE(isim.length, 26);
    const m = Buffer.alloc(46);
    m.writeUInt32LE(0x02014b50, 0);
    b.copy(m, 10, 8, 28);
    m.writeUInt32LE(yer, 42);
    yerel.push(b, isim, veri);
    merkez.push(m, isim);
    yer += 30 + isim.length + veri.length;
  }
  const son = Buffer.alloc(22);
  son.writeUInt32LE(0x06054b50, 0);
  son.writeUInt16LE(girdiler.length, 10);
  son.writeUInt32LE(merkez.reduce((t, x) => t + x.length, 0), 12);
  son.writeUInt32LE(yer, 16);
  return Buffer.concat([...yerel, ...merkez, son]);
}

const harf = (n) => (n >= 26 ? harf(Math.floor(n / 26) - 1) : '') + String.fromCharCode(65 + (n % 26));
const SERI = (d) => Math.round((Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - Date.UTC(1899, 11, 30)) / 86_400_000);

/** @param {Record<string, any[][]>} sayfalar sayfa adı → satırlar */
export function xlsxYaz(sayfalar, { ortakMetin = false, ek = '', parcalar = {}, gizli = [] } = {}) {
  const ortak = [];
  const hucre = (v, i, r) => {
    const yer = `${harf(i)}${r}`;
    if (v === null || v === undefined) return '';
    if (v instanceof Date) return `<c r="${yer}" s="1"><v>${SERI(v)}</v></c>`;
    if (typeof v === 'number') return `<c r="${yer}"><v>${v}</v></c>`;
    if (typeof v === 'object') return `<c r="${yer}"${v.tip ? ` t="${v.tip}"` : ''}${v.stil ? ` s="${v.stil}"` : ''}>${v.ham}</c>`;
    if (!ortakMetin) return `<c r="${yer}" t="inlineStr"><is><t xml:space="preserve">${kac(v)}</t></is></c>`;
    ortak.push(v);
    return `<c r="${yer}" t="s"><v>${ortak.length - 1}</v></c>`;
  };
  const adlar = Object.keys(sayfalar);
  const M = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"';
  const govde = adlar.map((a) => `<worksheet ${M}><sheetData>${sayfalar[a].map((s, r) => `<row r="${r + 1}"${gizli.includes(r + 1) ? ' hidden="1"' : ''}>${s.map((v, i) => hucre(v, i, r + 1)).join('')}</row>`).join('')}</sheetData>${ek}</worksheet>`);
  const icerik = {
    'xl/workbook.xml': `<?xml version="1.0"?><workbook ${M} xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${adlar.map((a, i) => `<sheet name="${kac(a)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${adlar.map((_, i) => `<Relationship Id="rId${i + 1}" Type="x" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}</Relationships>`,
    'xl/styles.xml': `<styleSheet ${M}><numFmts count="2"><numFmt numFmtId="164" formatCode="dd\\.mm\\.yyyy"/><numFmt numFmtId="165" formatCode="#,##0 &quot;adet&quot;"/></numFmts><cellStyleXfs count="1"><xf numFmtId="14"/></cellStyleXfs><cellXfs count="3"><xf numFmtId="0"/><xf numFmtId="164"/><xf numFmtId="165"/></cellXfs></styleSheet>`,
    ...(ortak.length ? { 'xl/sharedStrings.xml': `<sst ${M}>${ortak.map((s) => `<si><t xml:space="preserve">${kac(s)}</t></si>`).join('')}</sst>` } : {}),
    ...Object.fromEntries(govde.map((g, i) => [`xl/worksheets/sheet${i + 1}.xml`, g])),
    ...parcalar,
  };
  return zipYaz(Object.entries(icerik).map(([ad, v]) => ({ ad, icerik: v })));
}

export const ILAN_BASLIK = ['Portföy No', 'İlan Türü', 'Emlak Tipi', 'Başlık', 'Fiyat', 'Para Birimi', 'İl', 'İlçe', 'Mahalle', 'Açık Adres (gizli)', 'Brüt m²', 'Net m²', 'Oda Sayısı', 'Salon Sayısı', 'Bina Yaşı', 'Kat', 'Kat Sayısı', 'Açıklama', 'Durum', 'Fotoğraf Var mı'];
export const MUSTERI_BASLIK = ['Ad Soyad', 'Telefon', 'Telefon 2', 'E-posta', 'Müşteri Tipi', 'Sorumlu Danışman', 'Bölge', 'Not', 'İlk Kayıt Tarihi'];
const satir = (baslik, temel, degisen) => {
  for (const k of Object.keys(degisen)) if (!baslik.includes(k)) throw new Error(`sütun yok: ${k}`);
  return baslik.map((b) => (Object.hasOwn(degisen, b) ? degisen[b] : (temel[b] ?? null)));
};
export const ilanSatiri = (no, d = {}) =>
  satir(ILAN_BASLIK, { 'Portföy No': no, 'İlan Türü': 'Satılık', 'Emlak Tipi': 'Daire', Başlık: `Kurgusal satılık daire ${no}`, Fiyat: 4500000, 'Para Birimi': 'TRY', İl: 'Ankara', İlçe: 'Etimesgut', 'Açık Adres (gizli)': `Kurgu Sk. No:${no}`, 'Brüt m²': 145, 'Net m²': 120, 'Oda Sayısı': 3, 'Salon Sayısı': 1, 'Bina Yaşı': 5, Kat: '3', 'Kat Sayısı': 8, Açıklama: 'Güney cepheli, geniş salonlu kurgusal daire. Ulaşıma ve çarşıya yakın.', Durum: 'Yayında', 'Fotoğraf Var mı': 'Evet' }, d);
export const musteriSatiri = (n, d = {}) => satir(MUSTERI_BASLIK, { 'Ad Soyad': `Kurgusal Kişi ${n}`, Telefon: `0555 700 ${String(n).padStart(4, '0').replace(/(..)(..)/, '$1 $2')}` }, d);
/** Hücreleri CSV'ye yazar (UTF-8 BOM, noktalı virgül; Excel'in Türkçe çıktısı gibi) */
export const csvYaz = (satirlar) => Buffer.from(`\ufeff${satirlar.map((s) => s.map((v) => (v == null ? '' : /[";\n]/.test(String(v)) ? `"${String(v).replaceAll('"', '""')}"` : v)).join(';')).join('\r\n')}\r\n`);
