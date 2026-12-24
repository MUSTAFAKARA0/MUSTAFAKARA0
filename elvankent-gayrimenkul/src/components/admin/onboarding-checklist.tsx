import { getT } from '#i18n';
import { KURULUM_LISTESI } from '@/i18n/tr/panel/kurulum-listesi';
import { PANEL_ORTAK } from '@/i18n/tr/panel/ortak';
import Link from '@/components/common/intent-link';
import { ArrowRight, CheckCircle2, Circle } from 'lucide-react';
import { Panel } from '@/components/panel/ui';
import { onboardingProgress, onboardingSteps, type OnboardingFlags } from '@/modules/platform/customer-status';

function ProgressRing({ percent }: { percent: number }) {
  const t = getT(PANEL_ORTAK);
  const r = 16;
  const c = 2 * Math.PI * r;
  return (
    <span className="relative inline-flex size-11 items-center justify-center" aria-hidden>
      <svg viewBox="0 0 40 40" className="size-11 -rotate-90">
        <circle cx="20" cy="20" r={r} fill="none" stroke="var(--surface-sunken)" strokeWidth="4" />
        <circle cx="20" cy="20" r={r} fill="none" stroke="var(--primary)" strokeWidth="4" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - percent / 100)} />
      </svg>
      <span className="numeric absolute text-[11px] font-bold text-foreground">{t('yuzde', { oran: percent })}</span>
    </span>
  );
}

/**
 * Ofis paneli kurulum listesi (FAZ 1). Yeni bir ofis, teknik bilgi gerektirmeden sırayla ilerler;
 * her adım ilgili mevcut ekrana gider. Bayraklar veritabanından (org_onboarding) gelir, KARAY
 * konsolundaki müşteri durumuyla aynı hesaptır. Site yayına açılıp tüm adımlar bitince gizlenir.
 */
export function OnboardingChecklist({ flags }: { flags: OnboardingFlags }) {
  const t = getT(KURULUM_LISTESI);
  const steps = onboardingSteps(flags, t);
  const progress = onboardingProgress(steps);
  if (flags.live && progress.done === progress.total) return null;
  const next = steps.find((s) => s.required && !s.done && s.href);
  return (
    <Panel
      variant="quiet"
      className="mb-6"
      actions={<span className="hidden sm:inline-flex"><ProgressRing percent={progress.percent} /></span>}
      title={
        <span className="flex items-center justify-between gap-3">
          {t('sitenizi')}
          <span className="inline-flex sm:hidden"><ProgressRing percent={progress.percent} /></span>
        </span>
      }
      description={
        progress.done === progress.total
          ? t('hepsiTamam')
          : t('ilerlemeAciklama', { biten: progress.done, toplam: progress.total })
      }
    >
      <div data-onboarding-checklist data-progress={progress.percent}>
        <div className="h-2 w-full overflow-hidden rounded-full bg-surface-muted" role="progressbar" aria-label={t('ilerleme')} aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress.percent}>
          <div className="h-full rounded-full bg-primary" style={{ width: `${progress.percent}%` }} />
        </div>
        <ol className="mt-3 grid gap-2 sm:grid-cols-2 sm:[&>li:last-child:nth-child(odd)]:col-span-2 lg:grid-cols-3 lg:[&>li:last-child:nth-child(odd)]:col-span-1">
          {steps.map((s) => {
            const body = (
              <>
                {s.done ? <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" aria-hidden /> : <Circle className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />}
                <span className="min-w-0">
                  <span className={s.done ? 'font-semibold' : 'font-semibold text-foreground'}>{s.label}</span>
                  {!s.required && <span className="text-muted-foreground"> {t('istegeBagli')}</span>}
                  <span className="block text-[12.5px] text-muted-foreground">{s.done ? t('tamam') : s.hint}</span>
                </span>
              </>
            );
            return (
              <li key={s.key} data-step={s.key} data-done={s.done}>
                {s.href && !s.done ? (
                  <Link href={s.href} className="flex h-full items-start gap-2 rounded-xl bg-surface px-3 py-2.5 text-[13.5px] shadow-[var(--shadow-1)] transition hover:shadow-[var(--shadow-2)]">
                    {body}
                  </Link>
                ) : (
                  <div className="flex h-full items-start gap-2 rounded-xl bg-surface-muted px-3 py-2.5 text-[13.5px]">{body}</div>
                )}
              </li>
            );
          })}
        </ol>
        {next && (
          <Link href={next.href!} className="mt-4 inline-flex items-center gap-1.5 text-[13.5px] font-semibold text-primary-ink hover:underline">
            {t('siradaki', { ad: next.label })} <ArrowRight className="size-4" aria-hidden />
          </Link>
        )}
      </div>
    </Panel>
  );
}
