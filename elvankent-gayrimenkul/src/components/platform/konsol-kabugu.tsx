'use client';

import { useT } from '#i18n';
import { KONSOL_KABUK } from '@/i18n/tr/konsol/kabuk';
import { konsolYoluCevrildi } from '@/i18n/konsol-yollari';
import Link from '@/components/common/intent-link';
import Image from 'next/image';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { ExternalLink, LogOut } from 'lucide-react';
import { KonsolDilSecimi } from '@/components/panel/konsol-dil-secimi';
import { PlatformNav } from '@/components/platform/platform-nav';
import { NavToggle } from '@/components/platform/nav-toggle';
import emblem from '@/platform/branding/assets/karays-amblem.webp';
import { signOutPlatform } from '@/app/actions/auth';
import { PLATFORM_BRAND } from '@/platform/branding/platform-brand';

/**
 * Konsol kabuğu: üst çubuk, yan menü, içerik alanı (app/platform/(konsol)/layout.tsx). İstemci bileşenidir: düzen gezinmede
 * yeniden çalışmaz, kabuğun dili ise bulunulan ekrana bağlıdır (KonsolDil). `logo` sunucuda çizilir. Dil seçici yalnız çevrilmiş
 * ekranda görünür (`dilSecimi`: PANEL_DIL açık).
 */
export function KonsolKabugu({ eposta, logo, dilSecimi = false, children }: { eposta?: string; logo: ReactNode; dilSecimi?: boolean; children: ReactNode }) {
  const t = useT(KONSOL_KABUK);
  const yol = usePathname();
  return (
    <div className="konsol" data-konsol>
      <a href="#icerik" className="k-skip">
        {t('icerigeGec')}
      </a>
      <header className="k-top">
        <NavToggle />
        <Link href="/platform" className="k-brand" aria-label={`${PLATFORM_BRAND.name} ${t('konsolAdi')}`}>
          {logo}
          <span className="k-mono k-brand__tag">{t('konsolAdi')}</span>
        </Link>
        <span className="k-top__sp" />
        {/* KARAY'ın kendi şirket sayfası (kiracı sitesi değil); kiracı sitesi için Web Siteleri › Siteyi gör */}
        <a href="/karay" target="_blank" rel="noopener noreferrer" className="k-ib k-ib--ext" aria-label={t('siteYeniSekme', { marka: PLATFORM_BRAND.name })}>
          <ExternalLink className="size-4" aria-hidden /> <span className="k-lbl">{t('site', { marka: PLATFORM_BRAND.name })}</span>
        </a>
        <span className="k-mail">{eposta}</span>
        <form action={signOutPlatform}>
          <button type="submit" aria-label={t('cikis')} className="k-ib">
            <LogOut className="size-4" aria-hidden /> <span className="k-lbl">{t('cikis')}</span>
          </button>
        </form>
      </header>
      <div className="k-body">
        <aside id="k-side" className="k-side" aria-label={t('konsolAdi')}>
          <PlatformNav />
          {dilSecimi && konsolYoluCevrildi(yol) && <KonsolDilSecimi don={yol} className="mt-4 px-2" />}
          <div className="k-side__foot">
            <Image src={emblem} alt="" width={28} height={30} sizes="28px" className="k-side__emb" />
            <span>
              {PLATFORM_BRAND.name}
              <br />
              {PLATFORM_BRAND.product}
            </span>
          </div>
        </aside>
        <main id="icerik" className="k-main">
          {children}
        </main>
      </div>
    </div>
  );
}
