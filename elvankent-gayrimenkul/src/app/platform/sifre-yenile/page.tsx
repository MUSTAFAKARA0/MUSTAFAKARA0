import { getT } from '#i18n';
import { KONSOL_GIRIS } from '@/i18n/tr/konsol/giris';
import { GIRIS_SAYFASI } from '@/i18n/tr/panel/giris-sayfasi';
import Link from '@/components/common/intent-link';
import { PlatformAuthCard } from '@/components/panel/platform-auth-card';
import { PasswordForm } from '@/components/panel/password-form';
import { konsolBasligi, konsolDili } from '@/platform/auth/panel-dili';
import { getSessionUser } from '@/platform/auth/session';

export const generateMetadata = konsolBasligi(GIRIS_SAYFASI, 'yeniSifreSayfa');

/**
 * KARAY platform şifre yenileme. Bağlantıyla açılan oturum platform konsoluna erişim VERMEZ;
 * yeni şifre belirlendikten sonra platform girişinden (şifreyle) giriş yapılır.
 */
export default async function PlatformResetPasswordPage() {
  await konsolDili();
  const [t, g] = [getT(GIRIS_SAYFASI), getT(KONSOL_GIRIS)];
  const session = await getSessionUser();
  return (
    <PlatformAuthCard dilDonusu="/platform/sifre-yenile" title={t('yeniSifreBaslik')} description={session ? session.user.email : undefined}>
      {session ? (
        <PasswordForm onDoneHref="/platform/giris" onDoneLabel={g('giriseGit')} />
      ) : (
        <div className="text-center text-sm leading-relaxed text-muted-foreground">
          <p>{t('yenilemeGecersiz')}</p>
          <Link href="/platform/sifremi-unuttum" className="mt-4 inline-block font-semibold text-primary-ink hover:underline">
            {t('yeniBaglanti')}
          </Link>
        </div>
      )}
    </PlatformAuthCard>
  );
}
