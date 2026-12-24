import { getT } from '#i18n';
import { PanelSozluk } from '@/components/panel/panel-sozluk';
import { AdminPageHeader, Panel } from '@/components/panel/ui';
import { YENI_ILAN_MODULLERI } from '@/i18n/panel-moduller';
import { ILANLAR } from '@/i18n/tr/panel/ilanlar';
import { KATALOG } from '@/i18n/tr/taksonomi/katalog';
import { getTaxonomy } from '@/modules/properties/taxonomy';
import { propertyTypeName } from '@/modules/properties/taxonomy-labels';
import type { PropertyCategory } from '@/modules/properties/constants';
import { panelBasligi } from '@/platform/auth/panel-dili';
import { requirePagePermission } from '@/platform/auth/session';
import { NewListingForm } from './new-listing-form';

export const generateMetadata = panelBasligi(ILANLAR, 'yeniIlan');

export default async function NewListingPage() {
  await requirePagePermission('properties.create');
  const [t, katalog] = [getT(ILANLAR), getT(KATALOG)];
  const taxonomy = await getTaxonomy();
  return (
    <>
      <AdminPageHeader
        title={t('yeniIlan')}
        description={t('yeniAciklama')}
        breadcrumbs={[{ label: t('baslik'), href: '/admin/ilanlar' }, { label: t('yeniIlan') }]}
      />
      <Panel className="max-w-2xl">
        <PanelSozluk moduller={YENI_ILAN_MODULLERI}>
          <NewListingForm types={taxonomy.propertyTypes.map((x) => ({ id: x.id, name: propertyTypeName(x, katalog), category: x.category as PropertyCategory }))} />
        </PanelSozluk>
      </Panel>
    </>
  );
}
