import type { Metadata } from 'next';
import Link from '@/components/common/intent-link';
import { Building2, Plus, Search } from 'lucide-react';
import { AdminPageHeader, EmptyPanel, Panel } from '@/components/panel/ui';
import { OrgTable } from '@/components/platform/org-table';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/form-controls';
import { cn, firstParam } from '@/lib/utils';
import { listOpenEndedOrgIds } from '@/modules/billing/open-ended';
import { extensionTypeAvailable } from '@/modules/billing/rpc-probe';
import { isOpenEndedActive } from '@/modules/billing/subscription-term';
import { CUSTOMER_STATUS_META } from '@/modules/platform/customer-status';
import { CUSTOMER_FILTERS, filterCustomers, firstCustomerId, isCustomerFilter, listCustomers } from '@/modules/platform/customers';
import { listPlans, ORG_STATUS_LABELS } from '@/modules/platform/queries';
import { requireSuperAdminPage } from '@/platform/auth/session';

export const metadata: Metadata = { title: 'Organizasyonlar' };

export default async function PlatformOrgsPage({ searchParams }: PageProps<'/platform/organizasyonlar'>) {
  const session = await requireSuperAdminPage();
  const sp = await searchParams;
  const q = (firstParam(sp.q) ?? '').trim().slice(0, 80);
  const rawStatus = firstParam(sp.durum);
  const status = isCustomerFilter(rawStatus) ? rawStatus : null;
  const [all, plans, openEndedIds] = await Promise.all([listCustomers(session), listPlans(session), listOpenEndedOrgIds(session)]);
  const rows = filterCustomers(all, q, status);
  // ST: dönem sonu ve iptal bildirimi olmayan aktif abonelik süresiz tam haktır; veri değiştirilmez, yalnız görünür kılınır.
  // Ofis durumundan bağımsız (D-2): askıdaki ofis yeniden açılırsa süresiz tam hakla döner. Fonksiyon yoksa satır alanlarıyla.
  const openEnded = all.filter((r) => (openEndedIds ? openEndedIds.has(r.id) : isOpenEndedActive(r)));
  // PX · uzatma fonksiyonu yoksa uyarı çalışan yola yönlendirir
  const extensionReady = openEnded.length > 0 && (await extensionTypeAvailable(session.supabase));
  const count = (key: (typeof CUSTOMER_FILTERS)[number]) => all.filter((r) => r.customer.key === key).length;
  const href = (durum: string | null) => {
    const p = new URLSearchParams();
    if (q) p.set('q', q);
    if (durum) p.set('durum', durum);
    const s = p.toString();
    return s ? `/platform/organizasyonlar?${s}` : '/platform/organizasyonlar';
  };
  const chip = (active: boolean) =>
    cn('rounded-full border px-3.5 py-1.5 text-[13.5px] font-semibold', active ? 'border-primary bg-primary text-primary-fg' : 'border-border bg-surface text-foreground/80 hover:border-border-strong');
  return (
    <>
      <AdminPageHeader
        title="Organizasyonlar"
        description="Her müşteri ofisinin durumu: kurulumda, yayına hazır, yayında veya dikkat isteyen. Durum mevcut kayıtlardan (sahip hesabı, site, alan adı, abonelik) hesaplanır."
        actions={
          <Button asChild>
            <Link href="/platform/organizasyonlar/yeni">
              <Plus /> Yeni organizasyon
            </Link>
          </Button>
        }
      />
      {openEnded.length > 0 && (
        <div role="alert" data-testid="open-ended-list" className="mb-5 rounded-xl bg-warning-soft px-4 py-3 text-[13.5px] text-warning">
          <p className="font-semibold">Süresiz aktif abonelik ({openEnded.length}): dönem sonu yok, ödeme olmadan süresiz tam hak.</p>
          <p className="mt-1">Bilinçli istisna değilse ofis sayfasında {extensionReady ? 'Ödemeler › Dönemi uzat ile dönem sonu verin (abonelik satırı korunur)' : 'Plan ve abonelik bölümünde durum Aktif iken bir dönem sonu seçip uygulayın'}.</p>
          <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
            {openEnded.map((r) => (
              <li key={r.id}>
                <Link href={`/platform/organizasyonlar/${r.id}`} className="font-semibold underline underline-offset-2">
                  {r.name}
                </Link>
                {r.status !== 'active' && <span className="ml-1">({ORG_STATUS_LABELS[r.status]?.label ?? r.status})</span>}
              </li>
            ))}
          </ul>
        </div>
      )}
      <nav aria-label="Müşteri durumu filtresi" className="mb-5 flex flex-wrap gap-2">
        <Link href={href(null)} aria-current={!status ? 'page' : undefined} className={chip(!status)}>
          Tümü <span className="numeric opacity-75">{all.length}</span>
        </Link>
        {CUSTOMER_FILTERS.map((key) => (
          <Link key={key} href={href(key)} aria-current={status === key ? 'page' : undefined} className={chip(status === key)}>
            {CUSTOMER_STATUS_META[key].label} <span className="numeric opacity-75">{count(key)}</span>
          </Link>
        ))}
      </nav>
      <Panel bodyClassName="p-0 sm:p-0">
        <form action="/platform/organizasyonlar" role="search" className="relative border-b border-border p-4 sm:px-6">
          {status && <input type="hidden" name="durum" value={status} />}
          <Search className="pointer-events-none absolute top-1/2 left-7 size-4 -translate-y-1/2 text-muted-foreground sm:left-9" aria-hidden />
          <label htmlFor="org-q" className="sr-only">
            Ofis adı, kısa ad, alan adı veya sahip e-postası ile ara
          </label>
          <Input id="org-q" name="q" defaultValue={q} placeholder="Ofis, alan adı veya e-posta" className="h-10 pl-10" />
        </form>
        {rows.length === 0 ? (
          <EmptyPanel icon={Building2} title="Bu filtrede müşteri yok" />
        ) : (
          <OrgTable orgs={rows} plans={new Map(plans.map((p) => [p.id, p.name]))} firstId={firstCustomerId(all)} />
        )}
      </Panel>
    </>
  );
}
