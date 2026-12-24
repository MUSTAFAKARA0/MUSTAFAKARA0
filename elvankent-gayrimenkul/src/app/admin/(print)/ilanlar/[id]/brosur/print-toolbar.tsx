'use client';

import { useT } from '#i18n';
import Link from '@/components/common/intent-link';
import { ArrowLeft, Printer } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { BROSUR } from '@/i18n/tr/panel/brosur';

export function PrintToolbar({ backHref }: { backHref: string }) {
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
    </div>
  );
}
