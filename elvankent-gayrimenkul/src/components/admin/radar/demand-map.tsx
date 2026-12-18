'use client';

import dynamic from 'next/dynamic';
import { useEffect, useRef, useState } from 'react';
import { MapPin } from 'lucide-react';
import type { RadarMapPoint } from '@/modules/crm/radar-view';

const DemandMapLeaflet = dynamic(() => import('./demand-map-leaflet'), {
  ssr: false,
  loading: () => <div className="skeleton h-full w-full rounded-none" aria-hidden />,
});

/**
 * P5-2 · Talep haritası. Ortak harita bileşenleriyle (src/components/common/maps) aynı yükleme düzeni: görünüm alanına
 * yaklaşınca dinamik yüklenir, döşemeler /api/tiles vekilinden, atıf publicMapConfig'ten gelir. Bastırılmış ve 0 hücre
 * çizilmez (noktalar sunucuda radarMapPoints ile süzülür). Tablo birincil ve eşdeğer görünümdür; harita yalnız özet.
 */
export function DemandMap({
  points,
  missing,
  attribution,
  maxZoom,
  singleZoom,
  levelLabel,
}: {
  points: RadarMapPoint[];
  missing: { id: number; name: string }[];
  attribution: string;
  maxZoom: number;
  singleZoom: number;
  levelLabel: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el || points.length === 0) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisible(true);
          io.disconnect();
        }
      },
      { rootMargin: '300px' },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [points.length]);

  const key = points.map((p) => `${p.id}:${p.customers}`).join(',');
  return (
    <div>
      {points.length === 0 ? (
        <p className="rounded-xl bg-surface-muted px-4 py-6 text-center text-[13.5px] text-muted-foreground">
          Haritada gösterilecek bölge yok: yalnız en az 5 tekil müşterisi olan bölgeler çizilir.
        </p>
      ) : (
        <div ref={ref} className="h-72 overflow-hidden rounded-xl border border-border sm:h-80">
          {visible ? (
            <DemandMapLeaflet
              key={key}
              points={points}
              attribution={attribution}
              maxZoom={maxZoom}
              singleZoom={singleZoom}
              ariaLabel={`Talep haritası: ${points.length} ${levelLabel.toLocaleLowerCase('tr-TR')}; aynı sayılar tablodadır`}
              className="h-full w-full"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center bg-surface-muted text-muted-foreground">
              <MapPin className="size-8" aria-hidden />
            </div>
          )}
        </div>
      )}
      <p className="mt-2 text-[12px] text-muted-foreground">
        Daire alanı müşteri sayısıyla orantılıdır (büyük değerlerde üst sınırlı); &lt;5 ve 0 olan bölgeler çizilmez.
      </p>
      {missing.length > 0 && (
        <details className="mt-2 text-[12.5px] text-muted-foreground">
          <summary className="cursor-pointer rounded font-semibold text-foreground/80 hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary">
            Haritada konumu tanımsız bölgeler ({missing.length})
          </summary>
          <ul className="mt-1 list-disc space-y-0.5 pl-5">
            {missing.map((m) => (
              <li key={m.id}>{m.name}</li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
