'use client';

import { useEffect, useRef } from 'react';
import { CheckCircle2, type LucideIcon } from 'lucide-react';
import { useT } from '#i18n';
import { TALEP_FORMU } from '@/i18n/tr/site/talep-formu';
import { cn } from '@/lib/utils';

/**
 * Talep formu gönderildi onayı. Uzun form bu kısa kutuya dönüşünce sayfa kısalır ve telefonda onay, yapışkan üst menünün arkasında
 * (görünür alanın dışında) kalıyordu; odak da kayboluyordu. Kutu görünür alana getirilir ve odağı alır.
 */
export function FormSuccess({ message, icon: Icon = CheckCircle2, className }: { message?: string; icon?: LucideIcon; className?: string }) {
  const t = useT(TALEP_FORMU);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const box = ref.current;
    if (!box) return;
    box.focus({ preventScroll: true });
    // Üst menünün yüksekliği desene göre değişir (arama çubuklu menü telefonda ~122 px): sabit scroll-padding-top yetmiyorsa fark eklenir
    const header = document.querySelector<HTMLElement>('.site-header');
    const headerHeight = header && getComputedStyle(header).position === 'sticky' ? header.offsetHeight : 0;
    const padding = Number.parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0;
    box.style.scrollMarginTop = `${Math.max(0, headerHeight + 8 - padding)}px`;
    box.scrollIntoView({ block: 'nearest' }); // zaten görünüyorsa sayfa kaymaz
  }, []);
  return (
    <div ref={ref} role="status" tabIndex={-1} className={cn('flex flex-col items-center rounded-2xl bg-success-soft px-5 py-8 text-center outline-none', className)}>
      <Icon className="size-10 text-success" aria-hidden />
      <p className="mt-3 font-display text-xl text-foreground">{t('tesekkurler')}</p>
      <p className="mt-1.5 max-w-sm text-sm leading-relaxed text-foreground/80">{message}</p>
    </div>
  );
}
