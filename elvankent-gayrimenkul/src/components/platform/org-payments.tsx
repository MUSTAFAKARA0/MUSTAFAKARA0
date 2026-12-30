import Link from '@/components/common/intent-link';
import { Panel } from '@/components/panel/ui';
import { ExtensionForm } from '@/components/platform/extension-form';
import { ExtensionRecords } from '@/components/platform/extension-records';
import { PaymentEventsTable, type PaymentEventRow } from '@/components/platform/payment-panels';
import { formatDate } from '@/lib/format';
import { readOrThrow } from '@/lib/supabase/read';
import { groupExtensionHistory } from '@/modules/billing/extension-payment';
import { withExtensionPayments } from '@/modules/billing/extension-payments-read';
import { groupRefundHistory } from '@/modules/billing/refund';
import { pastCancellation, type CancellationEvent } from '@/modules/billing/manual-extension';
import type { SessionUser } from '@/platform/auth/session';

const MISSING = ['PGRST205', 'PGRST202', '42P01', '42703'];

/**
 * P6-2 · Konsol › Organizasyon: ödeme olayları ve elle dönem uzatma (süper yönetici). Organizasyon sayfasına tek öğe olarak
 * eklenir (sayfanın kendi bölümleri değişmez). Olaylar süper yöneticinin kendi oturumuyla (RLS) okunur; abonelik durumu sayfanın platform_organizations satırından gelir.
 */
export async function OrgPaymentsPanel({
  session,
  orgId,
  subscriptionStatus,
  renewalAt,
  extensionReady,
  extensionTypeReady,
  periodPathsReady,
}: {
  session: SessionUser;
  orgId: string;
  /** platform_organizations: güncel abonelik (süper yönetici subscriptions tablosunu doğrudan okuyamaz; üye kuralı) */
  subscriptionStatus: string | null;
  renewalAt: string | null;
  /** platform_extend_subscription (bekleyen migration PX) bu ortamda var mı */
  extensionReady: boolean;
  /** tür ve ödeme bilgisini yazan fonksiyon (bekleyen geçiş UT) bu ortamda var mı; yoksa uzatma kapalıdır */
  extensionTypeReady: boolean;
  /** havale iadesi (bekleyen geçiş IK) bu ortamda var mı; yoksa iade eklenemez */
  periodPathsReady: boolean;
}) {
  const [eventsRes, cancelRes, historyRes, refundsRes] = await Promise.all([
    readOrThrow(
      'Ödeme olayları',
      session.supabase
        .from('subscription_payment_events')
        .select('*') // extension_type sütunu bekleyen geçişle gelir; adıyla istenirse sütun yokken sorgu düşer
        .eq('organization_id', orgId)
        .order('created_at', { ascending: false })
        .limit(50),
      { pendingSchema: true },
    ),
    // İptal kaydı uyarısı: aynı tablo, aynı oturum (RLS), yalnız iptal kaydını etkileyen uygulanmış olaylar (PP kuralı)
    readOrThrow(
      'Abonelik iptalleri',
      session.supabase
        .from('subscription_payment_events')
        .select('subscription_id, kind, occurred_at, created_at, applied')
        .eq('organization_id', orgId)
        .eq('applied', true)
        .in('kind', ['subscription_cancelled', 'payment_succeeded'])
        .order('created_at', { ascending: false })
        .limit(500),
      { pendingSchema: true },
    ),
    extensionTypeReady && session.mfa.aal === 'aal2' ? session.supabase.rpc('platform_extension_history', { p_org: orgId }) : null,
    periodPathsReady && session.mfa.aal === 'aal2' ? session.supabase.rpc('platform_refund_history', { p_org: orgId }) : null,
  ]);
  const sub = subscriptionStatus && ['trialing', 'active', 'past_due'].includes(subscriptionStatus) ? { renewal_at: renewalAt } : null;
  const ready = !(eventsRes.error && MISSING.includes(eventsRes.error.code ?? ''));
  const { rows, failed } = await withExtensionPayments(session.supabase, (eventsRes.data ?? []) as PaymentEventRow[], orgId);
  const chains = groupExtensionHistory(historyRes?.data ?? []);
  const refunds = refundsRes && !refundsRes.error ? Object.fromEntries(groupRefundHistory(refundsRes.data ?? [])) : null;
  const cancelledAt = sub ? pastCancellation((cancelRes.data ?? []) as CancellationEvent[]) : null;

  return (
    <Panel
      id="odemeler"
      title="Ödemeler"
      description="Ödeme olayları ve elle dönem uzatma. Buradan ödeme alınmaz; dönem sonu ileri alınır, uzatmanın ücretsiz mi havaleyle mi ödendiği, havalede tutar ve ödeme tarihi kaydedilir. Havalenin iadesi de burada kaydedilir; iade dönemi değiştirmez."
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
        {!extensionReady ? (
          <p data-testid="extension-unavailable" className="rounded-xl bg-surface-muted px-4 py-3 text-[13.5px] text-muted-foreground">
            Dönem uzatma bu ortamda kapalı (bekleyen veritabanı güncellemesi PX).
          </p>
        ) : !extensionTypeReady ? (
          <p data-testid="extension-type-unavailable" className="rounded-xl bg-surface-muted px-4 py-3 text-[13.5px] text-muted-foreground">
            Dönem uzatma şimdilik kapalı: uzatmanın türü, tutarı ve ödeme tarihi zorunlu, ama yazılacakları veritabanı güncellemesi (extension_type) henüz uygulanmadı. Eksik kayıt oluşmasın diye uzatma o güncellemeden sonra açılır.
          </p>
        ) : (
          <ExtensionForm
            orgId={orgId}
            currentEnd={sub?.renewal_at ?? null}
            canExtend={!!sub}
            aal2={session.mfa.aal === 'aal2'}
            pastCancelledLabel={cancelledAt ? formatDate(cancelledAt) : null}
          />
        )}
      </div>
      {(chains.length > 0 || historyRes?.error || refundsRes?.error || failed) && (
        <div className="border-t border-border pt-5">
          <h3 className="mb-3 text-[14px] font-semibold">Uzatma kayıtları, düzeltmeler ve iadeler</h3>
          {historyRes?.error || refundsRes?.error || failed ? (
            <p role="alert" data-testid="extension-read-failed" className="text-[13.5px] text-danger">
              Uzatma kayıtlarının geçerli hâli okunamadı. Sayfayı yenileyin; tutar ve tür bu yüzden boş görünebilir.
            </p>
          ) : (
            <ExtensionRecords chains={chains} refunds={refunds} />
          )}
        </div>
      )}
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
