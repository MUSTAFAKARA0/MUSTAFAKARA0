/**
 * P1-C · Ofis panelinde abonelik aşaması bildirimi. Kaynak: veritabanındaki org_entitlement() (sunucuda uygulanan karar).
 * Politika bayrağı kapalıyken (enforced=false) hiçbir kısıtlama uygulanmadığı için bildirim üretilmez; eski KI-21 şeridi
 * (subscription-strip.ts) gösterilir. Tam hakta (full) da null: deneme sayacı ve iptal bildirimi eski şeritte kalır.
 * Onaylı politika: 06.12.2026 "P0 Kabulü ve P1 Geliştirme Onayı" §B P1-C.
 */
import { trCevirici, type T } from '@/i18n/cekirdek';
import { ABONELIK_SERIDI } from '@/i18n/tr/panel/abonelik';
import type { SubscriptionStrip } from '@/modules/billing/subscription-strip';

export interface EntitlementRow {
  phase: string;
  reason: string;
  days_over: number | null;
  enforced: boolean;
  paid_grace_days: number;
  site_suspend_after_days: number;
}

export function entitlementNotice(e: EntitlementRow | null, options: { canExport: boolean }, t: T<typeof ABONELIK_SERIDI.tr> = trCevirici(ABONELIK_SERIDI)): SubscriptionStrip | null {
  if (!e || !e.enforced) return null;
  const { canExport } = options;
  const trial = e.reason === 'trial' || e.reason === 'trial_expired' || e.reason === 'invalid_trial';
  const over = typeof e.days_over === 'number' ? e.days_over : null;
  const oneri = canExport ? t('gorupIndirebilir') : t('yoneticiyleGorusun');
  const base = { status: 'active' as const, exportLink: canExport, policy: 'P1-C' as const };
  switch (e.phase) {
    case 'grace': {
      const left = over === null ? null : Math.max(e.paid_grace_days - over + 1, 1);
      return {
        ...base,
        state: 'grace',
        tone: 'warning',
        title: t('sureDoldu'),
        message: left === null ? t('ekSureBelirsiz') : t('ekSure', { n: left }),
      };
    }
    case 'restricted': {
      const left = over === null ? null : Math.max(e.site_suspend_after_days - over + 1, 1);
      const site = left === null ? t('siteAcik') : t('siteAcikSure', { n: left });
      return {
        ...base,
        state: 'restricted',
        tone: 'danger',
        title: trial ? t('denemenizBitti') : t('kisitliMod'),
        message: t('kisitliAciklama', { site, oneri }),
      };
    }
    case 'suspended':
      return {
        ...base,
        state: 'suspended',
        tone: 'danger',
        title: t('askida'),
        message: t('askidaAciklama', { oneri }),
      };
    default:
      return null;
  }
}
