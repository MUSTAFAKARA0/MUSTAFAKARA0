'use client';

import { useT } from '#i18n';
import Link from '@/components/common/intent-link';
import { ArrowLeft, Printer } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { DIL_ADLARI, type Locale } from '@/i18n/cekirdek';
import { BROSUR } from '@/i18n/tr/panel/brosur';

/** `diller` yalnız belgenin dili seçilebiliyorsa verilir (page.tsx) */
export function PrintToolbar({ backHref, diller, dil }: { backHref: string; diller?: readonly Locale[]; dil?: Locale }) {
  const t = useT(BROSUR);
  return (
    <div className="sticky top-0 z-10 border-b border-border bg-surface/95 backdrop-blur print:hidden">
      <div className="mx-auto flex max-w-[210mm] items-center justify-between gap-3 px-4 py-3">
        <Button asChild variant="ghost" size="sm">
          <Link href={backHref}>
            <ArrowLeft /> {t('ilanaDon')}
          </Link>
        </Button>
        <p className="hidden text-[13px] text-muted-foreground sm:block">{t('yazdirmaNotu')}</p>
        <Button size="sm" onClick={() => window.print()}>
          <Printer /> {t('yazdir')}
        </Button>
      </div>
      {diller && (
        <nav aria-label={t('brosurDili')} className="mx-auto flex max-w-[210mm] flex-wrap items-center gap-2 px-4 pb-3 text-[13px]">
          <span aria-hidden className="text-muted-foreground">
            {t('brosurDili')}
          </span>
          {diller.map((d) => (
            <Button key={d} asChild variant={d === dil ? 'primary' : 'outline'} size="sm" className="min-h-11">
              <Link href={`?dil=${d}`} replace lang={d} aria-current={d === dil ? 'true' : undefined}>
                {DIL_ADLARI[d].ad}
              </Link>
            </Button>
          ))}
        </nav>
      )}
    </div>
  );
}
