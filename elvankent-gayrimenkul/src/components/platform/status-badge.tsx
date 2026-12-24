import { getT } from '#i18n';
import type { T } from '@/i18n/cekirdek';
import { KONSOL_DURUM } from '@/i18n/tr/konsol/durum';
import type { CustomerStatusKey } from '@/modules/platform/customer-status';
import { cn } from '@/lib/utils';

/**
 * Müşteri durumu rozeti: durum yalnız renkle değil SEKLE de anlatılır (yuvarlak, eşkenar dörtgen, halka, noktalı halka,
 * üçgen, taramalı kare). Etiket metni customerStatusMeta'dan gelir (değişmedi); şekil CSS'te (data-k) çizilir.
 */
export function StatusBadge({ status, label, className }: { status: CustomerStatusKey; label: string; className?: string }) {
  return (
    <span className={cn('k-b', className)} data-k={status}>
      {label}
    </span>
  );
}

/** Web sitesi durumu: gerçek kayıt değerleri (draft / active / maintenance) → Taslak / Yayında / Bakımda */
const siteStateLabel = (t: T<typeof KONSOL_DURUM.tr>) => ({ draft: t('rozet.draft'), active: t('rozet.active'), maintenance: t('rozet.maintenance') });

export function SiteStateBadge({ state, className }: { state: keyof ReturnType<typeof siteStateLabel>; className?: string }) {
  return (
    <span className={cn('k-b', className)} data-site={state}>
      {siteStateLabel(getT(KONSOL_DURUM))[state]}
    </span>
  );
}
