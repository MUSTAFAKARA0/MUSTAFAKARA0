'use client';

import Link from 'next/link';
import { useT } from '#i18n';
import { useCallback, useEffect, useRef, useState } from 'react';
import { PlatformWordmark } from '@/components/brand/platform-wordmark';
import { KARAY_BOLUMLERI, KARAY_MENU_EKI } from '@/components/karay/bolumler';
import { KarayDilSecici } from '@/components/karay/dil-secici';
import type { Locale } from '@/i18n/cekirdek';
import { karayAnaYol } from '@/i18n/karay-dil';
import { KARAY_MENU } from '@/i18n/tr/karay/menu';
import { PLATFORM_BRAND } from '@/platform/branding/platform-brand';

const FOCUSABLE = 'a[href],button:not([disabled]),input,textarea,[tabindex]:not([tabindex="-1"])';
/** Masaüstü menünün göründüğü genişlik (karay.css ile aynı) */
const DESKTOP_MIN = 1180;

/**
 * KARAYS sayfasının başlığı (APEX + SIGNATURE): beyaz yapışkan çubuk, logo, ürün menüsü, "Müşteri girişi" ve "Bilgi al". Dar ekranda tam ekran menü: odak tuzağı (Tab sayfada dolaşmaz), Esc kapatır ve odağı düğmeye verir, aria-modal.
 * Kiracı sitesinin başlığından tamamen ayrıdır. `dilAdresleri` yalnız İngilizce sayfa açıkken verilir (KARAY_DIL).
 */
export function KarayHeader({ dilAdresleri }: { dilAdresleri?: Record<Locale, string> }) {
  const t = useT(KARAY_MENU);
  const [open, setOpen] = useState(false);
  const burger = useRef<HTMLButtonElement>(null);
  const sheet = useRef<HTMLDivElement>(null);
  /** Menüden bir bağlantıyla çıkılınca odak düğmeye dönmez (sayfa bölüme kayar) */
  const silent = useRef(false);
  const wasOpen = useRef(false);

  const close = useCallback((restoreFocus: boolean) => {
    silent.current = !restoreFocus;
    setOpen(false);
  }, []);

  useEffect(() => {
    if (!open) {
      document.body.style.overflow = '';
      // Odak yalnızca açık menü kapanınca düğmeye döner (ilk çizimde değil)
      if (wasOpen.current && !silent.current) burger.current?.focus({ preventScroll: true });
      wasOpen.current = false;
      silent.current = false;
      return;
    }
    wasOpen.current = true;
    document.body.style.overflow = 'hidden';
    const box = sheet.current;
    const first = window.setTimeout(() => box?.querySelector<HTMLElement>('nav a')?.focus(), 40);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        close(true);
        return;
      }
      if (e.key !== 'Tab' || !box) return;
      const items = [...box.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((n) => n.offsetParent !== null || n === document.activeElement);
      if (!items.length) return;
      const a = items[0];
      const z = items[items.length - 1];
      if (e.shiftKey && document.activeElement === a) {
        e.preventDefault();
        z.focus();
      } else if (!e.shiftKey && document.activeElement === z) {
        e.preventDefault();
        a.focus();
      }
    };
    const onResize = () => {
      if (window.innerWidth >= DESKTOP_MIN) close(false);
    };
    document.addEventListener('keydown', onKey);
    window.addEventListener('resize', onResize);
    return () => {
      window.clearTimeout(first);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', onResize);
      document.body.style.overflow = '';
    };
  }, [open, close]);

  const ana = karayAnaYol(t.locale);
  const bolumler = KARAY_BOLUMLERI.map((b) => ({ href: `${ana}#${b}`, label: t(`bolum.${b}`) }));
  const links = [...bolumler, { href: `${ana}#${KARAY_MENU_EKI}`, label: t(`bolum.${KARAY_MENU_EKI}`) }];
  return (
    <>
      <header className="ky-hd">
        <div className="ky-wrap ky-hd__in">
          <Link href={ana} prefetch={false} className="ky-logo" aria-label={t('anaSayfa', { marka: PLATFORM_BRAND.name })}>
            <PlatformWordmark height={32} />
          </Link>
          <nav className="ky-nav" aria-label={t('menusu', { marka: PLATFORM_BRAND.name })}>
            <ul>
              {bolumler.map((l) => (
                <li key={l.href}>
                  <a href={l.href}>{l.label}</a>
                </li>
              ))}
            </ul>
          </nav>
          <div className="ky-hd__r">
            {dilAdresleri && <KarayDilSecici adresler={dilAdresleri} />}
            <Link href="/admin/giris" prefetch={false} className="ky-hd__login">
              {t('musteriGirisi')}
            </Link>
            <a className="ky-btn ky-btn--pri ky-btn--sm" href={`${ana}#bilgi`} data-magnetic>
              {t('bilgiAl')}
            </a>
            <button
              ref={burger}
              className="ky-burger"
              type="button"
              aria-expanded={open}
              aria-controls="ky-sheet"
              aria-label={open ? t('menuyuKapat') : t('menuyuAc')}
              onClick={() => (open ? close(true) : setOpen(true))}
            >
              <span>
                <i />
                <i />
              </span>
            </button>
          </div>
        </div>
      </header>
      <div ref={sheet} className="ky-sheet" id="ky-sheet" role="dialog" aria-modal="true" aria-label={t('menu')} hidden={!open}>
        <div className="ky-sheet__top">
          <PlatformWordmark height={32} />
          <button className="ky-sheet__close" type="button" onClick={() => close(true)}>
            {t('kapat')}
          </button>
        </div>
        <nav aria-label={t('mobilMenu', { marka: PLATFORM_BRAND.name })}>
          <ul>
            {links.map((l, i) => (
              <li key={l.href}>
                <a href={l.href} style={{ '--i': i } as React.CSSProperties} onClick={() => close(false)}>
                  {l.label}
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <div className="ky-sheet__foot">
          <a className="ky-btn ky-btn--pri" href={`${ana}#bilgi`} onClick={() => close(false)}>
            {t('bilgiAl')}
          </a>
          <Link href="/admin/giris" prefetch={false} className="ky-btn ky-btn--sec">
            {t('musteriGirisi')}
          </Link>
        </div>
      </div>
    </>
  );
}
