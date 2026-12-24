import { getT } from '#i18n';
import { KONSOL_ODEMELER } from '@/i18n/tr/konsol/odemeler';
import { AdminPageHeader, Panel } from '@/components/panel/ui';
import { PaymentEventsTable, PaymentModeCard, UnmatchedEventsTable, type PaymentEventRow, type UnmatchedRow } from '@/components/platform/payment-panels';
import { Button } from '@/components/ui/button';
import { Field, Input, Select } from '@/components/ui/form-controls';
import { ABONELIK_SAYFASI } from '@/i18n/tr/panel/abonelik-sayfasi';
import { parsePaymentFilters, paymentKindLabels, paymentModeSummary, providerLabels } from '@/modules/billing/payment-admin';
import { selectPaymentProvider } from '@/modules/billing/provider/registry';
import { PAYMENT_EVENT_KINDS } from '@/modules/billing/provider/types';
import { konsolBasligi, konsolDili } from '@/platform/auth/panel-dili';
import { requireSuperAdminPage } from '@/platform/auth/session';

export const generateMetadata = konsolBasligi(KONSOL_ODEMELER, 'baslik');

const MISSING = ['PGRST205', 'PGRST202', '42P01', '42703'];
/** isManualExtension kuralının sorgu karşılığı (PostgREST `or`): elle uzatma OLMAYAN olaylar */
const NOT_MANUAL_EXTENSION = 'provider.neq.manual,provider_event_id.not.like.manual-ext-*';

/**
 * P6-2 · Konsol › Ödemeler (yalnız süper yönetici): tüm ödeme olayları (süzgeç: sağlayıcı, tür, kayıt tarihi), eşleşmeyen
 * olaylar ve ödeme modu kartı. Salt gösterim: çevrimiçi ödeme kilidi burada açılmaz / kapanmaz; ödeme alınmaz.
 */
export default async function PlatformPaymentsPage({ searchParams }: PageProps<'/platform/odemeler'>) {
  await konsolDili();
  const t = getT(KONSOL_ODEMELER);
  const turler = paymentKindLabels(getT(ABONELIK_SAYFASI));
  const session = await requireSuperAdminPage();
  const raw = await searchParams;
  const f = parsePaymentFilters(raw);

  let q = session.supabase
    .from('subscription_payment_events')
    .select('id, organization_id, provider, provider_event_id, status, kind, occurred_at, created_at, period_end, amount, currency, applied')
    .order('created_at', { ascending: false })
    .limit(200);
  if (f.provider) q = q.eq('provider', f.provider);
  if (f.kind) q = q.eq('kind', f.kind);
  // Elle uzatma aynı türle saklanır ama ödeme değildir
  if (f.kind === 'payment_succeeded') q = q.or(NOT_MANUAL_EXTENSION);
  if (f.from) q = q.gte('created_at', f.from);
  if (f.to) q = q.lte('created_at', f.to);

  const [eventsRes, unmatchedRes, flagRes, lastRes, selection] = await Promise.all([
    q,
    session.supabase
      .from('payment_unmatched_events')
      .select('id, provider, kind, occurred_at, subscription_ref_sha256, attempts, first_seen_at, last_seen_at, resolved_at')
      .order('last_seen_at', { ascending: false })
      .limit(100),
    session.supabase.from('platform_settings').select('accept_online_payments').eq('id', true).maybeSingle(),
    session.supabase.from('subscription_payment_events').select('created_at').neq('provider', 'manual').order('created_at', { ascending: false }).limit(1).maybeSingle(),
    selectPaymentProvider(process.env),
  ]);

  const rows = (eventsRes.error ? [] : (eventsRes.data ?? [])) as PaymentEventRow[];
  const orgIds = [...new Set(rows.map((r) => r.organization_id))];
  const orgsRes = orgIds.length ? await session.supabase.from('organizations').select('id, name').in('id', orgIds) : { data: [] as { id: string; name: string }[] };
  const orgNames = new Map((orgsRes.data ?? []).map((o) => [o.id, o.name]));
  const mode = paymentModeSummary(selection, flagRes.error ? null : (flagRes.data?.accept_online_payments ?? null), process.env.PAYMENT_ENV, t);
  const eventsReady = !(eventsRes.error && MISSING.includes(eventsRes.error.code ?? ''));
  const unmatchedReady = !(unmatchedRes.error && MISSING.includes(unmatchedRes.error.code ?? ''));
  const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? '';

  return (
    <>
      <AdminPageHeader
        title={t('baslik')}
        back={{ href: '/platform/planlar', label: t('planlar') }}
        description={t('aciklama')}
      />
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_24rem]">
        <div className="min-w-0 space-y-6">
          <Panel title={t('olaylar')} description={t('olaylarAciklama')} bodyClassName="p-0 sm:p-0">
            <form method="get" className="grid grid-cols-1 gap-3 border-b border-border px-5 py-4 sm:grid-cols-5 sm:items-end sm:px-6" data-testid="payment-filters">
              <Field label={t('saglayici')} htmlFor="f-provider">
                <Select id="f-provider" name="saglayici" defaultValue={f.provider ?? ''}>
                  <option value="">{t('tumu')}</option>
                  {Object.entries(providerLabels(t)).map(([id, label]) => (
                    <option key={id} value={id}>
                      {label}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label={t('tur')} htmlFor="f-kind">
                <Select id="f-kind" name="tur" defaultValue={f.kind ?? ''}>
                  <option value="">{t('tumu')}</option>
                  {PAYMENT_EVENT_KINDS.map((k) => (
                    <option key={k} value={k}>
                      {turler[k].label}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label={t('baslangic')} htmlFor="f-from">
                <Input id="f-from" type="date" name="baslangic" defaultValue={f.from ? first(raw.baslangic) : ''} />
              </Field>
              <Field label={t('bitis')} htmlFor="f-to">
                <Input id="f-to" type="date" name="bitis" defaultValue={f.to ? first(raw.bitis) : ''} />
              </Field>
              <Button type="submit" variant="outline">
                {t('suz')}
              </Button>
            </form>
            {eventsReady ? (
              <PaymentEventsTable rows={rows} orgNames={orgNames} empty={t('suzgecBos')} />
            ) : (
              <p className="px-5 py-4 text-sm text-muted-foreground sm:px-6">{t('olaylarKapali')}</p>
            )}
          </Panel>
          <Panel title={t('eslesmeyen')} description={t('eslesmeyenAciklama')} bodyClassName="p-0 sm:p-0">
            {unmatchedReady ? (
              <UnmatchedEventsTable rows={(unmatchedRes.data ?? []) as UnmatchedRow[]} />
            ) : (
              <p className="px-5 py-4 text-sm text-muted-foreground sm:px-6">{t('eslesmeyenKapali')}</p>
            )}
          </Panel>
        </div>
        <aside className="space-y-6">
          <Panel title={t('odemeModu')}>
            <PaymentModeCard mode={mode} lastProviderEventAt={lastRes.error ? null : (lastRes.data?.created_at ?? null)} />
          </Panel>
        </aside>
      </div>
    </>
  );
}
