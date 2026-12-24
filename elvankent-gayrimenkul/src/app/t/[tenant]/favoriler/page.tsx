import type { Metadata } from 'next';
import { pageCanonical } from '@/modules/seo/og';
import { PageHeader } from '@/components/common/page-header';
import { FavoritesView } from '@/components/property/favorites-view';
import { openSiteTenant, siteIsNoindex } from '@/site-config/load';
import { pageRobots } from '@/modules/seo/site-metadata';

export async function generateMetadata({ params }: PageProps<'/t/[tenant]/favoriler'>): Promise<Metadata> {
  const tenant = await openSiteTenant((await params).tenant);
  if (!tenant) return {};
  return {
    title: 'Favorilerim',
    description: 'Favorilerinize eklediğiniz ilanlar.',
    // KT-12: site kapalıysa (demo, bakım, ofis ayarı) noindex, nofollow; açıksa noindex, follow
    ...pageRobots(await siteIsNoindex(tenant), { index: false, follow: true }),
    ...pageCanonical(tenant, '/favoriler'),
  };
}

export default async function FavoritesPage({ params }: PageProps<'/t/[tenant]/favoriler'>) {
  const tenant = await openSiteTenant((await params).tenant);
  if (!tenant) return null;
  return (
    <>
      <PageHeader
        tenant={tenant}
        title="Favorilerim"
        description="Beğendiğiniz ilanlar bu cihazda saklanır; üyelik gerekmez."
        crumbs={[{ name: 'Favorilerim', path: '/favoriler' }]}
      />
      <div className="container-page py-10 sm:py-14">
        <FavoritesView />
      </div>
    </>
  );
}
