import { KonsolKabugu } from '@/components/platform/konsol-kabugu';
import { PlatformWordmark } from '@/components/brand/platform-wordmark';
import { panelDiliAcik } from '@/platform/auth/panel-dili';
import { requireSuperAdminPage } from '@/platform/auth/session';

/**
 * KARAY süper admin konsolu: kiracılar (emlak ofisleri), abonelikler, planlar,
 * kullanıcılar ve sistem kayıtları. Erişim sunucuda doğrulanır (süper admin değilse
 * sayfa yoktur → 404); veritabanı fonksiyonları ayrıca is_super_admin() ile kontrol eder.
 *
 * Gün Işığı kabuğu (PR-4 / UI-09b): üstte sabit çubuk (logo, hesap), solda yapışkan yan menü, sağda içerik.
 * Görünüm yalnızca `.konsol` kapsamındadır (src/app/platform/konsol.css); ofis paneli ve kiracı stilleri buraya, bu stiller onlara geçmez.
 * Bu alan hiçbir kiracının markasını taşımaz. Süper adminin bir ofiste üyeliği varsa
 * o ofisin paneline geçiş, organizasyon ayrıntı sayfasından yapılır (başlıkta değil).
 */
export default async function PlatformConsoleLayout({ children }: LayoutProps<'/platform'>) {
  const session = await requireSuperAdminPage();
  return (
    <KonsolKabugu eposta={session.user.email} logo={<PlatformWordmark tone="dark" height={26} className="k-plate" />} dilSecimi={panelDiliAcik()}>
      {children}
    </KonsolKabugu>
  );
}
