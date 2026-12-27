/**
 * Konsol "Plan ve abonelik" atamasının mevcut süreye etkisi (saf; form ve sunucu eylemi ortak kullanır).
 *
 * platform_set_org_plan her atamada eski satırı kapatıp yenisini açar: "Deneme" her zaman 14 gün, "Ödeme gecikmiş" gecikmenin
 * başlangıcını dönem sonu olarak yazar, "Aktif" verilen tarihi alır. Bu yüzden süreyi kısaltan ya da baştan başlatan atama önce açıkça onaylatılır.
 * Süren denemede yalnız paket değişiyorsa platform_set_org_plan HİÇ çağrılmaz: platform_change_trial_plan bitişi koruyarak tek
 * işlemde değiştirir (plan-assign.ts). Abonelik kuralı (org_entitlement_core) burada değişmez.
 */
import { formatDate } from '@/lib/format';
import { istanbulDay } from '@/modules/billing/istanbul-day';
import { renewalDayBounds } from '@/modules/billing/subscription-term';

export type AssignableStatus = 'trialing' | 'active' | 'past_due';

/** Güncel abonelik (platform_organizations satırı) */
export interface CurrentSubscription {
  planId?: string | null;
  status: string | null;
  trialEndsAt: string | null;
  renewalAt: string | null;
}

/** Bu kodla dönen ret, aynı isteğin `confirmed` ile yinelenmesini bekler (metin onay penceresinde gösterilir) */
export const PLAN_CONFIRM_CODE = 'plan_confirmation_required';

/** TP bekleyen migration'ı uygulanana kadar süren denemede paket değişikliği kapalıdır (form ve sunucu aynı metni kullanır) */
export const TRIAL_PLAN_UNAVAILABLE = 'Denemedeki ofiste paket değişikliği bu ortamda henüz kapalı (bekleyen migration TP); hiçbir şey değişmez.';

/** IK bekleyen migration'ı uygulanana kadar dönemi ileri alan plan ve deneme işlemi kapalıdır (form ve sunucu aynı metni kullanır) */
export const PERIOD_PATHS_UNAVAILABLE =
  'Dönemi ileri alan değişiklik şimdilik kapalı: ücretsiz mi, havaleyle mi olduğunun yazılacağı veritabanı güncellemesi (payment_refund) henüz uygulanmadı. Hiçbir şey değişmedi.';

/** IK bekleyen migration'ı uygulanana kadar ek süresi işleyen ofiste "Ödeme gecikmiş" kapalıdır: eski fonksiyon ek süreyi yeniden başlatırdı */
export const PAST_DUE_UNAVAILABLE =
  'Bu ofiste gecikme ek süresi zaten tanındı. Yeniden "Ödeme gecikmiş" atamak şimdilik kapalı: ilk başlangıcı koruyan veritabanı güncellemesi (payment_refund) henüz uygulanmadı. Hiçbir şey değişmedi.';

/** platform_set_org_plan'ın yeni denemeye yazdığı süre */
export const NEW_TRIAL_DAYS = 14;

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

/** Süren denemede durum "Deneme" kalıyorsa korunacak bitiş; deneme bitmişse null (atama yeni deneme açar ve onay ister). */
export function trialEndToKeep(sub: CurrentSubscription | null, target: AssignableStatus, now: Date = new Date()): Date | null {
  if (target !== 'trialing' || sub?.status !== 'trialing') return null;
  const end = currentEnd(sub);
  return end && end.getTime() > now.getTime() ? end : null;
}

/**
 * "Ödeme gecikmiş" seçilince korunacak ek süre başlangıcı var mı: ek süre aynı dönem için bir kez verilir (veritabanı: platform_set_org_plan_typed).
 * since: bilinen başlangıç; null: başlangıç yazılmamış eski gecikme satırı. false: ek süre ilk kez, atama anından işler.
 */
export function keptLateStart(sub: CurrentSubscription | null, target: AssignableStatus, now: Date = new Date()): { since: Date | null } | false {
  if (target !== 'past_due' || !sub) return false;
  const end = currentEnd(sub);
  if (sub.status === 'past_due') return { since: end };
  return sub.status === 'active' && end && end.getTime() <= now.getTime() ? { since: end } : false;
}

/**
 * "Ödeme gecikmiş" seçiliyken etkin aboneliği olmayan ofisin notu. Konsol sona ermiş aboneliğin tarihini görmez (platform_organizations yalnız
 * etkin satırı döner); ek süresi dolmuşsa veritabanı yeniden vermez, bu yüzden kesin değil olasılık yazılır.
 */
export function endedLateNote(sub: CurrentSubscription | null, target: AssignableStatus): string | null {
  if (target !== 'past_due' || isAssignable(sub?.status)) return null;
  return 'Bu ofisin etkin aboneliği yok. Önceki aboneliğinin süresi bittiyse yeniden ek süre verilmeyebilir.';
}

/**
 * Atama dönem sonunu İLERİ alıyor mu (Türkiye günü olarak; veritabanı: platform_set_org_plan_typed). İleri alıyorsa ücretsiz / havale
 * seçimi zorunludur. Süresiz aboneliğe bitiş vermek ve "Ödeme gecikmiş" ileri değildir; güncel abonelik ya da bilinen
 * bitiş yoksa verilen her dönem ileridir.
 */
export function movesPeriodForward(sub: CurrentSubscription | null, target: AssignableStatus, renewalEnd: Date | null, now: Date = new Date()): boolean {
  if (target === 'past_due' || trialEndToKeep(sub, target, now)) return false;
  const next = target === 'active' ? renewalEnd : new Date(now.getTime() + NEW_TRIAL_DAYS * 86_400_000);
  if (!next) return false;
  if (!sub || !isAssignable(sub.status)) return true;
  const end = currentEnd(sub);
  if (!end) return sub.status !== 'active';
  return istanbulDay(next) > istanbulDay(end);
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
  if (target === 'past_due') {
    if (keptLateStart(sub, target, now)) return null;
    return `Gecikme ek süresi bugün başlar ve bu dönem için bir kez verilir; yeniden seçmek uzatmaz.${loses}`;
  }
  if (trialEndToKeep(sub, target, now)) return null;
  if (sub.status === 'trialing') return `Deneme süresi bitmiş: bu atama bugünden ${NEW_TRIAL_DAYS} günlük yeni deneme açar.`;
  return `Ofis bugünden başlayan ${NEW_TRIAL_DAYS} günlük denemeye geçer.${loses}`;
}
