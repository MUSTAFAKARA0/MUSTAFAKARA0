import type { Metadata } from 'next';
import { readOrThrow } from '@/lib/supabase/read';
import { AdminPageHeader, Panel } from '@/components/panel/ui';
import { PaymentEventsTable, PaymentModeCard, UnmatchedEventsTable, type PaymentEventRow, type UnmatchedRow } from '@/components/platform/payment-panels';
import { Button } from '@/components/ui/button';
import { Field, Input, Select } from '@/components/ui/form-controls';
import { withExtensionPayments } from '@/modules/billing/extension-payments-read';
import { PAYMENT_KIND_LABELS, parsePaymentFilters, paymentModeSummary, PROVIDER_LABELS } from '@/modules/billing/payment-admin';
import { selectPaymentProvider } from '@/modules/billing/provider/registry';
import { PAYMENT_EVENT_KINDS } from '@/modules/billing/provider/types';
import { requireSuperAdminPage } from '@/platform/auth/session';

export const metadata: Metadata = { title: 'Ödemeler' };

const MISSING = ['PGRST205', 'PGRST202', '42P01', '42703'];
/** isManualExtension kuralının sorgu karşılığı (PostgREST `or`): elle uzatma OLMAYAN olaylar */
const NOT_MANUAL_EXTENSION = 'provider.neq.manual,provider_event_id.not.like.manual-ext-*';
const LIMIT = 200;

/**
 * P6-2 · Konsol › Ödemeler (yalnız süper yönetici): tüm ödeme olayları (süzgeç: sağlayıcı, tür, kayıt tarihi), eşleşmeyen
 * olaylar ve ödeme modu kartı. Salt gösterim: çevrimiçi ödeme kilidi burada açılmaz / kapanmaz; ödeme alınmaz.
 */
export default async function PlatformPaymentsPage({ searchParams }: PageProps<'/platform/odemeler'>) {
  const session = await requireSuperAdminPage();
  const raw = await searchParams;
  const f = parsePaymentFilters(raw);

  const paidOnly = f.kind === 'payment_succeeded';
  const readEvents = () => {
    let q = session.supabase
      .from('subscription_payment_events')
      .select('*') // extension_type, paid_on sütunları bekleyen geçişle gelir; adıyla istenirse sütun yokken sorgu düşer
      .order('created_at', { ascending: false })
      .limit(LIMIT);
    if (f.provider) q = q.eq('provider', f.provider);
    if (f.kind) q = q.eq('kind', f.kind);
    // Elle uzatma aynı türle saklanır; yalnız GEÇERLİ türü "havaleyle ödendi" olan ödemedir ve aşağıda ayrıca okunur
    if (paidOnly) q = q.or(NOT_MANUAL_EXTENSION);
    if (f.from) q = q.gte('created_at', f.from);
    if (f.to) q = q.lte('created_at', f.to);
    return q;
  };
  /** Geçerli türü (düzeltmeler dâhil) havale olan uzatmalar; fonksiyon yoksa türü yazılı uzatma da yoktur */
  const readTransfers = async () => {
    if (!paidOnly || (f.provider && f.provider !== 'manual')) return { data: [], error: null };
    let q = session.supabase.rpc('extension_payments').eq('extension_type', 'bank_transfer').order('created_at', { ascending: false }).limit(LIMIT);
    if (f.from) q = q.gte('created_at', f.from);
    if (f.to) q = q.lte('created_at', f.to);
    const { data, error } = await q;
    if (error) return { data: [], error: error.code === 'PGRST202' ? null : error };
    const ids = (data ?? []).map((x) => x.id);
    const parts = await Promise.all([ids.slice(0, LIMIT / 2), ids.slice(LIMIT / 2)].filter((x) => x.length).map((x) => session.supabase.from('subscription_payment_events').select('*').in('id', x)));
    return { data: parts.flatMap((x) => x.data ?? []), error: parts.find((x) => x.error)?.error ?? null };
  };

  const [eventsRes, transfersRes, unmatchedRes, flagRes, lastRes, selection] = await Promise.all([
    readOrThrow('Ödeme olayları', readEvents(), { pendingSchema: true }),
    readTransfers(),
    readOrThrow(
      'Eşleşmeyen olaylar',
      session.supabase
        .from('payment_unmatched_events')
        .select('id, provider, kind, occurred_at, subscription_ref_sha256, attempts, first_seen_at, last_seen_at, resolved_at')
        .order('last_seen_at', { ascending: false })
        .limit(100),
      { pendingSchema: true },
    ),
    session.supabase.from('platform_settings').select('accept_online_payments').eq('id', true).maybeSingle(),
    readOrThrow(
      'Ödeme olayları',
      session.supabase.from('subscription_payment_events').select('created_at').neq('provider', 'manual').order('created_at', { ascending: false }).limit(1).maybeSingle(),
      { pendingSchema: true },
    ),
    selectPaymentProvider(process.env),
  ]);

  const listed = [...(eventsRes.data ?? []), ...transfersRes.data].sort((a, b) => (a.created_at < b.created_at ? 1 : -1)).slice(0, LIMIT);
  const { rows, failed } = await withExtensionPayments(session.supabase, listed as PaymentEventRow[], null);
  const orgIds = [...new Set(rows.map((r) => r.organization_id))];
  const orgsRes = orgIds.length ? await readOrThrow('Ofis bilgisi', session.supabase.from('organizations').select('id, name').in('id', orgIds)) : { data: [] as { id: string; name: string }[] };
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
            {(failed || transfersRes.error) && (
              <p role="alert" className="border-b border-border px-5 py-3 text-[13px] text-danger sm:px-6" data-testid="extension-read-failed">
                Elle uzatmaların geçerli türü ve tutarı okunamadı; liste eksik olabilir. Sayfayı yenileyin.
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
            <PaymentModeCard mode={mode} lastProviderEventAt={lastRes.data?.created_at ?? null} />
          </Panel>
        </aside>
      </div>
    </>
  );
}
