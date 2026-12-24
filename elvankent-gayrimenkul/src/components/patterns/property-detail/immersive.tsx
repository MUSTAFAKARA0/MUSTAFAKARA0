import { OfisMetni } from '@/components/content/ofis-metni';
import { useT } from '#i18n';
import { Breadcrumbs } from '@/components/common/breadcrumbs';
import { GallerySurface } from '@/components/patterns/gallery/surface';
import { Actions, ContactBlock, DemoNote, DetailSection, LocationLine, LocationMap, MetaLine, PreviewStrip, PriceFacts, SimilarSection, StatusNotice, useDetailModel, type DetailLayoutProps } from '@/components/patterns/property-detail/parts';
import { DetailContactBars } from '@/components/property/detail-contact-bars';
import { buildDetailSections, MIN_NAV_ITEMS } from '@/components/property/detail-nav-logic';
import { DetailSectionNav } from '@/components/property/detail-section-nav';
import { DetailsTable, FeatureList, KeyFacts } from '@/components/property/property-facts';
import { IlanAciklamasi } from '@/components/property/ilan-aciklamasi';
import { useIlanMetniDili } from '@/components/property/use-ilan-metni-dili';
import { useIlanEtiket } from '@/components/property/use-ilan-etiket';
import { ILAN_DETAY } from '@/i18n/tr/site/ilan-detay';

/**
 * İlan detayı deseni · immersive (Luxury): önce görsel. Galeri sayfanın tam genişliğinde
 * (seçili galeri deseniyle), ardından ortalanmış tek editoryal sütun: büyük serif başlık,
 * sakin fiyat, ölçülü teknik özet, geniş satır aralıklı açıklama. İletişim, içerikten ayrı
 * tam genişlik bir bantta. Aynı veri ve aynı iş kuralları; yalnızca hiyerarşi farklı.
 */
export function ImmersiveDetail({ tenant, p, similar, mode = 'public', deletedAt, view }: DetailLayoutProps) {
  const t = useT(ILAN_DETAY);
  const m = useDetailModel(tenant, p, mode);
  const etiket = useIlanEtiket();
  const metinDili = useIlanMetniDili();
  const hasMap = p.latitude !== null && p.longitude !== null;
  const navItems = buildDetailSections({ description: Boolean(p.description), features: p.features.length > 0, map: hasMap, similar: similar.length > 0 }, t);
  const nav = navItems.length >= MIN_NAV_ITEMS ? <DetailSectionNav items={navItems} /> : null;
  return (
    <div data-pattern="karay-pattern:property-detail/immersive" className="kp-detail-immersive">
      {m.preview && <PreviewStrip p={p} deletedAt={deletedAt} />}
      <GallerySurface view={view} images={p.images} title={p.title} />

      <article className="container-page pt-8 pb-28 lg:pb-20">
        <Breadcrumbs tenant={tenant} items={m.crumbs} />
        <div className="mx-auto mt-10 max-w-3xl text-center">
          <p className="kp-kicker text-muted-foreground">
            {etiket.tur(p.listingType)}
            {p.typeName ? ` · ${etiket.tip(p)}` : ''}
          </p>
          <h1 className="mt-4 font-display text-display-2xl text-foreground" lang={metinDili(p)}>{p.title}</h1>
          <LocationLine m={m} className="mt-4 flex items-center justify-center gap-1.5 text-[15.5px] text-muted-foreground" />
          <p className="numeric mt-8 text-[1.75rem] font-medium tracking-tight text-foreground">{m.priceLabel}</p>
          <div className="flex justify-center">
            <PriceFacts p={p} />
          </div>
          <div className="mt-6 flex justify-center">
            <Actions p={p} m={m} />
          </div>
        </div>

        <div className="mx-auto mt-12 max-w-3xl space-y-10">
          {nav}
          <StatusNotice p={p} />
          <div id="ozet" className="su-sec">
            <KeyFacts p={p} />
          </div>
          <DemoNote p={p} />
          {p.description && (
            <section id="aciklama" aria-label={t('aciklama')} className="kp-prose su-sec">
              <IlanAciklamasi dil={metinDili(p)} metin={p.description} className="listing-description prose-content whitespace-pre-line" />
            </section>
          )}
          <DetailSection id="ozellikler" title={t('ozellikler')}>
            <DetailsTable p={p} />
          </DetailSection>
          {p.features.length > 0 && (
            <DetailSection id="olanaklar" title={t('olanaklarVeCevre')}>
              <FeatureList p={p} />
            </DetailSection>
          )}
          {hasMap && (
            <DetailSection id="konum" title={t('konum')}>
              <LocationMap p={p} m={m} view={view} />
            </DetailSection>
          )}
          <div className="text-center">
            <MetaLine p={p} />
          </div>
        </div>

        <section aria-label={t('iletisim')} className="kp-contact-band mt-16">
          <div className="kp-band-grid mx-auto grid max-w-5xl gap-8">
            <div>
              <p className="kp-kicker text-muted-foreground"><OfisMetni>{tenant.settings.display_name}</OfisMetni></p>
              <h2 className="mt-3 font-display text-display-lg text-foreground">{t('birlikteGorelim')}</h2>
              <p className="mt-3 max-w-md text-[15.5px] leading-relaxed text-muted-foreground">{t('birlikteGorelimNotu', { no: p.referenceNo })}</p>
            </div>
            <div>
              <ContactBlock tenant={tenant} p={p} m={m} summary={false} />
            </div>
          </div>
        </section>

        <SimilarSection p={p} m={m} similar={similar} title={t('sectiklerimiz')} columns={2} />
      </article>

      {m.available && !m.preview && <DetailContactBars propertyId={p.id} tel={m.tel} whatsapp={m.whatsapp} priceLabel={m.priceLabel} referenceNo={p.referenceNo} />}
    </div>
  );
}
