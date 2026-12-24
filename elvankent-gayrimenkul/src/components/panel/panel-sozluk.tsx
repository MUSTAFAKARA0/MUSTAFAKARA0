import type { ReactNode } from 'react';
import { useLocale } from '#i18n';
import type { Modul } from '@/i18n/cekirdek';
import { DilEkle } from '@/i18n/saglayici';
import { istemciSozlugu } from '@/i18n/sunucu';

/** Ekrana özel istemci metinleri (listeler: i18n/panel-moduller.ts). Türkçede hiçbir şey eklenmez; kabuğun sözlüğü korunur. */
export function PanelSozluk({ moduller, children }: { moduller: readonly Modul[]; children: ReactNode }) {
  const locale = useLocale();
  return locale === 'tr' ? children : <DilEkle sozluk={istemciSozlugu(moduller)}>{children}</DilEkle>;
}
