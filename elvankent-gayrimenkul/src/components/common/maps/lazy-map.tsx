'use client';

import dynamic from 'next/dynamic';
import { useEffect, useRef, useState } from 'react';
import { cn } from '@/lib/utils';
import { MAP_GROUND } from './ground';
import type { LeafletMapProps } from './leaflet-map';

const Placeholder = () => <div className="h-full w-full" style={MAP_GROUND} aria-hidden />;

const LeafletMapView = dynamic(() => import('./leaflet-map'), { ssr: false, loading: Placeholder });

/** Harita, görünüm alanına yaklaştığında yüklenir (ilk yükleme hızını korur). O ana kadar aynı boyutta desenli zemin durur */
export function LazyMap({ className, isolation = 'isolate', ...props }: LeafletMapProps & { /** Katman yalıtımı sınıfı */ isolation?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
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
  }, []);

  return (
    // isolate: harita katmanları (z-index 400-1000) üstüne açılan seçim listesini örtmesin
    <div ref={ref} className={cn(isolation, className)}>
      {visible ? <LeafletMapView {...props} className="h-full w-full" /> : <Placeholder />}
    </div>
  );
}
