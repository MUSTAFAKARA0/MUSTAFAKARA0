import type { ReactNode } from 'react';
import { useLocale } from '#i18n';
import { DilEkle } from '@/i18n/saglayici';
import { istemciSozlugu } from '@/i18n/sunucu';
import { SUNUM } from '@/i18n/tr/site/sunum';

/** Sunum metinleri yalnız sunum sayfasında istemciye verilir (sitenin ortak listesi büyümez). Türkçede hiçbir şey eklenmez. */
export function SunumSozluk({ children }: { children: ReactNode }) {
  return useLocale() === 'tr' ? children : <DilEkle sozluk={istemciSozlugu([SUNUM])}>{children}</DilEkle>;
}
