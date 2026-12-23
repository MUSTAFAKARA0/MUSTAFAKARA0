'use client';

import NextLink from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { useLocale, useT } from '#i18n';
import { kayitliDileGecis } from '@/components/layout/dil-hatirla';
import { DIL_ADLARI, type Locale } from '@/i18n/cekirdek';
import { DIL } from '@/i18n/tr/site/dil';
import { dildekiYol } from '@/i18n/yol';
import { al, birak, DIL_OLAYI } from '@/lib/form-tasima';
import { cn } from '@/lib/utils';
import { stripTenantPrefix } from '@/platform/tenant/public-path';

/** Yalnız ziyaretçinin kendi tarayıcısında; yalnız dil seçici tıklanınca yazılır (çerez değil, sunucuya gitmez) */
export const DIL_KAYDI = 'eg:dil';

// Belge başına bir kez: kayıtlı dile geçiş yalnız dışarıdan ilk girişte denenir
let ilkGiris = true;
// Dil değişince ağaç yeniden kurulur; klavye odağı yeni seçicide sürer (bellekte, form-tasima)
const ODAK = 'dil-secici-odak';

function kayitliDil(): string | null {
  try {
    return window.localStorage.getItem(DIL_KAYDI);
  } catch {
    return null; // depolama kapalı
  }
}

/**
 * Dil seçici: "TR | EN" (üst çubuk) ya da "Türkçe / English" (menünün ilk öğesi). Bağlantıdır: JS'siz ve klavyeyle çalışır,
 * aynı sayfanın karşılığına gider; sorgu (filtreler), '#' ve doldurulmuş form alanları korunur. Bayrak kullanılmaz.
 * İkiden az dil varsa sunucu hiç çizmez (site-header).
 */
export function DilSecici({ diller, yer, className }: { diller: readonly Locale[]; yer: 'cubuk' | 'menu'; className?: string }) {
  const t = useT(DIL);
  const locale = useLocale();
  const router = useRouter();
  const path = stripTenantPrefix(usePathname());
  const secili = useRef<HTMLAnchorElement>(null);
  // Sorgu ve '#' sunucuda bilinmez (ISR); bağlantıya dokunulmadan hemen önce eklenir (yeni sekmede aç dahil)
  const [ek, setEk] = useState('');
  const tazele = () => setEk(window.location.search + window.location.hash);

  useEffect(() => {
    if (yer !== 'cubuk') return;
    if (al(ODAK)) secili.current?.focus({ preventScroll: true });
    if (!ilkGiris) return;
    ilkGiris = false;
    const gezinme = (performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined)?.type;
    const hedef = kayitliDileGecis({ kayit: kayitliDil(), locale, diller, path, referrer: document.referrer, origin: window.location.origin, gezinme });
    if (hedef) router.replace(hedef + window.location.search + window.location.hash);
  }, [yer, locale, diller, path, router]);

  function sec(e: React.MouseEvent<HTMLAnchorElement>, dil: Locale) {
    // Yeni sekme / pencere: bu sayfa ve kayıt değişmez
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    try {
      window.localStorage.setItem(DIL_KAYDI, dil);
    } catch {
      // depolama kapalı: dil yine değişir, yalnız hatırlanmaz
    }
    if (dil === locale) return;
    window.dispatchEvent(new Event(DIL_OLAYI));
    birak(ODAK, true);
    router.push(dildekiYol(dil, path) + window.location.search + window.location.hash, { scroll: false });
  }

  return (
    <nav aria-label={t('dilSecimi')} className={className}>
      <ul className={cn('flex items-center', yer === 'menu' && 'gap-2')}>
        {diller.map((dil, i) => {
          const etkin = dil === locale;
          return (
            <li key={dil} className={cn('flex items-center', yer === 'menu' && 'flex-1')}>
              {yer === 'cubuk' && i > 0 && <span className="h-4 w-px bg-border-strong" aria-hidden />}
              <NextLink
                ref={etkin ? secili : undefined}
                href={dildekiYol(dil, path) + ek}
                prefetch={false}
                lang={dil}
                hrefLang={dil}
                aria-current={etkin ? 'true' : undefined}
                onPointerDown={tazele}
                onFocus={tazele}
                onClick={(e) => sec(e, dil)}
                className={cn(
                  'inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl transition-colors',
                  yer === 'cubuk' && 'text-[13.5px] tracking-wide hover:bg-surface-muted',
                  yer === 'cubuk' && (etkin ? 'font-bold text-foreground underline decoration-primary decoration-2 underline-offset-[6px]' : 'font-medium text-foreground/75 hover:text-foreground'),
                  yer === 'menu' && 'w-full border px-3 text-[15px]',
                  yer === 'menu' && (etkin ? 'border-primary bg-primary-soft font-semibold text-primary-ink' : 'border-border font-medium text-foreground hover:bg-surface-muted'),
                )}
              >
                {yer === 'cubuk' ? (
                  <>
                    {DIL_ADLARI[dil].kisa}
                    <span className="sr-only"> {DIL_ADLARI[dil].ad}</span>
                  </>
                ) : (
                  DIL_ADLARI[dil].ad
                )}
              </NextLink>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
