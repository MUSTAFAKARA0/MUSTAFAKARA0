import { z } from 'zod';
import { ABONELIK_KURALI } from '@/i18n/tr/konsol/abonelik-kurali';
import { isUuid } from '@/lib/utils';
import { ActionError, ForbiddenError, assertNoDbError, type Ileti } from '@/platform/actions';
import { PLAN_CONFIRM_CODE, planChangeWarning, trialEndToKeep, type CurrentSubscription } from '@/modules/billing/plan-change';
import { PLAN_AAL2_REQUIRED, renewalEndError, renewalEndFromDay } from '@/modules/billing/subscription-term';

/**
 * Konsol "Plan ve abonelik" atamasının gövdesi (setOrganizationPlan eylemi; bekleyen migration ST). Süper yönetici
 * denetimi eylemde (requireSuperAdmin), buradaki denetimler veritabanından ÖNCE erken reddeder; asıl karar
 * platform_set_org_plan içindedir (aal2 süper yönetici, ödeme kilidi, dönem sınırı).
 *
 * "Aktif" ataması ödemesiz en çok 400 günlük tam hak açar (P6 dönem uzatmayla aynı etki): yalnız iki adımlı doğrulanmış
 * (aal2) oturumda yapılır; MFA zorunluluğu bayrağı kapalı olsa bile. aal1 oturum veritabanına hiç gitmez.
 *
 * Mevcut süreyi kısaltan ya da baştan başlatan atama `confirmed` olmadan yapılmaz (PLAN_CONFIRM_CODE). Süren denemede yalnız paket
 * değişiyorsa platform_change_trial_plan çağrılır (bekleyen migration TP): paket ve bitiş tek veritabanı işlemindedir. Fonksiyon
 * yoksa iki adımlı yola DÜŞÜLMEZ, hiçbir şey yazılmaz.
 */

export { PLAN_AAL2_REQUIRED };

type Sade = 'planDegisti' | 'denemePlaniKapali' | 'ofisYok' | 'donem.zorunlu' | 'donem.sinir' | 'donem.kapali' | 'ikiAdimGerekli';
/** İleti, işlemi yapanın dilinde kurulur (platform/actions.ts) */
const ileti = (k: Sade): Ileti => (_, cevir) => cevir(ABONELIK_KURALI)(k);

type RpcResult = PromiseLike<{ data?: unknown; error: { code?: string; message?: string } | null }>;
interface RpcClient {
  rpc: {
    (fn: 'platform_set_org_plan', args: { p_org: string; p_plan: string; p_status: 'trialing' | 'active' | 'past_due'; p_renewal_at?: string }): RpcResult;
    (fn: 'platform_change_trial_plan', args: { p_org: string; p_plan: string; p_expected_plan: string; p_expected_trial_end: string }): RpcResult;
  };
}

export interface PlanAssignInput {
  orgId: string;
  plan: string;
  status: string;
  renewalDay?: string | null;
  /** Mevcut süreyi kısaltan / baştan başlatan atama yöneticiye onaylatıldı */
  confirmed?: boolean;
  /** Yöneticinin ekranında görünen deneme (ekran denemede değilse null; bilinmiyorsa verilmez): arada değişmişse hiçbir şey yazılmaz */
  seenTrial?: { plan: string; endsAt: string } | null;
  /** Güncel abonelik; yetki ve girdi denetiminden SONRA okunur */
  readCurrent?: () => Promise<CurrentSubscription | null>;
}

/** assigned: yeni abonelik satırı · changed: süren denemede paket değişti, bitiş aynı · unchanged: ofis zaten bu pakette */
export type PlanAssignOutcome = { result: 'assigned' | 'changed' | 'unchanged' };

const changedMeanwhile = () => new ActionError(ileti('planDegisti'), 'subscription_changed');

/** Süren denemede paket değişikliği: bitiş aynı kalır; beklenen paket ya da bitiş tutmazsa veritabanı reddeder. Yinelenmesi güvenlidir. */
async function changeTrialPlan(supabase: RpcClient, orgId: string, planId: string, expected: { plan: string; endsAt: string }): Promise<PlanAssignOutcome> {
  const { data, error } = await supabase.rpc('platform_change_trial_plan', { p_org: orgId, p_plan: planId, p_expected_plan: expected.plan, p_expected_trial_end: expected.endsAt });
  if (error?.code === '42501' || error?.message === 'forbidden') throw new ForbiddenError(ileti('ikiAdimGerekli'));
  if (error?.code === 'PGRST202') throw new ActionError(ileti('denemePlaniKapali'), 'trial_plan_unavailable');
  if (error?.message && ['subscription_changed', 'no_trial_subscription', 'trial_expired'].includes(error.message)) throw changedMeanwhile();
  assertNoDbError(error);
  return { result: (data as { result?: string } | null)?.result === 'unchanged' ? 'unchanged' : 'changed' };
}

export async function assignOrganizationPlan(session: { supabase: RpcClient; mfa: { aal: 'aal1' | 'aal2' } }, input: PlanAssignInput, now: Date = new Date()): Promise<PlanAssignOutcome> {
  if (session.mfa.aal !== 'aal2') throw new ForbiddenError(ileti('ikiAdimGerekli'));
  if (!isUuid(input.orgId)) throw new ActionError(ileti('ofisYok'));
  const planId = z.string().regex(/^[a-z][a-z0-9_]{1,30}$/).parse(input.plan);
  const subStatus = z.enum(['trialing', 'active', 'past_due']).parse(input.status);
  let renewalAt: string | undefined;
  let renewalEnd: Date | null = null;
  if (subStatus === 'active') {
    const end = renewalEndFromDay(input.renewalDay);
    if (!end) throw new ActionError(ileti('donem.zorunlu'), 'renewal_required');
    if (renewalEndError(end, now)) throw new ActionError((_, cevir) => renewalEndError(end, now, cevir(ABONELIK_KURALI)) ?? '', 'invalid_renewal_at');
    renewalAt = end.toISOString();
    renewalEnd = end;
  }
  const current = input.readCurrent ? await input.readCurrent() : null;
  if (subStatus === 'trialing' && input.seenTrial && current?.status !== 'trialing') throw changedMeanwhile();
  if (current && trialEndToKeep(current, subStatus, now)) {
    if (input.seenTrial === null) throw changedMeanwhile();
    return changeTrialPlan(session.supabase, input.orgId, planId, input.seenTrial ?? { plan: current.planId ?? '', endsAt: current.trialEndsAt ?? '' });
  }
  if (!input.confirmed && planChangeWarning(current, subStatus, renewalEnd, now)) throw new ActionError((_, cevir) => planChangeWarning(current, subStatus, renewalEnd, now, cevir(ABONELIK_KURALI)) ?? '', PLAN_CONFIRM_CODE);
  const { error } = await session.supabase.rpc('platform_set_org_plan', {
    p_org: input.orgId,
    p_plan: planId,
    p_status: subStatus,
    ...(renewalAt ? { p_renewal_at: renewalAt } : {}),
  });
  if (error?.code === '42501' || error?.message === 'forbidden') throw new ForbiddenError(ileti('ikiAdimGerekli'));
  if (error?.message?.includes('invalid_renewal_at')) throw new ActionError(ileti('donem.sinir'), 'invalid_renewal_at');
  if (error?.code === 'PGRST202') throw new ActionError(ileti('donem.kapali'), 'renewal_unavailable');
  assertNoDbError(error);
  return { result: 'assigned' };
}
