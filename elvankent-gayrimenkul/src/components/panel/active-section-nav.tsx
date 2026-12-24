'use client';

import { useEffect, useState } from 'react';
import { useT } from '#i18n';
import { PANEL_ORTAK } from '@/i18n/tr/panel/ortak';
import { cn } from '@/lib/utils';

/**
 * Uzun ayar sayfaları için yapışkan bölüm gezintisi: bağlantılar #id'ye gider (JavaScript'siz de çalışır); görünümdeki bölüm
 * aria-current="location" ile işaretlenir (IntersectionObserver). Bölüm kartları scroll-mt taşır. Hareket yok.
 */
export function ActiveSectionNav({ items, className }: { items: { id: string; label: string }[]; className?: string }) {
  const t = useT(PANEL_ORTAK);
  const [active, setActive] = useState<string | null>(null);
  useEffect(() => {
    const els = items.map((it) => document.getElementById(it.id)).filter((e): e is HTMLElement => Boolean(e));
    if (!els.length || typeof IntersectionObserver === 'undefined') return;
    const visible = new Map<string, number>();
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) visible.set(e.target.id, e.isIntersecting ? e.boundingClientRect.top : Number.POSITIVE_INFINITY);
        // Görünür bölümlerden en üstteki etkin sayılır
        const top = [...visible.entries()].filter(([, t]) => Number.isFinite(t)).sort((a, b) => a[1] - b[1])[0];
        if (top) setActive(top[0]);
      },
      { rootMargin: '-120px 0px -55% 0px', threshold: 0 },
    );
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [items]);
  if (items.length < 2) return null;
  return (
    <nav aria-label={t('sayfaBolumleri')} className={cn('pn-secnav tab-strip scrollbar-none -mx-4 mb-5 overflow-x-auto px-4 sm:mx-0 sm:px-0', className)}>
      <ul className="flex min-w-max gap-1.5">
        {items.map((it) => (
          <li key={it.id}>
            <a
              href={`#${it.id}`}
              aria-current={active === it.id ? 'location' : undefined}
              className="inline-flex min-h-11 items-center rounded-full border border-border bg-surface px-4 text-[13px] font-semibold text-muted-foreground transition-colors hover:border-border-strong hover:text-foreground sm:min-h-9"
            >
              {it.label}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
