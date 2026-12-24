import type { Metadata } from 'next';
import { pageCanonical } from '@/modules/seo/og';
import { PageHeader } from '@/components/common/page-header';
import { CompareView } from '@/components/property/compare-view';
import { openSiteTenant, siteIsNoindex } from '@/site-config/load';
import { pageRobots } from '@/modules/seo/site-metadata';

export async function generateMetadata({ params }: PageProps<'/t/[tenant]/karsilastir'>): Promise<Metadata> {
  const tenant = await openSiteTenant((await params).tenant);
  if (!tenant) return {};
  return {
    title: 'İlan karşılaştırma',
    description: 'Seçtiğiniz ilanları fiyat, alan, oda, kat, bina yaşı ve özelliklerine göre yan yana karşılaştırın.',
    // KT-12: site kapalıysa (demo, bakım, ofis ayarı) noindex, nofollow; açıksa noindex, follow
    ...pageRobots(await siteIsNoindex(tenant), { index: false, follow: true }),
    ...pageCanonical(tenant, '/karsilastir'),
  };
}

export default async function ComparePage({ params }: PageProps<'/t/[tenant]/karsilastir'>) {
  const tenant = await openSiteTenant((await params).tenant);
  if (!tenant) return null;
  return (
    <>
      <PageHeader
        tenant={tenant}
        title="İlan karşılaştırma"
        description="En fazla 4 ilanı yan yana karşılaştırabilirsiniz. İlan kartlarındaki “Karşılaştır” ile ekleyin."
        crumbs={[{ name: 'Karşılaştır', path: '/karsilastir' }]}
      />
      <div className="container-page py-10 sm:py-14">
        <CompareView />
      </div>
    </>
  );
}
