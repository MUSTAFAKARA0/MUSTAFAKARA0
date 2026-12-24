'use client';

import { useT } from '#i18n';
import { useEffect, useRef, useState } from 'react';
import type { Map as LeafletMap } from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useFormat } from '@/hooks/use-format';
import { RADAR_HARITASI } from '@/i18n/tr/panel/radar-haritasi';
import type { RadarMapPoint } from '@/modules/crm/radar-view';

/** Ofis rengi (tema belirteci); tanımsızsa metin rengi. Ham renk kodu yazılmaz (panel belirteç kuralı). */
function tokenColor(name: string): string {
  const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return /^(#[0-9a-f]{3,8}|(rgb|hsl|oklch|oklab|color)\([^;{}]*\))$/i.test(value) ? value : getComputedStyle(document.documentElement).color;
}

/**
 * Talep Radar haritası (dinamik yüklenir). Döşemeler mevcut /api/tiles vekilinden gelir (ziyaretçi IP'si sağlayıcıya gitmez,
 * ücretli sağlayıcı yok). Daireler yalnız görünür (k ≥ 5) bölgeler içindir; sayılar tablodakiyle aynıdır.
 */
export default function DemandMapLeaflet({
  points,
  attribution,
  maxZoom,
  singleZoom,
  ariaLabel,
  className,
}: {
  points: RadarMapPoint[];
  attribution: string;
  maxZoom: number;
  /** Tek nokta varken yakınlaştırma düzeyi */
  singleZoom: number;
  ariaLabel: string;
  className?: string;
}) {
  const t = useT(RADAR_HARITASI);
  const { formatNumber } = useFormat();
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<LeafletMap | null>(null);
  const [tileError, setTileError] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let errorCount = 0;
    (async () => {
      const L = (await import('leaflet')).default;
      if (cancelled || !containerRef.current || mapRef.current) return;
      const map = L.map(containerRef.current, { center: [39, 35], zoom: 5, scrollWheelZoom: false, attributionControl: true });
      mapRef.current = map;
      const tiles = L.tileLayer('/api/tiles/{z}/{x}/{y}', { maxZoom, minZoom: 5, attribution });
      tiles.on('tileerror', () => {
        errorCount += 1;
        if (errorCount >= 4) setTileError(true);
      });
      tiles.on('tileload', () => setTileError(false));
      tiles.addTo(map);
      const primary = tokenColor('--primary');
      for (const p of points) {
        const label = document.createElement('span');
        label.textContent = t('daire', { ad: p.name, n: formatNumber(p.customers) });
        L.circleMarker([p.lat, p.lng], { radius: p.radius, color: primary, weight: 2, fillColor: primary, fillOpacity: 0.28 })
          .bindTooltip(label, { direction: 'top' })
          .addTo(map);
      }
      if (points.length === 1) map.setView([points[0].lat, points[0].lng], singleZoom);
      else if (points.length > 1)
        map.fitBounds(L.latLngBounds(points.map((p) => [p.lat, p.lng] as [number, number])), { padding: [40, 40], maxZoom: singleZoom });
      map.once('focus click', () => map.scrollWheelZoom.enable());
    })();
    return () => {
      cancelled = true;
      mapRef.current?.remove();
      mapRef.current = null;
    };
    // Harita bir kez kurulur; süzgeç değişince sayfa yeniden çizilir (bileşen anahtarı değişir)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className={className} style={{ position: 'relative' }}>
      <div ref={containerRef} role="region" aria-label={ariaLabel} className="h-full w-full" />
      {tileError && (
        <p className="pointer-events-none absolute inset-x-3 top-3 z-[500] rounded-lg bg-surface/95 px-3 py-2 text-center text-xs text-foreground/80 shadow">
          {t('yuklenemedi')}
        </p>
      )}
    </div>
  );
}
