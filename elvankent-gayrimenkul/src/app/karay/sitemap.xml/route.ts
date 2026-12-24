import { karayDiliAcik } from '@/i18n/karay-dil';
import { karayIndexableHere, karaySiteUrl } from '@/modules/karay/site';
import { getKarayProfile } from '@/modules/karay/profile';

/**
 * KARAY sayfasının site haritası (kiracı site haritalarından ayrı). Taslak yasal metinler
 * arama motorlarına kapalı olduğundan listelenmez. Dizine kapalıysa (KARAY ayarları) boş.
 */
export async function GET() {
  const [profile, base] = await Promise.all([getKarayProfile(), karaySiteUrl()]);
  const urls = profile.indexable && karayIndexableHere() ? [`${base.origin}${base.path('/')}`] : [];
  const diller = karayDiliAcik() && { tr: `${base.origin}${base.path('/')}`, en: `${base.origin}${base.path('/en')}` };
  const alternatif = diller && Object.entries({ ...diller, 'x-default': diller.tr }).map(([dil, u]) => `<xhtml:link rel="alternate" hreflang="${dil}" href="${u}"/>`).join('');
  if (diller && urls.length) urls.push(diller.en);
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"${diller ? ' xmlns:xhtml="http://www.w3.org/1999/xhtml"' : ''}>\n${urls
    .map((u) => `<url><loc>${u}</loc><priority>1.0</priority>${alternatif || ''}</url>`)
    .join('\n')}\n</urlset>\n`;
  return new Response(xml, {
    headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=0, s-maxage=3600, stale-while-revalidate=86400' },
  });
}
