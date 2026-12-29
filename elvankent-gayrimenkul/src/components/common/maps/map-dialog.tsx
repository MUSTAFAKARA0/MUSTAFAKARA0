'use client';

import type { ReactNode } from 'react';
import { Dialog as DialogPrimitive } from 'radix-ui';
import { X } from 'lucide-react';

/** Büyük harita: Esc kapatır, odak içeride tutulur ve kapanınca açan düğmeye döner (Radix) */
export function MapDialog({ open, onClose, onClosed, title, note, children }: { open: boolean; onClose: () => void; /** Kapandı: odağı açan düğmeye verir */ onClosed: () => void; title: string; note?: ReactNode; children: ReactNode }) {
  return (
    <DialogPrimitive.Root open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-overlay data-[state=open]:animate-fade-in" />
        <DialogPrimitive.Content
          onCloseAutoFocus={(e) => {
            // Diyalog kendi tetikleyicisi olmadan açılır; odağın döneceği yeri açan bilir
            e.preventDefault();
            onClosed();
          }}
          onEscapeKeyDown={(e) => {
            // Haritadaki ilan kartı açıksa Esc önce onu kapatır
            if ((e.target as HTMLElement | null)?.closest?.('.km-root')?.querySelector('[data-map-peek]')) e.preventDefault();
          }}
          className="fixed inset-0 z-50 flex flex-col overflow-hidden bg-surface text-foreground data-[state=open]:animate-fade-in sm:inset-5 sm:rounded-2xl"
        >
          <div className="flex min-h-14 items-center gap-3 border-b border-border py-1.5 pr-1.5 pl-4 sm:pl-5">
            <DialogPrimitive.Title className="min-w-0 flex-1 truncate font-display text-lg">{title}</DialogPrimitive.Title>
            <DialogPrimitive.Close aria-label="Haritayı kapat" className="grid size-11 shrink-0 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-surface-muted hover:text-foreground">
              <X className="size-5" aria-hidden />
            </DialogPrimitive.Close>
          </div>
          <div className="relative min-h-0 flex-1">{children}</div>
          <DialogPrimitive.Description className={note ? 'border-t border-border px-4 py-3 text-[13.5px] leading-relaxed text-muted-foreground sm:px-5' : 'sr-only'}>{note ?? title}</DialogPrimitive.Description>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
