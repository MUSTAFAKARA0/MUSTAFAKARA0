import { cevrilmisKimlikler } from '@/modules/content/ceviri';
import { getContentPage, getPublishedPosts, getRegionPages, listeCevrildi } from '@/modules/content/queries';
import { LISTING_TYPE_TO_SLUG, type ListingType } from '@/modules/properties/constants';
import { getInventoryCounts, getRegionCounts, getSitemapProperties } from '@/modules/properties/queries';
import { regionListingPath } from '@/modules/properties/routes';
import { hreflangYollari, ingilizceYayinda } from '@/modules/seo/diller';
import { siteListsSitemap } from '@/modules/seo/site-metadata';
import { publishedSiteView } from '@/site-config/load';
import { isPageAvailable } from '@/site-config/pages';
import type { PageKey } from '@/site-config/schema';
import { getTenant, tenantUrl } from '@/platform/tenant/tenant';

interface Entry {
  path: string;
  lastModified?: string;
  priority?: number;
  /** Ofisin yazdığı içeriğin İngilizcesi var */
  ceviriVar?: boolean;
  /** İngilizcesi açık ofiste iki dilde de dizine açık sayfanın dil karşılıkları */
  diller?: Record<string, string>;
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
 * filtre kombinasyonları dahil edilmez. İngilizcesi açık ofiste iki dilde dizine açık her sayfa iki
 * adresiyle ve karşılıklı xhtml:link satırlarıyla yazılır; kapalı ofiste çıktı değişmez.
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

  const [properties, inventory, regionCounts, regions, posts] = await Promise.all([
    getSitemapProperties(tenant.id),
    getInventoryCounts(tenant.id),
    getRegionCounts(tenant.id),
    getRegionPages(tenant.id),
    getPublishedPosts(tenant.id, 500),
  ]);

  const cokDilli = listed && ingilizceYayinda(tenant);
  const YOK: ReadonlySet<string> = new Set();
  const [ilanEn, yaziEn, bolgeEn] = cokDilli ? await Promise.all([cevrilmisKimlikler(tenant, 'ilan'), cevrilmisKimlikler(tenant, 'yazi'), cevrilmisKimlikler(tenant, 'bolge')]) : [YOK, YOK, YOK];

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
    entries.push({ path: '/bolgeler', priority: 0.6, ceviriVar: regions.every((r) => bolgeEn.has(r.id)) });
    for (const r of regions) entries.push({ path: `/bolgeler/${r.slug}`, priority: 0.6, ceviriVar: bolgeEn.has(r.id) });
  }

  for (const p of properties) entries.push({ path: `/ilan/${p.slug}`, lastModified: p.updated_at, priority: 0.8, ceviriVar: ilanEn.has(p.id) });

  if (posts.length > 0 && pageOn('blog')) {
    entries.push({ path: '/blog', priority: 0.5, ceviriVar: cokDilli && (await listeCevrildi(tenant, 'yazi')) });
    for (const post of posts) entries.push({ path: `/blog/${post.slug}`, lastModified: post.publishedAt, priority: 0.5, ceviriVar: yaziEn.has(post.id) });
  }

  const kurumsal = { hakkimizda: 'about', hizmetlerimiz: 'services' } as const;
  for (const key of ['hakkimizda', 'hizmetlerimiz', 'iletisim', 'degerleme'] as const) {
    if (!pageOn(key)) continue;
    entries.push({ path: `/${key}`, priority: 0.5, ceviriVar: cokDilli && (key === 'hakkimizda' || key === 'hizmetlerimiz') && (await getContentPage(tenant, kurumsal[key])).ceviriVar });
  }
  for (const path of ['/kvkk', '/gizlilik-politikasi', '/cerez-politikasi', '/kullanim-kosullari']) entries.push({ path, priority: 0.2 });

  if (cokDilli) {
    for (const e of [...entries]) {
      const diller = hreflangYollari(e.path, e.ceviriVar);
      if (!diller) continue;
      e.diller = diller;
      entries.push({ ...e, path: diller.en });
    }
  }

  const seen = new Set<string>();
  const urls = (listed ? entries : [])
    .filter((e) => (seen.has(e.path) ? false : (seen.add(e.path), true)))
    .map((e) => {
      const lastmod = e.lastModified ? `<lastmod>${new Date(e.lastModified).toISOString()}</lastmod>` : '';
      const priority = e.priority !== undefined ? `<priority>${e.priority.toFixed(1)}</priority>` : '';
      const diller = Object.entries(e.diller ?? {}).map(([dil, yol]) => `<xhtml:link rel="alternate" hreflang="${dil}" href="${escapeXml(tenantUrl(tenant, yol))}"/>`).join('');
      return `<url><loc>${escapeXml(tenantUrl(tenant, e.path))}</loc>${diller}${lastmod}${priority}</url>`;
    });

  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"${cokDilli ? ' xmlns:xhtml="http://www.w3.org/1999/xhtml"' : ''}>\n${urls.join('\n')}\n</urlset>\n`;
  return new Response(xml, {
    headers: {
      'Content-Type': 'application/xml; charset=utf-8',
      'Cache-Control': 'public, max-age=0, s-maxage=3600, stale-while-revalidate=86400',
    },
  });
}
