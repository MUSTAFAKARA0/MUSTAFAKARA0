import type { Metadata } from 'next';
import { getT } from '#i18n';
import { pageCanonical } from '@/modules/seo/og';
import { PageHeader } from '@/components/common/page-header';
import { CompareView } from '@/components/property/compare-view';
import { LISTE } from '@/i18n/tr/site/liste';
import { requireSiteTenant, siteIsNoindex } from '@/site-config/load';
import { pageRobots } from '@/modules/seo/site-metadata';

export async function generateMetadata({ params }: PageProps<'/t/[tenant]/karsilastir'>): Promise<Metadata> {
  const tenant = await requireSiteTenant((await params).tenant, '/karsilastir');
  const t = getT(LISTE);
  return {
    title: t('karsilastirma'),
    description: t('karsilastirmaMeta'),
    // KT-12: site kapalıysa (demo, bakım, ofis ayarı) noindex, nofollow; açıksa noindex, follow
    ...pageRobots(await siteIsNoindex(tenant), { index: false, follow: true }),
    ...pageCanonical(tenant, '/karsilastir'),
  };
}

export default async function ComparePage({ params }: PageProps<'/t/[tenant]/karsilastir'>) {
  const tenant = await requireSiteTenant((await params).tenant, '/karsilastir');
  const t = getT(LISTE);
  return (
    <>
      <PageHeader
        tenant={tenant}
        title={t('karsilastirma')}
        description={t('karsilastirmaAciklama')}
        crumbs={[{ name: t('karsilastir'), path: '/karsilastir' }]}
      />
      <div className="container-page py-10 sm:py-14">
        <CompareView />
      </div>
    </>
  );
}
