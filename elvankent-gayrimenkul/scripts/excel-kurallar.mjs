/**
 * Excel aktarımının kuralları (saf; veritabanına bağlanmaz). Satırları denetler ve her satır için tek sonuç verir.
 *
 * Uzunluk, aralık, telefon ve e-posta kuralları uygulamanın kendi şemalarından gelir. Belirsiz değer tahmin edilmez, hata olur.
 * İki kullanan: komut satırı (scripts/excel-aktar.mjs) ve panel ekranı (src/modules/properties/listing-import.ts).
 * "@/…" adlarını çözen bir yükleyici gerekir (komut satırında excel-aktar.mjs kurar; testlerde register-alias.mjs).
 * Testler: tests/unit/excel-aktar.test.mjs
 */
import { createHash, scryptSync } from 'node:crypto';
import { z } from 'zod';
import { normalizePhone } from '../src/lib/contact-links.ts';
import { slugify } from '../src/lib/slug.ts';
import { CUSTOMER_TYPE_LABELS } from '../src/modules/crm/constants.ts';
import { emailField, phoneField } from '../src/modules/crm/validation.ts';
import { locationSchema, propertyPatchSchema } from '../src/modules/properties/admin.ts';
import { FLOOR_LABELS, LISTING_TYPE_LABELS } from '../src/modules/properties/constants.ts';
import { placeKey, placeMatches } from '../src/modules/properties/location-search.ts';
import { Dur } from './excel-oku.mjs';

export const SONUC = {
  yeni: 'Yazılacak',
  hata: 'Hatalı',
  dosyada: 'Dosyada yinelenen',
  ofiste: 'Ofiste zaten var',
  sinir: 'Paket sınırını aşıyor',
  atlandi: 'Atlandı',
};

/** Şablondaki sütunlar ve bilinen başka yazımları. `gerekli`: başlık dosyada bulunmalı. */
const ILAN_SUTUN = {
  portfoy: { ad: 'Portföy No', gerekli: true },
  tur: { ad: 'İlan Türü', gerekli: true, es: ['Satılık/Kiralık'] },
  tip: { ad: 'Emlak Tipi', gerekli: true, es: ['Tip'] },
  title: { ad: 'Başlık', gerekli: true },
  price: { ad: 'Fiyat' },
  currency: { ad: 'Para Birimi', gerekli: true },
  il: { ad: 'İl' },
  ilce: { ad: 'İlçe' },
  mahalle: { ad: 'Mahalle' },
  address: { ad: 'Açık Adres (gizli)', es: ['Açık Adres', 'Adres'] },
  gross_m2: { ad: 'Brüt m²', es: ['Brüt m2'] },
  net_m2: { ad: 'Net m²', es: ['Net m2'] },
  room_count: { ad: 'Oda Sayısı', es: ['Oda'] },
  living_room_count: { ad: 'Salon Sayısı' },
  building_age: { ad: 'Bina Yaşı' },
  floor: { ad: 'Kat' },
  total_floors: { ad: 'Kat Sayısı' },
  description: { ad: 'Açıklama' },
  durum: { ad: 'Durum', gerekli: true },
};
const MUSTERI_SUTUN = {
  full_name: { ad: 'Ad Soyad', gerekli: true },
  phone: { ad: 'Telefon' },
  phone2: { ad: 'Telefon 2' },
  email: { ad: 'E-posta' },
  customer_type: { ad: 'Müşteri Tipi', es: ['Tür'] },
  danisman: { ad: 'Sorumlu Danışman', es: ['Danışman'] },
  area: { ad: 'Bölge' },
  notes: { ad: 'Not' },
  created_at: { ad: 'İlk Kayıt Tarihi', es: ['Kayıt Tarihi'] },
  // Şablonda yok. Ofis kendi eklerse yalnız açıkça yazılmış tarih alınır; sütun yoksa ya da hücre boşsa alan boş kalır.
  kvkk_consent_at: { ad: 'KVKK Onay Tarihi', es: ['KVKK Onayı', 'KVKK', 'Aydınlatma metnini okudu'] },
  marketing_consent_at: { ad: 'Pazarlama İzni Tarihi', es: ['Pazarlama İzni'] },
};
export const SAYFALAR = {
  ilan: { ad: 'İlanlar', sutunlar: ILAN_SUTUN },
  musteri: { ad: 'Müşteriler', sutunlar: MUSTERI_SUTUN },
};

const sade = (v) => v.replace(/[\s\u00a0\u200b\ufeff]+/g, ' ').trim();
const kucuk = (v) => sade(v).toLocaleLowerCase('tr-TR');
const baslikAnahtari = (v) => slugify(v.replaceAll('²', '2'));
const sutunHatasi = (ad) => `"${ad.slice(0, 60)}"`;

/** Başlık satırını sütunlara eşler. @returns {{ harita: Map<number, string>, okunmayan: string[] }} */
export function basliklar(sayfa, satir) {
  const { ad, sutunlar } = SAYFALAR[sayfa];
  const bilinen = new Map();
  for (const [k, s] of Object.entries(sutunlar)) for (const x of [s.ad, ...(s.es ?? [])]) bilinen.set(baslikAnahtari(x), k);
  const harita = new Map();
  const okunmayan = [];
  for (const [no, h] of satir?.hucreler ?? []) {
    if (h.t !== 'metin') throw new Dur(`${ad}: ${no + 1}. sütunun başlığı metin değil`);
    const k = bilinen.get(baslikAnahtari(h.v));
    if (!k) okunmayan.push(sade(h.v));
    else if ([...harita.values()].includes(k)) throw new Dur(`${ad}: ${sutunHatasi(sutunlar[k].ad)} sütunu iki kez var`);
    else harita.set(no, k);
  }
  const eksik = Object.entries(sutunlar).filter(([k, s]) => s.gerekli && ![...harita.values()].includes(k));
  if (eksik.length) throw new Dur(`${ad}: başlık satırında eksik sütun: ${eksik.map(([, s]) => s.ad).join(', ')}`);
  return { harita, okunmayan };
}

// ------------------------------------------------------------------ Hücre → değer (belirsiz olan hata)

const deger = (v) => ({ v });
const olmaz = (hata) => ({ hata });
const goster = (v) => `"${String(v).slice(0, 40)}"`;

const metinOku = (h) => {
  if (h.t === 'hata') return olmaz(h.v);
  if (h.t === 'tarih') return olmaz('hücre Excel\'de tarih biçiminde; metin olarak yazın');
  const v = String(h.v).replace(/\r\n?/g, '\n').replaceAll('\u00a0', ' ').trim();
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\ufffe\uffff]/.test(v) || /[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/.test(v)) return olmaz('görünmeyen denetim karakteri var');
  return deger(v);
};

/** Tam sayı: "145", 145; `birim` verilirse "145 m²" da olur. "5-10", "1.250", "12,5" hata. */
export function tamSayi(h, birim) {
  const m = metinOku(h);
  if (m.hata) return m;
  const v = birim && m.v.length < 30 ? m.v.replace(birim, '') : m.v;
  if (!/^\d{1,9}$/.test(v)) return olmaz(`${goster(m.v)} tek bir tam sayı değil`);
  return deger(Number(v));
}

const PARA = { try: 'TRY', tl: 'TRY', '₺': 'TRY', usd: 'USD', eur: 'EUR' };

const NEDEN = 'Excel noktayı ondalık saymış ya da "bin" / "milyon" kısaltması kullanılmış olabilir; tutarı tam ve yalnız rakamla yazın';
/**
 * Fiyat: sayı hücresi, "4500000", "4.500.000" (binlik nokta); sonda ",00" ve para birimi sütunuyla aynı birim olabilir. Küsuratlı ya da
 * gerçek olamayacak kadar küçük tutar hatadır: "45.000" yazılan hücreyi Excel 45, "3,5" milyonu 3,5 olarak saklar. Değer tahmin edilmez.
 */
export function fiyat(h, birim, tur) {
  const m = metinOku(h);
  if (m.hata) return m;
  let v;
  let binlik = false;
  if (h.t === 'sayi') v = h.v;
  else {
    const p = /^([\d.,]+)\s*(TL|TRY|₺|USD|EUR)?$/i.exec(m.v);
    const s = p && /^(?:(\d{1,3}(?:\.\d{3})+)(?:,00)?|(\d+)(?:[.,]00)?)$/.exec(p[1]);
    if (!s) return olmaz(p && /^\d+[.,]\d+$/.test(p[1]) ? `${goster(m.v)} küsuratlı ya da belirsiz: ${NEDEN}` : `${goster(m.v)} okunamadı; yalnız rakam yazın`);
    if (p[2] && birim && PARA[p[2].toLowerCase()] !== birim) return olmaz('fiyattaki para birimi, Para Birimi sütunundan farklı');
    binlik = Boolean(s[1]);
    v = Number((s[1] ?? s[2]).replaceAll('.', ''));
  }
  if (v <= 0) return olmaz('fiyat 0 ya da eksi olamaz; bilinmiyorsa boş bırakın');
  if (!Number.isInteger(v)) return olmaz(`${goster(m.v)} küsuratlı: ${NEDEN}`);
  const enAz = birim !== 'TRY' && tur === 'rent' ? 100 : 1000;
  if (v < enAz) return olmaz(`${goster(m.v)} fiyat olamayacak kadar küçük (en az ${enAz}): ${NEDEN}`);
  const uyari = [binlik && `${goster(m.v)} → ${v} olarak okundu`, birim === 'TRY' && tur === 'sale' && v < 100_000 && `${v} TL satılık için çok düşük; doğru mu bakın`].filter(Boolean).join('; ');
  return uyari ? { v, uyari } : deger(v);
}

/** Alan: "5.000" yazılan hücreyi Excel 5 olarak saklar; 10 m²'den küçük değer bu yüzden hatadır */
const alan = (h) => {
  const r = tamSayi(h, /\s*(m2|m²)$/i);
  return !r.hata && r.v < 10 ? olmaz("10 m²'den küçük; Excel noktayı ondalık saymış olabilir, yalnız rakam yazın") : r;
};

/** "3", 3 ya da "3+1" */
function oda(h) {
  const m = metinOku(h);
  if (m.hata) return m;
  const p = /^(\d{1,2})(?:\s*\+\s*(\d{1,2}))?$/.exec(m.v);
  return p ? deger({ oda: Number(p[1]), salon: p[2] === undefined ? null : Number(p[2]) }) : olmaz(`${goster(m.v)} okunamadı; 3+1 için 3 yazın`);
}

const secenek = (etiketler, gizli = false) => {
  const harita = new Map();
  for (const [k, ad] of Object.entries(etiketler)) for (const x of [k, ad]) harita.set(slugify(x), k);
  return (h) => {
    const m = metinOku(h);
    if (m.hata) return m;
    const v = harita.get(slugify(m.v));
    if (v !== undefined) return deger(v);
    const adlar = Object.values(etiketler);
    if (gizli) return olmaz(`listede yok (${adlar.join(', ')})`);
    const aranan = slugify(m.v);
    const yakin = aranan.length > 2 ? adlar.filter((ad) => slugify(ad).includes(aranan)) : [];
    return olmaz(`${goster(m.v)} listede yok${yakin.length ? `; yakın değerler: ${yakin.join(', ')}` : ` (${adlar.join(', ')})`}`);
  };
};
const ilanTuru = secenek(LISTING_TYPE_LABELS);
const musteriTipi = secenek(CUSTOMER_TYPE_LABELS, true); // müşteri sayfasında hücre değeri rapora yazılmaz
const KAT_ADLARI = { ...FLOOR_LABELS, bahce: 'Bahçe', giris: 'Giriş', zemin: 'Zemin', cati: 'Çatı', villa: 'Villa', bodrum: 'Bodrum' };
const katAdi = secenek({ ...Object.fromEntries(Object.entries(FLOOR_LABELS).filter(([k]) => !/^\d/.test(k))) });
const katKisa = secenek(Object.fromEntries(Object.entries(KAT_ADLARI).filter(([k]) => !/^\d/.test(k))));
const KAT_SECENEK = Object.entries(KAT_ADLARI).filter(([k]) => !/^\d/.test(k)).map(([, ad]) => ad);
const kat = (h) => {
  const n = tamSayi(h);
  if (!n.hata) return n.v >= 1 ? deger(String(n.v)) : olmaz('0 yerine Zemin ya da Giriş yazın');
  for (const cevir of [katKisa, katAdi]) {
    const k = cevir(h);
    if (!k.hata) return k;
  }
  const m = metinOku(h);
  return m.hata ? m : olmaz(`${goster(m.v)} listede yok (yalnız rakam: 1, 2, 3 …; ya da ${KAT_SECENEK.join(', ')})`);
};
const paraBirimi = (h) => {
  const m = metinOku(h);
  if (m.hata) return m;
  const v = PARA[m.v.toLowerCase()];
  return v ? deger(v) : olmaz(`${goster(m.v)} listede yok (TRY, USD, EUR)`);
};
const DURUMLAR = { yayinda: 'Yayında', satildi: 'Satıldı', kiralandi: 'Kiralandı', beklemede: 'Beklemede' };
const durum = secenek(DURUMLAR);
/** Seçmeli sütunlar ve kabul edilen değerler (panel ekranındaki liste); kurallarla aynı kaynaktan */
export const kabulEdilenler = (tipler) =>
  [
    ['tur', Object.values(LISTING_TYPE_LABELS)],
    ['tip', tipler.map((t) => t.name)],
    ['currency', ['TRY', 'USD', 'EUR']],
    ['floor', ['1', '2', '3', ...KAT_SECENEK]],
    ['durum', Object.values(DURUMLAR)],
  ].map(([k, degerler]) => ({ sutun: ILAN_SUTUN[k].ad, degerler }));

const AYLAR = ['ocak', 'şubat', 'mart', 'nisan', 'mayıs', 'haziran', 'temmuz', 'ağustos', 'eylül', 'ekim', 'kasım', 'aralık'];
/** Gün: tarih hücresi, GG.AA.YYYY, YYYY-AA-GG, "5 Ocak 2024". GG/AA/YYYY yalnız gün 12'den büyükse (ay/gün sırası belirsiz). */
export function tarihOku(h, bugun) {
  let v;
  if (h.t === 'tarih') v = h.v;
  else {
    if (h.t === 'sayi') return olmaz('sayı var; tarihi GG.AA.YYYY yazın');
    const m = metinOku(h);
    if (m.hata) return m;
    const t = kucuk(m.v);
    const yap = (y, a, g) => `${y}-${String(a).padStart(2, '0')}-${String(g).padStart(2, '0')}`;
    let p;
    if ((p = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(t))) v = yap(p[3], p[2], p[1]);
    else if ((p = /^(\d{4})-(\d\d)-(\d\d)$/.exec(t))) v = t;
    else if ((p = /^(\d{1,2}) (\p{L}+) (\d{4})$/u.exec(t)) && AYLAR.includes(p[2])) v = yap(p[3], AYLAR.indexOf(p[2]) + 1, p[1]);
    else if ((p = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(t))) {
      if (Number(p[1]) <= 12 && p[1] !== p[2]) return olmaz('gün / ay sırası belirsiz; GG.AA.YYYY yazın');
      v = yap(p[3], p[2], p[1]);
    } else return olmaz('okunamadı; GG.AA.YYYY yazın');
  }
  const d = new Date(`${v}T00:00:00Z`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== v) return olmaz('böyle bir gün yok');
  if (v < '1950-01-01') return olmaz('tarih çok eski');
  if (v > bugun) return olmaz('ileri bir tarih');
  return deger(v);
}
/** Gün, Türkiye saatiyle günün başı olarak saklanır */
const gunBasi = (v) => `${v}T00:00:00+03:00`;
export const bugunTr = (simdi) => new Date(simdi.getTime() + 3 * 3_600_000).toISOString().slice(0, 10);

// ------------------------------------------------------------------ Kararlı kimlik

/** 16 baytı RFC 9562 sürüm 8 UUID'ye çevirir */
function uuid(ozet) {
  const b = Buffer.from(ozet.subarray(0, 16));
  b[6] = (b[6] & 0x0f) | 0x80;
  b[8] = (b[8] & 0x3f) | 0x80;
  return b.toString('hex').replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5');
}
/**
 * İlanın veritabanı kimliği ofis + portföy numarasından türetilir: numara KARAYS'ta saklanmadığı hâlde aynı ilan ikinci kez
 * yazılamaz, eşleşme kayıt dosyasına da bağlı değildir.
 */
export const ilanKimligi = (ofis, portfoy) => uuid(createHash('sha256').update(`karays-excel:ilan:${ofis}:${portfoy}`).digest());
/**
 * Müşterininki ofis + dosyadaki ad, telefon ve e-postadan. Panelde telefon değişse, kişi çöpe atılsa ya da anonimleştirilse bile aynı
 * satır yeniden yazılmaz. scrypt: kimlik anonimleştirilen kayıtta da kalır; ondan denemeyle ad ve telefona dönmek pahalı olsun.
 */
export const musteriKimligi = (ofis, { ad, telefon, eposta }) => uuid(scryptSync(JSON.stringify([kucuk(ad), telefon, eposta]), `karays-excel:musteri:${ofis}`, 16, { N: 4096, r: 8, p: 1 }));

const telefonAnahtari = (v) => (v ? v.replace(/\D/g, '').slice(-10) : null);

// ------------------------------------------------------------------ Satırlar

/** Uygulamadaki customerSchema (app/actions/admin-crm.ts) dışa açık değil; aynı kurallar. Eşitliği birim testi denetler. */
const temizle = (v) => v.replace(/[<>]/g, '').trim();
const kisaMetin = (max) => z.string().max(max, { error: `En fazla ${max} karakter olabilir.` }).transform((v) => temizle(v) || null).nullable();
const musteriSemasi = z.object({
  full_name: z.string().trim().min(2, { error: 'Ad soyad en az 2 karakter olmalıdır.' }).max(100, { error: 'En fazla 100 karakter olabilir.' }).transform(temizle).refine((v) => v.length >= 2, { error: 'Ad soyad en az 2 karakter olmalıdır.' }),
  phone: phoneField.nullable(),
  phone2: phoneField.nullable(),
  email: emailField.nullable(),
  notes: kisaMetin(4000),
  area: kisaMetin(120),
});
const ilanSemasi = propertyPatchSchema.pick({ title: true, description: true, price: true, gross_m2: true, net_m2: true, room_count: true, living_room_count: true, building_age: true, floor: true, total_floors: true });
const adresSemasi = locationSchema;

/** Uygulamanın kabul ettiği numaradan eksik / fazla haneli olan ayrıca elenir: ör. "0555 00 12 34" uygulamada 10 hane sayılır */
function telefonHatasi(v) {
  const n = normalizePhone(v);
  // Uygulama 10 haneyi Türkiye numarası sayıp başına 90 koyar: 10 haneli yurt dışı numarası yanlış ülkeye dönerdi
  if (/^\+(?!90)[1-9]/.test(v)) return n === v.replace(/\D/g, '') && n.length <= 15 ? null : 'hane sayısı yanlış';
  // 90'dan sonra yine 90: "+90 532 123 45" gibi ülke koduyla yazılmış eksik numara uygulamada 10 haneli yerel numara sanılır
  return /^90(?!90)[1-9]\d{9}$/.test(n ?? '') ? null : 'eksik ya da fazla hane var (ör. 0532 123 45 67; yurt dışı +49 …)';
}

/** Hücreleri okuyup `deger`leri toplar; hata ve uyarılar sütun adıyla satıra yazılır */
function okuyucu(sayfa, satir) {
  const s = SAYFALAR[sayfa].sutunlar;
  return {
    hata: (k, m) => satir.hatalar.push({ sutun: s[k]?.ad ?? '', m }),
    uyari: (k, m) => satir.uyarilar.push({ sutun: s[k]?.ad ?? '', m }),
    al(k, cevir = metinOku) {
      const h = satir.h[k];
      if (!h) return null;
      const r = cevir(h);
      if (r.hata) {
        this.hata(k, r.hata);
        return null;
      }
      if (r.uyari) this.uyari(k, r.uyari);
      return r.v;
    },
    zorunlu(k, cevir) {
      if (!satir.h[k]) this.hata(k, 'boş');
      return this.al(k, cevir);
    },
    sema(sema, girdi) {
      const r = sema.safeParse(girdi);
      if (r.success) return r.data;
      // Şemada Türkçe iletisi olmayan tek denetim uzunluktur
      for (const i of r.error.issues) this.hata(i.path[0], /^Too big/.test(i.message) ? 'çok uzun' : i.message);
      return null;
    },
  };
}

const yerAra = (liste, ad) => liste.filter((x) => [x.slug, slugify(x.name)].includes(slugify(ad)));

/** Dosyadaki satırların geçtiği ilçeler: mahalle listesi büyük olduğundan panel yalnız bunların mahallelerini okur */
export function gerekenIlceler(ham, { iller, ilceler }) {
  const { harita } = basliklar('ilan', ham[0]);
  const adlar = new Map();
  for (const { hucreler } of ham.slice(1)) {
    const h = {};
    for (const [k, v] of hucreler) if (harita.has(k) && v.t === 'metin') h[harita.get(k)] = v.v;
    if (h.il && h.ilce && h.mahalle) adlar.set(JSON.stringify([slugify(h.il), slugify(h.ilce)]), h);
  }
  const out = new Set();
  for (const h of adlar.values()) for (const c of yerAra(iller, h.il)) for (const d of yerAra(ilceler.filter((x) => x.city_id === c.id), h.ilce)) out.add(d.id);
  return [...out];
}

function yerBul(o, h, durumu, secim) {
  const bos = { city_id: null, district_id: null, neighborhood_id: null };
  const [il, ilce, mahalle] = ['il', 'ilce', 'mahalle'].map((k) => o.al(k));
  // Aynı ilçede aynı adlı yerler varsa yazılan tür ("Mah.", "Köyü") belirler; yine de belirsizse satır hata verir. Semt tek mahalleye bağlıysa o mahalle yazılır
  const mahalleAra = (liste, ad) => {
    const ayni = placeMatches(liste, ad, (x) => x.name, (x) => x.kind === 'koy');
    if (ayni.length) return ayni;
    const adres = liste.filter((x) => x.slug === placeKey(ad));
    if (adres.length) return adres.filter((x) => x.kind !== 'koy');
    const semt = new Set((durumu.semtler ?? []).filter((x) => x.slug === placeKey(ad)).map((x) => x.neighborhood_id));
    return liste.filter((x) => semt.has(x.id));
  };
  if (!il) {
    if (h.ilce || h.mahalle) o.hata('il', 'boş, ama ilçe ya da mahalle yazılmış');
    else if (!h.il) o.uyari('il', 'boş; yayından önce panelde seçilmeli');
    return bos;
  }
  const c = yerAra(durumu.iller, il);
  if (c.length !== 1) return o.hata('il', `${goster(il)} yer listesinde yok`), bos;
  if (!ilce) {
    if (h.mahalle) o.hata('ilce', 'boş, ama mahalle yazılmış');
    else if (!h.ilce) o.uyari('ilce', 'boş; yayından önce panelde seçilmeli');
    return { ...bos, city_id: c[0].id };
  }
  const d = yerAra(durumu.ilceler.filter((x) => x.city_id === c[0].id), ilce);
  if (d.length !== 1) return o.hata('ilce', `${goster(ilce)} bu ilin ilçe listesinde yok`), bos;
  const yer = { ...bos, city_id: c[0].id, district_id: d[0].id };
  if (!mahalle) return yer;
  const m = mahalleAra(durumu.mahalleler.filter((x) => x.district_id === d[0].id), sade(mahalle));
  if (m.length === 1) return { ...yer, neighborhood_id: m[0].id };
  const neden = `${goster(mahalle)} bu ilçenin mahalle listesinde ${m.length ? 'birden çok kez var' : 'yok'}`;
  if (secim.mahallesizKabul) o.uyari('mahalle', `${neden}; ilan mahallesiz yazılır`);
  else o.hata('mahalle', `${neden} (${secim.mahallesizIpucu ?? 'mahallesiz yazmak için --mahallesiz-kabul'})`);
  return yer;
}

/**
 * Metinde telefon ya da e-posta (tekrar sayıları sınırlı: uzun metinde de doğrusal). Yaygın yazımları yakalar, hepsini değil.
 * Başında 0 / 90 / 0090 olan numarada hanelerin nasıl bölündüğüne bakılmaz; gün.ay.yıl ile başlayan sayı dizisi numara sayılmaz.
 */
const AYRAC = String.raw`[\s().\/_\-\u2010-\u2015\u2212]`;
const ILETISIM = new RegExp(
  [
    String.raw`(?<!\d)(?!\d\d[.\/\-][01]\d[.\/\-](?:19|20)\d\d)(?:(?:00|\+)?90|0)${AYRAC}{0,3}[2-5](?:${AYRAC}{0,3}\d){9}(?!\d)`,
    String.raw`(?<!\d)5\d{2}${AYRAC}{0,3}\d{3}${AYRAC}{0,3}\d{2}${AYRAC}{0,3}\d{2}(?!\d)`,
    // Baştaki 0'ı yazılmamış sabit hat: yalnız 3-3-2-2 bölünmüşse (fiyat ve ada / parsel ile karışmasın)
    String.raw`(?<!\d)[2-4]\d{2}[\s)\-]{1,3}\d{3}[\s\-]{1,3}\d{2}[\s\-]{1,3}\d{2}(?!\d)`,
    String.raw`[\p{L}\p{N}_.+\-]@(?:[\p{L}\p{N}_\-]{1,63}\.){1,4}\p{L}{2}`,
  ].join('|'),
  'iu',
);

function ilanSatiri(satir, durumu, secim) {
  const { h } = satir;
  const o = okuyucu('ilan', satir);
  const portfoy = o.zorunlu('portfoy');
  if (portfoy) {
    if (portfoy.length > 60) o.hata('portfoy', 'en fazla 60 karakter olabilir');
    satir.portfoy = sade(portfoy).toLocaleUpperCase('tr-TR').slice(0, 60);
  }
  const d = o.zorunlu('durum', durum);
  if (portfoy && d && d !== 'yayinda') {
    satir.atla = `durumu ${DURUMLAR[d]}; yalnız "Yayında" olanlar aktarılır`;
    satir.uyarilar.length = satir.hatalar.length = 0;
    return;
  }
  const listing_type = o.zorunlu('tur', ilanTuru);
  const tipler = secenek(Object.fromEntries(durumu.tipler.map((t) => [t.slug, t.name])));
  const tipKodu = o.zorunlu('tip', tipler);
  const tip = durumu.tipler.find((t) => t.slug === tipKodu);
  const currency = o.zorunlu('currency', paraBirimi);
  const odalar = o.al('room_count', oda);
  let salon = o.al('living_room_count', tamSayi);
  if (odalar && odalar.salon !== null) {
    if (h.living_room_count && salon !== odalar.salon) o.hata('living_room_count', 'Oda Sayısı sütunundaki salonla aynı değil');
    salon = odalar.salon;
  }
  const baslik = o.zorunlu('title');
  const veri = o.sema(ilanSemasi, {
    ...(baslik === null ? {} : { title: baslik }),
    description: o.al('description'),
    price: o.al('price', (x) => fiyat(x, currency, listing_type)),
    gross_m2: o.al('gross_m2', alan),
    net_m2: o.al('net_m2', alan),
    room_count: odalar?.oda ?? null,
    living_room_count: salon,
    building_age: o.al('building_age', tamSayi),
    floor: o.al('floor', kat),
    total_floors: o.al('total_floors', tamSayi),
  });
  const adres = o.sema(adresSemasi, { address: o.al('address'), latitude: null, longitude: null });
  const yer = yerBul(o, h, durumu, secim);
  if (secim.adresYasak && adres?.address) o.hata('address', secim.adresYasak);
  if (secim.iletisimDenetle) {
    if (ILETISIM.test(adres?.address ?? '')) o.hata('address', 'telefon ya da e-posta var; kişi bilgisi alınmaz, hücrede yalnız adres kalsın');
    // Başlık sitede görünür ve ilanın işlem kaydına da yazılır: uyarı yetmez
    if (ILETISIM.test(veri?.title ?? '')) o.hata('title', 'telefon ya da e-posta var; başlıktan silin');
    if (ILETISIM.test(veri?.description ?? '')) o.uyari('description', 'telefon ya da e-posta var; bu metin sitede görünür, mal sahibinin bilgisiyse silin');
  }
  if (satir.hatalar.length) return;
  if (!h.price) o.uyari('price', 'boş; yayından önce panelde girilmeli');
  if (veri.title !== baslik) o.uyari('title', 'HTML etiketi silindi');
  if (veri.title.length < 10) o.uyari('title', '10 karakterden kısa; bu hâliyle yayınlanamaz');
  if ((veri.description ?? '').length < 50) o.uyari('description', '50 karakterden kısa ya da boş; bu hâliyle yayınlanamaz');
  if (tip.category === 'arsa' && veri.gross_m2 && veri.gross_m2 < 100) o.uyari('gross_m2', `${veri.gross_m2} m² arsa için çok küçük; doğru mu bakın`);
  if (veri.gross_m2 && veri.net_m2 > veri.gross_m2) o.uyari('net_m2', 'brüt alandan büyük');
  satir.kayit = { id: ilanKimligi(durumu.ofis.id, satir.portfoy), ...veri, listing_type, property_type_id: tip.id, category: tip.category, currency, ...yer, address: adres.address };
}

function musteriSatiri(satir, durumu, secim) {
  const o = okuyucu('musteri', satir);
  const bugun = bugunTr(secim.simdi);
  const gun = (k) => {
    const v = o.al(k, (x) => tarihOku(x, bugun));
    return v && gunBasi(v);
  };
  const veri = o.sema(musteriSemasi, { full_name: o.zorunlu('full_name') ?? 'boş', phone: o.al('phone'), phone2: o.al('phone2'), email: o.al('email'), notes: o.al('notes'), area: o.al('area') });
  const kayit = { customer_type: o.al('customer_type', musteriTipi), created_at: gun('created_at'), kvkk_consent_at: gun('kvkk_consent_at'), marketing_consent_at: gun('marketing_consent_at'), assigned_to: null };
  const danisman = o.al('danisman');
  if (danisman) {
    const kim = durumu.uyeler.filter((u) => u.ad && kucuk(u.ad) === kucuk(danisman));
    if (kim.length === 1) kayit.assigned_to = kim[0].id;
    else o.hata('danisman', kim.length ? 'bu adla birden çok etkin kullanıcı var' : 'bu adla etkin kullanıcı yok; önce hesabını açın ya da hücreyi boşaltın');
  }
  for (const k of ['phone', 'phone2']) {
    const neden = veri?.[k] && telefonHatasi(veri[k]);
    if (neden) o.hata(k, neden);
  }
  if (!satir.h.phone && !satir.h.email) o.hata('phone', 'telefon ve e-posta boş; en az biri gerekli');
  if (satir.hatalar.length) return;
  const { phone2, ...ana } = veri;
  Object.assign(kayit, { ...ana, phone: ana.phone ?? null, email: ana.email ?? null });
  satir.telefon = telefonAnahtari(kayit.phone);
  kayit.phone2 = phone2 && telefonAnahtari(phone2) !== satir.telefon ? phone2 : null;
  if (/[<>]/.test(satir.h.full_name.v + (satir.h.notes?.v ?? '') + (satir.h.area?.v ?? ''))) o.uyari('', '< ve > işaretleri silindi');
  kayit.id = musteriKimligi(durumu.ofis.id, { ad: kayit.full_name, telefon: satir.telefon, eposta: kayit.email });
  satir.kayit = kayit;
}

/** Şablonun kendi örnek satırı (silinmeden gönderilmiş) */
const ORNEK = {
  ilan: (h) => h.portfoy?.v === 'P-1001' && h.title?.v === 'Etimesgut Elvankent satılık 3+1 daire' && h.address?.v === 'Kurgu Sk. No:12',
  musteri: (h) => h.full_name?.v === 'Örnek Müşterioğlu' && h.phone?.v === '0555 000 00 01',
};

/**
 * @param {{ ilan?: object[], musteri?: object[] }} sayfalar okunmuş satırlar; ilki başlık
 * @param {object} durumu ofisin veritabanındaki hâli (excel-aktar.mjs › durumOku)
 * @param {{ mahallesizKabul?: boolean, simdi: Date, mahallesizIpucu?: string, adresYasak?: string | null, copIpucu?: string, iletisimDenetle?: boolean }} secim
 *   Son dördünü yalnız panel verir: mahalle hatasındaki öneri, dolu açık adresin hata metni, çöp kutusundaki ilanda ne yapılacağı, metinde telefon / e-posta denetimi
 */
export function planla(sayfalar, durumu, secim) {
  const satirlar = [];
  const notlar = [];
  const sayfaUyarilari = [];
  for (const [sayfa, ham] of Object.entries(sayfalar)) {
    if (!ham) continue;
    const { harita, okunmayan } = basliklar(sayfa, ham[0]);
    if (okunmayan.length) notlar.push(`${SAYFALAR[sayfa].ad}: aktarılmayan sütunlar: ${okunmayan.map((x) => x.slice(0, 60)).join(', ')}`);
    const gizli = ham.slice(1).filter((s) => s.gizli).map((s) => s.no);
    if (gizli.length) {
      const m = `${gizli.length} gizli ya da süzülmüş satır var (${gizli.slice(0, 20).join(', ')}${gizli.length > 20 ? ', …' : ''}); bunlar da denetlenir ve sağlamsa aktarılır. İstemiyorsanız dosyadan silin`;
      sayfaUyarilari.push({ sayfa, m });
      notlar.push(`${SAYFALAR[sayfa].ad}: ${m}`);
    }
    for (const { no, hucreler } of ham.slice(1)) {
      const h = {};
      for (const [k, v] of hucreler) if (harita.has(k)) h[harita.get(k)] = v;
      const satir = { sayfa, no, h, hatalar: [], uyarilar: [], sonuc: null };
      satirlar.push(satir);
      if (!Object.keys(h).length) satir.atla = 'tanınan sütunlarda değer yok';
      else if (ORNEK[sayfa](h)) satir.atla = 'şablonun örnek satırı';
      else (sayfa === 'ilan' ? ilanSatiri : musteriSatiri)(satir, durumu, secim);
    }
  }

  // Aynı portföy numarası: içerik de aynıysa fazlası yinelenendir, farklıysa hangisinin doğru olduğu bilinmez
  const imza = (s) => createHash('sha256').update(JSON.stringify(Object.keys(ILAN_SUTUN).map((k) => s.h[k] ?? null))).digest('hex');
  const gruplar = Map.groupBy(satirlar.filter((s) => s.portfoy && s.sayfa === 'ilan'), (s) => s.portfoy);
  for (const grup of gruplar.values()) {
    if (grup.length === 1) continue;
    if (new Set(grup.map(imza)).size > 1) {
      for (const s of grup) {
        s.atla = null;
        s.hatalar.push({ sutun: ILAN_SUTUN.portfoy.ad, m: `aynı numara başka içerikle de var (satır ${grup.filter((x) => x !== s).map((x) => x.no).join(', ')})` });
      }
    } else for (const s of grup.slice(1)) if (!s.atla) s.dosyada = `${grup[0].no}. satırın aynısı`;
  }

  const [telefonlar, epostalar] = [new Map(), new Map()];
  for (const s of satirlar) {
    if (s.sayfa !== 'musteri' || !s.kayit) continue;
    const ayni = [[telefonlar.get(s.telefon), 'telefon'], [epostalar.get(s.kayit.email), 'e-posta']].find(([no]) => no);
    if (ayni) s.dosyada = `${ayni[0]}. satırla aynı ${ayni[1]}; bu satırdaki bilgiler yazılmaz`;
    else {
      if (s.telefon) telefonlar.set(s.telefon, s.no);
      if (s.kayit.email) epostalar.set(s.kayit.email, s.no);
    }
  }

  const ilanlar = new Map(durumu.ilanlar.map((x) => [x.id, x]));
  const musteriler = new Map(durumu.musteriler.map((x) => [x.id, x]));
  const etkin = durumu.musteriler.filter((x) => !x.silinmis);
  const [ofisTel, ofisEposta] = ['telefon', 'eposta'].map((k) => new Set(etkin.map((x) => x[k]).filter(Boolean)));
  const silinen = new Set(durumu.kisiselVeriSilinen);
  let bos = durumu.paket.sinir === null ? Infinity : Math.max(0, durumu.paket.sinir - durumu.paket.kullanilan);
  const kalan = bos;
  for (const s of satirlar) {
    const id = s.kayit?.id;
    const eski = s.sayfa === 'ilan' ? ilanlar.get(id) : musteriler.get(id);
    const [sonuc, neden] = s.hatalar.length
      ? ['hata']
      : s.atla
        ? ['atlandi', s.atla]
        : s.dosyada
          ? ['dosyada', s.dosyada]
          : eski
            ? ['ofiste', `daha önce aktarılmış${eski.silinmis ? ` (şimdi çöp kutusunda)${secim.copIpucu ? `; ${secim.copIpucu}` : ''}` : ''}`]
            : silinen.has(id)
              ? ['ofiste', 'daha önce aktarılmış, kişisel verisi sonradan silinmiş']
              : s.sayfa === 'musteri' && s.telefon && ofisTel.has(s.telefon)
                ? ['ofiste', 'aynı telefonla kayıtlı müşteri var']
                : s.sayfa === 'musteri' && s.kayit.email && ofisEposta.has(s.kayit.email)
                  ? ['ofiste', 'aynı e-postayla kayıtlı müşteri var']
                  : s.sayfa === 'ilan' && --bos < 0
                    ? ['sinir', `pakette ${kalan} ilanlık yer kaldı`]
                    : ['yeni'];
    s.sonuc = sonuc;
    s.neden = neden;
    if (sonuc !== 'yeni') s.uyarilar.length = 0;
  }
  const say = (sayfa) => Object.fromEntries(Object.keys(SONUC).map((k) => [k, satirlar.filter((s) => s.sayfa === sayfa && s.sonuc === k).length]));
  return { satirlar, notlar, sayfaUyarilari, sayilar: { ilan: say('ilan'), musteri: say('musteri') } };
}

/** Rapor satırları. Müşteri satırında ad, telefon ya da e-posta yazılmaz; yalnız satır numarası. */
export function raporSatirlari({ satirlar, sayfaUyarilari }) {
  const out = sayfaUyarilari.map(({ sayfa, m }) => ({ sayfa: SAYFALAR[sayfa].ad, satir: '', sonuc: 'Uyarı', portfoy: '', sutun: '', aciklama: m }));
  for (const s of satirlar) {
    const temel = { sayfa: SAYFALAR[s.sayfa].ad, satir: s.no, sonuc: SONUC[s.sonuc], portfoy: s.portfoy ?? '' };
    if (s.neden) out.push({ ...temel, sutun: '', aciklama: s.neden });
    for (const x of s.sonuc === 'hata' ? s.hatalar : []) out.push({ ...temel, sutun: x.sutun, aciklama: x.m });
    for (const x of s.uyarilar) if (s.sonuc === 'yeni') out.push({ ...temel, sutun: x.sutun, aciklama: `Uyarı: ${x.m}` });
  }
  return out;
}
