'use client';

import { CircleDashed, Eye, MapPin } from 'lucide-react';
import { LazyMap } from '@/components/common/maps/lazy-map';
import { placeDisplay, placeTitle, type ListingPlace } from '@/modules/properties/location-display';

/**
 * "Ziyaretçi böyle görecek": sitedeki haritanın aynı işareti, aynı ölçeği ve aynı cümlesi. Gerçek nokta yalnız bu panelde
 * bilinir; "Sadece mahalle" seçiliyken önizleme de onu kullanmaz. Salt görüntüdür, hiçbir şey kaydetmez.
 */
export function PlacePreview({
  place,
  names,
  map,
}: {
  place: ListingPlace | null;
  names: { neighborhoodName: string | null; districtName: string; cityName: string };
  map: { attribution: string; maxZoom: number };
}) {
  const display = place && placeDisplay(place.level);
  const title = placeTitle({ place, ...names });
  return (
    <section aria-label="Ziyaretçi böyle görecek" className="mt-5 overflow-hidden rounded-2xl border border-border bg-surface sm:grid sm:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
      {place && display && (
        <LazyMap
          // Katman yalıtımı satır içi sınıfla: düzenleme haritasının kutusundan ayrı
          isolation="[isolation:isolate]"
          center={place}
          zoom={display.zoom}
          mode={display.mode}
          radiusMeters={display.radiusMeters}
          label={title}
          passive
          attribution={map.attribution}
          maxZoom={map.maxZoom}
          ariaLabel={`Sitedeki harita önizlemesi: ${title}, ${display.badge}`}
          className="h-[290px] sm:h-full sm:min-h-[290px]"
        />
      )}
      <div className={place ? 'border-t border-border p-4 sm:border-t-0 sm:border-l' : 'p-4 sm:col-span-2'} aria-live="polite">
        <p className="flex items-center gap-1.5 text-[12.5px] font-semibold text-muted-foreground">
          <Eye className="size-3.5" aria-hidden /> Ziyaretçi böyle görecek
        </p>
        {display ? (
          <>
            <p className="mt-2 text-[15px] font-semibold text-foreground">{title}</p>
            <p className="mt-1.5 inline-flex items-center gap-1.5 rounded-md bg-primary-soft px-2 py-1 text-[12.5px] font-semibold text-primary-ink">
              {display.mode === 'pin' ? <MapPin className="size-3.5" aria-hidden /> : <CircleDashed className="size-3.5" aria-hidden />}
              {display.badge}
            </p>
            <p className="mt-2 text-[12.5px] leading-relaxed text-muted-foreground">{display.explain}</p>
            {place.level === 'approximate' && (
              <p className="mt-2 text-[12.5px] leading-relaxed text-muted-foreground">Site, gizlilik için daireyi seçtiğiniz noktadan biraz kaydırır. Burada kaydırılmamış hâli görünür.</p>
            )}
          </>
        ) : (
          <p className="mt-2 text-[13px] leading-relaxed text-muted-foreground">
            {names.districtName ? 'Bu bölgenin harita noktası yok: sitede harita çıkmaz, konum yalnız yazıyla görünür.' : 'İl ve ilçe seçince önizleme burada görünür.'}
          </p>
        )}
      </div>
    </section>
  );
}
