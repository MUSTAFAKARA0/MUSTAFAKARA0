'use client';

import { useT } from '#i18n';
import { KONSOL_KABUK } from '@/i18n/tr/konsol/kabuk';
import { useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { Menu, X } from 'lucide-react';

/**
 * Dar ekranda yan menüyü açan düğme ve karartma. Durum, konsol kökündeki `data-nav-open` özniteliğindedir (CSS buna bağlı);
 * sayfa değişince ve Esc ile kapanır. Geniş ekranda düğme görünmez, menü hep açıktır.
 * Açıkken odak çekmecede tutulur (ilk bağlantıya odaklanır, Tab düğme + çekmece içinde döner, içerik `inert`);
 * kapanınca odak menü düğmesine döner.
 */
export function NavToggle() {
  const t = useT(KONSOL_KABUK);
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const [prevPath, setPrevPath] = useState(pathname);
  if (prevPath !== pathname) {
    setPrevPath(pathname);
    setOpen(false);
  }
  const burgerRef = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);
  useEffect(() => {
    const root = document.querySelector('[data-konsol]');
    if (!root) return;
    const main = root.querySelector<HTMLElement>('.k-main');
    if (open) root.setAttribute('data-nav-open', '');
    else root.removeAttribute('data-nav-open');
    if (!open) {
      main?.removeAttribute('inert');
      if (wasOpen.current) burgerRef.current?.focus();
      wasOpen.current = false;
      return;
    }
    wasOpen.current = true;
    main?.setAttribute('inert', '');
    const side = document.getElementById('k-side');
    const focusables = () => [burgerRef.current, ...Array.from(side?.querySelectorAll<HTMLElement>('a[href], button:not([disabled])') ?? [])].filter(Boolean) as HTMLElement[];
    const raf = requestAnimationFrame(() => focusables()[1]?.focus());
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        return;
      }
      if (e.key !== 'Tab') return;
      const list = focusables();
      if (list.length === 0) return;
      // Tab sırası her zaman düğme → çekmece bağlantıları → düğme döngüsünde (DOM sırası araya üst çubuğu sokmasın)
      e.preventDefault();
      const i = list.indexOf(document.activeElement as HTMLElement);
      const next = e.shiftKey ? (i <= 0 ? list.length - 1 : i - 1) : (i === -1 || i === list.length - 1 ? 0 : i + 1);
      list[next].focus();
    };
    document.addEventListener('keydown', onKey);
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener('keydown', onKey);
      main?.removeAttribute('inert');
    };
  }, [open]);
  return (
    <>
      <button ref={burgerRef} type="button" className="k-ib k-burger" aria-expanded={open} aria-controls="k-side" aria-label={open ? t('menuyuKapat') : t('menuyuAc')} onClick={() => setOpen((v) => !v)}>
        {open ? <X className="size-5" aria-hidden /> : <Menu className="size-5" aria-hidden />}
      </button>
      {open && <button type="button" tabIndex={-1} aria-hidden className="k-scrim" onClick={() => setOpen(false)} />}
    </>
  );
}
