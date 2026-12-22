'use client';

import { useEffect, useRef } from 'react';
import { CheckCircle2, type LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';

/**
 * Talep formu gönderildi onayı. Uzun form bu kısa kutuya dönüşünce sayfa kısalır ve telefonda onay, yapışkan üst menünün arkasında
 * (görünür alanın dışında) kalıyordu; odak da kayboluyordu. Kutu görünür alana getirilir ve odağı alır.
 */
export function FormSuccess({ message, icon: Icon = CheckCircle2, className }: { message?: string; icon?: LucideIcon; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.focus({ preventScroll: true });
    // Zaten görünüyorsa sayfa kaymaz; üst menü payı html scroll-padding-top'tan gelir (globals.css)
    ref.current?.scrollIntoView({ block: 'nearest' });
  }, []);
  return (
    <div ref={ref} role="status" tabIndex={-1} className={cn('flex flex-col items-center rounded-2xl bg-success-soft px-5 py-8 text-center outline-none', className)}>
      <Icon className="size-10 text-success" aria-hidden />
      <p className="mt-3 font-display text-xl text-foreground">Teşekkürler!</p>
      <p className="mt-1.5 max-w-sm text-sm leading-relaxed text-foreground/80">{message}</p>
    </div>
  );
}
