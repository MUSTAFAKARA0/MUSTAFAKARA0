import type { Metadata } from 'next';
import { AdminPageHeader, Panel } from '@/components/panel/ui';
import { PaymentEventsTable, PaymentModeCard, UnmatchedEventsTable, type PaymentEventRow, type UnmatchedRow } from '@/components/platform/payment-panels';
import { Button } from '@/components/ui/button';
import { Field, Input, Select } from '@/components/ui/form-controls';
import { fillExtensionTypes } from '@/modules/billing/extension-types-read';
import { PAYMENT_KIND_LABELS, parsePaymentFilters, paymentModeSummary, PROVIDER_LABELS } from '@/modules/billing/payment-admin';
import { selectPaymentProvider } from '@/modules/billing/provider/registry';
import { PAYMENT_EVENT_KINDS } from '@/modules/billing/provider/types';
import { requireSuperAdminPage } from '@/platform/auth/session';

export const metadata: Metadata = { title: 'Ödemeler' };

const MISSING = ['PGRST205', 'PGRST202', '42P01', '42703'];
/** isManualExtension kuralının sorgu karşılığı (PostgREST `or`): elle uzatma OLMAYAN olaylar */
const NOT_MANUAL_EXTENSION = 'provider.neq.manual,provider_event_id.not.like.manual-ext-*';
/** Havaleyle ödenen uzatma ödemedir (sütun bekleyen geçiş UT ile gelir) */
const BANK_TRANSFER = 'extension_type.eq.bank_transfer';

/**
 * P6-2 · Konsol › Ödemeler (yalnız süper yönetici): tüm ödeme olayları (süzgeç: sağlayıcı, tür, kayıt tarihi), eşleşmeyen
 * olaylar ve ödeme modu kartı. Salt gösterim: çevrimiçi ödeme kilidi burada açılmaz / kapanmaz; ödeme alınmaz.
 */
export default async function PlatformPaymentsPage({ searchParams }: PageProps<'/platform/odemeler'>) {
  const session = await requireSuperAdminPage();
  const raw = await searchParams;
  const f = parsePaymentFilters(raw);

  const paidOnly = f.kind === 'payment_succeeded';
  const readEvents = (typed: boolean) => {
    let q = session.supabase
      .from('subscription_payment_events')
      .select('*') // extension_type sütunu bekleyen geçişle gelir; adıyla istenirse sütun yokken sorgu düşer
      .order('created_at', { ascending: false })
      .limit(200);
    if (f.provider) q = q.eq('provider', f.provider);
    if (f.kind) q = q.eq('kind', f.kind);
    // Elle uzatma aynı türle saklanır; yalnız "havaleyle ödendi" seçilen ödemedir
    if (paidOnly) q = q.or(typed ? `${NOT_MANUAL_EXTENSION},${BANK_TRANSFER}` : NOT_MANUAL_EXTENSION);
    if (f.from) q = q.gte('created_at', f.from);
    if (f.to) q = q.lte('created_at', f.to);
    return q;
  };

  const [typedRes, unmatchedRes, flagRes, lastRes, selection] = await Promise.all([
    readEvents(true),
    session.supabase
      .from('payment_unmatched_events')
      .select('id, provider, kind, occurred_at, subscription_ref_sha256, attempts, first_seen_at, last_seen_at, resolved_at')
      .order('last_seen_at', { ascending: false })
      .limit(100),
    session.supabase.from('platform_settings').select('accept_online_payments').eq('id', true).maybeSingle(),
    session.supabase.from('subscription_payment_events').select('created_at').neq('provider', 'manual').order('created_at', { ascending: false }).limit(1).maybeSingle(),
    selectPaymentProvider(process.env),
  ]);

  // Tür sütunu yoksa (yalnız "Ödeme alındı" süzgecinde sorulur) uzatmalar süzgeç dışında kalır ve ekran bunu söyler
  const typeMissing = paidOnly && typedRes.error?.code === '42703';
  const eventsRes = typeMissing ? await readEvents(false) : typedRes;
  const rows = await fillExtensionTypes(session.supabase, (eventsRes.error ? [] : (eventsRes.data ?? [])) as PaymentEventRow[]);
  const orgIds = [...new Set(rows.map((r) => r.organization_id))];
  const orgsRes = orgIds.length ? await session.supabase.from('organizations').select('id, name').in('id', orgIds) : { data: [] as { id: string; name: string }[] };
  const orgNames = new Map((orgsRes.data ?? []).map((o) => [o.id, o.name]));
  const mode = paymentModeSummary(selection, flagRes.error ? null : (flagRes.data?.accept_online_payments ?? null), process.env.PAYMENT_ENV);
  const eventsReady = !(eventsRes.error && MISSING.includes(eventsRes.error.code ?? ''));
  const unmatchedReady = !(unmatchedRes.error && MISSING.includes(unmatchedRes.error.code ?? ''));
  const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? '';

  return (
    <>
      <AdminPageHeader
        title="Ödemeler"
        back={{ href: '/platform/planlar', label: 'Planlar ve abonelikler' }}
        description="Ödeme olayları, eşleşmeyen olaylar ve ödeme modu. Elle dönem uzatma organizasyon sayfasındaki Ödemeler bölümündedir."
      />
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_24rem]">
        <div className="min-w-0 space-y-6">
          <Panel title="Ödeme olayları" description="En yeni 200 kayıt. Tarih süzgeci kayıt zamanına göredir." bodyClassName="p-0 sm:p-0">
            <form method="get" className="grid grid-cols-1 gap-3 border-b border-border px-5 py-4 sm:grid-cols-5 sm:items-end sm:px-6" data-testid="payment-filters">
              <Field label="Sağlayıcı" htmlFor="f-provider">
                <Select id="f-provider" name="saglayici" defaultValue={f.provider ?? ''}>
                  <option value="">Tümü</option>
                  {Object.entries(PROVIDER_LABELS).map(([id, label]) => (
                    <option key={id} value={id}>
                      {label}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Tür" htmlFor="f-kind">
                <Select id="f-kind" name="tur" defaultValue={f.kind ?? ''}>
                  <option value="">Tümü</option>
                  {PAYMENT_EVENT_KINDS.map((k) => (
                    <option key={k} value={k}>
                      {PAYMENT_KIND_LABELS[k].label}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Başlangıç" htmlFor="f-from">
                <Input id="f-from" type="date" name="baslangic" defaultValue={f.from ? first(raw.baslangic) : ''} />
              </Field>
              <Field label="Bitiş" htmlFor="f-to">
                <Input id="f-to" type="date" name="bitis" defaultValue={f.to ? first(raw.bitis) : ''} />
              </Field>
              <Button type="submit" variant="outline">
                Süz
              </Button>
            </form>
            {typeMissing && (
              <p className="border-b border-border px-5 py-3 text-[13px] text-muted-foreground sm:px-6" data-testid="extension-type-missing">
                &quot;Havaleyle ödendi&quot; seçilmiş elle uzatmalar bu süzgeçte henüz görünmez (bekleyen veritabanı güncellemesi). Hepsini görmek için türü &quot;Tümü&quot; yapın.
              </p>
            )}
            {eventsReady ? (
              <PaymentEventsTable rows={rows} orgNames={orgNames} empty="Bu süzgeçte ödeme olayı yok." />
            ) : (
              <p className="px-5 py-4 text-sm text-muted-foreground sm:px-6">Ödeme olayları henüz etkin değil (bekleyen migration).</p>
            )}
          </Panel>
          <Panel title="Eşleşmeyen olaylar" description="Sağlayıcı referansı bizde hiçbir aboneliğe bağlı değil. Kişisel veri tutulmaz; yalnız referansın özeti." bodyClassName="p-0 sm:p-0">
            {unmatchedReady ? (
              <UnmatchedEventsTable rows={(unmatchedRes.data ?? []) as UnmatchedRow[]} />
            ) : (
              <p className="px-5 py-4 text-sm text-muted-foreground sm:px-6">Eşleşmeyen olay kaydı henüz etkin değil (bekleyen migration).</p>
            )}
          </Panel>
        </div>
        <aside className="space-y-6">
          <Panel title="Ödeme modu">
            <PaymentModeCard mode={mode} lastProviderEventAt={lastRes.error ? null : (lastRes.data?.created_at ?? null)} />
          </Panel>
        </aside>
      </div>
    </>
  );
}
