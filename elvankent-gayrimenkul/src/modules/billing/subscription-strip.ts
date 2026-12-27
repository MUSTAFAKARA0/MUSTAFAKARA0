/**
 * KI-21 · Ofis panelinde abonelik durum şeridi.
 *
 * Saf model: aboneliğin son satırından panelde gösterilecek şeridi üretir (yoksa null). YALNIZ GÖSTERİM:
 * hiçbir yetki/limit kararı buradan çıkmaz (platform_settings.enforce_subscription_limits kapalı kalır).
 * Durum tablosu: docs/OPS02_ABONELIK_DURUMLARI.md §2.
 *
 * Metinler sahip kararlarına dayanır:
 *  - Geçerli karar (06.12.2026): aşamalar ve süreler platform_settings'ten (paid_grace_days, site_suspend_after_days); yalnız
 *    enforce_subscription_policy açıkken işler.
 *  - D-04 (01.11.2026): ödeme gecikmesinde ek süre. Gün sayısı aynı ayardan okunur.
 *  - D-05 (01.11.2026: dönem sonundan sonra 14 gün salt okunur, sonra askı): GEÇERSİZ; yerine 06.12.2026 kararı.
 *  - Hiçbirinde otomatik veri silme yok.
 * Politika kapalıyken kısıtlama uygulanmaz: metin kısıtlama, site kapanışı ya da kesinti söylemez. Politika açık ve süre dolmuşsa
 * şeridi entitlement-notice.ts üretir. Ayar okunamadıysa metin gün sayısı da söylemez.
 *
 * Gün hesabı veritabanındaki org_entitlement_core ile aynıdır: bitiş anından sayılan 24 saatlik günler. Bitiş anı = renewal_at,
 * yoksa cancelled_at, yoksa updated_at. İptal bildirimi = `active` + cancelled_at.
 */
import { formatDate } from '@/lib/format';

export type SubscriptionStatus = 'trialing' | 'active' | 'past_due' | 'cancelled' | 'expired';

/** Şeridin gösterdiği aşama */
export type StripState =
  | 'trialing'
  | 'trial_ended'
  | 'past_due'
  | 'past_due_grace'
  | 'past_due_overdue'
  | 'cancel_scheduled'
  | 'period_ended'
  // P1-C: sunucuda uygulanan aşamalar (src/modules/billing/entitlement-notice.ts)
  | 'grace'
  | 'restricted'
  | 'suspended';

export interface SubscriptionRow {
  status: SubscriptionStatus | string;
  trial_ends_at: string | null;
  renewal_at?: string | null;
  cancelled_at?: string | null;
  started_at?: string | null;
  updated_at?: string | null;
}

export interface SubscriptionStrip {
  state: StripState;
  status: SubscriptionStatus;
  tone: 'info' | 'warning' | 'danger';
  title: string;
  message: string;
  /** "Verilerinizi indirin" bağlantısı gösterilsin mi (yalnız dışa aktarma yetkisi olana) */
  exportLink: boolean;
  /** Metnin dayandığı karar (izlenebilirlik; arayüzde görünmez) */
  policy: 'D-03' | 'D-04' | 'P1-C';
}

/** Ayarlar › Veri dışa aktarma bölümü (dışa aktarma rotası: /api/admin/export/[entity]) */
export const EXPORT_ANCHOR = 'veri-disa-aktarma';
export const EXPORT_HREF = `/admin/ayarlar#${EXPORT_ANCHOR}`;

/** Abonelik ayarları: org_entitlement() dönüşü (ofis üyesi platform_settings'i okuyamaz) */
export interface StripPolicy {
  enforced: boolean;
  paid_grace_days: number;
  site_suspend_after_days: number;
}

const DAY = 24 * 60 * 60 * 1000;
const TZ = 'Europe/Istanbul';
const dayKey = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' });

function parse(value: string | null | undefined): Date | null {
  if (!value) return null;
  const t = Date.parse(value);
  return Number.isNaN(t) ? null : new Date(t);
}

/** İstanbul takvimine göre gün numarası (takvim günü farkı için) */
export function calendarDay(date: Date): number {
  return Math.round(Date.parse(`${dayKey.format(date)}T00:00:00Z`) / DAY);
}

/**
 * Deneme bitimine kalan takvim günü: bugün bitiyorsa 0; bitmişse ya da tarih yoksa/geçersizse null.
 * (Bitmiş deneme "bugün bitiyor" sayılmaz; trialEnded ile ayrıca sorulur.)
 */
export function trialDaysLeft(trialEndsAt: string | null, now: Date): number | null {
  const end = parse(trialEndsAt);
  if (!end || end.getTime() <= now.getTime()) return null;
  return calendarDay(end) - calendarDay(now);
}

export function trialEnded(trialEndsAt: string | null, now: Date): boolean {
  const end = parse(trialEndsAt);
  return !!end && end.getTime() <= now.getTime();
}

const exportHint = (canExport: boolean, withAdvice: string) =>
  canExport ? withAdvice : 'Verilerinizin bir kopyası için ofis yöneticinizle görüşün.';

const KEPT = 'Verileriniz otomatik olarak silinmez.';
const addDays = (date: Date, days: number) => new Date(date.getTime() + days * DAY);

/** `periodEnd` yalnız satırda yazılıysa verilir; satırın son değişim günü dönem sonu diye yazılmaz */
function periodEndedStrip(status: SubscriptionStatus, periodEnd: Date | null, canExport: boolean, trial = false): SubscriptionStrip {
  return {
    state: 'period_ended',
    status,
    tone: 'danger',
    title: trial ? 'Deneme süresi sona erdi' : 'Abonelik sona erdi',
    message: `${trial ? 'Deneme süreniz' : 'Abonelik döneminiz'} ${periodEnd ? `${formatDate(periodEnd)} tarihinde ` : ''}sona erdi. ${KEPT} ${exportHint(canExport, 'Verilerinizin bir kopyasını indirmenizi öneririz.')}`,
    exportLink: canExport,
    policy: 'P1-C',
  };
}

function cancelledStrip(status: 'active' | 'cancelled', periodEnd: Date | null, policy: StripPolicy | null, canExport: boolean): SubscriptionStrip {
  const sentences = [
    periodEnd ? `Aboneliğiniz ${formatDate(periodEnd)} tarihinde sona erecek.` : 'Aboneliğiniz ödenmiş dönemin sonunda sona erecek.',
    // Politika kapalıyken sonrasında da kapanan bir şey yoktur; `cancelled` satırda paket özellikleri dönem sonundan önce kapanabilir
    ...(policy?.enforced && status === 'active' ? ['O zamana kadar tüm özellikler açık kalır.'] : []),
  ];
  if (policy?.enforced && periodEnd) {
    const grace = policy.paid_grace_days;
    sentences.push(
      grace > 0
        ? `Yenilemezseniz ${grace} gün ek süreniz olur (${formatDate(addDays(periodEnd, grace))} tarihine kadar), sonra panel kısıtlanır.`
        : 'Yenilemezseniz bu tarihten sonra panel kısıtlanır.',
      `Siteniz ${formatDate(addDays(periodEnd, policy.site_suspend_after_days))} tarihinde ziyaretçilere kapanır.`,
    );
  }
  return {
    state: 'cancel_scheduled',
    status,
    tone: 'warning',
    title: 'Abonelik iptal edildi',
    message: `${sentences.join(' ')} ${KEPT} ${exportHint(canExport, 'Verilerinizi dilediğiniz zaman indirebilirsiniz.')}`,
    exportLink: canExport,
    policy: 'P1-C',
  };
}

function pastDueStrip(since: Date | null, policy: StripPolicy | null, now: Date): SubscriptionStrip {
  const base = { status: 'past_due' as const, exportLink: false, policy: 'D-04' as const };
  const waiting = { ...base, tone: 'warning' as const, title: 'Ödeme bekleniyor' };
  const late = 'Aboneliğinizin ödemesi gecikti.';
  const grace = policy && policy.paid_grace_days > 0 ? policy.paid_grace_days : null;
  const running = !!since && since.getTime() > now.getTime();
  // Kısıtlama uygulanmıyorsa ödenmediğinde kesinti olacağı söylenmez
  const works = policy?.enforced ? ' O güne kadar site ve panel çalışmaya devam eder.' : '';
  const ask = policy?.enforced ? 'Kesinti yaşamamak için ödemeyi tamamlayın.' : 'Lütfen ödemeyi tamamlayın.';
  if (running) {
    // Ek süre dönem bitince başlar; o güne kadarki günler ek süre değildir
    const after = grace ? `; ardından ${policy?.enforced ? '' : 'ödeme için '}${grace} gün ek süreniz olur (${formatDate(addDays(since, grace))} tarihine kadar)` : '';
    return { ...waiting, state: grace ? 'past_due_grace' : 'past_due', message: `${late} Abonelik döneminiz ${formatDate(since)} tarihine kadar sürüyor${after}.${works} ${ask}` };
  }
  if (!since || !grace) return { ...waiting, state: 'past_due', message: `${late} ${KEPT} Lütfen ödemeyi en kısa sürede tamamlayın.` };
  const end = addDays(since, grace);
  if (end.getTime() <= now.getTime()) {
    return { ...base, state: 'past_due_overdue', tone: 'danger', title: 'Ödeme gecikti', message: `Ödeme için tanınan ${grace} günlük ek süre doldu. ${KEPT} Lütfen ödemeyi en kısa sürede tamamlayın.` };
  }
  const left = calendarDay(end) - calendarDay(now);
  const when = left === 0 ? 'Ödeme için ek süreniz bugün sona eriyor.' : `Ödeme için ${left} gün ek süreniz var (${formatDate(end)} tarihine kadar).`;
  return { ...waiting, state: 'past_due_grace', message: `${late} ${when}${works} ${ask}` };
}

/** `policy`: org_entitlement() dönüşü; okunamadıysa null (metin gün sayısı ve kısıtlama söylemez) */
export function subscriptionStrip(row: SubscriptionRow | null, options: { canExport: boolean; policy: StripPolicy | null; now?: Date }): SubscriptionStrip | null {
  if (!row) return null;
  const now = options.now ?? new Date();
  const { canExport, policy } = options;
  const ended = (d: Date | null) => !!d && d.getTime() <= now.getTime();
  switch (row.status) {
    case 'active': {
      if (!parse(row.cancelled_at)) return null;
      const periodEnd = parse(row.renewal_at);
      return ended(periodEnd) ? periodEndedStrip('active', periodEnd, canExport) : cancelledStrip('active', periodEnd, policy, canExport);
    }
    case 'trialing': {
      // Deneme kendiliğinden `expired` olmaz; biten deneme kısıt vaat etmeyen nötr metin alır
      if (trialEnded(row.trial_ends_at, now)) {
        return {
          state: 'trial_ended',
          status: 'trialing',
          tone: 'info',
          title: 'Deneme süresi sona erdi',
          message: 'Deneme süreniz sona erdi. Aboneliğinizle ilgili KARAYS sizinle iletişime geçecek; dilerseniz siz de KARAYS ile iletişime geçebilirsiniz.',
          exportLink: false,
          policy: 'D-03',
        };
      }
      const days = trialDaysLeft(row.trial_ends_at, now);
      return {
        state: 'trialing',
        status: 'trialing',
        tone: 'info',
        title: 'Deneme süresi',
        message: days === null ? 'Ofisiniz deneme sürümünde.' : days === 0 ? 'Deneme süreniz bugün bitiyor.' : `Deneme sürenizin bitmesine ${days} gün kaldı.`,
        exportLink: false,
        policy: 'D-03',
      };
    }
    case 'past_due':
      return pastDueStrip(parse(row.renewal_at) ?? parse(row.cancelled_at) ?? parse(row.updated_at) ?? parse(row.started_at), policy, now);
    case 'cancelled': {
      const periodEnd = parse(row.renewal_at) ?? parse(row.cancelled_at);
      return periodEnd && !ended(periodEnd) ? cancelledStrip('cancelled', periodEnd, policy, canExport) : periodEndedStrip('cancelled', periodEnd, canExport);
    }
    case 'expired': {
      // Süresi bitmiş satırda ileri tarih dönem sonu sayılmaz
      const paid = parse(row.renewal_at);
      const periodEnd = paid ?? parse(row.trial_ends_at);
      return periodEndedStrip('expired', ended(periodEnd) ? periodEnd : null, canExport, !paid && !!periodEnd);
    }
    default:
      return null;
  }
}

/** Abonelik sayfasındaki "İptal" satırı: dönem geçmişse şerit gibi "sona erdi" der. İptal bildirimi yoksa null */
export function cancellationText(row: SubscriptionRow, now: Date = new Date()): string | null {
  const cancelled = parse(row.cancelled_at);
  if (!cancelled) return null;
  const end = row.status === 'trialing' ? parse(row.trial_ends_at) : (parse(row.renewal_at) ?? (row.status === 'cancelled' ? cancelled : null));
  return row.status === 'expired' || (end && end.getTime() <= now.getTime()) ? 'Sona erdi' : 'Dönem sonunda sona erecek';
}
