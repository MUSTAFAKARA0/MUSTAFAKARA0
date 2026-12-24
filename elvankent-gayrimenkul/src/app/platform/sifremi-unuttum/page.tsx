import { getT } from '#i18n';
import { KONSOL_GIRIS } from '@/i18n/tr/konsol/giris';
import { GIRIS } from '@/i18n/tr/panel/giris';
import { GIRIS_SAYFASI } from '@/i18n/tr/panel/giris-sayfasi';
import { PlatformAuthCard } from '@/components/panel/platform-auth-card';
import { ResetRequestForm } from '@/components/panel/reset-request-form';
import { firstParam } from '@/lib/utils';
import { konsolBasligi, konsolDili } from '@/platform/auth/panel-dili';

export const generateMetadata = konsolBasligi(GIRIS, 'sifremiUnuttum');

/** KARAY platform şifre yenileme isteği (ofis markası kullanılmaz; bağlantı platform sayfasına döner) */
export default async function PlatformForgotPasswordPage({ searchParams }: PageProps<'/platform/sifremi-unuttum'>) {
  await konsolDili();
  const [t, g] = [getT(GIRIS_SAYFASI), getT(KONSOL_GIRIS)];
  const invalid = firstParam((await searchParams).hata) === 'gecersiz';
  return (
    <PlatformAuthCard dilDonusu="/platform/sifremi-unuttum" title={t('unuttumBaslik')} description={g('unuttumAciklama')}>
      {invalid && (
        <p role="alert" className="mb-5 rounded-xl bg-warning-soft px-3.5 py-2.5 text-sm font-medium text-warning">
          {t('baglantiGecersiz')}
        </p>
      )}
      <ResetRequestForm scope="platform" />
    </PlatformAuthCard>
  );
}
