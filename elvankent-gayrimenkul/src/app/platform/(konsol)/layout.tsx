import Link from '@/components/common/intent-link';
import Image from 'next/image';
import { ExternalLink, LogOut, SlidersHorizontal } from 'lucide-react';
import { PlatformNav } from '@/components/platform/platform-nav';
import { NavToggle } from '@/components/platform/nav-toggle';
import { PlatformMotionSelect } from '@/components/platform/motion-select';
import { PlatformWordmark } from '@/components/brand/platform-wordmark';
import emblem from '@/platform/branding/assets/karays-amblem.webp';
import { signOutPlatform } from '@/app/actions/auth';
import { PLATFORM_BRAND } from '@/platform/branding/platform-brand';
import { requireSuperAdminPage } from '@/platform/auth/session';

/**
 * KARAY süper admin konsolu: kiracılar (emlak ofisleri), abonelikler, planlar,
 * kullanıcılar ve sistem kayıtları. Erişim sunucuda doğrulanır (süper admin değilse
 * sayfa yoktur → 404); veritabanı fonksiyonları ayrıca is_super_admin() ile kontrol eder.
 *
 * Gün Işığı kabuğu (PR-4 / UI-09b): üstte sabit çubuk (logo, görünüm, hesap), solda yapışkan yan menü, sağda içerik.
 * Görünüm yalnızca `.konsol` kapsamındadır (src/app/platform/konsol.css); ofis paneli ve kiracı stilleri buraya, bu stiller onlara geçmez.
 * Bu alan hiçbir kiracının markasını taşımaz. Süper adminin bir ofiste üyeliği varsa
 * o ofisin paneline geçiş, organizasyon ayrıntı sayfasından yapılır (başlıkta değil).
 */
export default async function PlatformConsoleLayout({ children }: LayoutProps<'/platform'>) {
  const session = await requireSuperAdminPage();
  return (
    <div className="konsol" data-konsol>
      <a href="#icerik" className="k-skip">
        İçeriğe geç
      </a>
      <header className="k-top">
        <NavToggle />
        <Link href="/platform" className="k-brand" aria-label={`${PLATFORM_BRAND.name} ${PLATFORM_BRAND.consoleName}`}>
          <PlatformWordmark tone="dark" height={26} className="k-plate" />
          <span className="k-mono k-brand__tag">{PLATFORM_BRAND.consoleName}</span>
        </Link>
        <span className="k-top__sp" />
        <details className="k-pop">
          <summary className="k-ib" aria-label="Görünüm ayarları">
            <SlidersHorizontal className="size-[18px]" aria-hidden />
            <span className="k-lbl">Görünüm</span>
          </summary>
          <div className="k-pop__box" role="group" aria-label="Görünüm ayarları">
            <PlatformMotionSelect />
          </div>
        </details>
        {/* KARAY'ın kendi şirket sayfası (kiracı sitesi değil); kiracı sitesi için Web Siteleri › Siteyi gör */}
        <a href="/karay" target="_blank" rel="noopener noreferrer" className="k-ib k-ib--ext" aria-label={`${PLATFORM_BRAND.name} sitesi (yeni sekmede açılır)`}>
          <ExternalLink className="size-4" aria-hidden /> <span className="k-lbl">{PLATFORM_BRAND.name} sitesi</span>
        </a>
        <span className="k-mail">{session.user.email}</span>
        <form action={signOutPlatform}>
          <button type="submit" aria-label="Çıkış" className="k-ib">
            <LogOut className="size-4" aria-hidden /> <span className="k-lbl">Çıkış</span>
          </button>
        </form>
      </header>
      <div className="k-body">
        <aside id="k-side" className="k-side" aria-label="Platform yönetimi">
          <PlatformNav />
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
