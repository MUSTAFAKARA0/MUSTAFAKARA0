import { isIndexable } from '@/lib/site-env';
import { ingilizceYayinda } from '@/modules/seo/diller';
import { siteListsSitemap } from '@/modules/seo/site-metadata';
import { publishedSiteView } from '@/site-config/load';
import { getTenant, tenantUrl } from '@/platform/tenant/tenant';

/**
 * Kiracıya özel robots.txt. Yönetim paneli, API, önizleme ve özel seçki
 * bağlantıları taranmaz. Filtreli liste sayfaları ENGELLENMEZ: bu sayfalar
 * kanonik etiket ve gerektiğinde "noindex" ile yönetilir (engellenirse Google
 * noindex etiketini göremez).
 */
export async function GET(_request: Request, { params }: RouteContext<'/t/[tenant]/robots.txt'>) {
  const tenant = await getTenant(decodeURIComponent((await params).tenant));
  if (!tenant) return new Response('User-agent: *\nDisallow: /\n', { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });

  // Sitemap satırı yalnız haritanın gerçekten URL listelediği sitede duyurulur (site-haritasi-xml ile aynı karar)
  const view = publishedSiteView(tenant);
  const announceSitemap = isIndexable() && siteListsSitemap({ active: view.status === 'active', ownAddress: tenant.siteAddress !== null, seo: view.config.seo });

  const body = [
    'User-agent: *',
    'Allow: /',
    'Disallow: /admin',
    'Disallow: /platform',
    'Disallow: /api/',
    'Disallow: /onizleme/',
    'Disallow: /koleksiyon/',
    'Disallow: /favoriler',
    'Disallow: /karsilastir',
    // i18n-disi: tarama kuralı
    ...(ingilizceYayinda(tenant) ? ['Disallow: /en/koleksiyon/', 'Disallow: /en/favoriler', 'Disallow: /en/karsilastir'] : []),
    '',
    // Demo/önizleme: site haritası duyurulmaz; tüm yanıtlar X-Robots-Tag: noindex taşır
    // (taramayı engellemek yerine noindex kullanılır; engellenen sayfanın noindex'i görülemez)
    // i18n-disi: robots.txt açıklama satırı; ziyaretçi metni değil
    ...(announceSitemap ? [`Sitemap: ${tenantUrl(tenant, '/sitemap.xml')}`, ''] : ['# Site haritası duyurulmuyor: demo / önizleme ortamı ya da dizine kapalı site', '']),
  ].join('\n');

  return new Response(body, {
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'public, max-age=0, s-maxage=3600, stale-while-revalidate=86400',
    },
  });
}
