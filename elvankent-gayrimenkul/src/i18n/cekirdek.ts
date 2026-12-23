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
export type T<D extends Sozluk> = <K extends keyof D & string>(
  k: K,
  ...a: [AdM<D[K]>] extends [never] ? [] : [Record<AdM<D[K]> & string, string | number>]
) => string;

export function cevirici<D extends Sozluk>(m: Modul<D>, locale: Locale, ceviriler?: Partial<Record<string, Mesaj>>): T<D> {
  return ((k: string, p?: Record<string, string | number>) => {
    const ceviri = locale === 'tr' ? undefined : ceviriler?.[k];
    let v: Mesaj = ceviri ?? m.tr[k];
    if (typeof v !== 'string') {
      const tur = new Intl.PluralRules(ceviri === undefined ? 'tr' : locale).select(Number(p?.n));
      v = (tur === 'one' ? v.one : undefined) ?? v.other;
    }
    return p ? v.replace(/\{(\w+)\}/g, (_, x: string) => String(p[x] ?? '')) : v;
  }) as T<D>;
}
