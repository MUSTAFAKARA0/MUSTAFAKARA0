import { trCevirici, type T } from '@/i18n/cekirdek';
import { ABONELIK_KURALI } from '@/i18n/tr/konsol/abonelik-kurali';

/**
 * Konsol alanlarının "süre dolunca ne olur" metinleri. Kural veritabanındadır (org_entitlement_core); burada yalnız anlatılır.
 * Politika bayrağının durumu ve gün sayıları org_entitlement() dönüşünden gelir; okunamazsa iki durum birlikte yazılır.
 */
export interface TermPolicy {
  /** enforce_subscription_policy; okunamadıysa null */
  enforced: boolean | null;
  graceDays: number;
  suspendDays: number;
}

export function termPolicy(row: { enforced: boolean; paid_grace_days: number; site_suspend_after_days: number } | null | undefined): TermPolicy {
  return { enforced: row ? row.enforced : null, graceDays: row?.paid_grace_days ?? 7, suspendDays: row?.site_suspend_after_days ?? 30 };
}

export function termRule(kind: 'trial' | 'paid', p: TermPolicy, t: T<typeof ABONELIK_KURALI.tr> = trCevirici(ABONELIK_KURALI)): string {
  if (p.enforced === false) return t('kural.kapali');
  const durum = p.enforced === true ? 'acik' : 'belirsiz';
  return kind === 'trial' ? t(`kural.${durum}.trial`, { gun: p.suspendDays }) : t(`kural.${durum}.paid`, { ek: p.graceDays, gun: p.suspendDays });
}
