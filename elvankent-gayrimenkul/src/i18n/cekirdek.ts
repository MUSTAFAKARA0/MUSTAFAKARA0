/**
 * İç sözlük çekirdeği (saf; sunucu, istemci ve testte aynı).
 *
 * Türkçe metin asıl kaynaktır ve bileşenin modülüyle birlikte gelir. İngilizce karşılığı yoksa TÜRKÇE gösterilir;
 * eksik anahtarı `tests/unit/i18n-sozluk.test.mjs` yakalar. Cümle parçalanmaz: tam cümle + `{ad}` yer tutucusu.
 */
export const LOCALES = ['tr', 'en'] as const;
export type Locale = (typeof LOCALES)[number];
/** Dilin kendi adı ve kısaltması (dil seçici); bayrak kullanılmaz */
export const DIL_ADLARI: Record<Locale, { ad: string; kisa: string }> = {
  tr: { ad: 'Türkçe', kisa: 'TR' },
  en: { ad: 'English', kisa: 'EN' },
};

/** Çoğul biçimde `{n}` seçimi belirler */
export type Mesaj = string | { one?: string; other: string };
export type Sozluk = Record<string, Mesaj>;
export interface Modul<D extends Sozluk = Sozluk> {
  /** Kayıt adı: dosya yolu ile aynı (ör. 'site/dil' → tr/site/dil.ts ve en/site/dil.ts) */
  ad: string;
  tr: D;
}
export const modul = <const D extends Sozluk>(ad: string, tr: D): Modul<D> => ({ ad, tr });
/** İngilizce dosyanın tipi: fazla anahtar tip hatasıdır, eksik anahtarı birim testi yakalar */
export type Ceviri<M> = M extends Modul<infer D> ? Partial<Record<keyof D & string, Mesaj>> : never;
/** Modül adı → çeviriler */
export type Kayit = Record<string, Partial<Record<string, Mesaj>>>;

type Ad<S> = S extends `${string}{${infer P}}${infer R}` ? P | Ad<R> : never;
type AdM<M> = M extends string ? Ad<M> : M extends { other: infer O } ? Ad<O> : never;
/** Yer tutucusu olan metinde parametre zorunludur (unutulursa tip hatası) */
export type T<D extends Sozluk> = {
  <K extends keyof D & string>(k: K, ...a: [AdM<D[K]>] extends [never] ? [] : [Record<AdM<D[K]> & string, string | number>]): string;
  /** Sayı, tarih ve para biçimi de aynı dilde olsun diye çevirici dilini taşır */
  readonly locale: Locale;
};

export function cevirici<D extends Sozluk>(m: Modul<D>, locale: Locale, ceviriler?: Partial<Record<string, Mesaj>>): T<D> {
  const t = (k: string, p?: Record<string, string | number>) => {
    const ceviri = locale === 'tr' ? undefined : ceviriler?.[k];
    let v: Mesaj = ceviri ?? m.tr[k];
    if (typeof v !== 'string') {
      const tur = new Intl.PluralRules(ceviri === undefined ? 'tr' : locale).select(Number(p?.n));
      v = (tur === 'one' ? v.one : undefined) ?? v.other;
    }
    return p ? v.replace(/\{(\w+)\}/g, (_, x: string) => String(p[x] ?? '')) : v;
  };
  return Object.assign(t, { locale }) as T<D>;
}

/** Türkçe çevirici: `t` verilmeyen eski çağrıların varsayılanı */
export const trCevirici = <D extends Sozluk>(m: Modul<D>): T<D> => cevirici(m, 'tr');

type Kod<D, G extends string> = keyof D extends infer K ? (K extends `${G}.${infer X}` ? X : never) : never;
const grupKodlari = (m: Modul, grup: string) => Object.keys(m.tr).filter((k) => k.startsWith(`${grup}.`));

/** 'grup.kod' anahtarlarından kod → etiket haritası. Kod değeri (durum, rol, özellik anahtarı) çevrilmez. */
export function etiketHaritasi<D extends Sozluk, G extends string>(m: Modul<D>, grup: G, t: T<D> = trCevirici(m)): Record<Kod<D, G>, string> {
  const cevir = t as unknown as (k: string) => string;
  return Object.fromEntries(grupKodlari(m, grup).map((k) => [k.slice(grup.length + 1), cevir(k)])) as Record<Kod<D, G>, string>;
}
/** 'grup.kod' anahtarlarından kod → ileti: kullanıcının dilinde, gösterilirken kurulur (platform/actions.ts › Ileti). Sıra sözlükteki sıradır. */
export function iletiHaritasi<D extends Sozluk, G extends string>(m: Modul<D>, grup: G): Record<Kod<D, G>, (_: unknown, cevir: <E extends Sozluk>(m: Modul<E>) => T<E>) => string> {
  return Object.fromEntries(grupKodlari(m, grup).map((k) => [k.slice(grup.length + 1), (_: unknown, cevir: <E extends Sozluk>(m: Modul<E>) => T<E>) => (cevir(m) as unknown as (k: string) => string)(k)])) as Record<Kod<D, G>, (_: unknown, cevir: <E extends Sozluk>(m: Modul<E>) => T<E>) => string>;
}
/** Aynı gruptan seçenek listesi; sıra sözlükteki sıradır */
export function etiketSecenekleri<D extends Sozluk, G extends string>(m: Modul<D>, grup: G, t: T<D> = trCevirici(m)): { value: Kod<D, G>; label: string }[] {
  const cevir = t as unknown as (k: string) => string;
  return grupKodlari(m, grup).map((k) => ({ value: k.slice(grup.length + 1) as Kod<D, G>, label: cevir(k) }));
}
