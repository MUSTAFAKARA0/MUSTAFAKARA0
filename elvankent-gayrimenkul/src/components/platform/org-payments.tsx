import Link from '@/components/common/intent-link';
import { Panel } from '@/components/panel/ui';
import { ExtensionForm } from '@/components/platform/extension-form';
import { PaymentEventsTable, type PaymentEventRow } from '@/components/platform/payment-panels';
import { formatDate } from '@/lib/format';
import { fillExtensionTypes } from '@/modules/billing/extension-types-read';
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
}: {
  session: SessionUser;
  orgId: string;
  /** platform_organizations: güncel abonelik (süper yönetici subscriptions tablosunu doğrudan okuyamaz; üye kuralı) */
  subscriptionStatus: string | null;
  renewalAt: string | null;
  /** platform_extend_subscription (bekleyen migration PX) bu ortamda var mı */
  extensionReady: boolean;
  /** uzatmanın türünü ödeme satırına yazan fonksiyon (bekleyen geçiş UT) bu ortamda var mı */
  extensionTypeReady: boolean;
}) {
  const [eventsRes, cancelRes] = await Promise.all([
    session.supabase
      .from('subscription_payment_events')
      .select('*') // extension_type sütunu bekleyen geçişle gelir; adıyla istenirse sütun yokken sorgu düşer
      .eq('organization_id', orgId)
      .order('created_at', { ascending: false })
      .limit(50),
    // İptal kaydı uyarısı: aynı tablo, aynı oturum (RLS), yalnız iptal kaydını etkileyen uygulanmış olaylar (PP kuralı)
    session.supabase
      .from('subscription_payment_events')
      .select('subscription_id, kind, occurred_at, created_at, applied')
      .eq('organization_id', orgId)
      .eq('applied', true)
      .in('kind', ['subscription_cancelled', 'payment_succeeded'])
      .order('created_at', { ascending: false })
      .limit(500),
  ]);
  const sub = subscriptionStatus && ['trialing', 'active', 'past_due'].includes(subscriptionStatus) ? { renewal_at: renewalAt } : null;
  const ready = !(eventsRes.error && MISSING.includes(eventsRes.error.code ?? ''));
  const rows = await fillExtensionTypes(session.supabase, (eventsRes.error ? [] : (eventsRes.data ?? [])) as PaymentEventRow[]);
  const cancelledAt = sub && !cancelRes.error ? pastCancellation((cancelRes.data ?? []) as CancellationEvent[]) : null;

  return (
    <Panel
      id="odemeler"
      title="Ödemeler"
      description="Ödeme olayları ve elle dönem uzatma. Buradan ödeme alınmaz; dönem sonu ileri alınır, uzatmanın ücretsiz mi havaleyle mi ödendiği kaydedilir."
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
        {extensionReady ? (
          <ExtensionForm
            orgId={orgId}
            currentEnd={sub?.renewal_at ?? null}
            canExtend={!!sub}
            typeReady={extensionTypeReady}
            aal2={session.mfa.aal === 'aal2'}
            pastCancelledLabel={cancelledAt ? formatDate(cancelledAt) : null}
          />
        ) : (
          <p data-testid="extension-unavailable" className="rounded-xl bg-surface-muted px-4 py-3 text-[13.5px] text-muted-foreground">
            Dönem uzatma bu ortamda kapalı (bekleyen veritabanı güncellemesi PX). Yenilemeyi yukarıdaki &quot;Plan ve abonelik&quot; bölümünden yapın: aynı paket, durum Aktif, yeni dönem sonu.
          </p>
        )}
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
