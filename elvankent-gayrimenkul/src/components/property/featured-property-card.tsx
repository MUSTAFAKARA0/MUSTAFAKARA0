import Link from '@/components/common/site-link';
import { ArrowRight, Camera, MapPin } from 'lucide-react';
import { useT } from '#i18n';
import { MediaImage } from '@/components/common/media-image';
import { PropertyBadges } from '@/components/property/property-badges';
import { FavoriteButton } from '@/components/property/property-actions';
import { propertyLocation } from '@/components/property/property-card';
import { useIlanMetniDili } from '@/components/property/use-ilan-metni-dili';
import { useIlanEtiket } from '@/components/property/use-ilan-etiket';
import { useFormat } from '@/hooks/use-format';
import { ILAN_ALANLARI } from '@/i18n/tr/site/ilan-alanlari';
import { ILAN_KARTI } from '@/i18n/tr/site/ilan-karti';
import type { PropertyCard } from '@/modules/properties/types';

/** Vitrin kartı (2027): kenardan kenara geniş görsel ve üzerine binen ilan paneli; telefonda panel görselin altına iner */
export function FeaturedPropertyCard({ property: p }: { property: PropertyCard }) {
  const t = useT(ILAN_KARTI);
  const tAlan = useT(ILAN_ALANLARI);
  const etiket = useIlanEtiket();
  const { formatArea, formatListingPrice, formatRooms } = useFormat();
  const metinDili = useIlanMetniDili();
  const facts = [
    p.roomsLabel ? { label: tAlan('oda'), value: formatRooms(p.roomsLabel) } : null,
    p.grossM2 ? { label: tAlan('brutAlan'), value: formatArea(p.grossM2) } : null,
    p.netM2 ? { label: tAlan('netAlan'), value: formatArea(p.netM2) } : null,
    p.floor ? { label: tAlan('kat'), value: etiket.kat(p.floor, p.totalFloors) } : null,
    p.buildingAge !== null ? { label: tAlan('binaYasi'), value: p.buildingAge === 0 ? tAlan('sifir') : `${p.buildingAge}` } : null,
  ]
    .filter((x): x is { label: string; value: string } => Boolean(x?.value))
    .slice(0, 4);

  return (
    <article className="featured-card group relative">
      <div className="site-media relative aspect-[4/3] overflow-hidden rounded-[1.5rem] bg-surface-muted sm:aspect-[16/9] lg:aspect-[21/9]">
        {p.cover && (
          <MediaImage
            media={p.cover}
            alt={p.cover.alt_text ?? p.title}
            fill
            sizes="(min-width: 1312px) 1248px, 100vw"
            className="object-cover transition-transform duration-700 ease-premium group-hover:scale-[1.03] motion-reduce:group-hover:scale-100"
          />
        )}
        {/* Görsel de ilana götürür: panel konumlu olduğundan başlık bağlantısının ::after yüzeyi yalnız paneli kaplar.
            Tek sekme durağı ve erişilebilir ad başlık bağlantısındadır; bu yüzey klavyeden ve ekran okuyucudan gizlidir. */}
        <Link href={`/ilan/${p.slug}`} tabIndex={-1} aria-hidden="true" className="featured-media-link absolute inset-0" />
        <PropertyBadges property={p} className="absolute top-4 left-4 flex flex-wrap gap-1.5" />
        <FavoriteButton propertyId={p.id} title={p.title} className="absolute top-4 right-4" />
        {p.imageCount > 1 && (
          <span className="numeric absolute right-4 bottom-4 inline-flex items-center gap-1 rounded-md bg-black/60 px-2.5 py-1 text-xs font-semibold text-white backdrop-blur">
            <Camera className="size-3.5" aria-hidden /> {t('fotografAdet', { n: p.imageCount })}
          </span>
        )}
      </div>
      <div className="card-lift relative z-10 mx-3 -mt-12 flex flex-col rounded-[1.25rem] p-5 sm:mx-6 sm:p-7 lg:absolute lg:bottom-8 lg:left-8 lg:mx-0 lg:mt-0 lg:w-[27rem]">
        <p className="eyebrow eyebrow-line">
          {etiket.tur(p.listingType)} · {etiket.tip(p)}
        </p>
        <h3 className="mt-3 font-display text-[1.5rem] leading-tight text-balance text-foreground sm:text-[1.75rem]">
          <Link href={`/ilan/${p.slug}`} className="after:absolute after:inset-0 after:z-[1] after:content-['']" lang={metinDili(p)}>
            {p.title}
          </Link>
        </h3>
        <p className="mt-2 flex items-center gap-1.5 text-[14.5px] text-muted-foreground">
          <MapPin className="size-4 shrink-0" aria-hidden /> {propertyLocation(p)}
        </p>
        {facts.length > 0 && (
          <dl className="mt-5 grid grid-cols-2 gap-px overflow-hidden rounded-xl bg-border ring-1 ring-border sm:grid-cols-4 lg:grid-cols-2">
            {facts.map((f) => (
              <div key={f.label} className="bg-surface px-3 py-2.5">
                <dt className="text-[12.5px] font-medium text-muted-foreground">{f.label}</dt>
                <dd className="numeric mt-0.5 text-[15px] font-semibold text-foreground">{f.value}</dd>
              </div>
            ))}
          </dl>
        )}
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
          <p className="numeric text-price font-bold tracking-tight text-primary-ink">{formatListingPrice(p.price, p.currency, p.listingType)}</p>
          <span className="inline-flex items-center gap-2 text-[15px] font-semibold text-foreground">
            {t('incele')} <ArrowRight className="size-4 transition-transform group-hover:translate-x-1 motion-reduce:group-hover:translate-x-0" aria-hidden />
          </span>
        </div>
      </div>
    </article>
  );
}
