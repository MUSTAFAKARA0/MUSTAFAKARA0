'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { PlatformWordmark } from '@/components/brand/platform-wordmark';
import { KARAY_SECTIONS, KARAY_SHEET_EXTRA } from '@/components/karay/content';
import { Soon } from '@/components/karay/soon';
import { KARAY_LEADS_OPEN } from '@/modules/karay/availability';
import { PLATFORM_BRAND } from '@/platform/branding/platform-brand';

const FOCUSABLE = 'a[href],button:not([disabled]),input,textarea,[tabindex]:not([tabindex="-1"])';
/** Masaüstü menünün göründüğü genişlik (karay.css ile aynı) */
const DESKTOP_MIN = 1180;

/**
 * KARAYS sayfasının başlığı (APEX + SIGNATURE): beyaz yapışkan çubuk, logo, ürün menüsü, "Müşteri girişi" ve "Bilgi al" (başvuru kapalıyken "Yakında" etiketi). Dar ekranda tam ekran menü: odak tuzağı (Tab sayfada dolaşmaz), Esc kapatır ve odağı düğmeye verir, aria-modal.
 * Kiracı sitesinin başlığından tamamen ayrıdır.
 */
export function KarayHeader() {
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

  const links = [...KARAY_SECTIONS, KARAY_SHEET_EXTRA];
  return (
    <>
      <header className="ky-hd">
        <div className="ky-wrap ky-hd__in">
          <Link href="/karay" prefetch={false} className="ky-logo" aria-label={`${PLATFORM_BRAND.name} ana sayfa`}>
            <PlatformWordmark height={32} />
          </Link>
          <nav className="ky-nav" aria-label={`${PLATFORM_BRAND.name} menüsü`}>
            <ul>
              {KARAY_SECTIONS.map((l) => (
                <li key={l.href}>
                  <a href={l.href}>{l.label}</a>
                </li>
              ))}
            </ul>
          </nav>
          <div className="ky-hd__r">
            <Link href="/admin/giris" prefetch={false} className="ky-hd__login">
              Müşteri girişi
            </Link>
            {KARAY_LEADS_OPEN ? (
              <a className="ky-btn ky-btn--pri ky-btn--sm" href="/karay#bilgi" data-magnetic>
                Bilgi al
              </a>
            ) : (
              <Soon what="Başvuru" />
            )}
            <button
              ref={burger}
              className="ky-burger"
              type="button"
              aria-expanded={open}
              aria-controls="ky-sheet"
              aria-label={open ? 'Menüyü kapat' : 'Menüyü aç'}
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
      <div ref={sheet} className="ky-sheet" id="ky-sheet" role="dialog" aria-modal="true" aria-label="Menü" hidden={!open}>
        <div className="ky-sheet__top">
          <PlatformWordmark height={32} />
          <button className="ky-sheet__close" type="button" onClick={() => close(true)}>
            Kapat
          </button>
        </div>
        <nav aria-label={`${PLATFORM_BRAND.name} mobil menü`}>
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
          {KARAY_LEADS_OPEN && (
            <a className="ky-btn ky-btn--pri" href="/karay#bilgi" onClick={() => close(false)}>
              Bilgi al
            </a>
          )}
          <Link href="/admin/giris" prefetch={false} className="ky-btn ky-btn--sec">
            Müşteri girişi
          </Link>
        </div>
      </div>
    </>
  );
}
