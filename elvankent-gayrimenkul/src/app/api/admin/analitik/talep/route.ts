import { csvCell, toCsv } from '@/modules/export/csv';
import { canExportDemandRadar, getDemandRadar } from '@/modules/crm/radar';
import { RADAR_K } from '@/modules/crm/radar-shared';
import { RADAR_CSV_COLUMNS, RADAR_CSV_SUPPRESSED, RADAR_TUR_SLUG, parseRadarQuery, radarCsvRows, radarRpcFilters } from '@/modules/crm/radar-view';
import { getCrmMode } from '@/modules/crm/customers';
import { getTaxonomy, type Taxonomy } from '@/modules/properties/taxonomy';
import { logSecurityEvent } from '@/platform/audit';
import { getOrgContext } from '@/platform/auth/session';
import { getRequestFingerprint } from '@/lib/request';

export const runtime = 'nodejs';

const CATEGORY: Record<string, string> = { konut: 'Konut', ticari: 'Ticari', arsa: 'Arsa', diger: 'Diğer' };

/**
 * P5-2 · Talep Radar CSV. Yalnız ANONİM TOPLU sayılar (müşteri adı, iletişim, kimlik, kriter başlığı, not YOK); ekranla aynı
 * veritabanı fonksiyonundan (crm_radar) ve aynı süzgeçten gelir. k-anonimlik fonksiyon çıktısındadır: bastırılmış hücre
 * "<5" yazılır, hiçbir zaman sayı yazılmaz. Paket (analytics.demand + export.advanced) + data.export izni; her indirme denetim
 * kaydına yalnız süzgeçle yazılır.
 */
export async function GET(request: Request) {
  // Yalnız aynı kökenden (ya da adres çubuğundan) gelen indirme; alt alan adı / başka site tetiklemesi reddedilir
  const site = request.headers.get('sec-fetch-site');
  if (site && site !== 'same-origin' && site !== 'none') return new Response('Forbidden', { status: 403 });
  const ctx = await getOrgContext();
  if (!ctx) return new Response('Unauthorized', { status: 401 });
  if (!canExportDemandRadar(ctx)) {
    await logSecurityEvent({
      orgId: ctx.org.id,
      action: 'auth.forbidden',
      actorId: ctx.user.id,
      metadata: { permission: 'data.export', entity: 'talep_radar' },
    });
    return new Response('Forbidden', { status: 403 });
  }
  const url = new URL(request.url);
  const q = parseRadarQuery(Object.fromEntries(url.searchParams));
  // Ekrandan farklı olarak geçersiz değer düzeltilmez: dosya, istenen süzgeçten başka bir şey içermemeli
  if (q.notices.length) return new Response(q.notices.join(' '), { status: 400 });

  const res = await getDemandRadar(ctx, radarRpcFilters(q.filters));
  if (res.error) {
    const status = res.error === 'failed' ? 500 : res.error === 'invalid_filter' ? 400 : res.error === 'not_installed' ? 404 : 403;
    return new Response(
      status === 500 ? 'Dışa aktarma başarısız oldu.' : status === 400 ? 'Süzgeç geçersiz.' : status === 404 ? 'Talep Radar henüz kurulmadı.' : 'Forbidden',
      {
        status,
      },
    );
  }
  const data = res.data;
  // RPC sonrası her hata (referans veri, görünürlük ayarı, denetim, CSV üretimi) sabit 500 iletisiyle döner
  try {
    let tax: Taxonomy | null = null;
    try {
      tax = await getTaxonomy();
    } catch {
      tax = null;
    }
    const rows = radarCsvRows(data, {
      typeName: (id) => tax?.propertyTypes.find((t) => t.id === id)?.name ?? `Tür #${id}`,
      featureName: (id) => tax?.features.find((f) => f.id === id)?.label ?? `Özellik #${id}`,
    });
    const f = data.meta.filters;
    const cityName = f.city_id === null ? 'Tümü' : (tax?.cities.find((c) => c.id === f.city_id)?.name ?? `#${f.city_id}`);
    const districtName = f.district_id === null ? 'Tümü' : (tax?.districts.find((d) => d.id === f.district_id)?.name ?? `#${f.district_id}`);
    const mode = await getCrmMode(ctx);
    const visibility =
      data.meta.scope === 'mine'
        ? 'yalnız size atanmış müşteriler (Kendi müşterilerim)'
        : mode.seesAll
          ? 'ofisin bütün müşterileri'
          : mode.scope === 'own_pool'
            ? 'size atanmış ve sorumlusu olmayan müşteriler'
            : 'yalnız size atanmış müşteriler';
    const tur = f.listing_type === 'sale' ? 'Satılık' : 'Kiralık';

    const { ipHash } = await getRequestFingerprint();
    await logSecurityEvent({
      orgId: ctx.org.id,
      action: 'data.exported',
      actorId: ctx.user.id,
      targetType: 'talep_radar',
      targetLabel: `${tur} · ${f.currency} (CSV)`,
      // Günlüğe yalnız süzgeç (sayı ve sonuç yazılmaz)
      metadata: {
        entity: 'talep_radar',
        format: 'csv',
        listing_type: f.listing_type,
        category: f.category,
        city_id: f.city_id,
        district_id: f.district_id,
        currency: f.currency,
        scope: data.meta.scope,
      },
      ipHash,
    });

    const header = [
      'Talep Radar: kriterlerden ofis içi anonim toplu istatistik (kişi bilgisi yok)',
      `Referans zamanı: ${data.meta.as_of}`,
      `Süzgeç: ilan türü ${tur}; kategori ${f.category ? (CATEGORY[f.category] ?? f.category) : 'Tümü'}; il ${cityName}; ilçe ${districtName}; para birimi ${f.currency}; kapsam ${data.meta.scope === 'mine' ? 'Kendi müşterilerim' : 'Ofis geneli'}`,
      `Görünürlük: ${visibility}`,
      `Veri başlangıcı: ${data.meta.data_since ?? '-'}`,
      `k-anonimlik (k=${RADAR_K}): 1-${RADAR_K - 1} tekil müşteri içeren hücreler "${RADAR_CSV_SUPPRESSED}" yazılır, sayı verilmez; medyan en az 5, %90 en az 10 tekil müşteri ister.`,
      'Kırılım toplamları toplanmaz: bir müşteri birden çok satırda yer alabilir.',
      'Arz = ofisinizin yayındaki ilanları (piyasa değil).',
    ];
    const body = toCsv(RADAR_CSV_COLUMNS, rows);
    // Bilgi satırları başta (BOM korunur); her satır formül korumalı hücre olarak yazılır
    const csv = `${body.slice(0, 1)}${header.map((h) => csvCell(h)).join('\r\n')}\r\n${body.slice(1)}`;
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul' }).format(new Date(data.meta.as_of));
    return new Response(csv, {
      headers: {
        'Cache-Control': 'private, no-store',
        'Content-Disposition': `attachment; filename="${ctx.org.slug}-talep-radar-${RADAR_TUR_SLUG[f.listing_type]}-${today}.csv"`,
        'X-Content-Type-Options': 'nosniff',
        'Content-Type': 'text/csv; charset=utf-8',
      },
    });
  } catch (e) {
    console.error('[radar] csv', e instanceof Error ? e.name : 'error');
    return new Response('Dışa aktarma başarısız oldu.', { status: 500 });
  }
}
