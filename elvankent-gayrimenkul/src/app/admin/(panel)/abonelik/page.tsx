import { panelBasligi, panelT } from '@/platform/auth/panel-dili';
import { ABONELIK_SAYFASI } from '@/i18n/tr/panel/abonelik-sayfasi';
import Link from '@/components/common/intent-link';
import { Check, Receipt, Trash2 } from 'lucide-react';
import { ActionButton } from '@/components/panel/action-controls';
import { AdminPageHeader, EmptyPanel, Panel, TableWrap, Td, Th, Tr } from '@/components/panel/ui';
import { PlatformContact } from '@/components/admin/billing/platform-contact';
import { BillingProfileForm } from '@/components/admin/billing/billing-profile-form';
import type { Locale } from '@/i18n/cekirdek';
import { Badge } from '@/components/ui/badge';
import { deleteBillingProfile } from '@/app/actions/billing';
import { PanelSozluk } from '@/components/panel/panel-sozluk';
import { getFormat } from '@/hooks/use-format';
import { planAdi } from '@/i18n/konsol-plan';
import { FATURA_MODULLERI } from '@/i18n/panel-moduller';
import { KONSOL_DURUM } from '@/i18n/tr/konsol/durum';
import { KONSOL_KABUK } from '@/i18n/tr/konsol/kabuk';
import { OZELLIKLER } from '@/i18n/tr/panel/ozellikler';
import { vurgula } from '@/i18n/vurgula';
import { maskTaxNumber, type TaxKind } from '@/modules/billing/billing-profile';
import { onlinePaymentStatus } from '@/modules/billing/online-status';
import { entitlementPhaseLabels, eventLabel } from '@/modules/billing/payment-admin';
import { comparePlans } from '@/modules/billing/plan-compare';
import { getPlatformContact } from '@/modules/platform/public-contact';
import { subscriptionLabels } from '@/modules/platform/queries';
import { requirePagePermission } from '@/platform/auth/session';

export const generateMetadata = panelBasligi(ABONELIK_SAYFASI, 'baslik');

const MISSING = ['PGRST205', 'PGRST202', '42P01', '42703', '42883'];
const money = (amount: number | null, currency: string | null, locale: Locale) =>
  amount === null ? '—' : new Intl.NumberFormat(locale === 'tr' ? 'tr-TR' : 'en-GB', { style: 'currency', currency: currency && ['TRY', 'USD', 'EUR'].includes(currency) ? currency : 'TRY' }).format(amount);

/**
 * P6-2 · Ofis abonelik sayfası (yalnız billing.manage — ofis sahibi). Durum kartı, paket karşılaştırma, ödeme durumu,
 * fatura bilgisi ve ödeme geçmişi. Çevrimiçi ödeme bu aşamada AÇILMAZ: ödeme kapalıyken "iletişime geçin" yazar.
 * Panel düzenine (layout) ve menüye eklenmez; giriş Ayarlar › Plan ve kullanım panelindeki bağlantıdandır.
 */
export default async function SubscriptionPage() {
  const t = await panelT(ABONELIK_SAYFASI);
  const [tKabuk, tOzellik] = [await panelT(KONSOL_KABUK), await panelT(OZELLIKLER)];
  const ctx = await requirePagePermission('billing.manage');
  const { formatDate } = getFormat();
  const [subRes, entRes, plansRes, featuresRes, profileRes, eventsRes, payment, contact] = await Promise.all([
    ctx.supabase
      .from('subscriptions')
      .select('plan_id, status, trial_ends_at, renewal_at, cancelled_at, started_at')
      .eq('organization_id', ctx.org.id)
      .order('started_at', { ascending: false })
      .limit(5),
    ctx.supabase.rpc('org_entitlement', { p_org: ctx.org.id }),
    ctx.supabase.from('plans').select('id, name, price_monthly, currency, max_users, max_properties, max_storage_mb, sort_order').eq('is_public', true),
    ctx.supabase.from('plan_features').select('plan_id, feature_key'),
    ctx.supabase.from('org_billing_profiles').select('legal_name, tax_kind, tax_number, tax_office, city, district, address_line, billing_email, updated_at').eq('organization_id', ctx.org.id).maybeSingle(),
    ctx.supabase
      .from('subscription_payment_events')
      .select('id, provider, provider_event_id, status, kind, occurred_at, created_at, amount, currency, period_end')
      .eq('organization_id', ctx.org.id)
      .order('created_at', { ascending: false })
      .limit(50),
    onlinePaymentStatus(),
    getPlatformContact(),
  ]);

  const subs = subRes.data ?? [];
  const sub = subs.find((s) => ['trialing', 'active', 'past_due'].includes(s.status)) ?? subs[0] ?? null;
  const ent = entRes.error ? null : ((entRes.data as { phase: string; enforced: boolean }[] | null)?.[0] ?? null);
  const phase = ent ? entitlementPhaseLabels(t)[ent.phase] : null;
  const subLabel = sub ? subscriptionLabels(await panelT(KONSOL_DURUM))[sub.status] : null;
  const plans = plansRes.data ?? [];
  const current = plans.find((p) => p.id === (sub?.plan_id ?? ctx.plan.id));
  const planName = (current && planAdi(tKabuk, current)) ?? sub?.plan_id ?? ctx.plan.id ?? t('planYok');
  const rows = comparePlans(
    plans.map((p) => ({ ...p, name: planAdi(tKabuk, p) })),
    featuresRes.error ? null : (featuresRes.data ?? []),
    sub?.plan_id ?? ctx.plan.id,
    { t, ozellik: tOzellik },
  );
  const billingReady = !(profileRes.error && MISSING.includes(profileRes.error.code ?? ''));
  const profile = profileRes.data;
  const events = eventsRes.error ? [] : (eventsRes.data ?? []);
  const eventsReady = !(eventsRes.error && MISSING.includes(eventsRes.error.code ?? ''));

  return (
    <>
      <AdminPageHeader
        title={t('baslik')}
        breadcrumbs={[{ label: t('ofisPaneli'), href: '/admin' }, { label: t('ayarlar'), href: '/admin/ayarlar' }, { label: t('baslik') }]}
        description={t('aciklama')}
      />
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_24rem]">
        <div className="min-w-0 space-y-6">
          <Panel id="paketler" title={t('paketler')} description={t('paketlerAciklama')}>
            <ul className="grid gap-4 md:grid-cols-3" data-testid="plan-compare">
              {rows.map((p) => (
                <li key={p.id} data-plan={p.id} data-current={p.current || undefined} className="rounded-xl border border-border p-4">
                  <p className="flex flex-wrap items-center gap-2">
                    <span className="text-[15.5px] font-bold">{p.name}</span>
                    {p.current && <Badge variant="primary-soft">{t('mevcutPaket')}</Badge>}
                  </p>
                  <p className="numeric mt-1 text-[14px] font-semibold" data-price>
                    {p.price}
                  </p>
                  <dl className="mt-3 space-y-1 text-[13px]">
                    <div className="flex justify-between gap-2">
                      <dt className="text-muted-foreground">{t('kullanici')}</dt>
                      <dd className="numeric">{p.quotas.users}</dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-muted-foreground">{t('ilan')}</dt>
                      <dd className="numeric">{p.quotas.properties}</dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-muted-foreground">{t('depolama')}</dt>
                      <dd className="numeric">{p.quotas.storage}</dd>
                    </div>
                  </dl>
                  {p.features.length > 0 && (
                    <ul className="mt-3 space-y-1 border-t border-border pt-3 text-[13px]">
                      {p.features.map((f) => (
                        <li key={f} className="flex items-start gap-1.5">
                          <Check className="mt-0.5 size-3.5 shrink-0 text-success" aria-hidden />
                          <span>{f}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              ))}
            </ul>
          </Panel>

          <Panel id="fatura-bilgisi" variant="form-section" title={t('fatura')} description={t('faturaAciklama')}>
            {!billingReady ? (
              <p className="text-sm text-muted-foreground">{t('faturaKapali')}</p>
            ) : (
              <div className="space-y-5">
                <PanelSozluk moduller={FATURA_MODULLERI}>
                <BillingProfileForm
                  exists={!!profile}
                  initial={{
                    legal_name: profile?.legal_name ?? '',
                    tax_kind: (profile?.tax_kind as TaxKind | undefined) ?? 'vkn',
                    // TCKN kişisel veridir: tarayıcıya gönderilmez, yalnız maskeli gösterilir
                    tax_number: profile && profile.tax_kind !== 'tckn' ? profile.tax_number : '',
                    maskedTaxNumber: profile ? maskTaxNumber(profile.tax_kind, profile.tax_number) : '',
                    tax_office: profile?.tax_office ?? '',
                    city: profile?.city ?? '',
                    district: profile?.district ?? '',
                    address_line: profile?.address_line ?? '',
                    billing_email: profile?.billing_email ?? '',
                  }}
                />
                </PanelSozluk>
                {profile && (
                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4 text-[12.5px] text-muted-foreground">
                    <span>{t('sonGuncelleme', { tarih: formatDate(profile.updated_at) })}</span>
                    <ActionButton
                      variant="ghost"
                      confirm={{ title: t('faturaSilBaslik'), description: t('faturaSilAciklama'), confirmLabel: t('sil'), destructive: true }}
                      action={async () => {
                        'use server';
                        return deleteBillingProfile();
                      }}
                    >
                      <Trash2 aria-hidden /> {t('faturaSil')}
                    </ActionButton>
                  </div>
                )}
              </div>
            )}
          </Panel>

          <Panel id="odeme-gecmisi" title={t('gecmis')} description={t('gecmisAciklama')} bodyClassName="p-0 sm:p-0">
            {events.length === 0 ? (
              <EmptyPanel icon={Receipt} title={t('kayitYok')} description={eventsReady ? t('kayitYokAciklama') : t('gecmisKapali')} />
            ) : (
              <TableWrap caption={t('gecmis')} cards inlineLabels>
                <thead>
                  <tr>
                    <Th>{t('tarih')}</Th>
                    <Th>{t('durum')}</Th>
                    <Th>{t('tutar')}</Th>
                    <Th>{t('donemSonu')}</Th>
                  </tr>
                </thead>
                <tbody>
                  {events.map((e) => {
                    const l = eventLabel(e, t);
                    return (
                      <Tr key={e.id} data-payment-event>
                        <Td label={t('tarih')}>
                          <span className="numeric">{formatDate(e.occurred_at ?? e.created_at)}</span>
                        </Td>
                        <Td label={t('durum')}>
                          <Badge variant={l.tone}>{l.label}</Badge>
                        </Td>
                        <Td label={t('tutar')}>
                          <span className="numeric">{money(e.amount, e.currency, t.locale)}</span>
                        </Td>
                        <Td label={t('donemSonu')}>
                          <span className="numeric">{e.period_end ? formatDate(e.period_end) : '—'}</span>
                        </Td>
                      </Tr>
                    );
                  })}
                </tbody>
              </TableWrap>
            )}
          </Panel>
        </div>

        <aside className="space-y-6">
          <Panel id="abonelik-durumu" title={t('abonelikDurumu')}>
            <div className="space-y-3 text-[13.5px]" data-testid="subscription-status">
              <p className="flex flex-wrap items-center gap-2">
                <span className="text-[17px] font-bold">{planName}</span>
                {subLabel && <Badge variant={subLabel.tone}>{subLabel.label}</Badge>}
              </p>
              {phase && (
                <p data-phase={ent?.phase}>
                  <span className="font-semibold">{t('asama')} </span>
                  <Badge variant={phase.tone}>{phase.label}</Badge>
                  <span className="mt-1 block text-[12.5px] text-muted-foreground">{ent?.enforced ? phase.hint : t('kisitlamaYok')}</span>
                </p>
              )}
              <dl className="space-y-1.5">
                {sub?.status === 'trialing' && sub.trial_ends_at && (
                  <div className="flex justify-between gap-3">
                    <dt className="text-muted-foreground">{t('denemeBitisi')}</dt>
                    <dd className="numeric">{formatDate(sub.trial_ends_at)}</dd>
                  </div>
                )}
                <div className="flex justify-between gap-3">
                  <dt className="text-muted-foreground">{t('donemSonu')}</dt>
                  <dd className="numeric" data-renewal>
                    {sub?.renewal_at ? formatDate(sub.renewal_at) : '—'}
                  </dd>
                </div>
                {sub?.cancelled_at && (
                  <div className="flex justify-between gap-3">
                    <dt className="text-muted-foreground">{t('iptal')}</dt>
                    <dd>{t('iptalAciklama')}</dd>
                  </div>
                )}
              </dl>
            </div>
          </Panel>
          <Panel id="odeme" title={t('odeme')}>
            {payment.online ? (
              <p className="text-[13.5px]" data-online-payments="open">
                {t('cevrimiciAcik')}
              </p>
            ) : (
              <div className="space-y-2 text-[13.5px]" data-online-payments="closed">
                <p className="font-semibold">{t('cevrimiciKapali')}</p>
                <p className="text-muted-foreground">{t('cevrimiciKapaliAciklama')}</p>
              </div>
            )}
            <PlatformContact contact={contact} />
          </Panel>
          <p className="text-[12.5px] text-muted-foreground">
            {vurgula(
              t('kotalar', { baglanti: t('kotalarBaglanti') }),
              t('kotalarBaglanti'),
              <Link href="/admin/ayarlar#plan-ve-kullanim" className="font-semibold hover:underline">
                {t('kotalarBaglanti')}
              </Link>,
            )}
          </p>
        </aside>
      </div>
    </>
  );
}
