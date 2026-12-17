import { formatNumber } from '@/lib/format';

/**
 * Halka grafik (talep kaynakları gibi paylar). Sunucuda çizilir; JavaScript gerektirmez.
 * Renkler APEX grafik paletinden, sırası sabittir: aynı kaynak her ekranda aynı renkte görünür.
 * Halka ilk açılışta saat yönünde çizilir (yalnız CSS; azaltılmış harekette çizim yok).
 * Ekran okuyucular için aynı veriler gizli bir tabloda sunulur.
 */
export const CHART_PALETTE = ['var(--pn-c1)', 'var(--pn-c2)', 'var(--pn-c3)', 'var(--pn-c4)', 'var(--pn-c5)', 'var(--pn-c6)'] as const;

export function DonutChart({
  items,
  caption,
  centerLabel,
  emptyText = 'Bu dönemde veri yok.',
}: {
  items: { key: string; label: string; value: number }[];
  caption: string;
  centerLabel: string;
  emptyText?: string;
}) {
  const rows = items.filter((i) => i.value > 0).sort((a, b) => b.value - a.value);
  const total = rows.reduce((a, r) => a + r.value, 0);
  if (total === 0) {
    return (
      <div role="status" className="pn-chart-empty flex min-h-[220px] flex-col items-center justify-center rounded-xl border border-dashed border-border bg-surface-muted/40 px-4 text-center">
        <p className="text-[14.5px] font-semibold text-foreground">Henüz veri yok</p>
        <p className="mt-1 max-w-xs text-[13px] text-muted-foreground">{emptyText}</p>
      </div>
    );
  }
  // Altıdan fazla kaynak "Diğer" altında toplanır
  const shown = rows.length > 6 ? [...rows.slice(0, 5), { key: 'diger', label: 'Diğer', value: rows.slice(5).reduce((a, r) => a + r.value, 0) }] : rows;
  const R = 52;
  const C = 2 * Math.PI * R;
  const gap = shown.length > 1 ? 2.2 : 0;
  const starts = shown.reduce<number[]>((acc, r, i) => [...acc, i === 0 ? 0 : acc[i - 1] + shown[i - 1].value / total], []);
  return (
    <figure className="pn-donut flex flex-col items-center gap-5 sm:flex-row sm:items-center">
      <svg viewBox="0 0 140 140" className="size-40 shrink-0" role="img" aria-label={caption}>
        <title>{caption}</title>
        <circle cx="70" cy="70" r={R} fill="none" stroke="var(--surface-muted)" strokeWidth="16" />
        <g transform="rotate(-90 70 70)">
          {shown.map((r, i) => {
            const len = Math.max((r.value / total) * C - gap, 0.5);
            return (
              <circle
                key={r.key}
                className="pn-donut__seg"
                cx="70"
                cy="70"
                r={R}
                fill="none"
                stroke={CHART_PALETTE[i % CHART_PALETTE.length]}
                strokeWidth="16"
                strokeDasharray={`${len.toFixed(2)} ${(C - len).toFixed(2)}`}
                strokeDashoffset={(-starts[i] * C).toFixed(2)}
                style={{ animationDelay: `${i * 90}ms` }}
              >
                <title>{`${r.label}: ${formatNumber(r.value)} (%${Math.round((r.value / total) * 100)})`}</title>
              </circle>
            );
          })}
        </g>
        <text x="70" y="68" textAnchor="middle" className="numeric" fontSize="24" fontWeight="700" fill="var(--foreground)">
          {formatNumber(total)}
        </text>
        <text x="70" y="86" textAnchor="middle" fontSize="11" fill="var(--muted-foreground)">
          {centerLabel}
        </text>
      </svg>
      <ul className="w-full min-w-0 flex-1 space-y-2">
        {shown.map((r, i) => (
          <li key={r.key} className="flex items-center gap-2.5 text-[13.5px]">
            <span className="size-2.5 shrink-0 rounded-full" style={{ background: CHART_PALETTE[i % CHART_PALETTE.length] }} aria-hidden />
            <span className="min-w-0 flex-1 truncate text-foreground">{r.label}</span>
            <span className="numeric shrink-0 font-semibold text-foreground">{formatNumber(r.value)}</span>
            <span className="numeric w-10 shrink-0 text-right text-[12px] text-muted-foreground">{`%${Math.round((r.value / total) * 100)}`}</span>
          </li>
        ))}
      </ul>
      <figcaption className="sr-only">{caption}</figcaption>
    </figure>
  );
}
