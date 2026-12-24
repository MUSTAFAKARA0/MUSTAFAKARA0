import { GIRIS_SAYFASI } from '@/i18n/tr/panel/giris-sayfasi';
import { GIRIS } from '@/i18n/tr/panel/giris';
import { AuthCard } from '@/components/panel/auth-card';
import { firstParam } from '@/lib/utils';
import { ResetRequestForm } from '@/components/panel/reset-request-form';
import { panelBasligi, panelT } from '@/platform/auth/panel-dili';

export const generateMetadata = panelBasligi(GIRIS, 'sifremiUnuttum');

export default async function ForgotPasswordPage({ searchParams }: PageProps<'/admin/sifremi-unuttum'>) {
  const t = await panelT(GIRIS_SAYFASI);
  const invalid = firstParam((await searchParams).hata) === 'gecersiz';
  return (
    <AuthCard title={t('unuttumBaslik')} description={t('unuttumAciklama')} dilDonusu="/admin/sifremi-unuttum">
      {invalid && (
        <p role="alert" className="mb-5 rounded-xl bg-warning-soft px-3.5 py-2.5 text-sm font-medium text-warning">
          {t('baglantiGecersiz')}
        </p>
      )}
      <ResetRequestForm />
    </AuthCard>
  );
}
