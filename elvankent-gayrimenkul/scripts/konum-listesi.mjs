/**
 * Türkiye geneli mahalle ve köy listesinin ortak kuralları (scripts/mahalle-paketi.mjs ve scripts/import-locations.mjs).
 * Kaynak ve lisans kuralları: docs/LOCATION_DATA.md. Testler: tests/unit/konum-listesi.test.mjs
 */
import { slugify } from '../src/lib/slug.ts';

export const TURLER = ['mahalle', 'koy', 'semt'];
const TUR_ADLARI = { mahalle: 'mahalle', mah: 'mahalle', koy: 'koy', semt: 'semt' };

/** "Köy" → "koy"; boş → "mahalle"; tanınmayan → null */
export const turOku = (v) => (v ? (TUR_ADLARI[slugify(v)] ?? null) : 'mahalle');

/** Resmî yazım korunur ("100.Yıl", "P.T.T"); yalnız boşluk sadeleşir */
export const adOku = (v) => v.replace(/[\s\u00a0]+/g, ' ').trim();

/** Tamamı büyük harf yazılmış adı düzeltir; karışık yazılmış ad resmî yazım sayılır ve değişmez */
export function baslik(v) {
  const s = adOku(v);
  if (s !== s.toLocaleUpperCase('tr-TR')) return s;
  return s.toLocaleLowerCase('tr-TR').replace(/(^|[\s\-/(.])(\p{L})/gu, (_, sep, ch) => sep + ch.toLocaleUpperCase('tr-TR'));
}

/**
 * Aynı ilçede adresi (slug) aynı olan kayıtlara ayırt edici ekler: mahallede belediye, köyde "köy". Çakışmayan ad sade kalır.
 * Satır: { il, ilce, ad, tur, belediye, slug? }. Ayrılamayan çakışma sessiz geçilmez, `cakisan` içinde ({ anahtar: il/ilçe/adres, adet }) döner.
 */
export function ayirtEt(satirlar) {
  const anahtar = (s) => `${slugify(s.il)}/${slugify(s.ilce)}/${s.slug}`;
  const grupla = (liste) => {
    const m = new Map();
    for (const s of liste) m.set(anahtar(s), [...(m.get(anahtar(s)) ?? []), s]);
    return m;
  };
  const ham = satirlar.map((s) => ({ ...s, slug: s.slug || slugify(s.ad, 80) }));
  const cakisik = new Set([...grupla(ham).values()].filter((g) => g.length > 1).flat());
  const kayitlar = ham.map((s) => {
    const ek = !cakisik.has(s) ? null : s.tur === 'koy' ? 'köy' : s.belediye || null;
    return ek ? { ...s, ad: s.tur === 'koy' ? s.ad : `${s.ad} (${ek})`, slug: slugify(`${s.ad} ${ek}`, 80) } : s;
  });
  return { kayitlar, cakisan: [...grupla(kayitlar)].filter(([, g]) => g.length > 1).map(([k, g]) => ({ anahtar: k, adet: g.length })) };
}

/** Ayraçlı metni satır nesnelerine çevirir; başlık adları sade yazılır ("İlçe" → "ilce") */
export function csvOku(metin) {
  const satirlar = metin.replace(/^\ufeff/, '').split(/\r?\n/).filter((l) => l.trim() !== '');
  if (!satirlar.length) return { basliklar: [], satirlar: [] };
  const say = (ch) => satirlar[0].split(ch).length;
  const ayrac = say(';') >= say(',') ? ';' : ',';
  const bol = (satir) => {
    const out = [];
    let cur = '';
    let tirnak = false;
    for (let i = 0; i < satir.length; i++) {
      const ch = satir[i];
      if (tirnak) {
        if (ch === '"' && satir[i + 1] === '"') {
          cur += '"';
          i++;
        } else if (ch === '"') tirnak = false;
        else cur += ch;
      } else if (ch === '"') tirnak = true;
      else if (ch === ayrac) {
        out.push(cur);
        cur = '';
      } else cur += ch;
    }
    return [...out, cur].map((v) => v.trim());
  };
  const basliklar = bol(satirlar[0]).map((h) => slugify(h).replaceAll('-', '_'));
  return { basliklar, satirlar: satirlar.slice(1).map((l) => Object.fromEntries(bol(l).map((v, i) => [basliklar[i], v]))) };
}
