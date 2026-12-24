import { getT } from '#i18n';
import { RegionEditor } from '@/components/admin/content/region-editor';
import { PanelSozluk } from '@/components/panel/panel-sozluk';
import { AdminPageHeader } from '@/components/panel/ui';
import { ICERIK_MODULLERI } from '@/i18n/panel-moduller';
import { ICERIKLER } from '@/i18n/tr/panel/icerikler';
import { getTaxonomy } from '@/modules/properties/taxonomy';
import { officeSiteHost } from '@/modules/properties/site-links';
import { panelBasligi } from '@/platform/auth/panel-dili';
import { requirePagePermission } from '@/platform/auth/session';
import { getTenant } from '@/platform/tenant/tenant';

export const generateMetadata = panelBasligi(ICERIKLER, 'bolge.yeni');

export default async function NewRegionPage() {
  const ctx = await requirePagePermission('content.manage');
  const t = getT(ICERIKLER);
  const [taxonomy, tenant] = await Promise.all([getTaxonomy(), getTenant(ctx.org.slug)]);
  return (
    <PanelSozluk moduller={ICERIK_MODULLERI}>
      <AdminPageHeader title={t('bolge.yeni')} back={{ href: '/admin/bolgeler', label: t('bolge.baslik') }} />
      <RegionEditor
        initial={null}
        locations={{
          cities: taxonomy.cities.map((c) => ({ id: c.id, name: c.name })),
          districts: taxonomy.districts.map((d) => ({ id: d.id, city_id: d.city_id, name: d.name })),
          neighborhoods: [],
        }}
        siteBase={tenant?.siteAddress ?? null}
        siteHost={officeSiteHost(tenant?.siteAddress)}
      />
    </PanelSozluk>
  );
}
