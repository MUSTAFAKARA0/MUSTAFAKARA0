import { Breadcrumbs } from '@/components/common/breadcrumbs';
import { GallerySurface } from '@/components/patterns/gallery/surface';
import { Actions, ContactBlock, DemoNote, DetailSection, detailModel, LocationLine, MetaLine, PreviewStrip, PriceFacts, SimilarSection, StatusNotice, TypeLine, type DetailLayoutProps } from '@/components/patterns/property-detail/parts';
import { DetailContactBars } from '@/components/property/detail-contact-bars';
import { buildDetailSections, MIN_NAV_ITEMS } from '@/components/property/detail-nav-logic';
import { DetailSectionNav } from '@/components/property/detail-section-nav';
import { ListingEmbeds } from '@/components/property/listing-embeds';
import { hasLocation, ListingMap, LocationBand } from '@/components/property/listing-location';
import { DetailsTable, FeatureList, KeyFacts } from '@/components/property/property-facts';
import { embedsTitle } from '@/modules/properties/embeds';

/**
 * İlan detayı deseni · map-first (Map First): KONUM bağlamı önce. Galeri ve harita üstte yan
 * yana; altında bölge bağlantısı ("bu bölgedeki ilanlar"). Kullanıcı ilanı bölgesiyle birlikte
 * değerlendirir ve tek tıkla aynı bölgede aramaya döner. Haritanın altında yazılı konum künyesi. Nokta yoksa galeri tam genişlik.
 */
export function MapFirstDetail({ tenant, p, parcel, similar, around, mode = 'public', deletedAt, view }: DetailLayoutProps) {
  const m = detailModel(tenant, p, mode);
  const hasMap = p.place !== null;
  const embeds = embedsTitle(p.embeds);
  const navItems = buildDetailSections({ description: Boolean(p.description), features: p.features.length > 0, map: hasMap, similar: similar.length > 0, embeds });
  const nav = navItems.length >= MIN_NAV_ITEMS ? <DetailSectionNav items={navItems} /> : null;
  return (
    <div data-pattern="karay-pattern:property-detail/map-first" className="kp-detail-mapfirst">
      {m.preview && <PreviewStrip p={p} deletedAt={deletedAt} />}
      <div className="container-page pt-5 pb-28 sm:pt-7 lg:pb-20">
        <Breadcrumbs tenant={tenant} items={m.crumbs} />
        <header className="mt-5 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0">
            <TypeLine p={p} />
            <h1 className="mt-2 max-w-4xl font-display text-display-lg [overflow-wrap:break-word] text-foreground">{p.title}</h1>
            <LocationLine m={m} />
          </div>
          <div className="flex shrink-0 flex-col items-start gap-3 lg:items-end">
            <p className="numeric text-price font-bold tracking-tight text-foreground">{m.priceLabel}</p>
            <Actions p={p} m={m} />
          </div>
        </header>

        <div className={hasMap ? 'kp-detail-split mt-6 grid gap-3' : 'mt-6'}>
          <div className="min-w-0">
            <GallerySurface view={view} images={p.images} title={p.title} />
          </div>
          {hasMap && (
            <div id="konum" className="kp-detail-map su-sec min-w-0">
              <ListingMap p={p} around={around} view={view} preview={m.preview} area className="kp-detail-mapbox max-lg:h-[388px]! overflow-hidden rounded-2xl border border-border" />
            </div>
          )}
        </div>
        {hasLocation(p) && <LocationBand p={p} around={around} preview={m.preview} className="mt-3 rounded-2xl border border-border bg-surface p-5 lg:p-6" />}

        <div className="mt-10 grid gap-12 lg:grid-cols-[minmax(0,1fr)_380px] lg:gap-14">
          <div className="min-w-0 space-y-10">
            {nav}
            <PriceFacts p={p} />
            <StatusNotice p={p} />
            <div id="ozet" className="su-sec">
              <KeyFacts p={p} />
            </div>
            <DemoNote p={p} />
            {embeds && (
              <DetailSection id="video-tur" title={embeds}>
                <ListingEmbeds items={p.embeds} title={p.title} />
              </DetailSection>
            )}
            {p.description && (
              <DetailSection id="aciklama" title="Açıklama">
                <div className="listing-description prose-content max-w-3xl whitespace-pre-line">{p.description}</div>
              </DetailSection>
            )}
            <DetailSection id="ozellikler" title="Özellikler">
              <DetailsTable p={p} parcel={parcel} />
            </DetailSection>
            {p.features.length > 0 && (
              <DetailSection id="olanaklar" title="Olanaklar ve çevre">
                <FeatureList p={p} />
              </DetailSection>
            )}
            <MetaLine p={p} />
          </div>
          <aside aria-label="İletişim" className="lg:sticky lg:top-24 lg:self-start">
            <ContactBlock tenant={tenant} p={p} m={m} />
          </aside>
        </div>
        <SimilarSection p={p} m={m} similar={similar} />
      </div>
      {m.available && !m.preview && <DetailContactBars propertyId={p.id} tel={m.tel} whatsapp={m.whatsapp} priceLabel={m.priceLabel} referenceNo={p.referenceNo} formEnabled={!tenant.siteOnly} />}
    </div>
  );
}
