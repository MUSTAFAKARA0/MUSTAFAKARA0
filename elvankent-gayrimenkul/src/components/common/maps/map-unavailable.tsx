'use client';

import { useEffect, useRef } from 'react';
import { RotateCw } from 'lucide-react';
import { cn } from '@/lib/utils';

/**
 * Harita kodu inmediğinde harita alanında duran uyarı. Sayfanın geri kalanı ve yazılı konum bilgisi etkilenmez.
 * Duyuru kutusu baştan sayfadadır (sonradan eklenen kutuyu bazı ekran okuyucular okumaz). Denenirken düğme yerinde kalır;
 * harita gelince odak haritaya geçer, sayfa başına düşmez.
 */
export function MapUnavailable({ failed, pending, onRetry }: { failed: boolean; pending: boolean; onRetry: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const asked = useRef(false);
  useEffect(() => {
    if (failed || !asked.current) return;
    asked.current = false;
    const lost = !document.activeElement || document.activeElement === document.body;
    if (lost) box.current?.parentElement?.querySelector<HTMLElement>('[data-map-canvas]')?.focus({ preventScroll: true });
  }, [failed]);
  return (
    <div ref={box} role="status" className={cn(failed && 'absolute inset-0 z-[500] grid place-items-center p-4')}>
      {failed && (
        <div className="max-w-xs rounded-xl border border-border bg-surface p-4 text-center text-[13.5px] leading-relaxed text-foreground shadow-sm">
          <p className="font-semibold">Harita yüklenemedi</p>
          <p className="mt-1 text-muted-foreground">Bağlantınızı kontrol edip yeniden deneyin.</p>
          <button
            type="button"
            aria-disabled={pending}
            onClick={() => {
              if (pending) return;
              asked.current = true;
              onRetry();
            }}
            className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-lg border border-border-strong px-4 font-semibold transition-colors hover:bg-surface-muted aria-disabled:opacity-70"
          >
            <RotateCw className="size-4" aria-hidden /> {pending ? 'Yükleniyor' : 'Yeniden dene'}
          </button>
        </div>
      )}
    </div>
  );
}
