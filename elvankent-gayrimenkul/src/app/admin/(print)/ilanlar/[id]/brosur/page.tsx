import { getT } from '#i18n';
import { PanelSozluk } from '@/components/panel/panel-sozluk';
import { BROSUR_MODULLERI } from '@/i18n/panel-moduller';
import { dilMi } from '@/i18n/panel-cerez';
import { ceviriciSunucu } from '@/i18n/sunucu';
import { etiketHaritasi, LOCALES, type Locale } from '@/i18n/cekirdek';
import { dildekiYol } from '@/i18n/yol';
import { BICIM } from '@/i18n/tr/ortak/bicim';
import { BROSUR } from '@/i18n/tr/panel/brosur';
import { BROSUR_METNI } from '@/i18n/tr/panel/brosur-metni';
import { ILAN_ALANLARI } from '@/i18n/tr/site/ilan-alanlari';
import { ILAN } from '@/i18n/tr/taksonomi/ilan';
import { KATALOG } from '@/i18n/tr/taksonomi/katalog';
import { notFound } from 'next/navigation';
import QRCode from 'qrcode';
import { mediaUrl } from '@/modules/media/variants';
import { formatlar } from '@/lib/format';
import { ilanCevirisi } from '@/modules/content/admin-ceviri';
import { floorLabel } from '@/modules/properties/constants';
import { getPropertyForPreview } from '@/modules/properties/queries';
import { brandingUrl } from '@/modules/media/variants';
import { officeSiteHref, qrAddressMissing } from '@/modules/properties/site-links';
import { featureName, propertyTypeName } from '@/modules/properties/taxonomy-labels';
import { ingilizceYayinda } from '@/modules/seo/diller';
import { panelBasligi, panelDiliAcik } from '@/platform/auth/panel-dili';
import { requirePageContext } from '@/platform/auth/session';
import { getTenant } from '@/platform/tenant/tenant';
import { PrintToolbar } from './print-toolbar';

export const generateMetadata = panelBasligi(BROSUR, 'baslik');

/**
 * Yazdırılabilir A4 broşür (tarayıcının "PDF olarak kaydet" özelliğiyle PDF).
 * Sunucu tarafında PDF motoru gerektirmez; görseller web varyantlarından gelir.
 *
 * Belgenin dili panelin dilinden ayrıdır: varsayılan Türkçe, `?dil=en` İngilizce. Seçim yalnız panel dili (PANEL_DIL) ya da ofis
 * sitesinin İngilizcesi açıkken vardır; ikisi de kapalıyken araç çubuğu ve çıktı bugünküdür, `?dil` yok sayılır.
 */
export default async function BrochurePage({ params, searchParams }: PageProps<'/admin/ilanlar/[id]/brosur'>) {
  const ctx = await requirePageContext();
  const t = getT(BROSUR);
  const { id } = await params;
  if (!ctx.hasFeature('pdf.brochure')) {
    return (
      <main className="mx-auto max-w-lg px-6 py-20 text-center">
        <h1 className="font-display text-2xl">{t('paketDisi')}</h1>
        <p className="mt-2 text-sm text-muted-foreground">{t('paketDisiAciklama')}</p>
      </main>
    );
  }
  const result = await getPropertyForPreview(ctx.supabase, id);
  if (!result || result.property.organizationId !== ctx.org.id) notFound();
  const p = result.property;
  const tenant = await getTenant(ctx.org.slug);
  const siteIngilizce = Boolean(tenant && ingilizceYayinda(tenant));
  const secilebilir = siteIngilizce || panelDiliAcik();
  const { dil: istenen } = await searchParams;
  const dil: Locale = secilebilir && dilMi(istenen) ? istenen : 'tr';
  const b = ceviriciSunucu(BROSUR_METNI, dil);
  const alan = ceviriciSunucu(ILAN_ALANLARI, dil);
  const tIlan = ceviriciSunucu(ILAN, dil);
  const tKatalog = ceviriciSunucu(KATALOG, dil);
  const { formatArea, formatDate, formatListingPrice, formatNumber, formatPhoneDisplay, formatRooms } = formatlar(ceviriciSunucu(BICIM, dil));
  const etiket = (grup: 'isitma' | 'otopark' | 'tapu', kod: string) => (etiketHaritasi(ILAN, grup, tIlan) as Record<string, string>)[kod] ?? kod;
  // Ofisin yazdığı metin: İngilizcesi yoksa Türkçesi, kısa notla
  const ceviri = dil === 'tr' ? null : await ilanCevirisi(ctx, p.id);
  const metin = ceviri ?? p;
  const metinDili = dil === 'tr' || ceviri ? undefined : 'tr';
  const s = tenant?.settings;
  // Yalnız ofisin KENDİ adresi (siteAddress); yoksa broşür QR'sız basılır, başka ofisin adresi kodlanmaz
  const url = officeSiteHref(tenant?.siteAddress, dildekiYol(siteIngilizce ? dil : 'tr', `/ilan/${p.slug}?kaynak=qr`));
  const qrSvg = url && (await QRCode.toString(url, { type: 'svg', margin: 0, errorCorrectionLevel: 'M', color: { dark: '#0b1f1c', light: '#ffffff' } }));
  const photos = p.images.slice(0, 5);
  const location = [p.neighborhoodName, p.districtName, p.cityName].filter(Boolean).join(', ');
  const description = (metin.description ?? '').length > 1400 ? `${(metin.description ?? '').slice(0, 1400).trimEnd()}…` : (metin.description ?? '');
  const facts = [
    { label: alan('brutAlan'), value: formatArea(p.grossM2) },
    { label: alan('netAlan'), value: formatArea(p.netM2) },
    { label: alan('oda'), value: formatRooms(p.roomsLabel) },
    { label: alan('kat'), value: floorLabel(p.floor, p.totalFloors, tIlan) },
    { label: alan('binaYasi'), value: p.buildingAge === null ? null : p.buildingAge === 0 ? alan('sifir') : String(p.buildingAge) },
    { label: alan('isitma'), value: p.heating ? etiket('isitma', p.heating) : null },
    { label: alan('otopark'), value: p.parking ? etiket('otopark', p.parking) : null },
    { label: alan('tapu'), value: p.deedStatus ? etiket('tapu', p.deedStatus) : null },
    { label: alan('aidat'), value: p.dues ? alan('tutar', { tutar: formatNumber(p.dues) }) : null },
  ].filter((f): f is { label: string; value: string } => Boolean(f.value));
  const logo = brandingUrl(s?.logo_url);

  return (
    <>
      <style>{`@page { size: A4; margin: 11mm; } @media print { html, body { background: #fff !important; } }`}</style>
      <PanelSozluk moduller={BROSUR_MODULLERI}>
        <PrintToolbar backHref={`/admin/ilanlar/${p.id}?adim=yayin`} {...(secilebilir && { diller: LOCALES, dil })} />
      </PanelSozluk>
      {!qrSvg && (
        <p role="note" className="mx-auto mt-4 max-w-[210mm] rounded-2xl bg-warning-soft px-5 py-3.5 text-sm font-medium text-warning print:hidden">
          {t('qrsiz', { neden: qrAddressMissing(ctx.can('settings.manage')) })}
        </p>
      )}
      {/* Belgenin dili panelinkinden ayrı olabilir */}
      <main lang={t.locale === dil ? undefined : dil} className="mx-auto my-6 max-w-[210mm] bg-white p-[11mm] text-[#16201e] shadow-lg print:my-0 print:max-w-none print:p-0 print:shadow-none">
        <header className="flex items-start justify-between gap-6 border-b-2 border-[var(--primary)] pb-4">
          <div>
            {logo ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={logo} alt={s?.display_name ?? ''} className="h-12 w-auto object-contain" />
            ) : (
              <p className="font-display text-2xl text-[var(--primary)]">{s?.display_name ?? ctx.org.name}</p>
            )}
            {s?.tagline && <p lang={dil === 'tr' ? undefined : 'tr'} className="mt-1 text-[11px] text-[#5b6563]">{s.tagline}</p>}
          </div>
          <div className="text-right text-[11px] leading-relaxed text-[#3d4745]">
            {s?.phone && <p className="text-[13px] font-bold">{formatPhoneDisplay(s.phone)}</p>}
            {s?.email && <p>{s.email}</p>}
            {s?.address_line && <p>{[s.address_line, s.address_district, s.address_city].filter(Boolean).join(', ')}</p>}
          </div>
        </header>

        <section className="mt-5 flex items-start justify-between gap-6">
          <div className="min-w-0">
            <p className="text-[11px] font-bold tracking-[0.14em] text-[var(--accent-ink)] uppercase">
              {etiketHaritasi(ILAN, 'tur', tIlan)[p.listingType]} · {propertyTypeName({ slug: p.typeSlug, name: p.typeName }, tKatalog)} · {b('ilanNo', { no: p.referenceNo })}
            </p>
            <h1 lang={metinDili} className="mt-1.5 font-display text-[26px] leading-tight">{metin.title}</h1>
            <p className="mt-1 text-[12.5px] text-[#5b6563]">{location}</p>
          </div>
          <p className="numeric shrink-0 text-right text-[24px] font-bold text-[var(--primary)]">{formatListingPrice(p.price, p.currency, p.listingType)}</p>
        </section>

        {photos.length > 0 && (
          <section className="mt-4 grid grid-cols-4 gap-1.5">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={mediaUrl(photos[0], 1440)} alt="" className="col-span-4 aspect-[16/8] w-full rounded-md object-cover" />
            {photos.slice(1, 5).map((img) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img key={img.id} src={mediaUrl(img, 640)} alt="" className="aspect-[4/3] w-full rounded-md object-cover" />
            ))}
          </section>
        )}

        <section className={qrSvg ? 'mt-5 grid grid-cols-[1fr_46mm] gap-6' : 'mt-5'}>
          <div>
            <dl className="grid grid-cols-3 gap-x-4 gap-y-2.5 rounded-lg bg-[#f4f2ee] p-3.5">
              {facts.map((f) => (
                <div key={f.label}>
                  <dt className="text-[9.5px] font-bold tracking-wide text-[#5b6563] uppercase">{f.label}</dt>
                  <dd className="numeric text-[12.5px] font-semibold">{f.value}</dd>
                </div>
              ))}
            </dl>
            {metinDili && <p className="mt-4 text-[10px] text-[#5b6563]">{b('metinTurkce')}</p>}
            {description && (
              <p lang={metinDili} className="mt-4 text-[11.5px] leading-relaxed whitespace-pre-line text-[#2a3431]">
                {description}
              </p>
            )}
            {p.features.length > 0 && (
              <p className="mt-3 text-[10.5px] leading-relaxed text-[#3d4745]">
                <strong>{b('ozellikler')}</strong> {p.features.map((f) => featureName(f, tKatalog)).join(' · ')}
              </p>
            )}
          </div>
          {qrSvg && (
            <aside className="flex flex-col items-center text-center">
              <div className="w-[40mm]" dangerouslySetInnerHTML={{ __html: qrSvg }} role="img" aria-label={b('qrAdi')} />
              <p className="mt-2 text-[10px] leading-snug text-[#5b6563]">{b('qrNotu')}</p>
            </aside>
          )}
        </section>

        <footer className="mt-6 border-t border-[#d9d5ce] pt-3 text-[9px] leading-relaxed text-[#6b7472]">
          {p.isDemo && <p className="font-bold">{b('demo')}</p>}
          <p>{b('uyari', { tarih: formatDate(new Date()) })}</p>
        </footer>
      </main>
    </>
  );
}
