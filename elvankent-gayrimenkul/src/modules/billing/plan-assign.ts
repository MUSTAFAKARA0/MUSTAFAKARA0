import { z } from 'zod';
import { isUuid } from '@/lib/utils';
import { ActionError, ForbiddenError, assertNoDbError } from '@/platform/actions';
import { NEW_TRIAL_DAYS, PLAN_CONFIRM_CODE, planChangeWarning, trialEndToKeep, type CurrentSubscription } from '@/modules/billing/plan-change';
import { trialEndAvailable } from '@/modules/billing/rpc-probe';
import { PLAN_AAL2_REQUIRED, renewalEndError, renewalEndFromDay } from '@/modules/billing/subscription-term';

/**
 * Konsol "Plan ve abonelik" atamasının gövdesi (setOrganizationPlan eylemi; bekleyen migration ST). Süper yönetici
 * denetimi eylemde (requireSuperAdmin), buradaki denetimler veritabanından ÖNCE erken reddeder; asıl karar
 * platform_set_org_plan içindedir (aal2 süper yönetici, ödeme kilidi, dönem sınırı).
 *
 * "Aktif" ataması ödemesiz en çok 400 günlük tam hak açar (P6 dönem uzatmayla aynı etki): yalnız iki adımlı doğrulanmış
 * (aal2) oturumda yapılır; MFA zorunluluğu bayrağı kapalı olsa bile. aal1 oturum veritabanına hiç gitmez.
 *
 * Mevcut süreyi kısaltan ya da baştan başlatan atama `confirmed` olmadan yapılmaz (PLAN_CONFIRM_CODE); denemedeki ofiste yalnız
 * paket değişiyorsa deneme bitişi atamadan sonra eski değerine geri yazılır (plan-change.ts).
 */

export { PLAN_AAL2_REQUIRED };

type RpcResult = PromiseLike<{ error: { code?: string; message?: string } | null }>;
interface RpcClient {
  rpc: {
    (fn: 'platform_set_org_plan', args: { p_org: string; p_plan: string; p_status: 'trialing' | 'active' | 'past_due'; p_renewal_at?: string }): RpcResult;
    (fn: 'platform_set_trial_end', args: { p_org: string; p_ends_at: string }): RpcResult;
  };
}

export interface PlanAssignInput {
  orgId: string;
  plan: string;
  status: string;
  renewalDay?: string | null;
  /** Mevcut süreyi kısaltan / baştan başlatan atama yöneticiye onaylatıldı */
  confirmed?: boolean;
  /** Güncel abonelik; yetki ve girdi denetiminden SONRA okunur */
  readCurrent?: () => Promise<CurrentSubscription | null>;
}

export interface PlanAssignOutcome {
  /** Paket değişti ama deneme bitişi geri yazılamadı (ofis yeni 14 günlük denemede kaldı): kaybolan eski bitiş; yoksa null */
  trialEndLost: string | null;
}

export async function assignOrganizationPlan(session: { supabase: RpcClient; mfa: { aal: 'aal1' | 'aal2' } }, input: PlanAssignInput, now: Date = new Date()): Promise<PlanAssignOutcome> {
  if (session.mfa.aal !== 'aal2') throw new ForbiddenError(PLAN_AAL2_REQUIRED);
  if (!isUuid(input.orgId)) throw new ActionError('Organizasyon bulunamadı.');
  const planId = z.string().regex(/^[a-z][a-z0-9_]{1,30}$/).parse(input.plan);
  const subStatus = z.enum(['trialing', 'active', 'past_due']).parse(input.status);
  let renewalAt: string | undefined;
  let renewalEnd: Date | null = null;
  if (subStatus === 'active') {
    const end = renewalEndFromDay(input.renewalDay);
    if (!end) throw new ActionError('"Aktif" abonelik için dönem sonu seçin (1 ay, 1 yıl ya da tarih).', 'renewal_required');
    const invalid = renewalEndError(end, now);
    if (invalid) throw new ActionError(invalid, 'invalid_renewal_at');
    renewalAt = end.toISOString();
    renewalEnd = end;
  }
  const current = input.readCurrent ? await input.readCurrent() : null;
  let keepTrialEnd = trialEndToKeep(current, subStatus, now);
  let warning = planChangeWarning(current, subStatus, renewalEnd, now);
  if (keepTrialEnd && !(await trialEndAvailable(session.supabase))) {
    keepTrialEnd = null;
    warning = `Deneme bitişi bu ortamda korunamıyor (bekleyen migration H): bu atama bugünden ${NEW_TRIAL_DAYS} günlük yeni deneme açar.`;
  }
  if (warning && !input.confirmed) throw new ActionError(warning, PLAN_CONFIRM_CODE);
  const { error } = await session.supabase.rpc('platform_set_org_plan', {
    p_org: input.orgId,
    p_plan: planId,
    p_status: subStatus,
    ...(renewalAt ? { p_renewal_at: renewalAt } : {}),
  });
  if (error?.code === '42501' || error?.message === 'forbidden') throw new ForbiddenError(PLAN_AAL2_REQUIRED);
  if (error?.message?.includes('invalid_renewal_at')) throw new ActionError('Dönem sonu bugünden sonra ve en çok 400 gün ileride olmalıdır.', 'invalid_renewal_at');
  if (error?.code === 'PGRST202') throw new ActionError('Dönem sonu ayarı henüz etkin değil (bekleyen migration ST); "Aktif" atama yapılamaz.', 'renewal_unavailable');
  assertNoDbError(error);
  if (!keepTrialEnd) return { trialEndLost: null };
  // Atama yeni denemeyi 14 gün olarak yazdı; bitiş aynı anla geri konur. Başarısızsa atama geri alınmaz, çağıran açıkça bildirir.
  // Eski tarih artık hiçbir abonelik satırının güncel değeri değildir: elle geri girilebilsin diye günlüğe ve çağırana verilir.
  const previousEnd = keepTrialEnd.toISOString();
  const lost = (code: string) => {
    console.error('deneme bitişi geri yazılamadı', { org: input.orgId, code, previousEnd });
    return { trialEndLost: previousEnd };
  };
  try {
    const kept = await session.supabase.rpc('platform_set_trial_end', { p_org: input.orgId, p_ends_at: previousEnd });
    return kept.error ? lost(kept.error.code ?? 'yok') : { trialEndLost: null };
  } catch {
    return lost('istek');
  }
}
