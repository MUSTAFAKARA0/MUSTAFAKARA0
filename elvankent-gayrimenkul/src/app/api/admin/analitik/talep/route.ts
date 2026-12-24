import { etiketHaritasi } from '@/i18n/cekirdek';
import { BICIM } from '@/i18n/tr/ortak/bicim';
import { TALEP_RADAR } from '@/i18n/tr/panel/talep-radar';
import { ILAN } from '@/i18n/tr/taksonomi/ilan';
import { KATALOG } from '@/i18n/tr/taksonomi/katalog';
import { formatRooms } from '@/lib/format';
import { csvCell, toCsv } from '@/modules/export/csv';
import { canExportDemandRadar, getDemandRadar } from '@/modules/crm/radar';
import { RADAR_K } from '@/modules/crm/radar-shared';
import { RADAR_CSV_SUPPRESSED, RADAR_TUR_SLUG, parseRadarQuery, radarCsvColumns, radarCsvRows, radarRpcFilters } from '@/modules/crm/radar-view';
import { getCrmMode } from '@/modules/crm/customers';
import { getTaxonomy, type Taxonomy } from '@/modules/properties/taxonomy';
import { featureName, propertyTypeName } from '@/modules/properties/taxonomy-labels';
import { logSecurityEvent } from '@/platform/audit';
import { panelCevirici } from '@/platform/auth/panel-dili';
import { getOrgContext } from '@/platform/auth/session';
import { getRequestFingerprint } from '@/lib/request';

export const runtime = 'nodejs';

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
  const cevir = await panelCevirici();
  const t = cevir(TALEP_RADAR);
  const url = new URL(request.url);
  const q = parseRadarQuery(Object.fromEntries(url.searchParams), t);
  // Ekrandan farklı olarak geçersiz değer düzeltilmez: dosya, istenen süzgeçten başka bir şey içermemeli
  if (q.notices.length) return new Response(q.notices.join(' '), { status: 400 });

  const res = await getDemandRadar(ctx, radarRpcFilters(q.filters));
  if (res.error) {
    const status = res.error === 'failed' ? 500 : res.error === 'invalid_filter' ? 400 : res.error === 'not_installed' ? 404 : 403;
    return new Response(
      status === 500 ? t('csv.basarisiz') : status === 400 ? t('csv.suzgecGecersiz') : status === 404 ? t('csv.kurulmadi') : 'Forbidden',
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
    const [tKatalog, tIlan] = [cevir(KATALOG), cevir(ILAN)];
    const rows = radarCsvRows(
      data,
      {
        typeName: (id) => {
          const tip = tax?.propertyTypes.find((x) => x.id === id);
          return tip ? propertyTypeName(tip, tKatalog) : t('turNo', { no: id });
        },
        featureName: (id) => {
          const f = tax?.features.find((x) => x.id === id);
          return f ? featureName(f, tKatalog) : t('ozellikNo', { no: id });
        },
        formatRooms: (kod) => formatRooms(kod, 'dar', cevir(BICIM)),
      },
      t,
    );
    const f = data.meta.filters;
    const cityName = f.city_id === null ? t('tumu') : (tax?.cities.find((c) => c.id === f.city_id)?.name ?? `#${f.city_id}`);
    const districtName = f.district_id === null ? t('tumu') : (tax?.districts.find((d) => d.id === f.district_id)?.name ?? `#${f.district_id}`);
    const mode = await getCrmMode(ctx);
    const visibility =
      data.meta.scope === 'mine'
        ? t('csv.gorunurluk.benim')
        : mode.seesAll
          ? t('gorunurluk.ofis')
          : mode.scope === 'own_pool'
            ? t('csv.gorunurluk.havuz')
            : t('csv.gorunurluk.kendi');
    const kategoriler: Record<string, string> = etiketHaritasi(ILAN, 'kategori', tIlan);

    const { ipHash } = await getRequestFingerprint();
    await logSecurityEvent({
      orgId: ctx.org.id,
      action: 'data.exported',
      actorId: ctx.user.id,
      targetType: 'talep_radar',
      targetLabel: `${ILAN.tr[`tur.${f.listing_type}`]} · ${f.currency} (CSV)`, // denetim kaydı: her dilde Türkçe yazılır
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
      t('csv.aciklama'),
      t('csv.referans', { zaman: data.meta.as_of }),
      t('csv.suzgec', { tur: tIlan(`tur.${f.listing_type}`), kategori: f.category ? (kategoriler[f.category] ?? f.category) : t('tumu'), il: cityName, ilce: districtName, para: f.currency, kapsam: data.meta.scope === 'mine' ? t('kapsam.benim') : t('kapsam.ofis') }),
      t('csv.gorunurluk', { kim: visibility }),
      t('csv.veriBaslangici', { tarih: data.meta.data_since ?? '-' }),
      t('csv.anonimlik', { k: RADAR_K, enCok: RADAR_K - 1, yazi: RADAR_CSV_SUPPRESSED }),
      t('csv.toplanmaz'),
      t('csv.arz'),
    ];
    const body = toCsv(radarCsvColumns(t), rows);
    // Bilgi satırları başta (BOM korunur); her satır formül korumalı hücre olarak yazılır
    const csv = `${body.slice(0, 1)}${header.map((h) => csvCell(h)).join('\r\n')}\r\n${body.slice(1)}`;
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul' }).format(new Date(data.meta.as_of));
    return new Response(csv, {
      headers: {
        'Cache-Control': 'private, no-store',
        // i18n-disi: dosya adı
        'Content-Disposition': `attachment; filename="${ctx.org.slug}-talep-radar-${RADAR_TUR_SLUG[f.listing_type]}-${today}.csv"`,
        'X-Content-Type-Options': 'nosniff',
        'Content-Type': 'text/csv; charset=utf-8',
      },
    });
  } catch (e) {
    console.error('[radar] csv', e instanceof Error ? e.name : 'error');
    return new Response(t('csv.basarisiz'), { status: 500 });
  }
}
