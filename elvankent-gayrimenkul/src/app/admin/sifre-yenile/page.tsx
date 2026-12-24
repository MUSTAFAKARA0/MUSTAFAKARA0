import { GIRIS_SAYFASI } from '@/i18n/tr/panel/giris-sayfasi';
import Link from '@/components/common/intent-link';
import { AuthCard } from '@/components/panel/auth-card';
import { PasswordForm } from '@/components/panel/password-form';
import { panelBasligi, panelT } from '@/platform/auth/panel-dili';
import { getSessionUser } from '@/platform/auth/session';

export const generateMetadata = panelBasligi(GIRIS_SAYFASI, 'yeniSifreSayfa');

export default async function ResetPasswordPage() {
  const t = await panelT(GIRIS_SAYFASI);
  const session = await getSessionUser();
  return (
    <AuthCard title={t('yeniSifreBaslik')} description={session ? session.user.email : undefined} dilDonusu="/admin/sifre-yenile">
      {session ? (
        <PasswordForm onDoneHref="/admin" />
      ) : (
        <div className="text-center text-sm leading-relaxed text-muted-foreground">
          <p>{t('yenilemeGecersiz')}</p>
          <Link href="/admin/sifremi-unuttum" className="mt-4 inline-block font-semibold text-primary-ink hover:underline">
            {t('yeniBaglanti')}
          </Link>
        </div>
      )}
    </AuthCard>
  );
}
