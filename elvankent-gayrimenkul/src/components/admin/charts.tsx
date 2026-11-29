import Link from '@/components/common/intent-link';
import { formatNumber, formatShortDate } from '@/lib/format';
import { cn } from '@/lib/utils';

/** Grafik renkleri: panelde ofis renginden (draw ≥ 3:1, sun ≥ 3:1 zeminlere karşı); platform konsolunda eski tokenlar */
const DRAW = 'var(--pn-draw, var(--primary))';
const SUN = 'var(--pn-sun, var(--accent))';

export interface SeriesPoint {
  label: string;
  value: number;
}

/**
 * Sunucuda çizilen alan grafiği (JavaScript gerektirmez). Ekran okuyucular
 * için aynı veriler gizli bir tabloda sunulur.
 */
export function AreaChart({
  primary,
  secondary,
  primaryLabel,
  secondaryLabel,
  height = 220,
  caption,
}: {
  primary: SeriesPoint[];
  secondary?: SeriesPoint[];
  primaryLabel: string;
  secondaryLabel?: string;
  height?: number;
  caption: string;
}) {
  const W = 640;
  const H = height;
  // Dürüstlük: en az 2 gün gerçek (sıfırdan büyük) veri yoksa çizgi çizilmez
  const activeDays = primary.filter((p, i) => p.value > 0 || (secondary?.[i]?.value ?? 0) > 0).length;
  if (primary.length < 2 || activeDays < 2) {
    return (
      <div role="status" className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border bg-surface-muted/40 px-4 text-center" style={{ minHeight: height }}>
        <p className="text-[14.5px] font-semibold text-foreground">Henüz yeterli veri yok</p>
        <p className="mt-1 max-w-xs text-[13px] text-muted-foreground">Sitenizde ziyaret ve talep oluştukça grafik burada görünür.</p>
      </div>
    );
  }
  const pad = { top: 12, right: 8, bottom: 26, left: 36 };
  const max = Math.max(1, ...primary.map((p) => p.value), ...(secondary ?? []).map((p) => p.value));
  const niceMax = max <= 5 ? 5 : Math.ceil(max / 5) * 5;
  const n = Math.max(primary.length - 1, 1);
  const x = (i: number) => pad.left + (i / n) * (W - pad.left - pad.right);
  const y = (v: number) => pad.top + (1 - v / niceMax) * (H - pad.top - pad.bottom);
  const line = (pts: SeriesPoint[]) => pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${y(p.value).toFixed(1)}`).join(' ');
  const area = (pts: SeriesPoint[]) => `${line(pts)} L${x(pts.length - 1).toFixed(1)},${y(0)} L${x(0).toFixed(1)},${y(0)} Z`;
  const ticks = [0, niceMax / 2, niceMax];
  const labelEvery = Math.max(1, Math.ceil(primary.length / 6));

  return (
    <figure>
      <div className="mb-3 flex flex-wrap gap-4 text-[12.5px] text-muted-foreground">
        <span className="inline-flex items-center gap-1.5">
          <span className="size-2.5 rounded-full" style={{ background: DRAW }} aria-hidden /> {primaryLabel}
        </span>
        {secondary && secondaryLabel && (
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2.5 rounded-full" style={{ background: SUN }} aria-hidden /> {secondaryLabel}
          </span>
        )}
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label={caption}>
        <title>{caption}</title>
        <desc>{`${primaryLabel}${secondaryLabel ? ` ve ${secondaryLabel}` : ''}: ${primary.length} günlük veri`}</desc>
        <defs>
          <linearGradient id="chartPrimary" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor={DRAW} stopOpacity="0.22" />
            <stop offset="1" stopColor={DRAW} stopOpacity="0" />
          </linearGradient>
        </defs>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={pad.left} x2={W - pad.right} y1={y(t)} y2={y(t)} stroke="var(--border)" strokeDasharray={t === 0 ? undefined : '3 4'} />
            <text x={pad.left - 8} y={y(t) + 4} textAnchor="end" fontSize="11" fill="var(--muted-foreground)">
              {formatNumber(Math.round(t))}
            </text>
          </g>
        ))}
        {primary.length > 1 && (
          <>
            <path d={area(primary)} fill="url(#chartPrimary)" />
            <path d={line(primary)} fill="none" stroke={DRAW} strokeWidth="2.2" strokeLinejoin="round" strokeLinecap="round" />
          </>
        )}
        {secondary && secondary.length > 1 && (
          <path d={line(secondary)} fill="none" stroke={SUN} strokeWidth="2" strokeDasharray="5 4" strokeLinejoin="round" />
        )}
        {primary.map((p, i) => (
          <g key={p.label}>
            <circle cx={x(i)} cy={y(p.value)} r="7" fill="transparent">
              <title>{`${formatShortDate(p.label)}: ${p.value} ${primaryLabel.toLocaleLowerCase('tr-TR')}${secondary ? `, ${secondary[i]?.value ?? 0} ${secondaryLabel?.toLocaleLowerCase('tr-TR')}` : ''}`}</title>
            </circle>
            {i % labelEvery === 0 && (
              <text x={x(i)} y={H - 6} textAnchor="middle" fontSize="11" fill="var(--muted-foreground)">
                {formatShortDate(p.label)}
              </text>
            )}
          </g>
        ))}
      </svg>
      <figcaption className="sr-only">{caption}</figcaption>
      <div className="sr-only">
      <table>
        <thead>
          <tr>
            <th>Gün</th>
            <th>{primaryLabel}</th>
            {secondaryLabel && <th>{secondaryLabel}</th>}
          </tr>
        </thead>
        <tbody>
          {primary.map((p, i) => (
            <tr key={p.label}>
              <td>{formatShortDate(p.label)}</td>
              <td>{p.value}</td>
              {secondary && <td>{secondary[i]?.value ?? 0}</td>}
            </tr>
          ))}
        </tbody>
      </table>
      </div>
    </figure>
  );
}

/** Yatay çubuk listesi (kaynaklar, konumlar, en çok görüntülenenler) */
export function BarList({
  items,
  emptyText = 'Bu dönemde veri yok.',
  tone = 'primary',
}: {
  items: { label: React.ReactNode; value: number; href?: string; key: string; hint?: string }[];
  emptyText?: string;
  tone?: 'primary' | 'accent';
}) {
  if (items.length === 0) return <p className="py-6 text-center text-sm text-muted-foreground">{emptyText}</p>;
  const max = Math.max(...items.map((i) => i.value), 1);
  return (
    <ul className="space-y-2.5">
      {items.map((item) => {
        const content = (
          <>
            <span
              className={cn('absolute inset-y-0 left-0 rounded-lg', tone === 'primary' ? 'bg-primary-soft' : 'bg-accent-soft')}
              style={{ width: `${Math.max(4, (item.value / max) * 100)}%` }}
              aria-hidden
            >
              {/* Değer çizgisi: ofis rengi (panelde), kart dolgusunun alt kenarında */}
              <span className="pn-bar absolute inset-x-0 bottom-0 h-[3px]" style={{ background: tone === 'primary' ? DRAW : SUN }} />
            </span>
            <span className="relative min-w-0 flex-1 truncate text-[13.5px] font-medium">{item.label}</span>
            <span className="numeric relative shrink-0 text-[13px] font-semibold text-foreground/80">{formatNumber(item.value)}</span>
          </>
        );
        return (
          <li key={item.key}>
            {item.href ? (
              <Link href={item.href} className="relative flex items-center gap-3 overflow-hidden rounded-lg px-3 py-2 hover:ring-1 hover:ring-border" title={item.hint}>
                {content}
              </Link>
            ) : (
              <div className="relative flex items-center gap-3 overflow-hidden rounded-lg px-3 py-2" title={item.hint}>
                {content}
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
