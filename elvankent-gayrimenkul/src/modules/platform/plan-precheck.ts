import { isMissingRpc, type RpcErrorLike } from '@/modules/media/finalize';

/**
 * S-14: yeni ekip üyesi açmadan önceki plan / abonelik ön kontrolü (saf; birim testinde içe aktarılır). Veritabanı da aynı
 * kuralları uygular; ön kontrolün amacı hesabın boşuna açılmamasıdır. Okuma başarısızsa kontrol ATLANMAZ (kapalı varsayılan).
 * Tek istisna: org_entitlement fonksiyonu hiç kurulmamışsa (bekleyen migration 20261207000001, PGRST202) kısıtlı mod da
 * yoktur; kullanıcı limiti org_usage ile yine denetlenir.
 */
export type PlanPrecheckDenial = 'plan_limit_users' | 'subscription_restricted' | 'precheck_unavailable';

export const PLAN_PRECHECK_MESSAGE: Record<PlanPrecheckDenial, string> = {
  plan_limit_users: 'Planınızın kullanıcı limitine ulaşıldı. Yeni kullanıcı için planınızı yükseltin veya pasif bir kullanıcıyı çıkarın.',
  subscription_restricted: 'Aboneliğiniz kısıtlı modda: yeni kullanıcı eklenemez. Aboneliği yenileyince haklar hemen geri gelir.',
  precheck_unavailable: 'Plan bilgileri doğrulanamadı; yeni kullanıcı eklenmedi. Lütfen biraz sonra tekrar deneyin.',
};

interface RpcResult {
  data: unknown;
  error: RpcErrorLike | null;
}

export function memberPlanPrecheck(usage: RpcResult, entitlement: RpcResult): PlanPrecheckDenial | null {
  if (usage.error || !usage.data || typeof usage.data !== 'object') return 'precheck_unavailable';
  const u = usage.data as { limits?: { users?: number | null }; usage?: { users?: number } };
  if (u.limits?.users && (u.usage?.users ?? 0) >= u.limits.users) return 'plan_limit_users';

  if (entitlement.error) return isMissingRpc(entitlement.error, 'org_entitlement') ? null : 'precheck_unavailable';
  const row = Array.isArray(entitlement.data) ? (entitlement.data[0] as { can_write?: boolean } | undefined) : undefined;
  if (!row) return 'precheck_unavailable';
  return row.can_write ? null : 'subscription_restricted';
}
