import { getT } from '#i18n';
import { KONSOL_GIRIS } from '@/i18n/tr/konsol/giris';
import { KONSOL_KABUK } from '@/i18n/tr/konsol/kabuk';
import { redirect } from 'next/navigation';
import { PlatformAuthCard } from '@/components/panel/platform-auth-card';
import { LoginForm } from '@/components/panel/login-form';
import { konsolBasligi, konsolDili } from '@/platform/auth/panel-dili';
import { getMfaRequirement, getSessionScope, getSessionUser, mfaUrl } from '@/platform/auth/session';

export const generateMetadata = konsolBasligi(KONSOL_GIRIS, 'sayfa');

/** KARAY platform (süper admin) girişi — emlak ofisi girişinden ayrıdır */
export default async function PlatformLoginPage() {
  await konsolDili();
  const [t, k] = [getT(KONSOL_GIRIS), getT(KONSOL_KABUK)];
  const session = await getSessionUser();
  const scope = session ? await getSessionScope() : null;
  // Yalnızca platform girişinden açılmış süper admin oturumu doğrudan konsola gider
  if (session?.profile.isSuperAdmin && scope === 'platform') {
    if (await getMfaRequirement()) redirect(mfaUrl('/platform'));
    redirect('/platform');
  }
  return (
    <PlatformAuthCard dilDonusu="/platform/giris" title={k('konsolAdi')} description={t('aciklama')}>
      {session && (
        // Ofis panelinden açılmış oturum platforma geçemez: şifreyle yeniden giriş gerekir
        <p role="status" className="mb-5 rounded-xl bg-info-soft px-3.5 py-2.5 text-sm text-info">
          {t('ofisOturumu')}
        </p>
      )}
      <LoginForm next="/platform" scope="platform" />
    </PlatformAuthCard>
  );
}
