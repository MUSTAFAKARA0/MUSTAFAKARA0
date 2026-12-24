import { GIRIS_SAYFASI } from '@/i18n/tr/panel/giris-sayfasi';
import { DEFAULT_ADMIN_LANDING } from '@/platform/auth/landing';
import { redirect } from 'next/navigation';
import { AuthCard } from '@/components/panel/auth-card';
import { firstParam } from '@/lib/utils';
import { panelBasligi, panelT } from '@/platform/auth/panel-dili';
import { getMfaRequirement, getOrgContext, getSessionScope, getSessionUser, mfaUrl, PASSWORD_CHANGE_PATH } from '@/platform/auth/session';
import { LoginForm } from '@/components/panel/login-form';

export const generateMetadata = panelBasligi(GIRIS_SAYFASI, 'girisBaslik');

/** Yalnızca ofis paneli adreslerine dönülür (platforma asla; açık yönlendirme yok) */
function safeNext(value: string | undefined): string {
  if (!value || value.startsWith('//') || value.includes('\\')) return DEFAULT_ADMIN_LANDING;
  return /^\/admin(\/|\?|$)/.test(value) && !value.startsWith('/admin/giris') ? value : DEFAULT_ADMIN_LANDING;
}

export default async function LoginPage({ searchParams }: PageProps<'/admin/giris'>) {
  const t = await panelT(GIRIS_SAYFASI);
  const session = await getSessionUser();
  const next = firstParam((await searchParams).next);
  const platformSession = session ? (await getSessionScope()) === 'platform' : false;
  // Şifre doğru girilmiş, iki adımlı doğrulama bekleniyor (yalnızca ofis oturumu)
  if (session && !platformSession && (await getMfaRequirement())) redirect(mfaUrl(safeNext(next)));
  // G-SEC-11: şifre değişikliği bekleyen oturum (ör. kurtarma bağlantısıyla girilmiş) → şifre ekranı
  if (session && !platformSession && session.profile.passwordChangeRequired) redirect(PASSWORD_CHANGE_PATH);
  // Açık ofis oturumu → panel. Platform oturumu ofis paneline geçemez: ofis hesabıyla giriş gerekir.
  if (session && !platformSession && (await getOrgContext())) redirect(safeNext(next));
  return (
    <AuthCard title={t('yonetimPaneli')} description={t('girisAciklama')} dilDonusu={next ? `/admin/giris?next=${encodeURIComponent(safeNext(next))}` : '/admin/giris'}>
      {platformSession && (
        <p role="status" className="mb-5 rounded-xl bg-info-soft px-3.5 py-2.5 text-sm text-info">
          {t('ayriGiris')}
        </p>
      )}
      <LoginForm next={next ? safeNext(next) : undefined} />
    </AuthCard>
  );
}
