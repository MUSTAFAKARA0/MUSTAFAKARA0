import type { Metadata } from 'next';
import { getT } from '#i18n';
import { PresentationView } from '@/components/presentation/presentation-view';
import { SunumSozluk } from '@/components/presentation/sunum-sozluk';
import { SUNUM } from '@/i18n/tr/site/sunum';
import { requireSiteTenant } from '@/site-config/load';

/**
 * Eski biçimli sunum bağlantısı (/koleksiyon/<anahtar>). Daha önce paylaşılmış bağlantılar çalışmaya devam eder; ancak
 * uygulama kodu anahtarı İŞLEMEZ (okumaz, sorgulamaz, yönlendirme başlığına yazmaz): tarayıcı adresi /s#<anahtar>'a çevirir ve akış
 * yeni biçimle sürer. Yeni bağlantılar doğrudan /s#<anahtar> olarak üretilir.
 * Sınır: eski biçimde anahtar isteğin adres yolundadır; ilk istekte barındırma katmanının erişim günlüğüne girmesi önlenemez
 * (bağlantı öyle paylaşılmıştı). Bu yüzden eski bağlantılar süreyle sınırlıdır ve yenisi üretilebilir.
 */
export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: PageProps<'/t/[tenant]/koleksiyon/[token]'>): Promise<Metadata> {
  await requireSiteTenant((await params).tenant);
  return {
    title: getT(SUNUM)('sayfaBasligi'),
    robots: { index: false, follow: false, nocache: true },
    referrer: 'no-referrer',
  };
}

export default async function LegacyCollectionPage({ params }: PageProps<'/t/[tenant]/koleksiyon/[token]'>) {
  const { tenant: key } = await params;
  await requireSiteTenant(key);
  const t = getT(SUNUM);
  return (
    <SunumSozluk>
      <PresentationView />
      <noscript>
        <p className="container-page py-16 text-center text-muted-foreground">{t('javascript')}</p>
      </noscript>
    </SunumSozluk>
  );
}
