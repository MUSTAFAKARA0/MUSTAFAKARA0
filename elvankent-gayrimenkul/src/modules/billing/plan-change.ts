/**
 * Konsol "Plan ve abonelik" atamasının mevcut süreye etkisi (saf; form ve sunucu eylemi ortak kullanır).
 *
 * platform_set_org_plan her atamada eski satırı kapatıp yenisini açar: "Deneme" her zaman 14 gün, "Ödeme gecikmiş" dönem
 * sonusuz yazılır, "Aktif" verilen tarihi alır. Bu yüzden süreyi kısaltan ya da baştan başlatan atama önce açıkça onaylatılır;
 * yalnız paket değiştirilirken mevcut bitiş korunur. Abonelik kuralı (org_entitlement_core) burada değişmez.
 */
import { formatDate } from '@/lib/format';
import { istanbulDay } from '@/modules/billing/istanbul-day';
import { renewalDayBounds } from '@/modules/billing/subscription-term';

export type AssignableStatus = 'trialing' | 'active' | 'past_due';

/** Güncel abonelik (platform_organizations satırı) */
export interface CurrentSubscription {
  status: string | null;
  trialEndsAt: string | null;
  renewalAt: string | null;
}

/** Bu kodla dönen ret, aynı isteğin `confirmed` ile yinelenmesini bekler (metin onay penceresinde gösterilir) */
export const PLAN_CONFIRM_CODE = 'plan_confirmation_required';

/** platform_set_org_plan'ın yeni denemeye yazdığı süre */
export const NEW_TRIAL_DAYS = 14;
const DAY_MS = 86_400_000;

export const isAssignable = (s: string | null | undefined): s is AssignableStatus => s === 'trialing' || s === 'active' || s === 'past_due';

/** Güncel aboneliğin tam hak bitişi: denemede deneme bitişi, ödenen abonelikte dönem sonu; yoksa null. */
export function currentEnd(sub: CurrentSubscription | null): Date | null {
  if (!sub || !isAssignable(sub.status)) return null;
  const raw = sub.status === 'trialing' ? sub.trialEndsAt : sub.renewalAt;
  if (!raw) return null;
  const d = new Date(raw);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Formun başlangıç değerleri: mevcut durum ve mevcut dönem sonu. Seçilebilir bir dönem sonu yoksa boş (yönetici açıkça seçer). */
export function initialPlanSelection(sub: CurrentSubscription, now: Date = new Date()): { status: AssignableStatus; renewalDay: string } {
  const status = isAssignable(sub.status) ? sub.status : 'active';
  const end = status === 'trialing' ? null : currentEnd(sub);
  const day = end ? istanbulDay(end) : '';
  const { min, max } = renewalDayBounds(now);
  return { status, renewalDay: day && day >= min && day <= max ? day : '' };
}

/**
 * Denemedeki ofiste durum "Deneme" kalıyorsa korunacak bitiş. platform_set_trial_end en az 1 gün ilerisini kabul ettiği için
 * bitmiş ya da 1 günden az kalmış deneme korunamaz (null; atama yeni deneme açar ve onay ister).
 */
export function trialEndToKeep(sub: CurrentSubscription | null, target: AssignableStatus, now: Date = new Date()): Date | null {
  if (target !== 'trialing' || sub?.status !== 'trialing') return null;
  const end = currentEnd(sub);
  return end && end.getTime() > now.getTime() + DAY_MS ? end : null;
}

/** Atama mevcut süreyi kısaltıyor, siliyor ya da baştan başlatıyorsa onay metni; aksi hâlde null. */
export function planChangeWarning(sub: CurrentSubscription | null, target: AssignableStatus, renewalEnd: Date | null, now: Date = new Date()): string | null {
  if (!sub || !isAssignable(sub.status)) return null;
  const end = currentEnd(sub);
  const ahead = end && end.getTime() > now.getTime() ? end : null;
  const label = sub.status === 'trialing' ? 'deneme bitişi' : 'dönem sonu';
  if (target === 'active') {
    if (!ahead || !renewalEnd || istanbulDay(renewalEnd) >= istanbulDay(ahead)) return null;
    return `Seçilen dönem sonu (${formatDate(renewalEnd)}) mevcut bitişten (${label} ${formatDate(ahead)}) önce: ofis kalan günlerini kaybeder.`;
  }
  const loses = ahead ? ` Mevcut ${label} (${formatDate(ahead)}) silinir.` : '';
  if (target === 'past_due') return `"Ödeme gecikmiş" dönem sonunu yazmaz; gecikme ek süresi bu atama anından yeniden başlar.${loses} Dönem sonu geçen "Aktif" abonelikte ek süre kendiliğinden işler, bu seçim gerekmez.`;
  if (trialEndToKeep(sub, target, now)) return null;
  if (sub.status === 'trialing') return `Deneme süresi bitmiş ya da 1 günden az kalmış: bu atama bugünden ${NEW_TRIAL_DAYS} günlük yeni deneme açar.`;
  return `Ofis bugünden başlayan ${NEW_TRIAL_DAYS} günlük denemeye geçer.${loses}`;
}

/** Paket değişti ama deneme bitişi geri yazılamadı: eski tarih yöneticiye açıkça verilir (elle geri girilir). */
export function trialEndLostMessage(previousEnd: string): string {
  return `Paket değişti ama deneme bitişi korunamadı: ofis bugünden ${NEW_TRIAL_DAYS} günlük denemede. Eski bitiş ${formatDate(previousEnd)}; bu tarihi "Deneme / pilot bitişi" alanından kaydedin.`;
}
