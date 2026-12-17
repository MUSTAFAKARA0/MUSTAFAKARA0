import Link from '@/components/common/intent-link';
import Image from 'next/image';
import { ExternalLink, LogOut } from 'lucide-react';
import { PlatformNav } from '@/components/platform/platform-nav';
import { NavToggle } from '@/components/platform/nav-toggle';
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
 * Kabuk (APEX + SIGNATURE, 2027): lacivert "L" çerçeve (üstte sabit çubuk: logo, hesap; solda yapışkan yan menü) ve bu çerçevenin
 * içine oturan açık çalışma alanı. Görünüm yalnızca `.konsol` kapsamındadır (src/app/platform/konsol.css); ofis paneli ve kiracı
 * stilleri buraya, bu stiller onlara geçmez.
 * Bu alan hiçbir kiracının markasını taşımaz. Süper adminin bir ofiste üyeliği varsa
 * o ofisin paneline geçiş, organizasyon ayrıntı sayfasından yapılır (başlıkta değil).
 */
export default async function PlatformConsoleLayout({ children }: LayoutProps<'/platform'>) {
  const session = await requireSuperAdminPage();
  const email = session.user.email ?? '';
  return (
    <div className="konsol" data-konsol>
      <a href="#icerik" className="k-skip">
        İçeriğe geç
      </a>
      <header className="k-top">
        <NavToggle />
        <Link href="/platform" className="k-brand" aria-label={`${PLATFORM_BRAND.name} ${PLATFORM_BRAND.consoleName}`}>
          <PlatformWordmark tone="dark" height={24} className="k-plate" />
          <span className="k-brand__tag">{PLATFORM_BRAND.consoleName}</span>
        </Link>
        <span className="k-top__sp" />
        {/* KARAY'ın kendi şirket sayfası (kiracı sitesi değil); kiracı sitesi için Web Siteleri › Siteyi gör */}
        <a href="/karay" target="_blank" rel="noopener noreferrer" className="k-ib k-ib--ext" aria-label={`${PLATFORM_BRAND.name} sitesi (yeni sekmede açılır)`}>
          <ExternalLink className="size-4" aria-hidden /> <span className="k-lbl">{PLATFORM_BRAND.name} sitesi</span>
        </a>
        <span className="k-user">
          <span className="k-avatar" aria-hidden>
            {email.slice(0, 1).toLocaleUpperCase('tr-TR')}
          </span>
          <span className="k-mail">{email}</span>
        </span>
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
              <b>{PLATFORM_BRAND.name}</b>
              {PLATFORM_BRAND.product}
            </span>
          </div>
        </aside>
        <main id="icerik" className="k-main">
          <div className="k-sheet">{children}</div>
        </main>
      </div>
    </div>
  );
}
