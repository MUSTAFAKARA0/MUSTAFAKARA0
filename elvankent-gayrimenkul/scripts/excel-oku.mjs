/**
 * Excel (.xlsx) ve CSV dosyasını satırlara çevirir; yeni paket gerektirmez (zip + XML, Node yerleşikleriyle).
 *
 * Dosya ofisten gelir, güvenilmez sayılır: boyut, açılmış boyut, satır ve sütun sınırı vardır; DOCTYPE / varlık tanımı, şifreli ve
 * zip64 dosya reddedilir; dış bağlantı izlenmez, formül hesaplanmaz (formüllü hücre hata olur). Hücre değeri yorumlanmaz, türü korunur:
 *   { t: 'metin', v } · { t: 'sayi', v } · { t: 'tarih', v: 'YYYY-AA-GG' } · { t: 'hata', v: neden }
 * Testler: tests/unit/excel-aktar.test.mjs
 */
import { crc32, inflateRawSync } from 'node:zlib';

export const SINIR = { dosya: 20 << 20, acik: 60 << 20, girdi: 2000, satir: 10_000, sutun: 100, hucre: 32_767 };

/** Panel ekranı (src/modules/properties/listing-import.ts): istek boyutu ve tek sunucu isteğinde bitecek iş için daha dar sınırlar */
export const PANEL_SINIR = { ...SINIR, dosya: 4 << 20, acik: 30 << 20, satir: 500 };

/** Beklenen durdurma: kullanıcıya yalnız iletisi yazılır */
export class Dur extends Error {}

// ------------------------------------------------------------------ Zip

/** Yalnız istenen girdileri açar; toplam açılmış boyut sınırlıdır */
export function zipAc(buf, sinir = SINIR) {
  if (buf.length > sinir.dosya) throw new Dur(`dosya çok büyük (en fazla ${sinir.dosya >> 20} MB)`);
  let son = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 22 - 65_535); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      son = i;
      break;
    }
  }
  if (son < 0) throw new Dur('dosya geçerli bir .xlsx değil');
  const bozuk = () => new Dur('.xlsx dosyası bozuk');
  const sayi = buf.readUInt16LE(son + 10);
  let yer = buf.readUInt32LE(son + 16);
  if (sayi === 0xffff || yer === 0xffffffff || buf.readUInt16LE(son + 4) !== 0) throw new Dur('.xlsx dosyasının zip türü desteklenmiyor');
  if (sayi > SINIR.girdi) throw new Dur('.xlsx içinde çok fazla parça var');
  const girdiler = new Map();
  for (let n = 0; n < sayi; n++) {
    if (yer + 46 > buf.length || buf.readUInt32LE(yer) !== 0x02014b50) throw bozuk();
    const [adBoy, ekBoy, notBoy] = [28, 30, 32].map((k) => buf.readUInt16LE(yer + k));
    const ad = buf.toString('utf8', yer + 46, yer + 46 + adBoy);
    if (girdiler.has(ad)) throw bozuk();
    girdiler.set(ad, { bayrak: buf.readUInt16LE(yer + 8), yontem: buf.readUInt16LE(yer + 10), crc: buf.readUInt32LE(yer + 16), sikisik: buf.readUInt32LE(yer + 20), boy: buf.readUInt32LE(yer + 24), bas: buf.readUInt32LE(yer + 42) });
    yer += 46 + adBoy + ekBoy + notBoy;
  }
  let kalan = sinir.acik;
  return {
    var: (ad) => girdiler.has(ad),
    oku(ad) {
      const g = girdiler.get(ad);
      if (!g) throw new Dur(`.xlsx içinde beklenen parça yok: ${ad.slice(0, 80)}`);
      if (g.bayrak & 1) throw new Dur('.xlsx dosyası şifreli');
      if (g.bas + 30 > buf.length || buf.readUInt32LE(g.bas) !== 0x04034b50) throw bozuk();
      const bas = g.bas + 30 + buf.readUInt16LE(g.bas + 26) + buf.readUInt16LE(g.bas + 28);
      if (bas + g.sikisik > buf.length) throw bozuk();
      if (g.boy > kalan) throw new Dur('.xlsx açıldığında çok büyük');
      const ham = buf.subarray(bas, bas + g.sikisik);
      let out;
      if (g.yontem === 0) out = ham;
      else if (g.yontem === 8) {
        try {
          // Başlıkta yazan boyuta güvenilmez: bir bayt fazlası bile açmayı durdurur
          out = inflateRawSync(ham, { maxOutputLength: Math.max(1, g.boy) });
        } catch {
          throw bozuk();
        }
      } else throw new Dur('.xlsx sıkıştırma yöntemi desteklenmiyor');
      if (out.length !== g.boy || crc32(out) !== g.crc) throw bozuk();
      kalan -= out.length;
      return new TextDecoder('utf-8').decode(out);
    },
  };
}

// ------------------------------------------------------------------ XML

const VARLIK = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const coz = (s) =>
  s.includes('&')
    ? s.replace(/&([^;&]{0,12});?/g, (tam, x) => {
        const kod = /^#(?:x([0-9a-f]{1,6})|(\d{1,7}))$/i.exec(x);
        const n = kod ? parseInt(kod[1] ?? kod[2], kod[1] ? 16 : 10) : null;
        if (!tam.endsWith(';') || (n === null ? !Object.hasOwn(VARLIK, x) : n > 0x10ffff)) throw new Dur('.xlsx içinde tanınmayan XML varlığı');
        return n === null ? VARLIK[x] : String.fromCodePoint(n);
      })
    : s;

/** Olay akışı: { ac, oz, bos } · { kapa } · { yazi }. Adların ad alanı öneki atılır. */
export function* xml(s) {
  const yerel = (ad) => ad.slice(ad.indexOf(':') + 1);
  for (let i = 0; i < s.length; ) {
    const a = s.indexOf('<', i);
    if (a < 0) return;
    if (a > i) yield { yazi: coz(s.slice(i, a)) };
    const atla = (bitis) => {
      const b = s.indexOf(bitis, a);
      if (b < 0) throw new Dur('.xlsx içindeki XML yarım');
      return b + bitis.length;
    };
    if (s.startsWith('<?', a)) i = atla('?>');
    else if (s.startsWith('<!--', a)) i = atla('-->');
    else if (s.startsWith('<![CDATA[', a)) {
      i = atla(']]>');
      yield { yazi: s.slice(a + 9, i - 3) };
    } else if (s[a + 1] === '!') throw new Dur('.xlsx içinde belge türü / varlık tanımı var; dosya okunmadı');
    else {
      let b = a + 1;
      for (let tirnak = ''; ; b++) {
        if (b >= s.length || b - a > 65_536) throw new Dur('.xlsx içindeki XML yarım ya da bir etiketi çok uzun');
        const c = s[b];
        if (tirnak) tirnak = c === tirnak ? '' : tirnak;
        else if (c === '"' || c === "'") tirnak = c;
        else if (c === '>') break;
      }
      i = b + 1;
      if (s[a + 1] === '/') yield { kapa: yerel(s.slice(a + 2, b).trim()) };
      else {
        const bos = s[b - 1] === '/';
        const ic = s.slice(a + 1, bos ? b - 1 : b);
        const ad = /^[^\s]+/.exec(ic)?.[0] ?? '';
        const oz = {};
        // Yapışkan arama: beklenen biçim görülmediği yerde hemen durur, uzun etiketi baştan taramaz
        const nitelik = /\s+([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/y;
        const son = ic.trimEnd().length;
        for (nitelik.lastIndex = ad.length; nitelik.lastIndex < son; ) {
          const m = nitelik.exec(ic);
          if (!m) throw new Dur('.xlsx içindeki XML bozuk');
          oz[yerel(m[1])] = coz(m[2] ?? m[3]);
        }
        yield { ac: yerel(ad), oz, bos };
      }
    }
  }
}

// ------------------------------------------------------------------ Hücre

const YERLESIK_TARIH = new Set([14, 15, 16, 17, 22, 27, 28, 29, 30, 31, 36, 50, 51, 52, 53, 54, 57, 58]);
const YERLESIK_SAAT = new Set([18, 19, 20, 21, 45, 46, 47]);
/** Sayı biçimi tarih mi: tırnaklı metin, köşeli ayraç ve kaçışlı karakter dışında gün / yıl harfi aranır */
export function tarihBicimi(no, kod) {
  if (kod?.length > 255) throw new Dur('.xlsx dosyası bozuk (sayı biçimi)');
  if (kod === undefined) return YERLESIK_TARIH.has(no) || YERLESIK_SAAT.has(no);
  return /[dmyhs]/i.test(kod.replace(/"[^"]*"|\[[^\]]*\]|\\.|_.|\*./g, '').replace(/general/gi, ''));
}

/** Excel seri numarası → 'YYYY-AA-GG'; yalnız saat ya da anlamsız değer null */
export function seriTarih(seri, d1904 = false) {
  const gun = Math.floor(seri) + (d1904 ? 1462 : 0);
  if (!Number.isFinite(gun) || gun < 61 || gun > 2_958_465) return null; // 61 = 01.03.1900 (Excel'in olmayan 29.02.1900'ünden sonrası)
  return new Date(Date.UTC(1899, 11, 30) + gun * 86_400_000).toISOString().slice(0, 10);
}

const hata = (v) => ({ t: 'hata', v });
const metin = (v) => {
  const t = v.replace(/_x([0-9A-Fa-f]{4})_/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
  if (t.trim() === '') return null;
  return t.length > SINIR.hucre ? hata(`hücre çok uzun (en fazla ${SINIR.hucre} karakter)`) : { t: 'metin', v: t };
};

function hucre({ tip, deger, formul, stil }, { ortak, tarihStil, d1904 }) {
  if (formul) return hata('formül var; hücreyi kopyalayıp "değer olarak" yapıştırın');
  if (tip === 'inlineStr') return metin(deger);
  if (deger === '') return null;
  if (tip === 's') {
    const v = /^\d+$/.test(deger) ? ortak[Number(deger)] : undefined;
    if (v === undefined) throw new Dur('.xlsx dosyası bozuk (ortak metin yok)');
    return metin(v);
  }
  if (tip === 'str') return metin(deger);
  if (tip === 'e') return hata('Excel hata değeri (#YOK, #DEĞER! gibi)');
  if (tip === 'b') return hata('DOĞRU / YANLIŞ değeri');
  if (tip === 'd') return /^\d{4}-\d\d-\d\d(T|$)/.test(deger) ? { t: 'tarih', v: deger.slice(0, 10) } : hata('okunamayan tarih');
  const n = Number(deger);
  if (!Number.isFinite(n)) return hata('okunamayan sayı');
  if (!tarihStil[stil]) return { t: 'sayi', v: n };
  const tarih = seriTarih(n, d1904);
  return tarih ? { t: 'tarih', v: tarih } : hata('okunamayan tarih');
}

const sutunNo = (harfler) => [...harfler].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;

/** Bir çalışma sayfası → [{ no, hucreler: Map<sütun, hücre>, gizli }]; boş satırlar atlanır, satır numarası Excel'dekidir */
function sayfaOku(s, baglam, sinir) {
  const satirlar = [];
  let satir = null;
  let no = 0;
  let sutun = -1;
  let h = null;
  let topla = false;
  let sesli = 0;
  let birlesik = false;
  for (const o of xml(s)) {
    if (o.ac === 'row') {
      no = o.oz.r ? Number(o.oz.r) : no + 1;
      if (!Number.isInteger(no) || no < 1 || no <= (satirlar.at(-1)?.no ?? 0)) throw new Dur('.xlsx dosyası bozuk (satır sırası)');
      satir = { no, hucreler: new Map(), gizli: ['1', 'true'].includes(o.oz.hidden) };
      sutun = -1;
      if (o.bos) satir = null;
    } else if (o.ac === 'c' && satir) {
      const m = /^([A-Z]{1,3})\d+$/.exec(o.oz.r ?? '');
      sutun = m ? sutunNo(m[1]) : sutun + 1;
      h = o.bos ? null : { tip: o.oz.t ?? 'n', deger: '', formul: false, stil: Number(o.oz.s ?? 0) };
    } else if (o.ac === 'f' && h) h.formul = true;
    else if ((o.ac === 'v' || o.ac === 't') && h && !o.bos) topla = !sesli;
    else if (o.ac === 'rPh' && !o.bos) sesli++;
    else if (o.ac === 'mergeCell') birlesik = true;
    else if (o.yazi !== undefined && topla && h) h.deger += o.yazi;
    else if (o.kapa === 'v' || o.kapa === 't') topla = false;
    else if (o.kapa === 'rPh') sesli--;
    else if (o.kapa === 'c' && h) {
      const d = hucre(h, baglam);
      if (d) {
        if (sutun >= SINIR.sutun) throw new Dur(`${no}. satırda ${SINIR.sutun}. sütundan sonra veri var`);
        satir.hucreler.set(sutun, d);
      }
      h = null;
    } else if (o.kapa === 'row' && satir) {
      if (satir.hucreler.size) satirlar.push(satir);
      if (satirlar.length > sinir.satir + 1) throw new Dur(`çok fazla satır (başlık dışında en fazla ${sinir.satir})`);
      satir = null;
    }
  }
  if (birlesik) throw new Dur('sayfada birleştirilmiş hücre var; birleştirmeyi kaldırıp yeniden deneyin');
  return satirlar;
}

/** @returns {{ ad: string, satirlar: () => { no: number, hucreler: Map<number, object> }[] }[]} */
export function xlsxOku(buf, sinir = SINIR) {
  const z = zipAc(buf, sinir);
  const iliskiler = {};
  for (const o of xml(z.oku('xl/_rels/workbook.xml.rels'))) {
    if (o.ac === 'Relationship' && o.oz.TargetMode !== 'External') iliskiler[o.oz.Id] = o.oz.Target?.startsWith('/') ? o.oz.Target.slice(1) : `xl/${o.oz.Target}`;
  }
  let d1904 = false;
  const sayfalar = [];
  for (const o of xml(z.oku('xl/workbook.xml'))) {
    if (o.ac === 'workbookPr') d1904 = ['1', 'true'].includes(o.oz.date1904);
    else if (o.ac === 'sheet') sayfalar.push({ ad: o.oz.name ?? '', parca: iliskiler[o.oz.id] });
  }
  const ortak = [];
  if (z.var('xl/sharedStrings.xml')) {
    let yazi = null;
    let topla = false;
    let sesli = 0;
    for (const o of xml(z.oku('xl/sharedStrings.xml'))) {
      if (o.ac === 'si') {
        if (o.bos) ortak.push('');
        else yazi = '';
      } else if (o.ac === 'rPh' && !o.bos) sesli++;
      else if (o.kapa === 'rPh') sesli--;
      else if (o.ac === 't' && !o.bos) topla = !sesli;
      else if (o.kapa === 't') topla = false;
      else if (o.kapa === 'si') ortak.push(yazi);
      else if (o.yazi !== undefined && topla) yazi += o.yazi;
    }
  }
  const tarihStil = [];
  if (z.var('xl/styles.xml')) {
    const kodlar = {};
    let xfler = false;
    for (const o of xml(z.oku('xl/styles.xml'))) {
      if (o.ac === 'numFmt') kodlar[o.oz.numFmtId] = o.oz.formatCode;
      else if (o.ac === 'cellXfs') xfler = !o.bos;
      else if (o.kapa === 'cellXfs') xfler = false;
      else if (o.ac === 'xf' && xfler) tarihStil.push(tarihBicimi(Number(o.oz.numFmtId ?? 0), kodlar[o.oz.numFmtId]));
    }
  }
  return sayfalar.map(({ ad, parca }) => ({
    ad,
    satirlar: () => {
      if (!parca) throw new Dur(`"${ad}" sayfası okunamadı`);
      return sayfaOku(z.oku(parca), { ortak, tarihStil, d1904 }, sinir);
    },
  }));
}

/**
 * CSV baytları → metin. UTF-8 değilse ve `turkce` istenmişse Windows-1254 (Türkçe Excel'in "CSV (virgülle ayrılmış)" çıktısı) sayılır;
 * o durumda harflerin doğruluğu bilinemez, çağıran kullanıcıya söylemelidir.
 */
export function csvMetni(buf, { sinir = SINIR, turkce = false } = {}) {
  if (buf.length > sinir.dosya) throw new Dur(`dosya çok büyük (en fazla ${sinir.dosya >> 20} MB)`);
  try {
    return { metin: new TextDecoder('utf-8', { fatal: true }).decode(buf), kodlama: 'utf-8' };
  } catch {
    const s = turkce ? new TextDecoder('windows-1254').decode(buf) : '';
    // Metin dosyasında bulunmayan denetim karakterleri: UTF-16 ya da CSV olmayan (ikili) dosya
    if (!s || /[\u0000-\u0008\u000e-\u001f\u007f-\u009f]/.test(s)) throw new Dur('CSV dosyası UTF-8 değil; Excel\'de "CSV UTF-8 (virgülle ayrılmış)" olarak kaydedin');
    return { metin: s, kodlama: 'windows-1254' };
  }
}

/** CSV (ayraç ; ya da ,). Satır numarası Excel'de görünen numaradır (başlık 1): tırnak içindeki satır sonu yeni satır sayılmaz. */
export function csvOku(buf, secenek = {}) {
  const sinir = secenek.sinir ?? SINIR;
  const s = csvMetni(buf, secenek).metin;
  const ilk = s.slice(0, (s.search(/\r?\n/) + 1 || s.length + 1) - 1);
  const ayrac = ilk.split(';').length >= ilk.split(',').length ? ';' : ',';
  const satirlar = [];
  let hucreler = new Map();
  let no = 1;
  let sutun = 0;
  const koy = (v) => {
    const d = metin(v);
    if (d && sutun >= SINIR.sutun) throw new Dur(`${no}. satırda ${SINIR.sutun}. sütundan sonra veri var`);
    if (d) hucreler.set(sutun, d);
    sutun++;
  };
  const bitir = () => {
    if (hucreler.size) satirlar.push({ no, hucreler });
    if (satirlar.length > sinir.satir + 1) throw new Dur(`çok fazla satır (başlık dışında en fazla ${sinir.satir})`);
    hucreler = new Map();
    no++;
    sutun = 0;
  };
  for (let i = 0; i < s.length; ) {
    let v = '';
    if (s[i] === '"') {
      for (let bas = i + 1; ; ) {
        const b = s.indexOf('"', bas);
        if (b < 0) throw new Dur(`CSV: ${no}. satırdaki tırnak kapanmamış`);
        v += s.slice(bas, b);
        if (s[b + 1] !== '"') {
          i = b + 1;
          break;
        }
        v += '"';
        bas = b + 2;
      }
      if (i < s.length && s[i] !== ayrac && s[i] !== '\n' && s[i] !== '\r') throw new Dur(`CSV: ${no}. satırda tırnaktan sonra beklenmeyen karakter`);
    } else {
      let b = i;
      while (b < s.length && s[b] !== ayrac && s[b] !== '\n' && s[b] !== '\r') b++;
      v = s.slice(i, b);
      i = b;
    }
    koy(v);
    if (s[i] === ayrac) {
      i++;
      if (i === s.length) koy('');
      continue;
    }
    if (s[i] === '\r' && s[i + 1] === '\n') i++;
    i++;
    bitir();
  }
  if (sutun) bitir();
  return satirlar;
}
