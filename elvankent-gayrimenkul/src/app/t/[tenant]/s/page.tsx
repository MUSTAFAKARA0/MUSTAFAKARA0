import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { PresentationView } from '@/components/presentation/presentation-view';
import { openSiteTenant } from '@/site-config/load';

/**
 * P4 Akıllı Sunum · ziyaretçi sayfası kabuğu. Sunucuda ANAHTAR YOKTUR: bağlantı /s#<anahtar> biçimindedir ve parça sunucuya
 * gönderilmez. İçerik tarayıcıda /api/sunum üzerinden yüklenir; JavaScript çalıştırmayan önizleme / botlar hiçbir sunum
 * verisi görmez ve hiçbir olay üretmez. Bağlantı önizlemesinde yalnız ofis adı ve genel başlık bulunur.
 */
export const metadata: Metadata = {
  title: 'Size özel ilan seçkisi',
  robots: { index: false, follow: false, nocache: true },
  referrer: 'no-referrer',
};

export default async function PresentationPage({ params }: PageProps<'/t/[tenant]/s'>) {
  const { tenant: key } = await params;
  const tenant = await openSiteTenant(key);
  if (!tenant) return null;
  if (tenant.siteOnly) notFound();
  return (
    <>
      <PresentationView />
      <noscript>
        <p className="container-page py-16 text-center text-muted-foreground">Sunumu görmek için tarayıcınızda JavaScript açık olmalıdır.</p>
      </noscript>
    </>
  );
}
