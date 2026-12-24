import type { Metadata } from 'next';
import { getT } from '#i18n';
import { notFound } from 'next/navigation';
import { JsonLd } from '@/components/common/json-ld';
import { ViewTracker } from '@/components/property/contact-panel';
import { PropertyDetailSurface } from '@/components/patterns/property-detail/surface';
import { BICIM } from '@/i18n/tr/ortak/bicim';
import { LISTE } from '@/i18n/tr/site/liste';
import { ILAN_YOLU } from '@/i18n/tr/site/ilan-yolu';
import { ILAN } from '@/i18n/tr/taksonomi/ilan';
import { KATALOG } from '@/i18n/tr/taksonomi/katalog';
import { formatListingPrice } from '@/lib/format';
import { cevrilmisKimlikler } from '@/modules/content/ceviri';
import { markdownToPlainText } from '@/modules/content/markdown';
import { findRedirect, getPublicPropertyBySlug, getSimilarProperties } from '@/modules/properties/queries';
import { propertyTypeName } from '@/modules/properties/taxonomy-labels';
import { followRedirect } from '@/modules/seo/redirects';
import { listingJsonLd } from '@/modules/seo/jsonld';
import { baseOpenGraph, listingOgImage, pageCanonical, shareImages, shareUrl } from '@/modules/seo/og';
import { pageRobots } from '@/modules/seo/site-metadata';
import { getSiteView, requireSiteTenant, siteIsNoindex } from '@/site-config/load';

export const revalidate = 300;

export async function generateStaticParams() {
  return [];
}

export async function generateMetadata({ params }: PageProps<'/t/[tenant]/ilan/[slug]'>): Promise<Metadata> {
  const { tenant: key, slug } = await params;
  const tenant = await requireSiteTenant(key, `/ilan/${slug}`);
  const p = await getPublicPropertyBySlug(tenant.id, slug);
  if (!p) return { title: getT(LISTE)('ilanBulunamadi'), ...pageRobots(await siteIsNoindex(tenant), { index: false }) };
  const location = [p.neighborhoodName, p.districtName, p.cityName].filter(Boolean).join(', ');
  const tKatalog = getT(KATALOG);
  const tipAdi = propertyTypeName({ slug: p.typeSlug, name: p.typeName }, tKatalog);
  const tip = tKatalog.locale === 'tr' ? tipAdi.toLocaleLowerCase('tr-TR') : tipAdi;
  const og = listingOgImage(p, tenant.locale);
  const title = p.seoTitle ?? `${p.title} – ${formatListingPrice(p.price, p.currency, p.listingType, getT(BICIM))}`;
  const ozet = getT(ILAN_YOLU)(`ilanMeta.${p.listingType}`, { tip, konum: location });
  // İngilizce açıklamaya Türkçe ilan metni eklenmez
  const description = p.seoDescription ?? (tKatalog.locale === 'tr' || p.ceviri ? `${ozet} ${markdownToPlainText(p.description ?? '', 150)}` : ozet);
  const ceviriVar = Boolean(p.ceviri) || (await cevrilmisKimlikler(tenant, 'ilan')).has(p.id);
  return {
    title,
    description,
    ...pageCanonical(tenant, `/ilan/${p.slug}`, { ceviriVar, dizinDisi: p.isDemo || p.status !== 'published' }),
    // Demo ve satılmış/kiralanmış ilanlar dizine eklenmez (bağlantıları çalışmaya devam eder)
    // Çevirisi olmayan ilanın İngilizce sayfasındaki noindex, follow kararı pageCanonical'dan gelir
    ...pageRobots(await siteIsNoindex(tenant), p.isDemo || p.status !== 'published' ? { index: false, follow: true } : null),
    openGraph: { type: 'website', ...baseOpenGraph(tenant), title: p.title, description, url: shareUrl(tenant, `/ilan/${p.slug}`), images: shareImages(tenant.siteAddress !== null, [og]) },
    twitter: { card: 'summary_large_image', title: p.title, description, images: shareImages(tenant.siteAddress !== null, [og]) },
  };
}

export default async function PropertyPage({ params }: PageProps<'/t/[tenant]/ilan/[slug]'>) {
  const { tenant: key, slug } = await params;
  const tenant = await requireSiteTenant(key, `/ilan/${slug}`);
  const p = await getPublicPropertyBySlug(tenant.id, slug);
  if (!p) {
    const target = await findRedirect(tenant.id, `/ilan/${slug}`);
    if (target) followRedirect(target, tenant.locale);
    notFound();
  }
  const [similar, view] = await Promise.all([getSimilarProperties(tenant.id, p.id, 4), getSiteView(tenant)]);

  return (
    <>
      <ViewTracker propertyId={p.id} />
      <JsonLd data={listingJsonLd(tenant, p, getT(ILAN))} />
      <PropertyDetailSurface view={view} tenant={tenant} p={p} similar={similar} />
    </>
  );
}
