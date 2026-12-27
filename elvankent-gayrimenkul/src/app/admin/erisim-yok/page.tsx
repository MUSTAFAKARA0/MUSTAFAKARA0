import type { Metadata } from 'next';
import { LogOut } from 'lucide-react';
import { AuthCard } from '@/components/panel/auth-card';
import { Button } from '@/components/ui/button';
import { signOut } from '@/app/actions/auth';
import { allOfficesClosed } from '@/platform/auth/no-access';
import { getMemberships } from '@/platform/auth/session';

export const metadata: Metadata = { title: 'Erişim yok' };

const CLOSED = {
  title: 'Ofisinizin hesabı kapalı',
  description: 'Üyeliğiniz duruyor, ancak bağlı olduğunuz ofisin hesabı şu anda kapalı; bu yüzden panel açılmıyor. Bilgi için ofis yöneticinizle görüşün.',
};
const UNKNOWN = {
  title: 'Aktif ofis üyeliğiniz yok',
  description: 'Hesabınız bir ofise bağlı değil, üyeliğiniz devre dışı bırakılmış ya da ofis kapatılmış olabilir. Ofis yöneticinizle görüşün.',
};

/** Yalnız kişinin kendi etkin üyelikleri okunur (ofis adı yazılmaz). Üyelik okunamazsa ya da yoksa bütün olasılıkları anlatan metin kalır. */
export default async function NoAccessPage() {
  const closed = allOfficesClosed((await getMemberships()).map((m) => m.status));
  return (
    <AuthCard {...(closed ? CLOSED : UNKNOWN)}>
      <form action={signOut}>
        <Button type="submit" variant="outline" className="w-full">
          <LogOut /> Çıkış yap
        </Button>
      </form>
    </AuthCard>
  );
}
