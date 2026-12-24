import type { Metadata } from 'next';
import { getT } from '#i18n';
import { notFound } from 'next/navigation';
import { patternNeeds } from '@/components/patterns/resolver';
import { SiteListing } from '@/components/site/site-listing';
import { LISTE } from '@/i18n/tr/site/liste';
import { ILAN_YOLU } from '@/i18n/tr/site/ilan-yolu';
import { getRegionPages } from '@/modules/content/queries';
import { countActiveFilters, listingHref, listingQueryToParams, parseListingQuery } from '@/modules/properties/filters';
import { findRedirect, getMapPoints, searchProperties } from '@/modules/properties/queries';
import { followRedirect, siteRedirect } from '@/modules/seo/redirects';
import { resolveListingRoute } from '@/modules/properties/routes';
import { getSearchOptions } from '@/modules/properties/search-options';
import { baseOpenGraph, pageCanonical, shareImages, shareUrl, siteOgImage } from '@/modules/seo/og';
import { pageRobots } from '@/modules/seo/site-metadata';
import { getSiteView, requireSiteTenant, siteIsNoindex } from '@/site-config/load';

export async function generateMetadata({ params, searchParams }: PageProps<'/t/[tenant]/[slug]'>): Promise<Metadata> {
  const { tenant: key, slug } = await params;
  const tenant = await requireSiteTenant(key, `/${slug}`);
  const route = await resolveListingRoute(slug, tenant.settings.service_area, getT(ILAN_YOLU));
  if (!route) return {};
  const query = parseListingQuery(await searchParams, route.preset);
  const filtered = countActiveFilters(query, route.preset) > 0 || query.sort !== 'yeni';
  const canonical = query.page > 1 && !filtered ? `${route.path}?sayfa=${query.page}` : route.path;
  const og = siteOgImage(tenant);
  return {
    title: query.page > 1 ? getT(LISTE)('sayfaliBaslik', { baslik: route.heading, no: query.page }) : route.heading,
    description: route.description,
    ...pageCanonical(tenant, canonical, { dizinDisi: filtered }),
    // Filtre kombinasyonları dizine eklenmez (yinelenen içerik önlenir); bağlantılar izlenir
    ...pageRobots(await siteIsNoindex(tenant), filtered ? { index: false, follow: true } : null),
    openGraph: { type: 'website', ...baseOpenGraph(tenant), title: route.heading, description: route.description, url: shareUrl(tenant, route.path), images: shareImages(tenant.siteAddress !== null, [og]) },
    twitter: { card: 'summary_large_image', title: route.heading, description: route.description, images: shareImages(tenant.siteAddress !== null, [og]) },
  };
}

type Tenant = Awaited<ReturnType<typeof requireSiteTenant>>;
type Route = NonNullable<Awaited<ReturnType<typeof resolveListingRoute>>>;

/**
 * Sonuç gövdesi. Bilerek AKIŞSIZ (Suspense yok): ilan listesi arama motorları ve ziyaretçi için tek parça
 * tam HTML olarak gelir. 25.11.2026: Suspense ile akıtılan sonuçlar eski şemalı (bekleyen dosyasız) CI
 * ayağında boş geldi (acceptance 7–9); rota-düzeyi loading.tsx ise 404'ü yumuşak 404'e çevirir.
 */
async function ListingBody({ tenant, route, query }: { tenant: Tenant; route: Route; query: ReturnType<typeof parseListingQuery> }) {
  const [result, options, regionPages] = await Promise.all([
    searchProperties(tenant.id, query),
    getSearchOptions(tenant.id),
    route.kind === 'region' ? getRegionPages(tenant.id) : Promise.resolve([]),
  ]);

  if (query.page > 1 && result.pageCount > 0 && query.page > result.pageCount) {
    siteRedirect(listingHref({ ...query, page: result.pageCount }), tenant.locale);
  }

  const regionPage = route.region
    ? regionPages.find(
        (r) =>
          r.citySlug === route.region?.city.slug &&
          r.districtSlug === (route.region.district?.slug ?? null) &&
          r.neighborhoodSlug === (route.region.neighborhood?.slug ?? null),
      )
    : undefined;

  const hrefFor = (page: number) => {
    if (route.kind === 'region') {
      const p = listingQueryToParams({ ...query, page }, route.preset).toString();
      return p ? `${route.path}?${p}` : route.path;
    }
    return listingHref({ ...query, page });
  };

  const view = await getSiteView(tenant);
  // Yalnızca seçili desen (ör. Map First) harita konumu istiyorsa veri katmanından okunur
  const mapPoints = patternNeeds(view, 'map-points') ? await getMapPoints(tenant.id, result.items.map((i) => i.id)) : undefined;
  return (
    <SiteListing
      tenant={tenant}
      view={view}
      data={{ route, query, options, result, regionPage: regionPage ? { slug: regionPage.slug, name: regionPage.name } : null, hrefFor, mapPoints }}
    />
  );
}

export default async function ListingPage({ params, searchParams }: PageProps<'/t/[tenant]/[slug]'>) {
  const { tenant: key, slug } = await params;
  const tenant = await requireSiteTenant(key, `/${slug}`);
  const route = await resolveListingRoute(slug, tenant.settings.service_area, getT(ILAN_YOLU));

  if (!route) {
    const target = await findRedirect(tenant.id, `/${slug}`);
    if (target) followRedirect(target, tenant.locale);
    notFound();
  }

  const sp = await searchParams;
  const query = parseListingQuery(sp, route.preset);

  // Filtreler bir SEO yoluna karşılık geliyorsa oraya yönlendir (ör. /ilanlar?tip=satilik → /satilik)
  if (route.kind === 'listing') {
    const target = listingHref(query);
    if (target.split('?')[0] !== route.path) siteRedirect(target, tenant.locale);
  }

  return <ListingBody tenant={tenant} route={route} query={query} />;
}
