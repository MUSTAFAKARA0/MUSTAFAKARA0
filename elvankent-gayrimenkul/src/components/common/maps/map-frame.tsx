'use client';

import { useEffect, useState, type ReactNode, type RefObject } from 'react';
import { LocateFixed, MapPinned, Maximize2, Minus, Plus, RotateCw } from 'lucide-react';
import { cn } from '@/lib/utils';
import { MAP_GROUND } from './ground';
import { MapUnavailable } from './map-unavailable';

const TOOL =
  'grid size-11 place-items-center bg-surface text-foreground transition-colors hover:bg-surface-muted focus-visible:z-10 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring';

/** Koyu zeminde döşemeler de koyulaşır (panel teması sayfa açıkken değişebilir) */
function useDarkGround(ref: RefObject<HTMLElement | null>): boolean {
  const [dark, setDark] = useState(false);
  useEffect(() => {
    const read = () => setDark(Boolean(ref.current) && getComputedStyle(ref.current as HTMLElement).colorScheme.includes('dark'));
    read();
    const mo = new MutationObserver(read);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    return () => mo.disconnect();
  }, [ref]);
  return dark;
}

/** Haritanın çerçevesi: zemin, sağ üstte düğmeler, sol üstte anahtar ve uyarı. İkisi ayrı köşededir; telefonda da üst üste binmez */
export function MapFrame({
  mapRef,
  className,
  children,
  overlay,
  toggle,
  failing,
  broken,
  pending,
  failText,
  onRetry,
  onZoom,
  onHome,
  homeLabel = 'Konuma dön',
  onExpand,
  onEscape,
}: {
  /** Leaflet'in kurulduğu kutu */
  mapRef: RefObject<HTMLDivElement | null>;
  className?: string;
  children: ReactNode;
  /** Haritanın altından çıkan kart */
  overlay?: ReactNode;
  toggle?: { label: string; pressed: boolean; onPress: () => void };
  failing: boolean;
  /** Harita hiç kurulamadı: çalışmayacak düğmeler çıkmaz, işaretten söz edilmez */
  broken: boolean;
  /** Kurulum yeniden deneniyor */
  pending: boolean;
  failText: string;
  onRetry: () => void;
  onZoom?: (delta: 1 | -1) => void;
  onHome?: () => void;
  homeLabel?: string;
  onExpand?: (from: HTMLElement) => void;
  onEscape?: () => void;
}) {
  const dark = useDarkGround(mapRef);
  return (
    <div
      className={cn('km-root relative', dark && 'km-dark', className)}
      style={MAP_GROUND}
      onKeyDown={(e) => {
        if (e.key === 'Escape') onEscape?.();
      }}
    >
      {children}
      <MapUnavailable failed={broken} pending={pending} onRetry={onRetry} />
      {!broken && (toggle || failing) && (
        <div className="pointer-events-none absolute top-3 right-[4.25rem] left-3 z-[500] flex flex-col items-start gap-2">
          {toggle && (
            <button
              type="button"
              data-map-ui=""
              aria-pressed={toggle.pressed}
              onClick={toggle.onPress}
              className="pointer-events-auto inline-flex min-h-11 items-center gap-2 rounded-lg border border-border bg-surface px-3 text-[13px] font-semibold text-foreground shadow-sm transition-colors hover:bg-surface-muted"
            >
              <span aria-hidden className={cn('grid size-4 place-items-center rounded-[4px] border', toggle.pressed ? 'border-primary bg-primary text-primary-fg' : 'border-border-strong')}>
                {toggle.pressed && (
                  <svg viewBox="0 0 12 12" className="size-3" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="m2.5 6.2 2.4 2.3 4.6-5" />
                  </svg>
                )}
              </span>
              {toggle.label}
            </button>
          )}
          {failing && (
            <div role="status" data-map-ui="" className="pointer-events-auto flex max-w-sm items-center gap-3 rounded-lg border border-border bg-surface py-1.5 pr-1.5 pl-3 text-[13px] leading-snug text-foreground shadow-sm">
              <p>
                <strong className="font-semibold">Harita görüntüsü yüklenemedi.</strong> <span className="text-muted-foreground">{failText}</span>
              </p>
              <button type="button" onClick={onRetry} aria-label="Haritayı yeniden yükle" title="Yeniden dene" className="grid size-11 shrink-0 place-items-center rounded-md hover:bg-surface-muted">
                <RotateCw className="size-4" aria-hidden />
              </button>
            </div>
          )}
        </div>
      )}
      {!broken && (onZoom || onHome || onExpand) && (
        <div role="group" data-map-ui="" aria-label="Harita düğmeleri" className="absolute top-3 right-3 z-[500] flex flex-col divide-y divide-border overflow-hidden rounded-lg border border-border bg-surface shadow-sm">
          {onZoom && (
            <>
              <button type="button" className={TOOL} aria-label="Yakınlaştır" title="Yakınlaştır" onClick={() => onZoom(1)}>
                <Plus className="size-[18px]" aria-hidden />
              </button>
              <button type="button" className={TOOL} aria-label="Uzaklaştır" title="Uzaklaştır" onClick={() => onZoom(-1)}>
                <Minus className="size-[18px]" aria-hidden />
              </button>
            </>
          )}
          {onHome && (
            <button type="button" className={TOOL} aria-label={homeLabel} title={homeLabel} onClick={onHome}>
              {homeLabel === 'Konuma dön' ? <LocateFixed className="size-[18px]" aria-hidden /> : <MapPinned className="size-[18px]" aria-hidden />}
            </button>
          )}
          {onExpand && (
            <button type="button" className={TOOL} aria-label="Büyük haritayı aç" title="Büyük haritayı aç" aria-haspopup="dialog" onClick={(e) => onExpand(e.currentTarget)}>
              <Maximize2 className="size-[18px]" aria-hidden />
            </button>
          )}
        </div>
      )}
      {overlay}
    </div>
  );
}
