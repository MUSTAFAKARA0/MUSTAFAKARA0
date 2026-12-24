'use client';

import { usePathname } from 'next/navigation';
import { useEffect, useMemo, type ReactNode } from 'react';
import { FormValidationTr } from '@/components/common/form-validation-tr';
import type { Kayit, Locale } from '@/i18n/cekirdek';
import { DilBaglami } from '@/i18n/istemci';
import { konsolYoluCevrildi } from '@/i18n/konsol-yollari';

interface Props {
  dil: Locale;
  sozluk: Kayit;
}

/** Çevrilmemiş ekranda değer null'dır: kabuk dahil her istemci metni Türkçedir (ağaç aynı kaldığı için gezinmede durum korunur) */
function useDeger({ dil, sozluk }: Props) {
  const cevrildi = konsolYoluCevrildi(usePathname());
  return useMemo(() => (cevrildi ? { locale: dil, sozluk } : null), [cevrildi, dil, sozluk]);
}

/**
 * Platform konsolunun dil sağlayıcısı. Yalnız Türkçe dışında bir dil seçilmişse çizilir (app/platform/layout.tsx). Hangi ekranın
 * çevrildiği adresten bilinir; kök düzen gezinmede yeniden çalışmadığı için karar istemcide verilir.
 */
export function KonsolDil({ children, ...p }: Props & { children: ReactNode }) {
  const deger = useDeger(p);
  const locale = deger?.locale ?? 'tr';
  // Açılır pencere ve menüler <body> altında çizilir: belge dili de ekranı izler
  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);
  return (
    <DilBaglami value={deger}>
      <div lang={locale} className="contents">
        {children}
      </div>
    </DilBaglami>
  );
}

/** Tarayıcı doğrulama iletileri (kök düzendeki FormValidationTr) ekranın dilinde */
export function KonsolDogrulama(p: Props) {
  return (
    <DilBaglami value={useDeger(p)}>
      <FormValidationTr />
    </DilBaglami>
  );
}
