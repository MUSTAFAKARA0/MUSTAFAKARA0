import { RotateCw } from 'lucide-react';

/** Harita kodu inmediğinde harita alanında duran uyarı. Sayfanın geri kalanı ve yazılı konum bilgisi etkilenmez */
export function MapUnavailable({ onRetry }: { onRetry: () => void }) {
  return (
    <div role="status" className="absolute inset-0 z-[500] grid place-items-center p-4">
      <div className="max-w-xs rounded-xl border border-border bg-surface p-4 text-center text-[13.5px] leading-relaxed text-foreground shadow-sm">
        <p className="font-semibold">Harita yüklenemedi</p>
        <p className="mt-1 text-muted-foreground">Bağlantınızı kontrol edip yeniden deneyin.</p>
        <button type="button" onClick={onRetry} className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-lg border border-border-strong px-4 font-semibold transition-colors hover:bg-surface-muted">
          <RotateCw className="size-4" aria-hidden /> Yeniden dene
        </button>
      </div>
    </div>
  );
}
