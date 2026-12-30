import type { Metadata } from 'next';
import Link from '@/components/common/intent-link';
import { Building2, SearchX, Users } from 'lucide-react';
import { AdminPageHeader, EmptyPanel, ListingStatusBadge, Panel } from '@/components/panel/ui';
import { formatListingPrice, formatPhoneDisplay } from '@/lib/format';
import { firstParam } from '@/lib/utils';
import { turkishMatch } from '@/lib/turkish-search';
import { readOrThrow } from '@/lib/supabase/read';
import { searchPanelListings } from '@/modules/properties/panel-search';
import { requirePageContext } from '@/platform/auth/session';

export const metadata: Metadata = { title: 'Arama' };

/** Arama metnini PostgREST filtresine güvenle gömülebilir hâle getirir */
function clean(q: string): string {
  return q.replace(/[^\p{L}\p{N}\s@.+-]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);
}

export default async function AdminSearchPage({ searchParams }: PageProps<'/admin/ara'>) {
  const ctx = await requirePageContext('/admin/ara');
  const raw = firstParam((await searchParams).q) ?? '';
  const q = clean(raw);
  const digits = q.replace(/\D/g, '');

  const [properties, customersRes] = q.length >= 2
    ? await Promise.all([
        ctx.can('properties.read') ? searchPanelListings(ctx.supabase, ctx.org.id, q) : [],
        ctx.can('leads.read')
          ? readOrThrow(
            'Müşteriler',
            ctx.supabase
                .from('customers')
                .select('id, full_name, phone, email')
                .eq('organization_id', ctx.org.id)
                .is('deleted_at', null)
                .or(
                  [turkishMatch('full_name', q), q.includes('@') ? `email.ilike.*${q}*` : null, digits.length >= 4 ? `phone_key.like.*${digits.slice(-10)}*` : null]
                    .filter(Boolean)
                    .join(','),
                )
                .order('updated_at', { ascending: false })
                .limit(20),
          )
          : Promise.resolve({ data: [] }),
      ])
    : [[], { data: [] }];

  const customers = (customersRes.data ?? []) as { id: string; full_name: string; phone: string | null; email: string | null }[];
  const nothing = q.length >= 2 && properties.length === 0 && customers.length === 0;

  return (
    <>
      <AdminPageHeader title="Arama" description={q ? `“${q}” için sonuçlar` : ctx.siteOnly ? 'İlan numarası, başlık, ilçe veya mahalle ile arayın.' : 'İlan numarası, başlık, ilçe, mahalle, müşteri adı, telefon veya e-posta ile arayın.'} />
      {q.length < 2 ? (
        <Panel>
          <EmptyPanel icon={SearchX} title="Aramak için en az 2 karakter yazın" />
        </Panel>
      ) : nothing ? (
        <Panel>
          <EmptyPanel icon={SearchX} title="Sonuç bulunamadı" description="Farklı bir kelime veya ilan numarasıyla tekrar deneyin." />
        </Panel>
      ) : (
        <div className="grid gap-6 xl:grid-cols-2">
          {ctx.can('properties.read') && (
            <Panel title={`İlanlar (${properties.length})`} bodyClassName="p-0 sm:p-0">
              {properties.length === 0 ? (
                <EmptyPanel icon={Building2} title="Eşleşen ilan yok" />
              ) : (
                <ul className="divide-y divide-border">
                  {properties.map((p) => (
                    <li key={p.id}>
                      <Link href={`/admin/ilanlar/${p.id}`} className="flex items-center gap-4 px-5 py-3.5 hover:bg-surface-muted/60 sm:px-6">
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[14px] font-semibold">{p.title}</span>
                          <span className="numeric mt-0.5 block truncate text-[12.5px] text-muted-foreground">
                            {[p.reference_no, formatListingPrice(p.price, p.currency, p.listing_type), [p.neighborhood?.name, p.district?.name].filter(Boolean).join(', ')].filter(Boolean).join(' · ')}
                          </span>
                        </span>
                        <ListingStatusBadge status={p.status} deleted={Boolean(p.deleted_at)} />
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          )}
          {ctx.can('leads.read') && (
            <Panel title={`Müşteriler (${customers.length})`} bodyClassName="p-0 sm:p-0">
              {customers.length === 0 ? (
                <EmptyPanel icon={Users} title="Eşleşen müşteri yok" />
              ) : (
                <ul className="divide-y divide-border">
                  {customers.map((c) => (
                    <li key={c.id}>
                      <Link
                        href={ctx.hasFeature('crm.customers') ? `/admin/musteriler/${c.id}` : `/admin/talepler?musteri=${c.id}`}
                        className="flex items-center gap-4 px-5 py-3.5 hover:bg-surface-muted/60 sm:px-6"
                      >
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[14px] font-semibold">{c.full_name}</span>
                          <span className="numeric mt-0.5 block truncate text-[12.5px] text-muted-foreground">
                            {[c.phone ? formatPhoneDisplay(c.phone) : null, c.email].filter(Boolean).join(' · ')}
                          </span>
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          )}
        </div>
      )}
    </>
  );
}
