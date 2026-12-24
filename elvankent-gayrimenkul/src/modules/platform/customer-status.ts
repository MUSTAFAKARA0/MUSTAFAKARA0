/**
 * FAZ 1 — Müşteri durumu ve site kurulum adımları (saf modül: veritabanına / ortama bakmaz).
 *
 * Yeni bir durum kolonu YOK: durum mevcut kayıtlardan türetilir (ofis durumu, sahip hesabı,
 * site yayın sürümü ve site durumu, alan adları, abonelik). Ofis paneli (kurulum listesi) ve KARAY
 * konsolu (müşteri listesi) AYNI hesabı kullanır. Bayraklar veritabanında _org_onboarding_flags'ten.
 */
import { trCevirici, type T } from '@/i18n/cekirdek';
import { KONSOL_DURUM } from '@/i18n/tr/konsol/durum';
import { KURULUM_LISTESI } from '@/i18n/tr/panel/kurulum-listesi';

export interface OnboardingFlags {
  company: boolean;
  logo: boolean;
  contact: boolean;
  design: boolean;
  seo: boolean;
  listing: boolean;
  published: boolean;
  pending_changes: boolean;
  domain: boolean;
  domain_available: boolean;
  live: boolean;
}

export type OnboardingStepKey = 'company' | 'logo' | 'contact' | 'design' | 'listing' | 'seo' | 'publish' | 'domain' | 'live';

export interface OnboardingStep {
  key: OnboardingStepKey;
  label: string;
  done: boolean;
  /** false: yüzdeye katılmaz (planda yok / KARAY'ın adımı) */
  required: boolean;
  /** Ofis panelinde ilgili ekran (KARAY'ın adımında yok) */
  href: string | null;
  hint: string;
}

const EMPTY: OnboardingFlags = {
  company: false,
  logo: false,
  contact: false,
  design: false,
  seo: false,
  listing: false,
  published: false,
  pending_changes: false,
  domain: false,
  domain_available: false,
  live: false,
};

/** Veritabanından gelen JSON'u güvenle bayraklara çevirir (eksik / bozuk alan = false) */
export function parseOnboardingFlags(raw: unknown): OnboardingFlags {
  const src = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const out = { ...EMPTY };
  for (const key of Object.keys(EMPTY) as (keyof OnboardingFlags)[]) out[key] = src[key] === true;
  return out;
}

/** Adım adı ve ipucu `t`nin dilindedir (konsol Türkçe okur) */
export function onboardingSteps(flags: OnboardingFlags, t: T<typeof KURULUM_LISTESI.tr> = trCevirici(KURULUM_LISTESI)): OnboardingStep[] {
  const adim = (key: OnboardingStepKey, done: boolean, required: boolean, href: string | null, hint = t(`ipucu.${key}`)): OnboardingStep => ({ key, label: t(`adim.${key}`), done, required, href, hint });
  return [
    adim('company', flags.company, true, '/admin/sirket'),
    adim('logo', flags.logo, true, '/admin/sirket'),
    adim('contact', flags.contact, true, '/admin/sirket'),
    adim('design', flags.design, true, '/admin/site/tasarim'),
    adim('listing', flags.listing, true, '/admin/ilanlar/yeni'),
    adim('seo', flags.seo, true, '/admin/site/seo'),
    adim('publish', flags.published && !flags.pending_changes, true, '/admin/site', t(flags.published && flags.pending_changes ? 'ipucu.taslakVar' : 'ipucu.publish')),
    adim('domain', flags.domain, flags.domain_available, flags.domain_available ? '/admin/site/alan-adi' : null, t(flags.domain_available ? 'ipucu.domain' : 'ipucu.domainYok')),
    adim('live', flags.live, false, null),
  ];
}

/** Zorunlu adımların tamamlanma yüzdesi (0–100, tam sayı) */
export function onboardingProgress(steps: OnboardingStep[]): { done: number; total: number; percent: number } {
  const required = steps.filter((s) => s.required);
  const done = required.filter((s) => s.done).length;
  return { done, total: required.length, percent: required.length ? Math.round((done / required.length) * 100) : 100 };
}

// ---------------------------------------------------------------- Müşteri durumu (KARAY)

export type CustomerStatusKey = 'suspended' | 'invited' | 'setup' | 'ready' | 'live' | 'attention';

export interface CustomerStatusInput {
  orgStatus: string;
  ownerPending: boolean;
  hasOwner: boolean;
  invitationStatus: string | null;
  subscriptionStatus: string | null;
  trialEndsAt: string | null;
  domainsWaiting: number;
  domainWaitingSince: string | null;
  flags: OnboardingFlags;
}

export interface CustomerStatus {
  key: CustomerStatusKey;
  label: string;
  tone: 'success' | 'warning' | 'danger' | 'neutral' | 'primary';
  /** Dikkat gerektiren durumlar (kurulum / yayın durumundan bağımsız) */
  issues: string[];
}

type DurumT = T<typeof KONSOL_DURUM.tr>;
const TR = trCevirici(KONSOL_DURUM);

export const customerStatusMeta = (t: DurumT): Record<CustomerStatusKey, { label: string; tone: CustomerStatus['tone'] }> => ({
  suspended: { label: t('musteri.suspended'), tone: 'danger' },
  invited: { label: t('musteri.invited'), tone: 'neutral' },
  setup: { label: t('musteri.setup'), tone: 'primary' },
  ready: { label: t('musteri.ready'), tone: 'warning' },
  live: { label: t('musteri.live'), tone: 'success' },
  attention: { label: t('musteri.attention'), tone: 'danger' },
});
export const CUSTOMER_STATUS_META = customerStatusMeta(TR);

/** Alan adı bu süreden uzun bekliyorsa (TXT / yönlendirme yapılmadı) dikkat ister */
export const DOMAIN_WAIT_DAYS = 3;
const DAY = 86_400_000;

export function customerIssues(input: CustomerStatusInput, now: Date = new Date(), t: DurumT = TR): string[] {
  const issues: string[] = [];
  if (input.orgStatus !== 'active') return issues;
  if (!input.hasOwner) issues.push(t('sorun.sahipYok'));
  if (input.ownerPending && input.invitationStatus === 'expired') issues.push(t('sorun.davetDoldu'));
  if (input.ownerPending && (!input.invitationStatus || input.invitationStatus === 'not_sent')) issues.push(t('sorun.davetYok'));
  if (input.subscriptionStatus === 'past_due') issues.push(t('sorun.odeme'));
  if (input.subscriptionStatus === 'trialing' && input.trialEndsAt && new Date(input.trialEndsAt).getTime() <= now.getTime()) issues.push(t('sorun.denemeBitti'));
  if (!input.subscriptionStatus) issues.push(t('sorun.abonelikYok'));
  if (input.domainsWaiting > 0 && input.domainWaitingSince && now.getTime() - new Date(input.domainWaitingSince).getTime() > DOMAIN_WAIT_DAYS * DAY) {
    issues.push(t('sorun.alanAdi', { n: DOMAIN_WAIT_DAYS }));
  }
  if (input.flags.live && !input.flags.published) issues.push(t('sorun.yayinYok'));
  return issues;
}

export function customerStatus(input: CustomerStatusInput, now: Date = new Date(), t: DurumT = TR): CustomerStatus {
  const issues = customerIssues(input, now, t);
  const meta = customerStatusMeta(t);
  const make = (key: CustomerStatusKey): CustomerStatus => ({ key, ...meta[key], issues });
  if (input.orgStatus !== 'active') return make('suspended');
  if (issues.length > 0) return make('attention');
  if (input.ownerPending) return make('invited');
  if (input.flags.live && input.flags.published) return make('live');
  const progress = onboardingProgress(onboardingSteps(input.flags));
  return make(progress.done === progress.total ? 'ready' : 'setup');
}
