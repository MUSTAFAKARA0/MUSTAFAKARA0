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

function consequence(kind: 'trial' | 'paid', p: TermPolicy): string {
  const start = kind === 'trial' ? 'tarih geçince ek süre olmadan ofis kısıtlanır' : `tarih geçince ${p.graceDays} gün ek süre işler, sonra ofis kısıtlanır`;
  return `${start} (yeni kayıt ve ilan yayını durur, sitedeki talep formları kapanır); tarihten ${p.suspendDays} gün sonra ziyaretçi sitesi kapanır. Veri silinmez.`;
}

const upper = (s: string) => s.charAt(0).toLocaleUpperCase('tr-TR') + s.slice(1);

export function termRule(kind: 'trial' | 'paid', p: TermPolicy): string {
  if (p.enforced === true) return upper(consequence(kind, p));
  if (p.enforced === false) return 'Abonelik kısıtlaması şu anda kapalı: tarih geçince ofis kısıtlanmaz, site açık kalır; yalnız uyarı görünür.';
  return `Abonelik kısıtlaması açıksa ${consequence(kind, p)} Kapalıysa yalnız uyarı görünür.`;
}
