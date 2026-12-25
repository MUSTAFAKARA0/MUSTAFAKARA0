import type { Metadata } from 'next';
import { AdminPageHeader, Panel } from '@/components/panel/ui';
import { getTaxonomy } from '@/modules/properties/taxonomy';
import type { PropertyCategory } from '@/modules/properties/constants';
import { requirePagePermission } from '@/platform/auth/session';
import { SITE_ONLY_LISTING_HINT } from '@/platform/features/site-only';
import { NewListingForm } from './new-listing-form';

export const metadata: Metadata = { title: 'Yeni ilan' };

export default async function NewListingPage() {
  const ctx = await requirePagePermission('properties.create');
  const taxonomy = await getTaxonomy();
  return (
    <>
      <AdminPageHeader
        title="Yeni ilan"
        description="Önce temel bilgileri girin; taslak oluşturulur ve sihirbaz sizi konum, özellikler, fotoğraflar ve yayın adımlarından geçirir. Tüm değişiklikler otomatik kaydedilir."
        breadcrumbs={[{ label: 'İlanlar', href: '/admin/ilanlar' }, { label: 'Yeni ilan' }]}
      />
      <Panel className="max-w-2xl">
        {ctx.siteOnly && (
          <p role="note" className="mb-5 rounded-xl bg-warning-soft px-4 py-3 text-[13px] leading-relaxed text-warning">
            {SITE_ONLY_LISTING_HINT}
          </p>
        )}
        <NewListingForm types={taxonomy.propertyTypes.map((t) => ({ id: t.id, name: t.name, category: t.category as PropertyCategory }))} />
      </Panel>
    </>
  );
}
