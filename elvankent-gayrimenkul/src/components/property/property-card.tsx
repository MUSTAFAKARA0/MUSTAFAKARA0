import Link from 'next/link';
import { BedDouble, Building2, Camera, CalendarClock, MapPin, Ruler, type LucideIcon } from 'lucide-react';
import { LinkPendingOverlay } from '@/components/common/link-pending';
import { MediaImage } from '@/components/common/media-image';
import { PropertyBadges } from '@/components/property/property-badges';
import { CompareToggle, FavoriteButton } from '@/components/property/property-actions';
import { formatArea, formatListingPrice, formatNumber } from '@/lib/format';
import { cn } from '@/lib/utils';
import { floorLabel, LISTING_TYPE_LABELS } from '@/modules/properties/constants';
import type { PropertyCard as PropertyCardData } from '@/modules/properties/types';

export function propertyLocation(p: Pick<PropertyCardData, 'neighborhoodName' | 'districtName' | 'cityName'>): string {
  return [p.neighborhoodName, p.districtName].filter(Boolean).join(', ') || p.cityName;
}

type Spec = { icon: LucideIcon; text: string };

function specs(p: PropertyCardData): Spec[] {
  const list: Spec[] = [];
  if (p.roomsLabel) list.push({ icon: BedDouble, text: p.roomsLabel });
  const area = formatArea(p.netM2 ?? p.grossM2);
  if (area) list.push({ icon: Ruler, text: p.netM2 ? `${area} net` : area });
  if (p.category === 'konut' || p.category === 'ticari') {
    const floor = floorLabel(p.floor);
    if (floor) list.push({ icon: Building2, text: floor });
    if (p.buildingAge !== null) list.push({ icon: CalendarClock, text: p.buildingAge === 0 ? 'Sıfır bina' : `${p.buildingAge} yaşında` });
  }
  return list.slice(0, 4);
}

/**
 * İlan kartı. Düzen varyantları (standart, görsel üstü, editoryal, yatay) aynı işaretlemeyi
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
  const href = `/ilan/${p.slug}`;
  const inactive = p.status !== 'published';
  return (
    <article className={cn('property-card card-lift group relative flex flex-col rounded-[1.25rem] p-2', className)}>
      <div className="pc-media site-media relative aspect-[4/3] overflow-hidden rounded-[0.875rem] bg-surface-muted">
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
          <div className="flex h-full items-center justify-center text-sm text-muted-foreground">Fotoğraf yok</div>
        )}
        <div className="pc-scrim pointer-events-none absolute inset-x-0 bottom-0 h-20 scrim-bottom opacity-80" aria-hidden />
        <PropertyBadges property={p} className="pc-badges absolute top-3 left-3 flex max-w-[calc(100%-4.5rem)] flex-wrap gap-1.5" />
        <FavoriteButton propertyId={p.id} title={p.title} className="pc-fav absolute top-3 right-3" />
        <span className="pc-type absolute bottom-3 left-3 rounded-full bg-surface/92 px-2.5 py-1 text-[11.5px] font-bold text-foreground backdrop-blur">
          {LISTING_TYPE_LABELS[p.listingType]} · {p.typeName}
        </span>
        {p.imageCount > 1 && (
          <span className="pc-count numeric absolute right-3 bottom-3 inline-flex items-center gap-1 rounded-full bg-black/55 px-2 py-1 text-[11.5px] font-semibold text-white backdrop-blur">
            <Camera className="size-3.5" aria-hidden /> {p.imageCount}
          </span>
        )}
      </div>

      <div className="pc-body flex flex-1 flex-col px-2 pt-3.5 pb-1">
        <div className="pc-pricebox flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
          <p className="pc-price numeric text-[1.3rem] leading-tight font-bold tracking-tight text-primary-ink">
            {formatListingPrice(p.price, p.currency, p.listingType)}
          </p>
          {p.hasPriceDrop && p.pricePrevious && (
            <p className="numeric text-[13px] text-muted-foreground line-through" aria-label={`Önceki fiyat ${formatNumber(p.pricePrevious)}`}>
              {formatNumber(p.pricePrevious)}
            </p>
          )}
        </div>
        <h3 className="pc-title mt-1.5 line-clamp-2 text-[15px] leading-snug font-semibold text-foreground">
          <Link href={href} className="rounded-sm after:absolute after:inset-0 after:z-[1] after:rounded-[1.25rem] after:content-['']">
            {p.title}
            <LinkPendingOverlay />
          </Link>
        </h3>
        <p className="pc-location mt-1.5 flex items-center gap-1 text-[13.5px] text-muted-foreground">
          <MapPin className="size-3.5 shrink-0" aria-hidden />
          <span className="line-clamp-1">{propertyLocation(p)}</span>
        </p>
        {specs(p).length > 0 && (
          // Ofis siteleri 2027: özellikler ikonlu çipler (ofis rengi yumuşak tonunda ikon); metin aynı kalır
          <ul className="pc-specs mt-3.5 flex flex-wrap items-center gap-1.5 border-t border-border pt-3 text-[12.5px] font-medium text-foreground/85">
            {specs(p).map(({ icon: Icon, text }) => (
              <li key={text} className="inline-flex items-center gap-1.5 rounded-lg bg-surface-muted px-2 py-1 [[data-site-card-layout=overlay]_&]:bg-white/15 [[data-site-card-layout=overlay]_&]:backdrop-blur">
                <Icon className="size-3.5 shrink-0 text-primary-ink [[data-site-card-layout=overlay]_&]:text-white" aria-hidden />
                <span className="numeric">{text}</span>
              </li>
            ))}
          </ul>
        )}
        <div className="pc-footer mt-auto flex items-center justify-between gap-2 pt-2.5">
          <p className="pc-highlights line-clamp-1 text-[12.5px] text-muted-foreground">{p.highlights.join(' · ')}</p>
          <CompareToggle propertyId={p.id} variant="text" className="-mr-2 shrink-0" />
        </div>
      </div>
    </article>
  );
}
