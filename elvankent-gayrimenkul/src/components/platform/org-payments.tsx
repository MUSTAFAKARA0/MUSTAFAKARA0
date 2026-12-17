import Link from '@/components/common/intent-link';
import { Panel } from '@/components/panel/ui';
import { ExtensionForm } from '@/components/platform/extension-form';
import { PaymentEventsTable, type PaymentEventRow } from '@/components/platform/payment-panels';
import { formatDate } from '@/lib/format';
import type { SessionUser } from '@/platform/auth/session';

const MISSING = ['PGRST205', 'PGRST202', '42P01', '42703'];

/**
 * P6-2 · Konsol › Organizasyon: ödeme olayları ve elle dönem uzatma (süper yönetici). Organizasyon sayfasına tek öğe olarak
 * eklenir (sayfanın kendi bölümleri değişmez). Okuma süper yöneticinin kendi oturumuyla (RLS) yapılır.
 */
export async function OrgPaymentsPanel({ session, orgId }: { session: SessionUser; orgId: string }) {
  const [subRes, eventsRes] = await Promise.all([
    session.supabase
      .from('subscriptions')
      .select('status, renewal_at, started_at')
      .eq('organization_id', orgId)
      .order('started_at', { ascending: false })
      .limit(5),
    session.supabase
      .from('subscription_payment_events')
      .select('id, organization_id, provider, provider_event_id, status, kind, occurred_at, created_at, period_end, amount, currency, applied')
      .eq('organization_id', orgId)
      .order('created_at', { ascending: false })
      .limit(50),
  ]);
  const subs = subRes.data ?? [];
  const sub = subs.find((s) => ['trialing', 'active', 'past_due'].includes(s.status)) ?? null;
  const ready = !(eventsRes.error && MISSING.includes(eventsRes.error.code ?? ''));
  const rows = (eventsRes.error ? [] : (eventsRes.data ?? [])) as PaymentEventRow[];

  return (
    <Panel
      id="odemeler"
      title="Ödemeler"
      description="Ödeme olayları ve elle dönem uzatma (havale / EFT). Ödeme alınmaz; yalnız dönem sonu ileri alınır ve olay kaydı yazılır."
      actions={
        <Link href="/platform/odemeler" className="text-[13px] font-semibold text-primary-ink hover:underline">
          Tüm ödemeler →
        </Link>
      }
      bodyClassName="space-y-5"
    >
      <div>
        <p className="mb-3 text-[13.5px]">
          <span className="font-semibold">Mevcut dönem sonu: </span>
          <span className="numeric" data-current-renewal>
            {sub?.renewal_at ? formatDate(sub.renewal_at) : sub ? 'yok (süresiz)' : '—'}
          </span>
        </p>
        <ExtensionForm orgId={orgId} currentEnd={sub?.renewal_at ?? null} canExtend={!!sub} aal2={session.mfa.aal === 'aal2'} />
      </div>
      <div className="-mx-5 border-t border-border sm:-mx-6">
        {ready ? (
          <PaymentEventsTable rows={rows} empty="Bu kurum için ödeme olayı kaydı yok." />
        ) : (
          <p className="px-5 py-4 text-sm text-muted-foreground sm:px-6">Ödeme olayları henüz etkin değil (bekleyen migration).</p>
        )}
      </div>
    </Panel>
  );
}
