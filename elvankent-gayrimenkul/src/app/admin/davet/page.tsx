import { GIRIS_SAYFASI } from '@/i18n/tr/panel/giris-sayfasi';
import { AuthCard } from '@/components/panel/auth-card';
import { ActivationForm } from '@/components/panel/activation-form';
import { panelBasligi, panelT } from '@/platform/auth/panel-dili';

export const generateMetadata = panelBasligi(GIRIS_SAYFASI, 'davet.sayfa', { referrer: 'no-referrer' });

/**
 * Davet bağlantısı (P0.4): /admin/davet#t=<token>. Token URL parçasında olduğu için sunucu bu
 * sayfayı tokensız işler; form tokenı tarayıcıda okuyup sunucu işlemine gönderir.
 */
export default async function InvitationPage() {
  const t = await panelT(GIRIS_SAYFASI);
  return (
    <AuthCard title={t('davet.sayfa')} description={t('davet.aciklama')}>
      <ActivationForm />
    </AuthCard>
  );
}
