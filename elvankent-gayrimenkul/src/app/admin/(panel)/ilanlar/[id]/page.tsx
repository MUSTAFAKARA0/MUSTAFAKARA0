import { getT } from '#i18n';
import { notFound } from 'next/navigation';
import { IngilizceMetin } from '@/components/admin/content/ingilizce-metin';
import { parseEditorStep } from '@/components/admin/editor/editor-steps';
import { PropertyEditor } from '@/components/admin/editor/property-editor';
import { MatchUnavailable, PropertyMatchList } from '@/components/admin/crm/match-results';
import { PanelSozluk } from '@/components/panel/panel-sozluk';
import { Panel } from '@/components/panel/ui';
import { ILAN_DUZENLEME_MODULLERI } from '@/i18n/panel-moduller';
import { ILANLAR } from '@/i18n/tr/panel/ilanlar';
import { SITE_ADRESI } from '@/i18n/tr/panel/site-adresi';
import { KATALOG } from '@/i18n/tr/taksonomi/katalog';
import { getPropertyMatches } from '@/modules/crm/match';
import { firstParam } from '@/lib/utils';
import { publicMapConfig } from '@/modules/maps/providers';
import { getEditorData } from '@/modules/properties/admin-queries';
import { getTaxonomy } from '@/modules/properties/taxonomy';
import { featureName, propertyTypeName } from '@/modules/properties/taxonomy-labels';
import { officeSiteHost } from '@/modules/properties/site-links';
import { panelBasligi } from '@/platform/auth/panel-dili';
import { requirePagePermission } from '@/platform/auth/session';
import { getTenant } from '@/platform/tenant/tenant';

export const generateMetadata = panelBasligi(ILANLAR, 'duzenleBaslik');

// Büyük fotoğrafların işlenmesi (varyant üretimi) için sunucu işlem süresi
export const maxDuration = 60;

export default async function EditListingPage({ params, searchParams }: PageProps<'/admin/ilanlar/[id]'>) {
  const ctx = await requirePagePermission('properties.read');
  const [t, katalog] = [getT(ILANLAR), getT(KATALOG)];
  const { id } = await params;
  const [data, taxonomy, tenant] = await Promise.all([getEditorData(ctx, id), getTaxonomy(), getTenant(ctx.org.slug).catch(() => null)]);
  if (!data) notFound();
  const step = parseEditorStep(firstParam((await searchParams).adim));
  // P3-1 · KARAYS Match: yayındaki ilana uyan müşteri kriterleri (müşteri okuma izni olanlara; yalnız görebildiği müşteriler)
  const matches = data.property.status === 'published' && ctx.can('leads.read') ? await getPropertyMatches(ctx, id) : null;
  return (
    <PanelSozluk moduller={ILAN_DUZENLEME_MODULLERI}>
      <PropertyEditor
        data={data}
        initialStep={step}
        siteHost={officeSiteHost(tenant?.siteAddress, getT(SITE_ADRESI))}
        siteBase={tenant?.siteAddress ?? null}
        map={publicMapConfig()}
        perms={{
          update: ctx.can('properties.update'),
          publish: ctx.can('properties.publish'),
          media: ctx.can('media.manage'),
          delete: ctx.can('properties.delete'),
          pdf: ctx.hasFeature('pdf.brochure'),
          site: ctx.can('settings.manage'),
        }}
        taxonomy={{
          cities: taxonomy.cities.map((c) => ({ id: c.id, name: c.name, latitude: c.latitude, longitude: c.longitude })),
          districts: taxonomy.districts.map((d) => ({ id: d.id, city_id: d.city_id, name: d.name, latitude: d.latitude, longitude: d.longitude })),
          // Yalnızca ilanın ilçesindeki mahalleler; diğer ilçeler seçilince istenir
          neighborhoods: taxonomy.neighborhoods
            .filter((n) => n.district_id === data.property.district_id)
            .map((n) => ({ id: n.id, district_id: n.district_id, name: n.name, latitude: n.latitude, longitude: n.longitude })),
          propertyTypes: taxonomy.propertyTypes.map((x) => ({ id: x.id, category: x.category, name: propertyTypeName(x, katalog) })),
          features: taxonomy.features.map((f) => ({ id: f.id, label: featureName(f, katalog), feature_group: f.feature_group })),
        }}
      />
      {ctx.can('properties.update') && !data.property.deleted_at && <IngilizceMetin ctx={ctx} tur="ilan" id={id} />}
      {matches && (
        <Panel
          id="uygun-musteriler"
          title={t('uygunMusteriler')}
          description={t('uygunMusterilerAciklama')}
          className="mt-6"
        >
          {matches.available && !matches.locked && !matches.suspended ? <PropertyMatchList result={matches} /> : <MatchUnavailable state={matches} />}
        </Panel>
      )}
    </PanelSozluk>
  );
}
