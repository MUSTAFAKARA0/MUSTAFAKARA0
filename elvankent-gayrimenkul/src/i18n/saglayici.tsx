'use client';

import type { ReactNode } from 'react';
import type { Kayit, Locale } from '@/i18n/cekirdek';
import { DilBaglami } from '@/i18n/istemci';

/** Yalnız İngilizce sayfada çizilir (app/t/[tenant]/layout.tsx) */
export function DilSaglayici({ locale, sozluk, children }: { locale: Locale; sozluk: Kayit; children: ReactNode }) {
  return <DilBaglami value={{ locale, sozluk }}>{children}</DilBaglami>;
}
