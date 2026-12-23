import 'server-only';
import { cache } from 'react';
import { cevirici, type Kayit, type Locale, type Modul, type Sozluk, type T } from '@/i18n/cekirdek';
import { EN } from '@/i18n/en';

/**
 * '#i18n' sunucu karşılığı (package.json › imports › react-server). İstemci karşılığı: istemci.ts; ikisi aynı adları verir.
 *
 * Dil, istek başına bir kez `requireSiteTenant` / `cozSiteTenant` içinde yazılır (React cache). `headers()` OKUNMAZ:
 * ISR sayfaları dinamiğe dönerdi. Sunucu eylemi, route handler ve e-postada bu kayıt yoktur: orada dil PARAMETREDİR
 * (`ceviriciSunucu(M, locale)`).
 */
const depo = cache((): { locale: Locale } => ({ locale: 'tr' }));

export const setLocale = (locale: Locale): void => {
  depo().locale = locale;
};
export const useLocale = (): Locale => depo().locale;

export const ceviriciSunucu = <D extends Sozluk>(m: Modul<D>, locale: Locale): T<D> => cevirici(m, locale, locale === 'en' ? EN[m.ad] : undefined);
export const useT = <D extends Sozluk>(m: Modul<D>): T<D> => ceviriciSunucu(m, depo().locale);
/** `useT` ile aynı; async sunucu bileşeninde (hook kuralı uyarmasın) */
export const getT = useT;

/** İstemciye verilecek çeviriler: yalnız adı sayılan modüller (Türkçede hiç çağrılmaz) */
export function istemciSozlugu(moduller: readonly Modul[]): Kayit {
  return Object.fromEntries(moduller.filter((m) => EN[m.ad]).map((m) => [m.ad, EN[m.ad]]));
}
