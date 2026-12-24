import NextLink from 'next/link';
import { NotFoundView } from '@/components/common/error-view';
import { GIRIS_SAYFASI } from '@/i18n/tr/panel/giris-sayfasi';
import { panelT } from '@/platform/auth/panel-dili';

export async function generateMetadata() {
  return { title: (await panelT(GIRIS_SAYFASI))('yok.sayfa'), robots: { index: false } };
}

/** Panelin 404'ü: ortak görünümle (RootNotFound) aynıdır, metni panel dilindedir. Panel sayfaları dinamiktir; ISR'yi etkilemez. */
export default async function AdminNotFound() {
  const t = await panelT(GIRIS_SAYFASI);
  return (
    <main className="flex min-h-dvh items-center">
      <NotFoundView title={t('yok.baslik')} description={t('yok.aciklama')} link={NextLink} />
    </main>
  );
}
