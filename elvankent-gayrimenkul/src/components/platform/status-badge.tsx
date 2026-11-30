import type { CustomerStatusKey } from '@/modules/platform/customer-status';
import { cn } from '@/lib/utils';

/**
 * Müşteri durumu rozeti: durum yalnız renkle değil SEKLE de anlatılır (yuvarlak, eşkenar dörtgen, halka, noktalı halka,
 * üçgen, taramalı kare). Etiket metni CUSTOMER_STATUS_META'dan gelir (değişmedi); şekil CSS'te (data-k) çizilir.
 */
export function StatusBadge({ status, label, className }: { status: CustomerStatusKey; label: string; className?: string }) {
  return (
    <span className={cn('k-b', className)} data-k={status}>
      {label}
    </span>
  );
}

/** Web sitesi durumu: gerçek kayıt değerleri (draft / active / maintenance) → Taslak / Yayında / Bakımda */
export const SITE_STATE_LABEL = { draft: 'Taslak', active: 'Yayında', maintenance: 'Bakımda' } as const;

export function SiteStateBadge({ state, className }: { state: keyof typeof SITE_STATE_LABEL; className?: string }) {
  return (
    <span className={cn('k-b', className)} data-site={state}>
      {SITE_STATE_LABEL[state]}
    </span>
  );
}
