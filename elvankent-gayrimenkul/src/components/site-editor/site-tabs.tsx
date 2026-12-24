'use client';

import { useT } from '#i18n';
import { SITE_CUBUGU } from '@/i18n/tr/panel/site-cubugu';
import { usePathname } from 'next/navigation';
import { useEffect, useRef } from 'react';
import Link from '@/components/common/intent-link';
import { confirmLeave } from '@/components/site-editor/dirty-guard';
import { cn } from '@/lib/utils';

export interface SiteTab {
  slug: string;
  label: string;
}

/**
 * Site editörü sekmeleri (KARAY Site Kontrol Merkezi ve ofis /admin/site ortak). Etkin sekme dolgulu; yayınlanmamış değişikliği olan
 * sekmede turuncu nokta. Telefonda yatay kaydırılır (sayfa taşmaz) ve etkin sekme
 * görünür alana kaydırılır. Kaydedilmemiş form varken sekme değiştirmek onay ister.
 */
export function SiteTabs({ base, tabs, pending }: { base: string; tabs: readonly SiteTab[]; pending: string[] }) {
  const metin = useT(SITE_CUBUGU);
  const pathname = usePathname();
  const activeRef = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    activeRef.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [pathname]);
  return (
    <nav aria-label={metin('siteAyarlari')} className="tab-strip scrollbar-none -mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
      <ul className="flex min-w-max gap-1 rounded-2xl border border-border bg-surface p-1 shadow-[var(--shadow-1)]">
        {tabs.map((t) => {
          const href = t.slug ? `${base}/${t.slug}` : base;
          const active = t.slug ? pathname.startsWith(href) : pathname === base;
          const isPending = pending.includes(t.slug);
          return (
            <li key={t.slug || 'genel'}>
              <Link
                ref={active ? activeRef : undefined}
                href={href}
                onClick={(e) => confirmLeave(e, metin('cikisSorusu'))}
                aria-current={active ? 'page' : undefined}
                title={isPending ? metin('sekmeTaslak') : undefined}
                className={cn(
                  'relative inline-flex min-h-11 items-center gap-1.5 sm:min-h-10 rounded-xl px-3.5 text-[13.5px] font-semibold whitespace-nowrap transition-colors',
                  active ? 'bg-primary text-primary-fg shadow-sm' : 'text-muted-foreground hover:bg-surface-muted hover:text-foreground',
                )}
              >
                {t.label}
                {isPending && (
                  <span className={cn('size-2 rounded-full', active ? 'bg-amber-300' : 'bg-amber-500')}>
                    <span className="sr-only"> {metin('sekmeTaslakKisa')}</span>
                  </span>
                )}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
