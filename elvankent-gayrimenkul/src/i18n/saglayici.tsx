'use client';

import { useContext, useMemo, type ReactNode } from 'react';
import type { Kayit, Locale } from '@/i18n/cekirdek';
import { DilBaglami } from '@/i18n/istemci';

/** Yalnız İngilizce sayfada çizilir (app/t/[tenant]/layout.tsx, app/admin/layout.tsx) */
export function DilSaglayici({ locale, sozluk, children }: { locale: Locale; sozluk: Kayit; children: ReactNode }) {
  return <DilBaglami value={{ locale, sozluk }}>{children}</DilBaglami>;
}

/** Üstteki sağlayıcının sözlüğüne modül ekler (panel ekranları); sağlayıcı yoksa Türkçedir, hiçbir şey değişmez */
export function DilEkle({ sozluk, children }: { sozluk: Kayit; children: ReactNode }) {
  const ust = useContext(DilBaglami);
  const deger = useMemo(() => ust && { locale: ust.locale, sozluk: { ...ust.sozluk, ...sozluk } }, [ust, sozluk]);
  return <DilBaglami value={deger}>{children}</DilBaglami>;
}
