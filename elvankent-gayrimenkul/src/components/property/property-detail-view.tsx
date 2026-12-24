import Link from '@/components/common/site-link';
import { ArrowDownRight, CalendarDays, EyeOff, Info, MapPin, PencilLine, RefreshCcw } from 'lucide-react';
import { useT } from '#i18n';
import { Breadcrumbs } from '@/components/common/breadcrumbs';
import { GallerySurface } from '@/components/patterns/gallery/surface';
import { MapSurface } from '@/components/patterns/map/surface';
import type { PatternView } from '@/components/patterns/resolver';
import { PropertyBadges } from '@/components/property/property-badges';
import { CompareToggle, FavoriteButton, ShareButton } from '@/components/property/property-actions';
import { ContactPanel } from '@/components/property/contact-panel';
import { DetailContactBars } from '@/components/property/detail-contact-bars';
import { CopyReference } from '@/components/property/copy-reference';
import { buildDetailSections, MIN_NAV_ITEMS } from '@/components/property/detail-nav-logic';
import { DetailSectionNav } from '@/components/property/detail-section-nav';
import { DetailsTable, FeatureList, KeyFacts } from '@/components/property/property-facts';
import { PropertyGrid } from '@/components/property/property-grid';
import { IlanAciklamasi } from '@/components/property/ilan-aciklamasi';
import { useIlanMetniDili } from '@/components/property/use-ilan-metni-dili';
import { useIlanEtiket } from '@/components/property/use-ilan-etiket';
import { Button } from '@/components/ui/button';
import { useFormat } from '@/hooks/use-format';
import { ILETISIM } from '@/i18n/tr/ortak/iletisim';
import { ILAN_DETAY } from '@/i18n/tr/site/ilan-detay';
import { ILAN_YOLU } from '@/i18n/tr/site/ilan-yolu';
import { vurgula } from '@/i18n/vurgula';
import { listingShareUrl, propertyWhatsappMessage, telHref, whatsappHref } from '@/lib/contact-links';
import { publicMapConfig } from '@/modules/maps/providers';
import { LISTING_TYPE_TO_SLUG } from '@/modules/properties/constants';
import { regionListingPath, tipListeAdi } from '@/modules/properties/routes';
import type { PropertyCard, PropertyDetail } from '@/modules/properties/types';
import type { Tenant } from '@/platform/tenant/tenant';

function Section({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <section aria-labelledby={id} className="su-sec pt-4">
      <div className="flex items-center gap-5">
        <h2 id={id} className="su-sec shrink-0 font-display text-[1.75rem] leading-tight text-foreground">
          {title}
        </h2>
        <span className="h-px flex-1 bg-border" aria-hidden />
      </div>
      <div className="mt-6">{children}</div>
    </section>
  );
}

interface PropertyDetailViewProps {
  tenant: Tenant;
  p: PropertyDetail;
  similar: PropertyCard[];
  /** preview: yönetim paneli taslak önizlemesi (iletişim ve etkileşimler kapalı) */
  mode?: 'public' | 'preview';
  deletedAt?: string | null;
  /** Sitenin tasarım seçimi (galeri/harita desenleri); yoksa standart bileşenler */
  view?: PatternView | null;
}

/** İlan detay sayfasının gövdesi (herkese açık sayfa ve yönetim önizlemesi ortak kullanır) */
export function PropertyDetailView({ tenant, p, similar, mode = 'public', deletedAt, view }: PropertyDetailViewProps) {
  const t = useT(ILAN_DETAY);
  const tYol = useT(ILAN_YOLU);
  const tIletisim = useT(ILETISIM);
  const etiket = useIlanEtiket();
  const metinDili = useIlanMetniDili();
  const { formatArea, formatDate, formatListingPrice, formatNumber, formatPhoneDisplay, formatPrice, formatRooms } = useFormat();
  const preview = mode === 'preview';
  const s = tenant.settings;
  const url = listingShareUrl(tenant, p.slug);
  const tel = telHref(s.phone);
  const whatsapp = tenant.site.overrides.whatsapp === false ? null : whatsappHref(s.whatsapp ?? s.phone, propertyWhatsappMessage(p.title, p.referenceNo, url, tIletisim));
  const priceLabel = formatListingPrice(p.price, p.currency, p.listingType);
  const location = [p.neighborhoodName, p.districtName, p.cityName].filter(Boolean).join(', ');
  const available = p.status === 'published';
  const map = publicMapConfig();
  const typePath = `/${LISTING_TYPE_TO_SLUG[p.listingType]}-${p.typeSlug}`;
  const hasMap = p.latitude !== null && p.longitude !== null;
  const navItems = buildDetailSections({ description: Boolean(p.description), features: p.features.length > 0, map: hasMap, similar: similar.length > 0 }, t);
  const tumIlanlar = tYol(`turTipHepsi.${p.listingType}`, { tip: tipListeAdi({ slug: p.typeSlug, name: p.typeName }, tYol).toLocaleLowerCase(tYol.locale === 'tr' ? 'tr-TR' : 'en-GB') });
  const areaPath = p.citySlug && p.districtSlug ? regionListingPath(p.citySlug, p.districtSlug, p.neighborhoodSlug) : null;

  return (
    <>
      {preview && (
        <div className="sticky top-0 z-40 border-b border-warning/30 bg-warning-soft text-warning">
          <div className="container-page flex flex-wrap items-center justify-between gap-3 py-3">
            <p className="flex items-center gap-2 text-sm font-semibold">
              <EyeOff className="size-4 shrink-0" aria-hidden />
              {t('onizleme', { durum: deletedAt ? t('copKutusunda') : etiket.durum(p.status) })}
              <span className="font-normal text-warning/85">{t('onizlemeNotu')}</span>
            </p>
            <Button asChild size="sm" variant="outline" className="bg-surface">
              <Link href={`/admin/ilanlar/${p.id}`}>
                <PencilLine /> {t('duzenlemeyeDon')}
              </Link>
            </Button>
          </div>
        </div>
      )}

      <div className="container-page pt-5 pb-28 sm:pt-7 lg:pb-20">
        <Breadcrumbs
          tenant={tenant}
          items={[
            { name: t('anaSayfa'), path: '/' },
            { name: etiket.tur(p.listingType), path: `/${LISTING_TYPE_TO_SLUG[p.listingType]}` },
            ...(p.typeSlug ? [{ name: tYol(`turTip.${p.listingType}`, { tip: tipListeAdi({ slug: p.typeSlug, name: p.typeName }, tYol) }), path: typePath }] : []),
            { name: p.title, path: `/ilan/${p.slug}`, dil: metinDili(p) },
          ]}
        />

        {/* 2027 yenilemesi: önce galeri (ilanın kendisi), ardından iki sütunlu künye başlığı (başlık ↔ fiyat) */}
        <div className="detail-gallery mt-5">
          <GallerySurface view={view} images={p.images} title={p.title} />
        </div>

        <header className="detail-head mt-8 grid gap-6 border-b border-border pb-8 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-end lg:gap-12">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-md bg-primary px-2.5 py-1 text-[12.5px] font-semibold text-primary-fg">
                {etiket.tur(p.listingType)}
                {p.typeName ? ` · ${etiket.tip(p)}` : ''}
              </span>
              <PropertyBadges property={p} className="flex flex-wrap gap-1.5" />
            </div>
            <h1 className="mt-4 max-w-4xl font-display text-display-xl text-balance [overflow-wrap:break-word] text-foreground" lang={metinDili(p)}>{p.title}</h1>
            {location && (
              <p className="mt-3 flex items-center gap-1.5 text-[15.5px] text-muted-foreground">
                <MapPin className="size-4 shrink-0" aria-hidden />
                {areaPath && !preview ? (
                  <Link href={areaPath} className="hover:text-foreground hover:underline">
                    {location}
                  </Link>
                ) : (
                  location
                )}
              </p>
            )}
            <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[13.5px] text-muted-foreground">
              <span>
                {vurgula(t('ilanNo', { no: p.referenceNo }), p.referenceNo, <strong className="numeric font-semibold text-foreground">{p.referenceNo}</strong>)}
                {!preview && <CopyReference value={p.referenceNo} />}
              </span>
              {p.publishedAt && (
                <span className="flex items-center gap-1">
                  <CalendarDays className="size-3.5" aria-hidden /> {t('ilanTarihi', { tarih: formatDate(p.publishedAt) })}
                </span>
              )}
              <span className="flex items-center gap-1">
                <RefreshCcw className="size-3.5" aria-hidden /> {t('guncelleme', { tarih: formatDate(p.updatedAt) })}
              </span>
            </p>
          </div>
          <div className="flex flex-col gap-4 lg:items-end">
            <p className="numeric text-[clamp(1.9rem,3.4vw,2.6rem)] leading-none font-bold tracking-tight text-primary-ink">{priceLabel}</p>
            {!preview && (
              <div className="flex shrink-0 flex-wrap gap-2">
                <FavoriteButton propertyId={p.id} title={p.title} variant="outline" />
                <ShareButton propertyId={p.id} url={url} path={`/ilan/${p.slug}`} title={p.title} variant="outline" />
                <CompareToggle propertyId={p.id} variant="outline" className="hidden sm:inline-flex" />
              </div>
            )}
          </div>
        </header>

        {(p.status === 'sold' || p.status === 'rented') && (
          <div role="status" className="mt-6 flex items-start gap-3 rounded-2xl bg-surface-inverse p-5 text-inverse-foreground">
            <Info className="mt-0.5 size-5 shrink-0" aria-hidden />
            <div>
              <p className="font-semibold text-white">{p.status === 'sold' ? t('satildi') : t('kiralandi')}</p>
              <p className="mt-1 text-sm text-white/75">
                {t('benzerSecenekler')}
              </p>
            </div>
          </div>
        )}

        <div className="mt-8 grid gap-12 lg:grid-cols-[minmax(0,1fr)_380px] lg:gap-14">
          <div className="min-w-0 space-y-10">
            {navItems.length >= MIN_NAV_ITEMS && <DetailSectionNav items={navItems} />}
            {/* Özet: fiyat başlıkta büyük yazılır; burada fiyat notları (düşüş, m² fiyatı, aidat) ve temel künye */}
            <div id="ozet" className="su-sec space-y-5">
              {(Boolean(p.hasPriceDrop && p.pricePrevious) || Boolean(p.grossM2 && p.price && p.listingType === 'sale') || Boolean(p.dues) || p.priceNegotiable) && (
                <div className="flex flex-wrap gap-2 text-sm text-muted-foreground">
                  {p.hasPriceDrop && p.pricePrevious && (
                    <span className="inline-flex items-center gap-1 rounded-md bg-success-soft px-2.5 py-1 font-semibold text-success">
                      <ArrowDownRight className="size-4" aria-hidden /> {t('oncekiFiyat', { fiyat: formatPrice(p.pricePrevious, p.currency) })}
                      {p.priceDroppedAt ? ` · ${formatDate(p.priceDroppedAt)}` : ''}
                    </span>
                  )}
                  {p.grossM2 && p.price && p.listingType === 'sale' && (
                    <span className="numeric rounded-md bg-surface-muted px-2.5 py-1">{t('m2Fiyati', { fiyat: formatPrice(Math.round(p.price / p.grossM2), p.currency) })}</span>
                  )}
                  {p.dues ? <span className="numeric rounded-md bg-surface-muted px-2.5 py-1">{t('aidat', { tutar: formatNumber(p.dues) })}</span> : null}
                  {p.priceNegotiable && <span className="rounded-md bg-surface-muted px-2.5 py-1">{t('pazarlikPayi')}</span>}
                </div>
              )}
              <KeyFacts p={p} />
            </div>

            {p.isDemo && (
              <p role="note" className="rounded-2xl bg-warning-soft p-4 text-sm leading-relaxed text-warning">
                <strong>{t('demoIlan')}</strong> {t('demoNotu')}
              </p>
            )}

            {p.description && (
              <Section id="aciklama" title={t('aciklama')}>
                <IlanAciklamasi dil={metinDili(p)} metin={p.description} className="listing-description prose-content max-w-3xl whitespace-pre-line" />
              </Section>
            )}

            <Section id="ozellikler" title={t('ozellikler')}>
              <DetailsTable p={p} />
            </Section>

            {p.features.length > 0 && (
              <Section id="olanaklar" title={t('olanaklarVeCevre')}>
                <FeatureList p={p} />
              </Section>
            )}

            {hasMap && (
              <Section id="konum" title={t('konum')}>
                <p className="-mt-2 mb-4 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
                  <MapPin className="size-4" aria-hidden /> {location}
                  {p.locationPrecision !== 'exact' && <span>{t('konumHassasiyeti', { hassasiyet: etiket.hassasiyet(p.locationPrecision) })}</span>}
                </p>
                <MapSurface
                  view={view}
                  center={{ lat: p.latitude as number, lng: p.longitude as number }}
                  mode={p.locationPrecision === 'exact' ? 'pin' : 'area'}
                  radiusMeters={p.locationPrecision === 'neighborhood' ? 700 : 300}
                  zoom={p.locationPrecision === 'neighborhood' ? 14 : 15}
                  attribution={map.attribution}
                  maxZoom={map.maxZoom}
                  ariaLabel={t('haritaEtiketi', { baslik: p.title })}
                  className="h-[340px] overflow-hidden rounded-2xl border border-border sm:h-[420px]"
                />
              </Section>
            )}
          </div>

          <aside id="iletisim-kutusu" aria-label={t('iletisim')} className="lg:sticky lg:top-24 lg:self-start">
            <div className="rounded-2xl bg-primary p-5 text-primary-fg sm:p-6">
              <p className="text-[13px] font-semibold text-primary-fg">
                {etiket.kategori(p.category)} · {p.referenceNo}
              </p>
              <p className="numeric mt-1 text-[1.6rem] font-bold tracking-tight text-primary-fg">{priceLabel}</p>
              <p className="numeric mt-1 text-sm text-primary-fg">{[formatRooms(p.roomsLabel), formatArea(p.grossM2)].filter(Boolean).join(' · ')}</p>
            </div>
            <div className="mt-3">
              {preview ? (
                <p className="rounded-2xl border border-dashed border-border-strong p-5 text-sm leading-relaxed text-muted-foreground">
                  {t('onizlemeIletisim')}
                </p>
              ) : (
                <ContactPanel
                  propertyId={p.id}
                  title={p.title}
                  referenceNo={p.referenceNo}
                  tel={tel}
                  whatsapp={whatsapp}
                  phoneLabel={s.phone ? formatPhoneDisplay(s.phone) : null}
                  appointmentsEnabled={tenant.features.crm}
                  available={available}
                />
              )}
            </div>
            {s.license_no ? (
              <p data-testid="listing-license-no" className="mt-4 px-1 text-[13px] font-medium text-foreground/85">
                {t('yetkiBelgesi', { no: s.license_no })}
              </p>
            ) : null}
            <p className="mt-2 px-1 text-[12.5px] leading-relaxed text-muted-foreground">
              {t('bilgilendirme', { ofis: s.display_name })}
            </p>
          </aside>
        </div>

        {similar.length > 0 && (
          <section aria-labelledby="benzer" className="mt-20 border-t border-border pt-14">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <p className="eyebrow">{t('sizeUygun')}</p>
                <h2 id="benzer" className="su-sec mt-2 font-display text-display-lg">
                  {t('benzerler')}
                </h2>
              </div>
              {p.typeSlug && (
                <Link href={typePath} className="text-[15px] font-semibold underline-offset-4 hover:underline">
                  {tumIlanlar}
                </Link>
              )}
            </div>
            <PropertyGrid items={similar} columns={4} className="mt-10" />
          </section>
        )}
      </div>

      {available && !preview && <DetailContactBars propertyId={p.id} tel={tel} whatsapp={whatsapp} priceLabel={priceLabel} referenceNo={p.referenceNo} />}
    </>
  );
}
