'use client';

import type { ReactNode } from 'react';
import { Dialog, DialogContent } from '@/components/ui/dialog';

/**
 * Çerez tercih penceresinin kabuğu (Radix Dialog). Ayrı dosyadadır: pencere ilk açılışta gerekmediği için
 * cookie-consent.tsx bu kabuğu dinamik yükler ve Radix Dialog ilk betik paketinden çıkar. İçerik (metinler, anahtarlar)
 * cookie-consent.tsx'te kalır.
 */
export default function CookieDialogShell({ open, onOpenChange, children }: { open: boolean; onOpenChange: (open: boolean) => void; children: ReactNode }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title="Çerez tercihleri" description="Hangi çerez türlerine izin verdiğinizi seçebilirsiniz.">
        {children}
      </DialogContent>
    </Dialog>
  );
}
