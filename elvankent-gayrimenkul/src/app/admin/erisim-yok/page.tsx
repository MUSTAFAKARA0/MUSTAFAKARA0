import { GIRIS_SAYFASI } from '@/i18n/tr/panel/giris-sayfasi';
import { LogOut } from 'lucide-react';
import { AuthCard } from '@/components/panel/auth-card';
import { Button } from '@/components/ui/button';
import { signOut } from '@/app/actions/auth';
import { panelBasligi, panelT } from '@/platform/auth/panel-dili';

export const generateMetadata = panelBasligi(GIRIS_SAYFASI, 'erisim.sayfa');

export default async function NoAccessPage() {
  const t = await panelT(GIRIS_SAYFASI);
  return (
    <AuthCard
      title={t('erisim.baslik')}
      description={t('erisim.aciklama')}
    >
      <form action={signOut}>
        <Button type="submit" variant="outline" className="w-full">
          <LogOut /> {t('cikisYap')}
        </Button>
      </form>
    </AuthCard>
  );
}
