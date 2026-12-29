import Link from 'next/link';
import { ArrowRight, MapPin } from 'lucide-react';
import { LazyMap } from '@/components/common/maps/lazy-map';
import type { MapPatternProps } from '@/components/patterns/contracts';

/**
 * Harita deseni · map-first: mevcut harita bileşeni (aynı sağlayıcı, aynı döşeme proxy'si,
 * aynı hassasiyet kuralı) bölge bağlamıyla: haritanın ALTINDA konum etiketi ve "bu bölgedeki
 * ilanlar" bağlantısı (haritanın kaynak yazısını ve ölçeğini örtmez). Ek tarayıcı kodu yok.
 */
export function MapFirstMap({ area, className, ...props }: MapPatternProps) {
  return (
    <div data-pattern="karay-pattern:map/map-first" className={`flex flex-col ${className ?? ''}`}>
      <LazyMap {...props} className="min-h-0 flex-1" />
      {area && (
        <div className="flex min-h-12 shrink-0 items-center gap-3 border-t border-border bg-surface pl-4 text-[13.5px] text-foreground">
          <span className="inline-flex min-w-0 items-center gap-1.5 font-semibold">
            <MapPin className="size-4 shrink-0 text-primary-ink" aria-hidden />
            <span className="truncate">{area.label}</span>
          </span>
          {area.href && (
            <Link href={area.href} className="ml-auto inline-flex min-h-12 shrink-0 items-center gap-1.5 bg-foreground px-4 font-semibold text-background">
              Bölgedeki ilanlar <ArrowRight className="size-3.5" aria-hidden />
            </Link>
          )}
        </div>
      )}
    </div>
  );
}
