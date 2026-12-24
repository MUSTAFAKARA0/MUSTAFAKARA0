/**
 * P6-2 · Ödeme ekranlarının saf yardımcıları (konsol ödeme olayları, ödeme modu kartı, ofis abonelik durum kartı).
 *
 * Ödeme modu kartı yalnız ADLARI gösterir (sürücü adı, eksik anahtarın adı); ortam değişkeni DEĞERİ hiçbir alana girmez.
 * Çevrimiçi ödeme kilidi (accept_online_payments) burada yalnız okunur; açma / kapama arayüzü bu aşamada yoktur.
 */
import { onlinePaymentsOpen, type FallbackReason, type ProviderSelection } from '@/modules/billing/provider/registry';
import { trCevirici, type T } from '@/i18n/cekirdek';
import { ABONELIK_SAYFASI } from '@/i18n/tr/panel/abonelik-sayfasi';
import { PAYMENT_EVENT_KINDS, type PaymentEventKind } from '@/modules/billing/provider/types';

export type Tone = 'success' | 'info' | 'warning' | 'danger' | 'neutral';

type SayfaT = T<typeof ABONELIK_SAYFASI.tr>;
const TR = trCevirici(ABONELIK_SAYFASI);
type Etiket = { label: string; tone: Tone };

const paymentKindLabels = (t: SayfaT): Record<PaymentEventKind, Etiket> => ({
  payment_succeeded: { label: t('olay.payment_succeeded'), tone: 'success' },
  payment_failed: { label: t('olay.payment_failed'), tone: 'danger' },
  payment_pending: { label: t('olay.payment_pending'), tone: 'info' },
  subscription_cancelled: { label: t('olay.subscription_cancelled'), tone: 'warning' },
  refund: { label: t('olay.refund'), tone: 'warning' },
});
export const PAYMENT_KIND_LABELS = paymentKindLabels(TR);

const statusLabels = (t: SayfaT): Record<string, Etiket> => {
  const k = paymentKindLabels(t);
  return { succeeded: k.payment_succeeded, failed: k.payment_failed, pending: k.payment_pending, cancelled: { label: t('olay.iptal'), tone: 'neutral' } };
};

/** Elle uzatma olayı (sunucunun ürettiği kimlik) */
export const isManualExtension = (row: { provider: string; provider_event_id: string }) => row.provider === 'manual' && row.provider_event_id.startsWith('manual-ext-');

/**
 * Olay etiketi: türlü satırda türden, eski (türsüz, L) satırda durumdan. Elle uzatma veritabanında 'payment_succeeded' olarak
 * saklanır (dönemi uzatan tek yol) ama tahsilat değildir: "Ödeme alındı" denmez.
 */
export function eventLabel(row: { kind: string | null; status: string; provider: string; provider_event_id: string }, t: SayfaT = TR): Etiket {
  if (isManualExtension(row)) return { label: t('olay.uzatma'), tone: 'info' };
  if (row.kind && (PAYMENT_EVENT_KINDS as readonly string[]).includes(row.kind)) return paymentKindLabels(t)[row.kind as PaymentEventKind];
  return statusLabels(t)[row.status] ?? { label: row.status, tone: 'neutral' };
}

export const PROVIDER_LABELS: Record<string, string> = { manual: 'Elle (havale / EFT)', fake: 'Sahte (yalnız test)', iyzico: 'iyzico' };
export const providerLabel = (id: string) => PROVIDER_LABELS[id] ?? id;

export interface PaymentFilters {
  provider: string | null;
  kind: PaymentEventKind | null;
  /** ISO (İstanbul günü başı / sonu) */
  from: string | null;
  to: string | null;
}

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const validDay = (v: string | undefined) => {
  if (!v || !DAY_RE.test(v)) return null;
  const d = new Date(`${v}T12:00:00+03:00`);
  return !Number.isNaN(d.getTime()) && d.toLocaleDateString('sv-SE', { timeZone: 'Europe/Istanbul' }) === v ? v : null;
};

/** /platform/odemeler?saglayici=&tur=&baslangic=&bitis= — yalnız izinli değerler; diğerleri yok sayılır. */
export function parsePaymentFilters(params: Record<string, string | string[] | undefined>): PaymentFilters {
  const provider = first(params.saglayici);
  const kind = first(params.tur);
  const from = validDay(first(params.baslangic));
  const to = validDay(first(params.bitis));
  return {
    provider: provider && /^[a-z][a-z0-9_]{1,30}$/.test(provider) ? provider : null,
    kind: kind && (PAYMENT_EVENT_KINDS as readonly string[]).includes(kind) ? (kind as PaymentEventKind) : null,
    from: from ? `${from}T00:00:00+03:00` : null,
    to: to ? `${to}T23:59:59.999+03:00` : null,
  };
}

const REASON_LABELS: Record<FallbackReason, string> = {
  not_selected: 'Sağlayıcı seçilmedi (varsayılan: elle).',
  unknown_provider: 'Bilinmeyen sağlayıcı adı; elle moda düşüldü.',
  not_implemented: 'Bu sağlayıcının sürücüsü henüz yok; elle moda düşüldü.',
  fake_not_allowed: 'Sahte sağlayıcı bu ortamda yasak; elle moda düşüldü.',
  not_configured: 'Yapılandırma eksik; elle moda düşüldü.',
};

export interface PaymentModeSummary {
  /** Etkin sürücü (manual / fake / …) */
  driver: string;
  /** İstenen ad (PAYMENT_PROVIDER; yalnız [a-z0-9_]) */
  requested: string | null;
  reason: string;
  configured: boolean;
  /** Eksik anahtar ADLARI (değer asla) */
  missing: string[];
  /** platform_settings.accept_online_payments; okunamadıysa null */
  flag: boolean | null;
  /** İki kilit birlikte açık mı */
  online: boolean;
  env: 'sandbox' | 'live' | null;
}

export function paymentModeSummary(selection: ProviderSelection, flag: unknown, paymentEnv: string | undefined): PaymentModeSummary {
  const configured = selection.missing.length === 0 && selection.provider.isConfigured().ok;
  return {
    driver: selection.provider.id,
    requested: selection.requested || null,
    reason: selection.fallbackReason ? REASON_LABELS[selection.fallbackReason] : 'Seçili sürücü etkin.',
    configured,
    missing: [...selection.missing],
    flag: flag === true ? true : flag === false ? false : null,
    online: onlinePaymentsOpen(selection, flag),
    env: paymentEnv === 'sandbox' || paymentEnv === 'live' ? paymentEnv : null,
  };
}

/** Ofis abonelik durum kartı: org_entitlement aşaması */
export const entitlementPhaseLabels = (t: SayfaT): Record<string, Etiket & { hint: string }> => ({
  full: { label: t('asama.full'), tone: 'success', hint: t('asamaIpucu.full') },
  grace: { label: t('asama.grace'), tone: 'warning', hint: t('asamaIpucu.grace') },
  restricted: { label: t('asama.restricted'), tone: 'danger', hint: t('asamaIpucu.restricted') },
  suspended: { label: t('asama.suspended'), tone: 'danger', hint: t('asamaIpucu.suspended') },
});
export const ENTITLEMENT_PHASE_LABELS = entitlementPhaseLabels(TR);
