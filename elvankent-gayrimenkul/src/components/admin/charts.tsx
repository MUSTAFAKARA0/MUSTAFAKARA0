import { useId } from 'react';
import { useT } from '#i18n';
import { useFormat } from '@/hooks/use-format';
import { GRAFIK } from '@/i18n/tr/panel/grafik';
import Link from '@/components/common/intent-link';
import { Reveal } from '@/components/motion/reveal';
import { seriesTotal, shareText, type SeriesPoint } from '@/components/admin/chart-math';
import { cn } from '@/lib/utils';

/**
 * Grafik renkleri: tasarım sisteminin seri belirteçleri. Panelde --ks-chart-1 / -3 o ofisin ana ve vurgu renginden türer
 * (--pn-c1 = draw, --pn-c3 = sun; grafik zeminlerine ≥ 3:1, panel-theme.test). Sabit palet yoktur.
 */
const DRAW = 'var(--ks-chart-1, var(--pn-draw, var(--primary)))'; // i18n-disi: CSS değeri
const SUN = 'var(--ks-chart-3, var(--pn-sun, var(--accent)))'; // i18n-disi: CSS değeri

export type { SeriesPoint };

type Pt = readonly [number, number];

/**
 * Monoton kübik eğri (Fritsch–Carlson): noktalar arasında yumuşak geçer ama hiçbir zaman veriden taşmaz
 * (sıfırın altına inmez, tepe değeri aşmaz). Bu yüzden grafik "olmayan" bir değer göstermez.
 */
function smoothPath(pts: readonly Pt[]): string {
  const n = pts.length;
  if (n === 0) return '';
  if (n === 1) return `M${pts[0][0].toFixed(1)},${pts[0][1].toFixed(1)}`;
  const dx: number[] = [];
  const m: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    dx.push(pts[i + 1][0] - pts[i][0]);
    m.push((pts[i + 1][1] - pts[i][1]) / (dx[i] || 1));
  }
  const t: number[] = [m[0]];
  for (let i = 1; i < n - 1; i++) t.push(m[i - 1] * m[i] <= 0 ? 0 : (m[i - 1] + m[i]) / 2);
  t.push(m[n - 2]);
  for (let i = 0; i < n - 1; i++) {
    if (m[i] === 0) {
      t[i] = 0;
      t[i + 1] = 0;
      continue;
    }
    const a = t[i] / m[i];
    const b = t[i + 1] / m[i];
    const s = a * a + b * b;
    if (s > 9) {
      const k = 3 / Math.sqrt(s);
      t[i] = k * a * m[i];
      t[i + 1] = k * b * m[i];
    }
  }
  let d = `M${pts[0][0].toFixed(1)},${pts[0][1].toFixed(1)}`;
  for (let i = 0; i < n - 1; i++) {
    const h = dx[i] / 3;
    d += ` C${(pts[i][0] + h).toFixed(1)},${(pts[i][1] + h * t[i]).toFixed(1)} ${(pts[i + 1][0] - h).toFixed(1)},${(pts[i + 1][1] - h * t[i + 1]).toFixed(1)} ${pts[i + 1][0].toFixed(1)},${pts[i + 1][1].toFixed(1)}`;
  }
  return d;
}


/**
 * Sunucuda çizilen alan grafiği (JavaScript gerektirmez). Ekran okuyucular
 * için aynı veriler gizli bir tabloda sunulur.
 *
 * Görünüm (16.12.2026): dönem toplamları üstte büyük sayı, yumuşak (monoton) eğri, ofis renginde solan alan,
 * son günde işaret; fareyle/dokunarak bir güne gelince o günün değerleri ince bir kılavuz çizgiyle gösterilir
 * (yalnız CSS). Çizim alanı sayfa açılışında bir kez soldan sağa açılır (GSAP, Reveal effect="wipe" when="mount");
 * "hareketi azalt"ta ve JavaScript'siz sayfada grafik baştan tam görünür.
 */
export function AreaChart({
  primary,
  secondary,
  primaryLabel,
  secondaryLabel,
  height = 220,
  caption,
  primaryTotal,
  secondaryTotal,
}: {
  primary: SeriesPoint[];
  secondary?: SeriesPoint[];
  primaryLabel: string;
  secondaryLabel?: string;
  height?: number;
  caption: string;
  /** Dönem toplamı (sunucudaki gerçek değer). null: seri toplanamaz, toplam gösterilmez. Verilmezse günlükler toplanır. */
  primaryTotal?: number | null;
  secondaryTotal?: number | null;
}) {
  const t = useT(GRAFIK);
  const { formatNumber, formatShortDate } = useFormat();
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const W = 640;
  const H = height;
  // Dürüstlük: en az 2 gün gerçek (sıfırdan büyük) veri yoksa çizgi çizilmez
  const activeDays = primary.filter((p, i) => p.value > 0 || (secondary?.[i]?.value ?? 0) > 0).length;
  if (primary.length < 2 || activeDays < 2) {
    return (
      <div role="status" className="pn-chart-empty flex flex-col items-center justify-center rounded-xl border border-dashed border-border bg-surface-muted/40 px-4 text-center" style={{ minHeight: height }}>
        <p className="text-[14.5px] font-semibold text-foreground">{t('bosBaslik')}</p>
        <p className="mt-1 max-w-xs text-[13px] text-muted-foreground">{t('bosAciklama')}</p>
      </div>
    );
  }
  const pad = { top: 16, right: 14, bottom: 28, left: 38 };
  const max = Math.max(1, ...primary.map((p) => p.value), ...(secondary ?? []).map((p) => p.value));
  const step = max <= 4 ? 1 : max <= 8 ? 2 : Math.ceil(max / 4 / 5) * 5;
  const niceMax = Math.max(step * 4, step * Math.ceil(max / step));
  const n = Math.max(primary.length - 1, 1);
  const plotW = W - pad.left - pad.right;
  const x = (i: number) => pad.left + (i / n) * plotW;
  const y = (v: number) => pad.top + (1 - v / niceMax) * (H - pad.top - pad.bottom);
  const base = y(0);
  const pPts = primary.map((p, i) => [x(i), y(p.value)] as const);
  const sPts = secondary?.map((p, i) => [x(i), y(p.value)] as const);
  const pLine = smoothPath(pPts);
  const pArea = `${pLine} L${x(primary.length - 1).toFixed(1)},${base.toFixed(1)} L${x(0).toFixed(1)},${base.toFixed(1)} Z`;
  const ticks = Array.from({ length: Math.round(niceMax / step) + 1 }, (_, i) => i * step).filter((_, i, a) => a.length <= 5 || i % 2 === 0 || i === a.length - 1);
  const labelEvery = Math.max(1, Math.ceil(primary.length / 6));
  const colW = plotW / n;
  const last = primary.length - 1;
  const lower = (s?: string) => (s ?? '').toLocaleLowerCase(t.locale);
  const pTotal = seriesTotal(primary, primaryTotal);
  const sTotal = secondary ? seriesTotal(secondary, secondaryTotal) : null;

  return (
    <figure className="pn-chart">
      <div className="mb-4 flex flex-wrap items-end gap-x-8 gap-y-3">
        <div>
          <p className="flex items-center gap-2 text-[12.5px] text-muted-foreground">
            <span className="h-[3px] w-3.5 rounded-full" style={{ background: DRAW }} aria-hidden /> {primaryLabel}
          </p>
          {pTotal !== null && <p className="pn-chart__total numeric mt-1.5 text-[1.75rem] leading-none text-foreground">{formatNumber(pTotal)}</p>}
        </div>
        {secondary && secondaryLabel && (
          <div>
            <p className="flex items-center gap-2 text-[12.5px] text-muted-foreground">
              <span className="h-0 w-3.5 border-t-2 border-dashed" style={{ borderColor: SUN }} aria-hidden /> {secondaryLabel}
            </p>
            {sTotal !== null && <p className="pn-chart__total numeric mt-1.5 text-[1.75rem] leading-none text-foreground">{formatNumber(sTotal)}</p>}
          </div>
        )}
        <p className="ml-auto text-[12px] text-muted-foreground">{t(sTotal === null && secondary ? 'sonGunTekil' : 'sonGun', { n: primary.length })}</p>
      </div>
      <Reveal effect="wipe" when="mount">
      <svg viewBox={`0 0 ${W} ${H}`} className="pn-chart__svg block h-auto w-full overflow-visible" role="img" aria-label={caption}>
        <title>{caption}</title>
        <desc>{secondaryLabel ? t('ozetIki', { ad: primaryLabel, ikinci: secondaryLabel, n: primary.length }) : t('ozet', { ad: primaryLabel, n: primary.length })}</desc>
        <defs>
          <linearGradient id={`${uid}-fill`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor={DRAW} stopOpacity="0.2" />
            <stop offset="0.7" stopColor={DRAW} stopOpacity="0.04" />
            <stop offset="1" stopColor={DRAW} stopOpacity="0" />
          </linearGradient>
        </defs>
        {ticks.map((deger) => (
          <g key={deger}>
            <line x1={pad.left} x2={W - pad.right} y1={y(deger)} y2={y(deger)} stroke="var(--border)" strokeDasharray={deger === 0 ? undefined : '2 5'} strokeLinecap="round" />
            <text x={pad.left - 10} y={y(deger) + 4} textAnchor="end" fontSize="11" fill="var(--muted-foreground)" className="numeric">
              {formatNumber(Math.round(deger))}
            </text>
          </g>
        ))}
        <g>
          <path d={pArea} fill={`url(#${uid}-fill)`} />
          {sPts && sPts.length > 1 && (
            <path d={smoothPath(sPts)} fill="none" stroke={SUN} strokeWidth="2" strokeDasharray="5 5" strokeLinecap="round" strokeLinejoin="round" />
          )}
          <path className="pn-chart__line" d={pLine} fill="none" stroke={DRAW} strokeWidth="2.4" strokeLinejoin="round" strokeLinecap="round" />
        </g>
        {/* Son gün: halkalı işaret */}
        <circle className="pn-chart__end" cx={x(last)} cy={y(primary[last].value)} r="4.5" fill="var(--surface)" stroke={DRAW} strokeWidth="2.4" />
        {primary.map((p, i) => {
          const sv = secondary?.[i]?.value;
          const tip = `${formatNumber(p.value)} ${lower(primaryLabel)}${sv !== undefined && secondaryLabel ? ` · ${formatNumber(sv)} ${lower(secondaryLabel)}` : ''}`;
          const tipW = Math.max(96, tip.length * 6.4 + 20);
          const tipX = Math.min(Math.max(x(i) - tipW / 2, pad.left), W - pad.right - tipW);
          return (
            <g key={p.label} className="pn-chart__pt">
              <rect x={x(i) - colW / 2} y={pad.top} width={colW} height={base - pad.top} fill="transparent">
                <title>{`${formatShortDate(p.label)}: ${tip}`}</title>
              </rect>
              <g className="pn-chart__tip" aria-hidden>
                <line x1={x(i)} x2={x(i)} y1={pad.top} y2={base} stroke="var(--border-strong)" strokeDasharray="2 3" />
                {sv !== undefined && sPts && <circle cx={x(i)} cy={y(sv)} r="3.5" fill="var(--surface)" stroke={SUN} strokeWidth="2" />}
                <circle cx={x(i)} cy={y(p.value)} r="4" fill={DRAW} stroke="var(--surface)" strokeWidth="2" />
                <rect x={tipX} y={pad.top - 14} width={tipW} height="24" rx="6" fill="var(--foreground)" />
                <text x={tipX + tipW / 2} y={pad.top + 2} textAnchor="middle" fontSize="11.5" fontWeight="600" fill="var(--background)" className="numeric">
                  {tip}
                </text>
              </g>
              {(i % labelEvery === 0 || i === last) && (i === last || last - i >= labelEvery) && (
                <text x={x(i)} y={H - 6} textAnchor={i === last ? 'end' : i === 0 ? 'start' : 'middle'} fontSize="11" fill="var(--muted-foreground)">
                  {formatShortDate(p.label)}
                </text>
              )}
            </g>
          );
        })}
      </svg>
      </Reveal>
      <figcaption className="sr-only">{caption}</figcaption>
      <div className="sr-only">
      <table>
        <thead>
          <tr>
            <th>{t('gun')}</th>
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

/**
 * Yatay çubuk listesi (kaynaklar, konumlar, en çok görüntülenenler).
 * Görünüm (16.12.2026): ad ve değer bir satırda, altında ince bir iz ve ofis renginde dolan çubuk; değerin yanında payı (%).
 * Okunan veri olduğu için çubuklar hareket etmez.
 */
export function BarList({
  items,
  emptyText,
  tone = 'primary',
  total,
}: {
  items: { label: React.ReactNode; value: number; href?: string; key: string; hint?: string }[];
  emptyText?: string;
  tone?: 'primary' | 'accent';
  /** Pay (%) paydası: gerçek dönem toplamı ya da liste tamsa listenin toplamı. Verilmezse yüzde gösterilmez (ilk N listesi). */
  total?: number | null;
}) {
  const t = useT(GRAFIK);
  const { formatNumber } = useFormat();
  if (items.length === 0) return <p className="py-6 text-center text-sm text-muted-foreground">{emptyText ?? t('donemBos')}</p>;
  const max = Math.max(...items.map((i) => i.value), 1);
  return (
    <ul className="pn-bars space-y-1">
      {items.map((item) => {
        const share = shareText(item.value, total, t.locale);
        const content = (
          <>
            <span className="flex items-baseline gap-3">
              <span className="min-w-0 flex-1 truncate text-[13.5px] font-medium text-foreground">{item.label}</span>
              <span className="numeric shrink-0 text-[13px] font-semibold text-foreground">{formatNumber(item.value)}</span>
              {share && <span className="numeric w-9 shrink-0 text-right text-[12px] text-muted-foreground">{share}</span>}
            </span>
            <span className="mt-1.5 block h-2 overflow-hidden rounded-full bg-surface-muted" aria-hidden>
              {/* Değer çubuğu: ofis rengi (panelde) */}
              <span
                className={cn('pn-bar block h-full rounded-full', tone === 'primary' ? 'pn-bar--draw' : 'pn-bar--sun')}
                style={{ width: `${Math.max(3, (item.value / max) * 100)}%`, background: tone === 'primary' ? DRAW : SUN }}
              />
            </span>
          </>
        );
        return (
          <li key={item.key}>
            {item.href ? (
              <Link href={item.href} className="pn-bars__row block rounded-lg px-2.5 py-2 transition-colors hover:bg-surface-muted" title={item.hint}>
                {content}
              </Link>
            ) : (
              <div className="block rounded-lg px-2.5 py-2" title={item.hint}>
                {content}
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
