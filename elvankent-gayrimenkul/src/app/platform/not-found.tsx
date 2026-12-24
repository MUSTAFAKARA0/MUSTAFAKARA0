import NextLink from 'next/link';
import { NotFoundView } from '@/components/common/error-view';
import { GIRIS_SAYFASI } from '@/i18n/tr/panel/giris-sayfasi';
import { ceviriciSunucu } from '@/i18n/sunucu';
import { konsolDili } from '@/platform/auth/panel-dili';

const metinler = async () => ceviriciSunucu(GIRIS_SAYFASI, await konsolDili());

export async function generateMetadata() {
  return { title: (await metinler())('yok.sayfa'), robots: { index: false } };
}

/** Konsolun 404'ü: ortak görünümle (RootNotFound) aynıdır, metni konsol dilindedir. Konsol sayfaları dinamiktir; ISR'yi etkilemez. */
export default async function PlatformNotFound() {
  const t = await metinler();
  return (
    <main className="flex min-h-dvh items-center">
      <NotFoundView title={t('yok.baslik')} description={t('yok.aciklama')} link={NextLink} />
    </main>
  );
}
