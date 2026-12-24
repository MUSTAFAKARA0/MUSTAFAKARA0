'use client';

import type { ReactNode } from 'react';
import { useT } from '#i18n';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { CEREZ } from '@/i18n/tr/site/cerez';

/**
 * Çerez tercih penceresinin kabuğu (Radix Dialog). Ayrı dosyadadır: pencere ilk açılışta gerekmediği için
 * cookie-consent.tsx bu kabuğu dinamik yükler ve Radix Dialog ilk betik paketinden çıkar. İçerik (metinler, anahtarlar)
 * cookie-consent.tsx'te kalır.
 */
export default function CookieDialogShell({ open, onOpenChange, children }: { open: boolean; onOpenChange: (open: boolean) => void; children: ReactNode }) {
  const t = useT(CEREZ);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title={t('tercihler')} description={t('pencereAciklama')}>
        {children}
      </DialogContent>
    </Dialog>
  );
}
