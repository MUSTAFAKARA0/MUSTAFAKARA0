'use client';

import { createContext, useContext, useMemo } from 'react';
import { cevirici, type Kayit, type Locale, type Modul, type Sozluk, type T } from '@/i18n/cekirdek';

/**
 * '#i18n' istemci karşılığı. Sağlayıcı yalnız İngilizce sayfada çizilir; yoksa dil Türkçedir ve metin bileşenin kendi
 * modülünden gelir (Türkçe sayfaya sözlük verisi eklenmez).
 */
export const DilBaglami = createContext<{ locale: Locale; sozluk: Kayit } | null>(null);

export const useLocale = (): Locale => useContext(DilBaglami)?.locale ?? 'tr';
export function useT<D extends Sozluk>(m: Modul<D>): T<D> {
  const c = useContext(DilBaglami);
  const locale = c?.locale ?? 'tr';
  const ceviriler = c?.sozluk[m.ad];
  // Sabit kimlik: etki (useEffect) bağımlılığında kullanılabilir
  return useMemo(() => cevirici(m, locale, ceviriler), [m, locale, ceviriler]);
}
export const getT = useT;
