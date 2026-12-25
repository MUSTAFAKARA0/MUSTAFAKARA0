import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { parseEditorStep } from '@/components/admin/editor/editor-steps';
import { PropertyEditor } from '@/components/admin/editor/property-editor';
import { MatchUnavailable, PropertyMatchList } from '@/components/admin/crm/match-results';
import { Panel } from '@/components/panel/ui';
import { getPropertyMatches } from '@/modules/crm/match';
import { firstParam } from '@/lib/utils';
import { publicMapConfig } from '@/modules/maps/providers';
import { getEditorData } from '@/modules/properties/admin-queries';
import { missingReportsAvailable } from '@/modules/properties/missing-neighborhood';
import { getTaxonomy, neighborhoodsOfDistrict } from '@/modules/properties/taxonomy';
import { officeSiteHost } from '@/modules/properties/site-links';
import { requirePagePermission } from '@/platform/auth/session';
import { getTenant } from '@/platform/tenant/tenant';

export const metadata: Metadata = { title: 'İlan düzenle' };

// Büyük fotoğrafların işlenmesi (varyant üretimi) için sunucu işlem süresi
export const maxDuration = 60;

export default async function EditListingPage({ params, searchParams }: PageProps<'/admin/ilanlar/[id]'>) {
  const ctx = await requirePagePermission('properties.read');
  const { id } = await params;
  const [data, taxonomy, tenant] = await Promise.all([getEditorData(ctx, id), getTaxonomy(), getTenant(ctx.org.slug).catch(() => null)]);
  if (!data) notFound();
  const districtId = data.property.district_id;
  const [neighborhoods, reportNeighborhood] = await Promise.all([
    // Okunamazsa form yine açılır: liste tarayıcıdan yeniden istenir, orada da olmazsa hata ve "Yeniden dene" görünür
    districtId === null ? [] : neighborhoodsOfDistrict(districtId).catch(() => []),
    ctx.can('properties.update') ? missingReportsAvailable(ctx) : false,
  ]);
  const step = parseEditorStep(firstParam((await searchParams).adim));
  // P3-1 · KARAYS Match: yayındaki ilana uyan müşteri kriterleri (müşteri okuma izni olanlara; yalnız görebildiği müşteriler)
  const matches = data.property.status === 'published' && ctx.can('leads.read') ? await getPropertyMatches(ctx, id) : null;
  return (
    <>
      <PropertyEditor
        data={data}
        initialStep={step}
        siteHost={officeSiteHost(tenant?.siteAddress)}
        siteBase={tenant?.siteAddress ?? null}
        map={publicMapConfig()}
        perms={{
          update: ctx.can('properties.update'),
          publish: ctx.can('properties.publish'),
          media: ctx.can('media.manage'),
          delete: ctx.can('properties.delete'),
          pdf: ctx.hasFeature('pdf.brochure'),
          site: ctx.can('settings.manage'),
          reportNeighborhood,
          siteOnly: ctx.siteOnly,
          // Ofis ayarı okunamadıysa eksik denmez
          hasLicense: !tenant || Boolean(tenant.settings.license_no),
        }}
        taxonomy={{
          cities: taxonomy.cities.map((c) => ({ id: c.id, name: c.name, latitude: c.latitude, longitude: c.longitude })),
          districts: taxonomy.districts.map((d) => ({ id: d.id, city_id: d.city_id, name: d.name, latitude: d.latitude, longitude: d.longitude })),
          // Yalnızca ilanın ilçesindeki mahalleler; diğer ilçeler seçilince istenir
          neighborhoods: { districtId, items: neighborhoods },
          propertyTypes: taxonomy.propertyTypes.map((t) => ({ id: t.id, category: t.category, name: t.name })),
          features: taxonomy.features.map((f) => ({ id: f.id, label: f.label, feature_group: f.feature_group })),
        }}
      />
      {matches && (
        <Panel
          id="uygun-musteriler"
          title="Uygun müşteriler"
          description="Bu ilana uyan etkin arama kriterleri. Yalnız görme yetkiniz olan müşteriler gösterilir; iletişim bilgisi burada yer almaz."
          className="mt-6"
        >
          {matches.available && !matches.locked && !matches.suspended ? <PropertyMatchList result={matches} /> : <MatchUnavailable state={matches} />}
        </Panel>
      )}
    </>
  );
}
