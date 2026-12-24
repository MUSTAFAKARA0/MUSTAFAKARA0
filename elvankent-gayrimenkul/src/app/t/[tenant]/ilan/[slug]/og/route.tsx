import { ceviriciSunucu } from '@/i18n/sunucu';
import { BICIM } from '@/i18n/tr/ortak/bicim';
import { SEO } from '@/i18n/tr/site/seo';
import { ILAN } from '@/i18n/tr/taksonomi/ilan';
import { KATALOG } from '@/i18n/tr/taksonomi/katalog';
import { formatArea, formatListingPrice, formatRooms } from '@/lib/format';
import { mediaUrl } from '@/modules/media/variants';
import { getPublicPropertyBySlug } from '@/modules/properties/queries';
import { propertyTypeName } from '@/modules/properties/taxonomy-labels';
import { imageAsJpegDataUrl, OG_SIZE, renderListingOgImage } from '@/modules/seo/og-image';
import { buildTheme } from '@/platform/branding/theme';
import { publicTenantForRoute } from '@/site-config/load';

/** İlanın dinamik paylaşım görseli (/ilan/{slug}/og → /t/{kiracı}/ilan/{slug}/og) */
export async function GET(request: Request, { params }: RouteContext<'/t/[tenant]/ilan/[slug]/og'>) {
  const { tenant: key, slug } = await params;
  const tenant = await publicTenantForRoute(decodeURIComponent(key));
  if (!tenant) return new Response('Not found', { status: 404 });
  const p = await getPublicPropertyBySlug(tenant.id, decodeURIComponent(slug), tenant.locale ?? 'tr');
  if (!p) return new Response('Not found', { status: 404 });

  const s = tenant.settings;
  const locale = tenant.locale ?? 'tr';
  const t = ceviriciSunucu(SEO, locale);
  const theme = buildTheme(s.primary_color, s.accent_color);
  const source = p.ogImage ?? p.cover;
  const photo = source ? await imageAsJpegDataUrl(mediaUrl(source, 1440), request.url, OG_SIZE.width, OG_SIZE.height) : null;
  const facts = [formatRooms(p.roomsLabel, 'dar', ceviriciSunucu(BICIM, locale)), formatArea(p.grossM2, locale)].filter((v): v is string => Boolean(v));

  return renderListingOgImage({
    brand: { name: s.display_name, primary: theme.primary, accent: theme.accent, domain: tenant.siteAddress && new URL(tenant.siteAddress).host },
    kicker: `${ceviriciSunucu(ILAN, locale)(`tur.${p.listingType}`)} · ${propertyTypeName({ slug: p.typeSlug, name: p.typeName }, ceviriciSunucu(KATALOG, locale))}`,
    title: p.title,
    price: formatListingPrice(p.price, p.currency, p.listingType, ceviriciSunucu(BICIM, locale)),
    facts,
    location: [p.neighborhoodName, p.districtName].filter(Boolean).join(', ') || p.cityName,
    referenceNo: p.referenceNo,
    statusLabel: p.status === 'sold' ? t('satildi') : p.status === 'rented' ? t('kiralandi') : p.isDemo ? t('demoIlan') : null,
    photo,
  });
}
