import Link from '@/components/common/site-link';
import { ArrowRight } from 'lucide-react';
import { cn } from '@/lib/utils';

/**
 * Bölüm başlığı (2027 yenilemesi): üstte ince çizgi, solda etiket + başlık, sağda açıklama ve eylem. Kapsayıcı
 * sorgusuyla yerleşir: geniş alanda iki sütun, dar alanda (telefon, yan sütun) alt alta. Temalar .section-heading
 * kancasıyla çizgiyi ve hizalamayı kendi diline göre değiştirir.
 */
export function SectionHeading({
  eyebrow,
  title,
  description,
  action,
  className,
  id,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  action?: { href: string; label: string };
  className?: string;
  id?: string;
}) {
  const aside = Boolean(description || action);
  return (
    <div className={cn('@container', className)}>
      <div className={cn('section-heading grid gap-5 border-t border-border pt-6 sm:pt-8', aside && '@3xl:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] @3xl:items-end @3xl:gap-14')}>
        <div className="min-w-0">
          {eyebrow && <p className="eyebrow eyebrow-line">{eyebrow}</p>}
          <h2 id={id} className={cn('font-display text-display-lg text-balance text-foreground', eyebrow && 'mt-3')}>
            {title}
          </h2>
        </div>
        {aside && (
          <div className={cn('flex min-w-0 flex-col items-start gap-4 @3xl:pb-1', !description && '@3xl:items-end')}>
            {description && <p className="max-w-xl text-[16px] leading-relaxed text-pretty text-muted-foreground">{description}</p>}
            {action && (
              <Link
                href={action.href}
                className="section-action group inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full border border-border-strong px-5 text-[15px] font-semibold text-foreground transition-colors hover:border-foreground hover:bg-foreground hover:text-surface"
              >
                {action.label}
                <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5 motion-reduce:group-hover:translate-x-0" aria-hidden />
              </Link>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
