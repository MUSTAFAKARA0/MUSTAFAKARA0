import Link from '@/components/common/site-link';
import { Camera, ImageOff, MapPin } from 'lucide-react';
import { useT } from '#i18n';
import { LinkPendingOverlay } from '@/components/common/link-pending';
import { MediaImage } from '@/components/common/media-image';
import { PropertyBadges } from '@/components/property/property-badges';
import { CompareToggle, FavoriteButton } from '@/components/property/property-actions';
import { useIlanMetniDili } from '@/components/property/use-ilan-metni-dili';
import { useIlanEtiket } from '@/components/property/use-ilan-etiket';
import { useFormat } from '@/hooks/use-format';
import { ILAN_KARTI } from '@/i18n/tr/site/ilan-karti';
import { cn } from '@/lib/utils';
import type { PropertyCard as PropertyCardData } from '@/modules/properties/types';

export function propertyLocation(p: Pick<PropertyCardData, 'neighborhoodName' | 'districtName' | 'cityName'>): string {
  return [p.neighborhoodName, p.districtName].filter(Boolean).join(', ') || p.cityName;
}

function useSpecs(p: PropertyCardData): string[] {
  const t = useT(ILAN_KARTI);
  const etiket = useIlanEtiket();
  const { formatArea, formatRooms } = useFormat();
  const list: string[] = [];
  const oda = formatRooms(p.roomsLabel);
  if (oda) list.push(oda);
  const area = formatArea(p.netM2 ?? p.grossM2);
  if (area) list.push(p.netM2 ? t('netAlan', { alan: area }) : area);
  if (p.category === 'konut' || p.category === 'ticari') {
    const floor = etiket.kat(p.floor);
    if (floor) list.push(floor);
    if (p.buildingAge !== null) list.push(p.buildingAge === 0 ? t('sifirBina') : t('yasinda', { n: p.buildingAge }));
  }
  return list.slice(0, 4);
}

/**
 * İlan kartı (2027 yenilemesi: görsel kartın üst kenarına yaslanır; künye sırası konum → başlık → özellik çipleri →
 * fiyat). Düzen varyantları (standart, görsel üstü, editoryal, yatay) aynı işaretlemeyi
 * pc-* kancalarıyla yeniden yerleştirir (Theme Engine › design-css.ts); yalnızca sitenin
 * seçtiği düzenin CSS'i sayfaya yazılır. Tüm kart tıklanabilir (başlıktaki bağlantı kartı kaplar);
 * favori ve karşılaştır butonları üstte kalır. Hover animasyonu yalnızca
 * dekoratiftir; mobilde hiçbir işlev hover'a bağlı değildir.
 */
export function PropertyCard({
  property: p,
  priority,
  sizes = '(min-width: 1280px) 400px, (min-width: 640px) 50vw, 100vw',
  className,
}: {
  property: PropertyCardData;
  priority?: boolean;
  sizes?: string;
  className?: string;
}) {
  const t = useT(ILAN_KARTI);
  const etiket = useIlanEtiket();
  const { formatListingPrice, formatNumber, formatPrice } = useFormat();
  const bilgiler = useSpecs(p);
  const metinDili = useIlanMetniDili();
  const href = `/ilan/${p.slug}`;
  const inactive = p.status !== 'published';
  return (
    <article className={cn('property-card card-lift group relative flex flex-col rounded-[1.25rem]', className)}>
      <div className="pc-media site-media relative aspect-[4/3] overflow-hidden rounded-t-[calc(1.25rem-1px)] bg-surface-muted">
        {p.cover ? (
          <MediaImage
            media={p.cover}
            alt={p.cover.alt_text ?? p.title}
            fill
            sizes={sizes}
            fetchPriority={priority ? 'high' : undefined}
            loading={priority ? 'eager' : 'lazy'}
            className={cn(
              'object-cover transition-transform duration-700 ease-premium group-hover:scale-[1.06] motion-reduce:group-hover:scale-100',
              inactive && 'grayscale-[35%]',
            )}
          />
        ) : (
          <div className="flex h-full flex-col items-center justify-center gap-1.5 text-sm text-muted-foreground">
            <ImageOff className="size-5 opacity-70" aria-hidden />
            {t('fotografYok')}
          </div>
        )}
        <div className="pc-scrim pointer-events-none absolute inset-x-0 bottom-0 h-20 scrim-bottom opacity-70" aria-hidden />
        <PropertyBadges property={p} className="pc-badges absolute top-3 left-3 flex max-w-[calc(100%-4.5rem)] flex-wrap gap-1.5" />
        <FavoriteButton propertyId={p.id} title={p.title} className="pc-fav absolute top-3 right-3" />
        <span className="pc-type absolute bottom-3 left-3 rounded-md bg-primary px-2.5 py-1 text-[12px] font-semibold text-primary-fg shadow-sm">
          {etiket.tur(p.listingType)} · {etiket.tip(p)}
        </span>
        {p.imageCount > 1 && (
          <span className="pc-count numeric absolute right-3 bottom-3 inline-flex items-center gap-1 rounded-md bg-black/60 px-2 py-1 text-[12px] font-semibold text-white backdrop-blur">
            <Camera className="size-3.5" aria-hidden /> {p.imageCount}
          </span>
        )}
      </div>

      <div className="pc-body flex flex-1 flex-col px-4 pt-4 pb-2">
        <p className="pc-location flex items-center gap-1 text-[13px] font-medium text-muted-foreground">
          <MapPin className="size-3.5 shrink-0" aria-hidden />
          <span className="line-clamp-1">{propertyLocation(p)}</span>
        </p>
        <h3 className="pc-title mt-1.5 line-clamp-2 text-[16px] leading-snug font-semibold text-foreground">
          <Link href={href} className="rounded-sm after:absolute after:inset-0 after:z-[1] after:rounded-[1.25rem] after:content-['']" lang={metinDili(p)}>
            {p.title}
            <LinkPendingOverlay />
          </Link>
        </h3>
        {bilgiler.length > 0 && (
          <ul className="pc-specs mt-3 flex flex-wrap items-center gap-1.5 text-[12.5px] font-medium text-foreground/80">
            {bilgiler.map((s) => (
              <li key={s} className="numeric rounded-md border border-current/15 px-2 py-0.5">
                {s}
              </li>
            ))}
          </ul>
        )}
        <div className="pc-pricebox mt-auto flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5 pt-4">
          <p className="pc-price numeric text-[1.4rem] leading-tight font-bold tracking-tight text-primary-ink">
            {formatListingPrice(p.price, p.currency, p.listingType)}
          </p>
          {p.hasPriceDrop && p.pricePrevious && (
            <p className="numeric text-[13px] text-muted-foreground line-through" aria-label={t('oncekiFiyat', { fiyat: formatPrice(p.pricePrevious, p.currency) })}>
              {p.currency === 'TRY' ? formatNumber(p.pricePrevious) : formatPrice(p.pricePrevious, p.currency)}
            </p>
          )}
        </div>
        <div className="pc-footer mt-1 flex items-center justify-between gap-2">
          <p className="pc-highlights line-clamp-1 text-[12.5px] text-muted-foreground">{p.highlights.map((h) => t(`vurgu.${h}`)).join(' · ')}</p>
          <CompareToggle propertyId={p.id} variant="text" className="-mr-2 shrink-0" />
        </div>
      </div>
    </article>
  );
}
