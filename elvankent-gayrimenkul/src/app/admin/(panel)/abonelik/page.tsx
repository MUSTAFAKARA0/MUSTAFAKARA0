import type { Metadata } from 'next';
import Link from '@/components/common/intent-link';
import { Check, Receipt, Trash2 } from 'lucide-react';
import { ActionButton } from '@/components/panel/action-controls';
import { AdminPageHeader, EmptyPanel, Panel, TableWrap, Td, Th, Tr } from '@/components/panel/ui';
import { PlatformContact } from '@/components/admin/billing/platform-contact';
import { BillingProfileForm } from '@/components/admin/billing/billing-profile-form';
import { Badge } from '@/components/ui/badge';
import { deleteBillingProfile } from '@/app/actions/billing';
import { formatDate } from '@/lib/format';
import { readOrThrow } from '@/lib/supabase/read';
import { maskTaxNumber, type TaxKind } from '@/modules/billing/billing-profile';
import { onlinePaymentStatus } from '@/modules/billing/online-status';
import { officePayments } from '@/modules/billing/extension-payments-read';
import { ENTITLEMENT_PHASE_LABELS, eventLabel } from '@/modules/billing/payment-admin';
import { comparePlans } from '@/modules/billing/plan-compare';
import { cancellationText } from '@/modules/billing/subscription-strip';
import { getPlatformContact } from '@/modules/platform/public-contact';
import { SUBSCRIPTION_LABELS } from '@/modules/platform/queries';
import { requirePagePermission } from '@/platform/auth/session';

export const metadata: Metadata = { title: 'Abonelik' };

const HISTORY_LIMIT = 50;
const MISSING = ['PGRST205', 'PGRST202', '42P01', '42703', '42883'];
const money = (amount: number | null, currency: string | null) =>
  amount === null ? '—' : new Intl.NumberFormat('tr-TR', { style: 'currency', currency: currency && ['TRY', 'USD', 'EUR'].includes(currency) ? currency : 'TRY' }).format(amount);

/**
 * P6-2 · Ofis abonelik sayfası (yalnız billing.manage — ofis sahibi). Durum kartı, paket karşılaştırma, ödeme durumu,
 * fatura bilgisi ve ödeme geçmişi. Çevrimiçi ödeme bu aşamada AÇILMAZ: ödeme kapalıyken "iletişime geçin" yazar.
 * Panel düzenine (layout) ve menüye eklenmez; giriş Ayarlar › Plan ve kullanım panelindeki bağlantıdandır.
 */
export default async function SubscriptionPage() {
  const ctx = await requirePagePermission('billing.manage');
  const [subRes, entRes, plansRes, featuresRes, profileRes, eventsRes, payment, contact] = await Promise.all([
    readOrThrow(
      'Abonelik',
      ctx.supabase
        .from('subscriptions')
        .select('plan_id, status, trial_ends_at, renewal_at, cancelled_at, started_at')
        .eq('organization_id', ctx.org.id)
        .order('started_at', { ascending: false })
        .limit(5),
    ),
    readOrThrow('Abonelik durumu', ctx.supabase.rpc('org_entitlement', { p_org: ctx.org.id }), { pendingSchema: true }),
    readOrThrow('Paketler', ctx.supabase.from('plans').select('id, name, price_monthly, currency, max_users, max_properties, max_storage_mb, sort_order').eq('is_public', true)),
    readOrThrow('Paket özellikleri', ctx.supabase.from('plan_features').select('plan_id, feature_key'), { pendingSchema: true }),
    readOrThrow(
      'Fatura bilgisi',
      ctx.supabase.from('org_billing_profiles').select('legal_name, tax_kind, tax_number, tax_office, city, district, address_line, billing_email, updated_at').eq('organization_id', ctx.org.id).maybeSingle(),
      { pendingSchema: true },
    ),
    readOrThrow(
      'Ödeme geçmişi',
      ctx.supabase
        .from('subscription_payment_events')
        .select('*') // provider, provider_event_id ve bekleyen geçişle gelen extension_type etikete girer; adıyla istenirse sütun yokken sorgu düşer
        .eq('organization_id', ctx.org.id)
        .order('created_at', { ascending: false })
        .limit(HISTORY_LIMIT),
      { pendingSchema: true },
    ),
    onlinePaymentStatus(),
    getPlatformContact(),
  ]);

  const subs = subRes.data ?? [];
  const sub = subs.find((s) => ['trialing', 'active', 'past_due'].includes(s.status)) ?? subs[0] ?? null;
  const ent = (entRes.data as { phase: string; enforced: boolean }[] | null)?.[0] ?? null;
  const phase = ent ? ENTITLEMENT_PHASE_LABELS[ent.phase] : null;
  const subLabel = sub ? SUBSCRIPTION_LABELS[sub.status] : null;
  const cancellation = sub ? cancellationText(sub) : null;
  const plans = plansRes.data ?? [];
  const planName = plans.find((p) => p.id === (sub?.plan_id ?? ctx.plan.id))?.name ?? sub?.plan_id ?? ctx.plan.id ?? 'Plan yok';
  const rows = comparePlans(plans, featuresRes.error ? null : (featuresRes.data ?? []), sub?.plan_id ?? ctx.plan.id);
  const billingReady = !(profileRes.error && MISSING.includes(profileRes.error.code ?? ''));
  const profile = profileRes.data;
  // Ofis uzatmanın yalnız geçerli türünü, tutarını ve ödeme gününü görür; düzeltildiğini, eski değeri ve yazanı veritabanı vermez
  const { rows: events, failed: extensionsFailed } = await officePayments(ctx.supabase, eventsRes.data ?? [], ctx.org.id, HISTORY_LIMIT);
  const eventsReady = !(eventsRes.error && MISSING.includes(eventsRes.error.code ?? ''));

  return (
    <>
      <AdminPageHeader
        title="Abonelik"
        breadcrumbs={[{ label: 'Ofis paneli', href: '/admin' }, { label: 'Ayarlar', href: '/admin/ayarlar' }, { label: 'Abonelik' }]}
        description="Planınız, abonelik durumunuz, fatura bilginiz ve ödeme geçmişiniz. Yalnız ofis sahibi görür."
      />
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_24rem]">
        <div className="min-w-0 space-y-6">
          <Panel id="paketler" title="Paketler" description="Kotalar ve özellikler. Fiyatı yazmayan paketler için teklif alın.">
            <ul className="grid gap-4 md:grid-cols-3" data-testid="plan-compare">
              {rows.map((p) => (
                <li key={p.id} data-plan={p.id} data-current={p.current || undefined} className="rounded-xl border border-border p-4">
                  <p className="flex flex-wrap items-center gap-2">
                    <span className="text-[15.5px] font-bold">{p.name}</span>
                    {p.current && <Badge variant="primary-soft">Mevcut paket</Badge>}
                  </p>
                  <p className="numeric mt-1 text-[14px] font-semibold" data-price>
                    {p.price}
                  </p>
                  <dl className="mt-3 space-y-1 text-[13px]">
                    <div className="flex justify-between gap-2">
                      <dt className="text-muted-foreground">Kullanıcı</dt>
                      <dd className="numeric">{p.quotas.users}</dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-muted-foreground">İlan</dt>
                      <dd className="numeric">{p.quotas.properties}</dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-muted-foreground">Depolama</dt>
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

          <Panel id="fatura-bilgisi" variant="form-section" title="Fatura bilgisi" description="Fatura kesilecek ünvan ve adres. Yalnız faturalama için kullanılır; kart bilgisi istenmez ve saklanmaz.">
            {!billingReady ? (
              <p className="text-sm text-muted-foreground">Fatura bilgisi henüz etkin değil.</p>
            ) : (
              <div className="space-y-5">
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
                {profile && (
                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4 text-[12.5px] text-muted-foreground">
                    <span>Son güncelleme: {formatDate(profile.updated_at)}</span>
                    <ActionButton
                      variant="ghost"
                      confirm={{ title: 'Fatura bilgisi silinsin mi?', description: 'Kayıtlı ünvan, vergi numarası ve adres silinir. Denetim kaydında yalnız silme işlemi görünür.', confirmLabel: 'Sil', destructive: true }}
                      action={async () => {
                        'use server';
                        return deleteBillingProfile();
                      }}
                    >
                      <Trash2 aria-hidden /> Fatura bilgisini sil
                    </ActionButton>
                  </div>
                )}
              </div>
            )}
          </Panel>

          <Panel id="odeme-gecmisi" title="Ödeme geçmişi" description="Olay tarihi, durum, tutar ve dönem." bodyClassName="p-0 sm:p-0">
            {extensionsFailed && (
              <p role="alert" className="border-b border-border px-5 py-3 text-[13px] text-danger sm:px-6">
                Dönem uzatmaları şu anda okunamadı; listede eksik olabilir. Sayfayı yenileyin.
              </p>
            )}
            {events.length === 0 ? (
              <EmptyPanel icon={Receipt} title="Ödeme kaydı yok" description={eventsReady ? 'Ödeme alındığında ya da dönem uzatıldığında burada görünür.' : 'Ödeme geçmişi henüz etkin değil.'} />
            ) : (
              <TableWrap caption="Ödeme geçmişi" cards inlineLabels>
                <thead>
                  <tr>
                    <Th>Tarih</Th>
                    <Th>Durum</Th>
                    <Th>Tutar</Th>
                    <Th>Dönem sonu</Th>
                  </tr>
                </thead>
                <tbody>
                  {events.map((e) => {
                    const l = eventLabel(e);
                    return (
                      <Tr key={e.id} data-payment-event>
                        <Td label="Tarih">
                          <span className="numeric">{formatDate(e.occurred_at ?? e.created_at)}</span>
                        </Td>
                        <Td label="Durum">
                          <Badge variant={l.tone}>{l.label}</Badge>
                        </Td>
                        <Td label="Tutar">
                          <span className="numeric">{money(e.amount, e.currency)}</span>
                          {e.paid_on && <span className="block text-[12.5px] text-muted-foreground">Ödeme tarihi: {formatDate(e.paid_on)}</span>}
                          {e.refunds?.map((r, i) => (
                            <span key={i} className="block text-[12.5px] text-muted-foreground" data-refund>
                              İade: {money(r.amount, e.currency)} · {formatDate(r.refunded_on)}
                            </span>
                          ))}
                        </Td>
                        <Td label="Dönem sonu">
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
          <Panel id="abonelik-durumu" title="Abonelik durumu">
            <div className="space-y-3 text-[13.5px]" data-testid="subscription-status">
              <p className="flex flex-wrap items-center gap-2">
                <span className="text-[17px] font-bold">{planName}</span>
                {subLabel && <Badge variant={subLabel.tone}>{subLabel.label}</Badge>}
              </p>
              {ent && !ent.enforced ? (
                // Aşama yine de hesaplanır ama uygulanmaz: "Kısıtlı" ya da "Askıda" yazılmaz
                <p className="text-[12.5px] text-muted-foreground">Abonelik kısıtlamaları şu anda uygulanmıyor.</p>
              ) : (
                phase && (
                  <p data-phase={ent?.phase}>
                    <span className="font-semibold">Aşama: </span>
                    <Badge variant={phase.tone}>{phase.label}</Badge>
                    <span className="mt-1 block text-[12.5px] text-muted-foreground">{phase.hint}</span>
                  </p>
                )
              )}
              <dl className="space-y-1.5">
                {sub?.status === 'trialing' && sub.trial_ends_at && (
                  <div className="flex justify-between gap-3">
                    <dt className="text-muted-foreground">Deneme bitişi</dt>
                    <dd className="numeric">{formatDate(sub.trial_ends_at)}</dd>
                  </div>
                )}
                <div className="flex justify-between gap-3">
                  <dt className="text-muted-foreground">Dönem sonu</dt>
                  <dd className="numeric" data-renewal>
                    {sub?.renewal_at ? formatDate(sub.renewal_at) : '—'}
                  </dd>
                </div>
                {cancellation && (
                  <div className="flex justify-between gap-3">
                    <dt className="text-muted-foreground">İptal</dt>
                    <dd>{cancellation}</dd>
                  </div>
                )}
              </dl>
            </div>
          </Panel>
          <Panel id="odeme" title="Ödeme">
            {payment.online ? (
              <p className="text-[13.5px]" data-online-payments="open">
                Çevrimiçi ödeme bu ekrandan henüz başlatılamıyor. Paket değişikliği ve yenileme için KARAYS ile iletişime geçin.
              </p>
            ) : (
              <div className="space-y-2 text-[13.5px]" data-online-payments="closed">
                <p className="font-semibold">Çevrimiçi ödeme alınmıyor — iletişime geçin</p>
                <p className="text-muted-foreground">Yenileme, paket değişikliği ve havale / EFT bilgileri için KARAYS ile iletişime geçin. Ödemeniz işlendiğinde dönem sonu burada güncellenir.</p>
              </div>
            )}
            <PlatformContact contact={contact} />
          </Panel>
          <p className="text-[12.5px] text-muted-foreground">
            Kullanım ve kotalar için{' '}
            <Link href="/admin/ayarlar#plan-ve-kullanim" className="font-semibold hover:underline">
              Ayarlar › Plan ve kullanım
            </Link>
            .
          </p>
        </aside>
      </div>
    </>
  );
}
