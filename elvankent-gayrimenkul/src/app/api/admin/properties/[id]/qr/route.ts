import QRCode from 'qrcode';
import { SITE_ADRESI } from '@/i18n/tr/panel/site-adresi';
import { isUuid } from '@/lib/utils';
import { officeSiteHref, qrAddressMissing } from '@/modules/properties/site-links';
import { panelT } from '@/platform/auth/panel-dili';
import { getOrgContext } from '@/platform/auth/session';
import { getTenant } from '@/platform/tenant/tenant';

/**
 * İlan QR kodu (PNG veya baskı için SVG). Kod, ilanın herkese açık adresini
 * `?kaynak=qr` ile açar → ziyaretler istatistiklerde "QR" olarak sayılır.
 * Adres yalnız ofisin KENDİ site adresidir (Tenant.siteAddress); yoksa kod üretilmez (409 + açıklama):
 * baseUrl'e düşülseydi basılı kod başka bir ofisin (varsayılan sitenin) alan adına giderdi.
 * Yalnızca ilanın organizasyonundaki, ilanları görüntüleme yetkisi olan
 * kullanıcılar üretebilir.
 */
export async function GET(request: Request, { params }: RouteContext<'/api/admin/properties/[id]/qr'>) {
  const ctx = await getOrgContext();
  if (!ctx) return new Response('Unauthorized', { status: 401 });
  if (!ctx.can('properties.read')) return new Response('Forbidden', { status: 403 });
  const { id } = await params;
  if (!isUuid(id)) return new Response('Not found', { status: 404 }); // i18n-disi: HTTP yanıtı, ekranda görünmez

  const { data: property } = await ctx.supabase
    .from('properties')
    .select('slug, reference_no, organization_id')
    .eq('id', id)
    .eq('organization_id', ctx.org.id)
    .maybeSingle();
  if (!property) return new Response('Not found', { status: 404 }); // i18n-disi: HTTP yanıtı, ekranda görünmez

  const tenant = await getTenant(ctx.org.slug);
  const target = officeSiteHref(tenant?.siteAddress, `/ilan/${property.slug}?kaynak=qr`);
  if (!target) {
    return new Response(qrAddressMissing(ctx.can('settings.manage'), await panelT(SITE_ADRESI)), { status: 409, headers: { 'Cache-Control': 'private, no-store', 'Content-Type': 'text/plain; charset=utf-8' } });
  }
  const format = new URL(request.url).searchParams.get('format') === 'svg' ? 'svg' : 'png';
  const headers = {
    'Cache-Control': 'private, no-store',
    'Content-Disposition': `attachment; filename="${property.reference_no}-qr.${format}"`,
  };
  const options = { errorCorrectionLevel: 'M' as const, margin: 2, color: { dark: '#0b1f1c', light: '#ffffff' } };

  if (format === 'svg') {
    const svg = await QRCode.toString(target, { ...options, type: 'svg' });
    return new Response(svg, { headers: { ...headers, 'Content-Type': 'image/svg+xml; charset=utf-8' } });
  }
  const png = await QRCode.toBuffer(target, { ...options, type: 'png', width: 1024 });
  return new Response(new Uint8Array(png), { headers: { ...headers, 'Content-Type': 'image/png' } });
}
