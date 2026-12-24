import type { Metadata } from 'next';
import { getT } from '#i18n';
import { PresentationView } from '@/components/presentation/presentation-view';
import { SunumSozluk } from '@/components/presentation/sunum-sozluk';
import { SUNUM } from '@/i18n/tr/site/sunum';
import { requireSiteTenant } from '@/site-config/load';

/**
 * P4 Akıllı Sunum · ziyaretçi sayfası kabuğu. Sunucuda ANAHTAR YOKTUR: bağlantı /s#<anahtar> biçimindedir ve parça sunucuya
 * gönderilmez. İçerik tarayıcıda /api/sunum üzerinden yüklenir; JavaScript çalıştırmayan önizleme / botlar hiçbir sunum
 * verisi görmez ve hiçbir olay üretmez. Bağlantı önizlemesinde yalnız ofis adı ve genel başlık bulunur.
 */
export async function generateMetadata({ params }: PageProps<'/t/[tenant]/s'>): Promise<Metadata> {
  await requireSiteTenant((await params).tenant);
  return {
    title: getT(SUNUM)('sayfaBasligi'),
    robots: { index: false, follow: false, nocache: true },
    referrer: 'no-referrer',
  };
}

export default async function PresentationPage({ params }: PageProps<'/t/[tenant]/s'>) {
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
