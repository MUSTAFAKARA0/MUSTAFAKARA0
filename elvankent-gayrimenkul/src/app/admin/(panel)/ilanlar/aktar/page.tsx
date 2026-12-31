import type { Metadata } from 'next';
import { ListingImport } from '@/components/admin/listings/listing-import';
import { AdminPageHeader } from '@/components/panel/ui';
import { listingImportValues } from '@/modules/properties/listing-import';
import { requirePagePermission } from '@/platform/auth/session';

export const metadata: Metadata = { title: "Excel'den ilan al" };

export default async function ListingImportPage() {
  const ctx = await requirePagePermission('properties.create');
  const values = await listingImportValues();
  return (
    <>
      <AdminPageHeader
        title="Excel'den ilan al"
        description="Excel ya da CSV dosyanızı yükleyin, satırları kontrol edin, sonra onaylayın. Onaylamadan hiçbir ilan eklenmez; eklenenler taslak olarak gelir."
        breadcrumbs={[{ label: 'İlanlar', href: '/admin/ilanlar' }, { label: "Excel'den ilan al" }]}
      />
      <ListingImport siteOnly={ctx.siteOnly} values={values} />
    </>
  );
}
