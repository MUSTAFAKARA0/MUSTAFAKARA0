import type { Metadata } from 'next';
import NextLink from 'next/link';
import { getT } from '#i18n';
import { NotFoundView } from '@/components/common/error-view';
import { RootNotFound, rootNotFoundMetadata } from '@/components/common/root-not-found';
import SiteLink from '@/components/common/site-link';
import { GIRIS_SAYFASI } from '@/i18n/tr/panel/giris-sayfasi';
import { kok404Dili } from '@/platform/auth/kok-404-dili';
import './globals.css';

/**
 * Hiçbir rotayla eşleşmeyen adresler için 404. Uygulamanın birden fazla kök layout'u
 * olduğundan (kiracı sitesi, ofis paneli, KARAY platformu, KARAY sayfası) bu sayfa
 * kendi <html>/<body> iskeletini ve stillerini yükler. Kiracı alan adlarındaki adresler
 * proxy tarafından kiracı sitesine yönlendirildiği için orada kiracının 404'ü görünür.
 * /admin, /platform ve /karay altında hiçbir rotayla eşleşmeyen adresler (ör. /platform/yok)
 * ve /api adresleri bu sayfayı gösterir; yüzey köklerindeki not-found.tsx dosyaları
 * yalnızca eşleşen bir rotanın notFound() çağrısında kullanılır.
 *
 * Bilerek next/font kullanılmaz (sistem yazı tipi): paketleyici bu dosyanın yazı
 * tiplerini TÜM rotaların ön yükleme listesine ekliyor, KARAY yüzeyleri de kiracı
 * yazı tiplerini indiriyordu.
 *
 * Dil: kok404Dili (İngilizce panel, konsol ve karays.com/en). Dil anahtarları kapalıyken sayfa derlemede üretilir.
 */
export async function generateMetadata(): Promise<Metadata> {
  const { dil } = await kok404Dili();
  if (dil === 'tr') return rootNotFoundMetadata;
  return { ...rootNotFoundMetadata, title: getT(GIRIS_SAYFASI)('yok.sayfa') };
}

export default async function GlobalNotFound() {
  const { dil, panel } = await kok404Dili();
  const t = getT(GIRIS_SAYFASI);
  return (
    <html lang={dil}>
      <body className="min-h-dvh">
        {dil === 'tr' ? (
          <RootNotFound />
        ) : (
          <main className="flex min-h-dvh items-center">
            <NotFoundView title={t('yok.baslik')} description={t('yok.aciklama')} link={panel ? NextLink : SiteLink} />
          </main>
        )}
      </body>
    </html>
  );
}
