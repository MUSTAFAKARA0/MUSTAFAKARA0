/**
 * P1-C · Ofis panelinde abonelik aşaması bildirimi. Kaynak: veritabanındaki org_entitlement() (sunucuda uygulanan karar).
 * Politika bayrağı kapalıyken (enforced=false) hiçbir kısıtlama uygulanmadığı için bildirim üretilmez; eski KI-21 şeridi
 * (subscription-strip.ts) gösterilir. Tam hakta (full) da null: deneme sayacı ve iptal bildirimi eski şeritte kalır.
 * Onaylı politika: 06.12.2026 "P0 Kabulü ve P1 Geliştirme Onayı" §B P1-C.
 */
import type { SubscriptionStrip } from '@/modules/billing/subscription-strip';

export interface EntitlementRow {
  phase: string;
  reason: string;
  days_over: number | null;
  enforced: boolean;
  paid_grace_days: number;
  site_suspend_after_days: number;
}

const gun = (n: number) => `${n} gün`;

export function entitlementNotice(e: EntitlementRow | null, options: { canExport: boolean }): SubscriptionStrip | null {
  if (!e || !e.enforced) return null;
  const { canExport } = options;
  const trial = e.reason === 'trial' || e.reason === 'trial_expired' || e.reason === 'invalid_trial';
  const over = typeof e.days_over === 'number' ? e.days_over : null;
  const exportAdvice = canExport ? 'Verilerinizi görüntüleyebilir ve indirebilirsiniz.' : 'Verilerinizin bir kopyası için ofis yöneticinizle görüşün.';
  const base = { status: 'active' as const, exportLink: canExport, policy: 'P1-C' as const };
  switch (e.phase) {
    case 'grace': {
      const left = over === null ? null : Math.max(e.paid_grace_days - over + 1, 1);
      return {
        ...base,
        state: 'grace',
        tone: 'warning',
        title: 'Abonelik süresi doldu',
        message: `${left === null ? 'Kısa süre içinde' : `${gun(left)} içinde`} yenilerseniz hiçbir kısıtlama olmaz; sonrasında panel kısıtlı moda geçer (yeni ilan, kullanıcı, medya ve müşteri kaydı açılamaz). Verileriniz silinmez.`,
      };
    }
    case 'restricted': {
      const left = over === null ? null : Math.max(e.site_suspend_after_days - over + 1, 1);
      const site = left === null ? 'Ziyaretçi siteniz açık.' : `Ziyaretçi siteniz açık; ${gun(left)} sonra askıya alınır.`;
      return {
        ...base,
        state: 'restricted',
        tone: 'danger',
        title: trial ? 'Deneme süreniz bitti' : 'Panel kısıtlı modda',
        message: `Yeni ilan, kullanıcı, medya ve müşteri kaydı oluşturulamaz; ilan yayına alınamaz ve sitedeki talep formları kapalıdır. ${site} ${exportAdvice} Aboneliği yenileyince haklar hemen geri gelir; verileriniz otomatik olarak silinmez.`,
      };
    }
    case 'suspended':
      return {
        ...base,
        state: 'suspended',
        tone: 'danger',
        title: 'Ziyaretçi siteniz askıya alındı',
        message: `Panel kısıtlı modda ve siteniz ziyaretçilere kapalı. ${exportAdvice} Aboneliği yenileyince site ve haklar hemen geri gelir; verileriniz otomatik olarak silinmez.`,
      };
    default:
      return null;
  }
}
