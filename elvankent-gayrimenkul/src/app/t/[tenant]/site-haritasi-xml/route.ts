import { getPublishedPosts, getRegionPages } from '@/modules/content/queries';
import { LISTING_TYPE_TO_SLUG, type ListingType } from '@/modules/properties/constants';
import { getInventoryCounts, getRegionCounts, getSitemapProperties } from '@/modules/properties/queries';
import { regionListingPath } from '@/modules/properties/routes';
import { siteListsSitemap } from '@/modules/seo/site-metadata';
import { publishedSiteView } from '@/site-config/load';
import { isPageAvailable } from '@/site-config/pages';
import type { PageKey } from '@/site-config/schema';
import { getTenant, tenantUrl } from '@/platform/tenant/tenant';

interface Entry {
  path: string;
  lastModified?: string;
  priority?: number;
}

function escapeXml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
}

/**
 * Kiracıya özel site haritası (/sitemap.xml → proxy → /t/{kiracı}/site-haritasi-xml).
 * İç rota adı bilerek "sitemap" DEĞİL (KT-12): Next "sitemap" adını her klasörde meta veri rotası sayar;
 * Vercel'de dinamik [tenant] altında bu rota [slug]'a düşüp 500 veriyordu. İç adres dışarıdan 404'tür (proxy).
 * Yalnızca dizine eklenmesi istenen, içeriği olan sayfalar listelenir: demo,
 * satılmış/kiralanmış ilanlar, favoriler, karşılaştırma, özel seçkiler ve
 * filtre kombinasyonları dahil edilmez.
 */
export async function GET(_request: Request, { params }: RouteContext<'/t/[tenant]/site-haritasi-xml'>) {
  const tenant = await getTenant(decodeURIComponent((await params).tenant));
  if (!tenant) return new Response('Not found', { status: 404 });
  // KARAY › Sayfalar'dan gizlenen veya özelliği kapatılan sayfalar listelenmez;
  // bakımdaki / yayında olmayan sitenin haritası boştur
  const view = publishedSiteView(tenant);
  const pageOn = (key: PageKey) => view.status === 'active' && isPageAvailable(view, key);
  // Ofis dizine eklemeyi kapattıysa ya da site kendi adresinde açılmıyorsa (kanonik adres başka müşterinin) harita boştur
  const listed = siteListsSitemap({ active: view.status === 'active', ownAddress: tenant.siteAddress !== null, seo: view.config.seo });

  // Boş harita için sorgu yapılmaz: bu okumalar ana sayfayla aynı önbelleği paylaşır, kapalı sitenin sonucu oraya yazılmamalı
  const entries = listed ? await siteEntries(tenant.id, pageOn) : [];

  const seen = new Set<string>();
  const urls = entries
    .filter((e) => (seen.has(e.path) ? false : (seen.add(e.path), true)))
    .map((e) => {
      const lastmod = e.lastModified ? `<lastmod>${new Date(e.lastModified).toISOString()}</lastmod>` : '';
      const priority = e.priority !== undefined ? `<priority>${e.priority.toFixed(1)}</priority>` : '';
      return `<url><loc>${escapeXml(tenantUrl(tenant, e.path))}</loc>${lastmod}${priority}</url>`;
    });

  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`;
  return new Response(xml, {
    headers: {
      'Content-Type': 'application/xml; charset=utf-8',
      'Cache-Control': 'public, max-age=0, s-maxage=3600, stale-while-revalidate=86400',
    },
  });
}

async function siteEntries(orgId: string, pageOn: (key: PageKey) => boolean): Promise<Entry[]> {
  const [properties, inventory, regionCounts, regions, posts] = await Promise.all([
    getSitemapProperties(orgId),
    getInventoryCounts(orgId),
    getRegionCounts(orgId),
    getRegionPages(orgId),
    getPublishedPosts(orgId, 500),
  ]);

  const entries: Entry[] = [{ path: '/', priority: 1 }];
  if (inventory.total > 0) entries.push({ path: '/ilanlar', priority: 0.9 });

  for (const lt of ['sale', 'rent'] as ListingType[]) {
    const ltSlug = LISTING_TYPE_TO_SLUG[lt];
    if (inventory.byListingType[lt] > 0) entries.push({ path: `/${ltSlug}`, priority: 0.8 });
    for (const [key, count] of Object.entries(inventory.combos)) {
      const [comboType, slug] = key.split(':');
      if (comboType === lt && count > 0) entries.push({ path: `/${ltSlug}-${slug}`, priority: 0.7 });
    }
  }
  for (const [category, count] of Object.entries(inventory.byCategory)) {
    if (count > 0) entries.push({ path: `/${category}`, priority: 0.7 });
  }

  const districts = new Set<string>();
  for (const c of regionCounts) {
    if (c.count <= 0) continue;
    const districtPath = regionListingPath(c.citySlug, c.districtSlug);
    if (!districts.has(districtPath)) {
      districts.add(districtPath);
      entries.push({ path: districtPath, priority: 0.6 });
    }
    if (c.neighborhoodSlug) entries.push({ path: regionListingPath(c.citySlug, c.districtSlug, c.neighborhoodSlug), priority: 0.5 });
  }

  if (regions.length > 0 && pageOn('bolgeler')) {
    entries.push({ path: '/bolgeler', priority: 0.6 });
    for (const r of regions) entries.push({ path: `/bolgeler/${r.slug}`, priority: 0.6 });
  }

  for (const p of properties) entries.push({ path: `/ilan/${p.slug}`, lastModified: p.updated_at, priority: 0.8 });

  if (posts.length > 0 && pageOn('blog')) {
    entries.push({ path: '/blog', priority: 0.5 });
    for (const post of posts) entries.push({ path: `/blog/${post.slug}`, lastModified: post.publishedAt, priority: 0.5 });
  }

  for (const key of ['hakkimizda', 'hizmetlerimiz', 'iletisim', 'degerleme'] as const) if (pageOn(key)) entries.push({ path: `/${key}`, priority: 0.5 });
  for (const path of ['/kvkk', '/gizlilik-politikasi', '/cerez-politikasi', '/kullanim-kosullari']) entries.push({ path, priority: 0.2 });

  return entries;
}
