import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { JsonLd } from '@/components/common/json-ld';
import { ViewTracker } from '@/components/property/contact-panel';
import { PropertyDetailSurface } from '@/components/patterns/property-detail/surface';
import { formatListingPrice } from '@/lib/format';
import { markdownToPlainText } from '@/modules/content/markdown';
import { LISTING_TYPE_LABELS } from '@/modules/properties/constants';
import { splitDayKey } from '@/modules/properties/closed-day';
import { getPublishedParcel } from '@/modules/properties/public-parcel';
import { findRedirect, getPublicPropertyBySlug, getSimilarProperties } from '@/modules/properties/queries';
import { getListingAround } from '@/modules/content/listing-around';
import { followRedirect } from '@/modules/seo/redirects';
import { listingJsonLd } from '@/modules/seo/jsonld';
import { baseOpenGraph, listingOgImage, pageCanonical, shareImages, shareUrl } from '@/modules/seo/og';
import { pageRobots } from '@/modules/seo/site-metadata';
import { getSiteView, openSiteTenant, siteIsNoindex } from '@/site-config/load';

export const revalidate = 300;

export async function generateStaticParams() {
  return [];
}

export async function generateMetadata({ params }: PageProps<'/t/[tenant]/ilan/[slug]'>): Promise<Metadata> {
  const { tenant: key, slug: segment } = await params;
  const slug = splitDayKey(segment);
  const tenant = await openSiteTenant(key);
  if (!tenant) return {};
  const p = await getPublicPropertyBySlug(tenant.id, slug);
  if (!p) return { title: 'İlan bulunamadı', ...pageRobots(await siteIsNoindex(tenant), { index: false }) };
  const location = [p.neighborhoodName, p.districtName, p.cityName].filter(Boolean).join(', ');
  const og = listingOgImage(p);
  const title = p.seoTitle ?? `${p.title} – ${formatListingPrice(p.price, p.currency, p.listingType)}`;
  const description =
    p.seoDescription ??
    `${LISTING_TYPE_LABELS[p.listingType]} ${p.typeName.toLocaleLowerCase('tr-TR')}, ${location}. ${markdownToPlainText(p.description ?? '', 150)}`;
  return {
    title,
    description,
    ...pageCanonical(tenant, `/ilan/${p.slug}`),
    // Demo ve satılmış/kiralanmış ilanlar dizine eklenmez (bağlantıları çalışmaya devam eder)
    ...pageRobots(await siteIsNoindex(tenant), p.isDemo || p.status !== 'published' ? { index: false, follow: true } : null),
    openGraph: { type: 'website', ...baseOpenGraph(tenant), title: p.title, description, url: shareUrl(tenant, `/ilan/${p.slug}`), images: shareImages(tenant.siteAddress !== null, [og]) },
    twitter: { card: 'summary_large_image', title: p.title, description, images: shareImages(tenant.siteAddress !== null, [og]) },
  };
}

export default async function PropertyPage({ params }: PageProps<'/t/[tenant]/ilan/[slug]'>) {
  const { tenant: key, slug: segment } = await params;
  const slug = splitDayKey(segment);
  const tenant = await openSiteTenant(key);
  if (!tenant) return null;
  const p = await getPublicPropertyBySlug(tenant.id, slug);
  if (!p) {
    const target = await findRedirect(tenant.id, `/ilan/${slug}`);
    if (target) followRedirect(target);
    notFound();
  }
  const [similar, view, parcel, around] = await Promise.all([
    getSimilarProperties(tenant.id, p.id, 4),
    getSiteView(tenant),
    p.status === 'published' ? getPublishedParcel(tenant.id, p.id) : null,
    getListingAround(tenant.id, p),
  ]);

  return (
    <>
      <ViewTracker propertyId={p.id} formEnabled={!tenant.siteOnly} />
      <JsonLd data={listingJsonLd(tenant, p)} />
      <PropertyDetailSurface view={view} tenant={tenant} p={p} parcel={parcel} similar={similar} around={around} />
    </>
  );
}
