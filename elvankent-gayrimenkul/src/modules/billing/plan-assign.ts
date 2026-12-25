import { z } from 'zod';
import { isUuid } from '@/lib/utils';
import { ActionError, ForbiddenError, assertNoDbError } from '@/platform/actions';
import { parseExtensionPayment, PAYMENT_ERRORS, paymentErrorField, type ExtensionPaymentInput } from '@/modules/billing/extension-payment';
import { istanbulDay, istanbulDayEnd } from '@/modules/billing/istanbul-day';
import { currentEnd, keptLateStart, movesPeriodForward, PAST_DUE_UNAVAILABLE, PERIOD_PATHS_UNAVAILABLE, PLAN_CONFIRM_CODE, planChangeWarning, TRIAL_PLAN_UNAVAILABLE, trialEndToKeep, type CurrentSubscription } from '@/modules/billing/plan-change';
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
 *
 * Dönemi ileri alan atama ve deneme bitişi "ücretsiz / havaleyle ödendi" seçimi ister (elle uzatmayla aynı alanlar ve aynı kayıt; bekleyen
 * migration IK, tek işlemde yazılır). IK yoksa ileri alma kapalıdır, türsüz eski fonksiyona düşülmez; ileri almayan değişiklik eskisi gibi çalışır.
 */

export { PLAN_AAL2_REQUIRED };

type RpcResult = PromiseLike<{ data?: unknown; error: { code?: string; message?: string } | null }>;
/** Havalenin ödeme bilgisi; dönem ileri gitmiyorsa hiç gönderilmez */
interface PaymentArgs { p_type?: string; p_amount?: string; p_paid_on?: string; p_document_no?: string }
type PlanArgs = { p_org: string; p_plan: string; p_status: 'trialing' | 'active' | 'past_due'; p_renewal_at?: string };
type TrialEndArgs = { p_org: string; p_ends_at: string };
interface RpcClient {
  rpc: {
    (fn: 'platform_set_org_plan_typed', args: PlanArgs & PaymentArgs): RpcResult;
    (fn: 'platform_set_trial_end_typed', args: TrialEndArgs & PaymentArgs): RpcResult;
    (fn: 'platform_set_trial_end', args: TrialEndArgs): RpcResult;
    (fn: 'platform_set_org_plan', args: PlanArgs): RpcResult;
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
  /** Dönem ileri gidiyorsa zorunlu tür ve ödeme bilgisi (form girdisi) */
  payment?: ExtensionPaymentInput | null;
  /** Güncel abonelik; yetki ve girdi denetiminden SONRA okunur */
  readCurrent?: () => Promise<CurrentSubscription | null>;
}

/** assigned: yeni abonelik satırı · changed: süren denemede paket değişti, bitiş aynı · unchanged: ofis zaten bu pakette */
export type PlanAssignOutcome = { result: 'assigned' | 'changed' | 'unchanged' };

const changedMeanwhile = () => new ActionError('Abonelik siz sayfayı açtıktan sonra değişti; hiçbir şey yazılmadı. Sayfayı yenileyip yeniden deneyin.', 'subscription_changed');

/** Dönem ileri gidiyorsa seçim ve ödeme bilgisi zorunlu; gitmiyorsa gelmemelidir (ekran eskimiş demektir) */
function paymentArgs(forward: boolean, payment: ExtensionPaymentInput | null | undefined, now: Date): PaymentArgs {
  if (!forward) {
    if (payment?.type) throw changedMeanwhile();
    return {};
  }
  const p = parseExtensionPayment(payment, now);
  if (!p.ok) throw paymentError(p.code, p.error);
  const { type, amount, paidOn, documentNo } = p.value;
  return { p_type: type, ...(amount ? { p_amount: amount } : {}), ...(paidOn ? { p_paid_on: paidOn } : {}), ...(documentNo ? { p_document_no: documentNo } : {}) };
}
const paymentError = (code: string, message: string) => {
  const field = paymentErrorField(code);
  return new ActionError(message, code, field ? { [field]: [message] } : undefined);
};
/** Ödeme bilgisinin veritabanı retleri; tanınmayan hata çağıranda kalır */
function throwPaymentError(error: { message?: string } | null) {
  const message = error?.message ?? '';
  if (message === 'not_an_extension') throw changedMeanwhile();
  if (Object.hasOwn(PAYMENT_ERRORS, message)) throw paymentError(message, PAYMENT_ERRORS[message as keyof typeof PAYMENT_ERRORS]);
}

/** Süren denemede paket değişikliği: bitiş aynı kalır; beklenen paket ya da bitiş tutmazsa veritabanı reddeder. Yinelenmesi güvenlidir. */
async function changeTrialPlan(supabase: RpcClient, orgId: string, planId: string, expected: { plan: string; endsAt: string }): Promise<PlanAssignOutcome> {
  const { data, error } = await supabase.rpc('platform_change_trial_plan', { p_org: orgId, p_plan: planId, p_expected_plan: expected.plan, p_expected_trial_end: expected.endsAt });
  if (error?.code === '42501' || error?.message === 'forbidden') throw new ForbiddenError(PLAN_AAL2_REQUIRED);
  if (error?.code === 'PGRST202') throw new ActionError(TRIAL_PLAN_UNAVAILABLE, 'trial_plan_unavailable');
  if (error?.message && ['subscription_changed', 'no_trial_subscription', 'trial_expired'].includes(error.message)) throw changedMeanwhile();
  assertNoDbError(error);
  return { result: (data as { result?: string } | null)?.result === 'unchanged' ? 'unchanged' : 'changed' };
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
  if (subStatus === 'trialing' && input.seenTrial && current?.status !== 'trialing') throw changedMeanwhile();
  if (current && trialEndToKeep(current, subStatus, now)) {
    if (input.seenTrial === null) throw changedMeanwhile();
    return changeTrialPlan(session.supabase, input.orgId, planId, input.seenTrial ?? { plan: current.planId ?? '', endsAt: current.trialEndsAt ?? '' });
  }
  const forward = movesPeriodForward(current, subStatus, renewalEnd, now);
  // Bitişi görünmeyen aktif abonelikte iptal bildirimi olabilir (konsol okumaz): seçim gelmişse ileri olup olmadığına veritabanı karar verir
  const endUnknown = current?.status === 'active' && !currentEnd(current) && subStatus !== 'past_due' && !!input.payment?.type;
  const payment = paymentArgs(forward || endUnknown, input.payment, now);
  const warning = planChangeWarning(current, subStatus, renewalEnd, now);
  if (warning && !input.confirmed) throw new ActionError(warning, PLAN_CONFIRM_CODE);
  const args: PlanArgs = { p_org: input.orgId, p_plan: planId, p_status: subStatus, ...(renewalAt ? { p_renewal_at: renewalAt } : {}) };
  let { error } = await session.supabase.rpc('platform_set_org_plan_typed', { ...args, ...payment });
  if (error?.code === 'PGRST202') {
    if (forward || endUnknown) throw new ActionError(PERIOD_PATHS_UNAVAILABLE, 'extension_unavailable');
    if (keptLateStart(current, subStatus, now)) throw new ActionError(PAST_DUE_UNAVAILABLE, 'past_due_unavailable');
    ({ error } = await session.supabase.rpc('platform_set_org_plan', args));
  }
  throwPaymentError(error);
  if (error?.code === '42501' || error?.message === 'forbidden') throw new ForbiddenError(PLAN_AAL2_REQUIRED);
  if (error?.message?.includes('invalid_renewal_at')) throw new ActionError('Dönem sonu bugünden sonra ve en çok 400 gün ileride olmalıdır.', 'invalid_renewal_at');
  if (error?.code === 'PGRST202') throw new ActionError('Dönem sonu ayarı henüz etkin değil (bekleyen migration ST); "Aktif" atama yapılamaz.', 'renewal_unavailable');
  assertNoDbError(error);
  return { result: 'assigned' };
}

export interface TrialEndInput {
  orgId: string;
  /** YYYY-MM-DD; o günün sonu (İstanbul) kaydedilir */
  day: string;
  payment?: ExtensionPaymentInput | null;
  readCurrent: () => Promise<CurrentSubscription | null>;
}

/** Güncel denemenin bitişi (bekleyen migration H; plan, durum ve limit değişmez). İleri alınıyorsa tür ve ödeme bilgisi zorunludur. */
export async function setTrialEnd(session: { supabase: RpcClient; mfa: { aal: 'aal1' | 'aal2' } }, input: TrialEndInput, now: Date = new Date()): Promise<null> {
  if (!isUuid(input.orgId)) throw new ActionError('Organizasyon bulunamadı.');
  const endsAt = istanbulDayEnd(input.day);
  if (!endsAt) throw new ActionError('Geçerli bir tarih seçin.');
  const current = await input.readCurrent();
  const end = current?.status === 'trialing' ? currentEnd(current) : null;
  const forward = !end || istanbulDay(endsAt) > istanbulDay(end);
  if (forward && session.mfa.aal !== 'aal2') throw new ForbiddenError(PLAN_AAL2_REQUIRED);
  const payment = paymentArgs(forward, input.payment, now);
  const args: TrialEndArgs = { p_org: input.orgId, p_ends_at: endsAt.toISOString() };
  let { error } = await session.supabase.rpc('platform_set_trial_end_typed', { ...args, ...payment });
  if (error?.code === 'PGRST202') {
    if (forward) throw new ActionError(PERIOD_PATHS_UNAVAILABLE, 'extension_unavailable');
    ({ error } = await session.supabase.rpc('platform_set_trial_end', args));
  }
  if (error?.code === '42501' || error?.message === 'forbidden') throw new ForbiddenError(PLAN_AAL2_REQUIRED);
  throwPaymentError(error);
  if (error?.message?.includes('invalid_trial_end')) throw new ActionError('Deneme bitişi en az 1 gün, en çok 365 gün sonrası olmalıdır.', 'invalid_trial_end');
  if (error?.message?.includes('no_trial_subscription')) throw new ActionError('Bu ofisin etkin bir deneme aboneliği yok; önce planı "Deneme" durumunda atayın.', 'no_trial');
  if (error?.code === 'PGRST202') throw new ActionError('Pilot süresi ayarı henüz etkin değil (bekleyen migration H).', 'trial_end_unavailable');
  assertNoDbError(error);
  return null;
}
