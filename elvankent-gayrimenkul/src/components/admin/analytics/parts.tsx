import { getT, useLocale } from '#i18n';
import Link from '@/components/common/intent-link';
import { getFormat } from '@/hooks/use-format';
import { ANALITIK } from '@/i18n/tr/panel/analitik';
import { Info } from 'lucide-react';
import { cn } from '@/lib/utils';
import { MIN_SAMPLE, PERIOD_PRESETS, duration, pct, type Period, type Ratio, type Stat } from '@/modules/crm/analytics-period';

export { duration, pct };

/** "3 / 9" ve küçük örneklemde açıklama */
export function RatioValue({ r, className }: { r: Ratio; className?: string }) {
  const t = getT(ANALITIK);
  const { formatNumber } = getFormat();
  const text = pct(r, useLocale());
  return (
    <span className={cn('inline-flex flex-wrap items-baseline gap-x-1.5', className)}>
      {text ? (
        <span className="numeric font-semibold text-foreground">{text}</span>
      ) : (
        <span className="text-[12.5px] font-semibold text-muted-foreground" title={t('paydaYetersiz', { payda: r.den, enAz: MIN_SAMPLE })}>
          {t('yetersizVeri')}
        </span>
      )}
      <span className="numeric text-[12px] text-muted-foreground">
        {formatNumber(r.num)} / {formatNumber(r.den)}
      </span>
    </span>
  );
}

/** Erişilebilir "Nasıl hesaplanır?" açıklaması (klavye ile açılır, ekran okuyucuya özet olarak duyurulur) */
export function HowCalculated({ children, className }: { children: React.ReactNode; className?: string }) {
  const t = getT(ANALITIK);
  return (
    <details className={cn('group mt-3 text-[12.5px] text-muted-foreground', className)}>
      <summary className="inline-flex cursor-pointer list-none items-center gap-1 rounded font-semibold text-foreground/80 hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary [&::-webkit-details-marker]:hidden">
        <Info className="size-3.5" aria-hidden /> {t('nasilHesaplanir')}
      </summary>
      <div className="mt-1.5 space-y-1 leading-relaxed">{children}</div>
    </details>
  );
}

/** Metrik kartı: büyük değer, pay / payda, kısa ipucu ve hesap açıklaması */
export function MetricCard({
  label,
  value,
  sub,
  how,
  href,
  tone = 'default',
}: {
  label: string;
  value: React.ReactNode;
  sub?: React.ReactNode;
  how: React.ReactNode;
  href?: string;
  tone?: 'default' | 'warning';
}) {
  return (
    <section className="pn-card flex min-w-0 flex-col rounded-2xl border border-border bg-surface p-5 shadow-[var(--shadow-1)]" aria-label={label}>
      <h3 className="pn-k-label">{label}</h3>
      <p className={cn('pn-k-value mt-2', tone === 'warning' && '!text-warning')}>
        {href ? (
          <Link href={href} className="rounded hover:underline focus-visible:outline-offset-4">
            {value}
          </Link>
        ) : (
          value
        )}
      </p>
      {sub && <div className="mt-2 text-[12.5px] text-muted-foreground">{sub}</div>}
      <div className="mt-auto">
        <HowCalculated>{how}</HowCalculated>
      </div>
    </section>
  );
}

/** Medyan değeri; n < 5 ise "Yetersiz veri" */
export function StatValue({ s, unit }: { s: Stat; unit: 'hours' | 'days' }) {
  const t = getT(ANALITIK);
  const { formatDecimal } = getFormat();
  if (s.median === null)
    return (
      <span className="text-[1.1rem] font-semibold text-muted-foreground">
        {t('yetersizVeri')}{' '}
        <span className="text-[12px] font-normal">
          {t('orneklem', { n: s.n, enAz: MIN_SAMPLE })}
        </span>
      </span>
    );
  return <>{unit === 'hours' ? duration(s.median, t) : t('sure.gun', { sayi: formatDecimal(s.median) })}</>;
}

/**
 * Yatay çubuk listesi — eksen sıfırdan başlar, 0 değer çubuk çizmez (yanıltıcı en küçük genişlik yok). Ölçek listedeki en
 * büyük değere göredir ve başlıkta yazar.
 */
export function Bars({
  items,
  label,
  empty,
}: {
  items: { key: string; label: React.ReactNode; value: number; note?: React.ReactNode; href?: string }[];
  label: string;
  empty?: string;
}) {
  const t = getT(ANALITIK);
  const { formatNumber } = getFormat();
  const max = Math.max(0, ...items.map((i) => i.value));
  if (items.length === 0 || max === 0) return <p className="py-4 text-[13.5px] text-muted-foreground">{empty ?? t('kayitYok')}</p>;
  return (
    <ul className="space-y-3" aria-label={label}>
      {items.map((it) => {
        const w = (it.value / max) * 100;
        const row = (
          <>
            <div className="flex items-baseline justify-between gap-3 text-[13.5px]">
              <span className="min-w-0 truncate font-medium" title={typeof it.label === 'string' ? it.label : undefined}>
                {it.label}
              </span>
              <span className="numeric shrink-0 font-semibold">{formatNumber(it.value)}</span>
            </div>
            <div className="mt-1.5 h-2 w-full rounded-full bg-surface-muted" aria-hidden>
              {it.value > 0 && (
                <div className="h-2 rounded-full bg-primary transition-[width] duration-500 motion-reduce:transition-none" style={{ width: `${w}%` }} />
              )}
            </div>
            {it.note && <div className="mt-1 text-[12px] text-muted-foreground">{it.note}</div>}
          </>
        );
        return (
          <li key={it.key}>
            {it.href ? (
              <Link href={it.href} className="block rounded-lg p-1 -m-1 hover:bg-surface-muted/60 focus-visible:outline-offset-2">
                {row}
              </Link>
            ) : (
              row
            )}
          </li>
        );
      })}
    </ul>
  );
}

const todayMax = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul' }).format(new Date());

/** Dönem seçici: hazır dönemler (bağlantı) + özel aralık (GET formu); diğer parametreler korunur */
export function PeriodPicker({ period, base, keep }: { period: Period; base: string; keep: Record<string, string | undefined> }) {
  const t = getT(ANALITIK);
  const href = (n: number) => {
    const q = new URLSearchParams(Object.entries(keep).filter((e): e is [string, string] => Boolean(e[1])));
    if (n !== 30) q.set('donem', String(n));
    const qs = q.toString();
    return qs ? `${base}?${qs}` : base;
  };
  return (
    <div className="flex flex-wrap items-end gap-3">
      <div className="inline-flex rounded-xl border border-border bg-surface p-1" role="group" aria-label={t('hazirDonem')}>
        {PERIOD_PRESETS.map((n) => (
          <Link
            key={n}
            href={href(n)}
            aria-current={period.preset === n ? 'true' : undefined}
            className={cn(
              'rounded-lg px-3 py-1.5 text-[13px] font-semibold transition',
              period.preset === n ? 'bg-surface-inverse text-white' : 'text-muted-foreground hover:text-foreground',
            )}
          >
            {n === 365 ? t('birYil') : t('gun', { n })}
          </Link>
        ))}
      </div>
      <form method="get" action={base} className="flex flex-wrap items-end gap-2" aria-label={t('ozelAralik')}>
        {Object.entries(keep).map(([k, v]) => (v ? <input key={k} type="hidden" name={k} value={v} /> : null))}
        <label className="text-[12px] font-semibold text-muted-foreground">
          {t('baslangic')}
          <input
            type="date"
            name="bas"
            required
            max={period.to}
            defaultValue={period.from}
            className="mt-1 block h-9 rounded-lg border border-border bg-surface px-2 text-[13px] text-foreground"
          />
        </label>
        <label className="text-[12px] font-semibold text-muted-foreground">
          {t('bitis')}
          <input
            type="date"
            name="bit"
            required
            max={todayMax()}
            defaultValue={period.to}
            className="mt-1 block h-9 rounded-lg border border-border bg-surface px-2 text-[13px] text-foreground"
          />
        </label>
        <button type="submit" className="h-9 rounded-lg border border-border bg-surface px-3 text-[13px] font-semibold hover:bg-surface-muted">
          {t('uygula')}
        </button>
      </form>
    </div>
  );
}

export const sampleNote = () => {
  const t = getT(ANALITIK);
  return t('ornekNotu', { enAz: MIN_SAMPLE, enAz2: MIN_SAMPLE });
};
