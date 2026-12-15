import type { Metadata } from 'next';
import { PresentationView } from '@/components/presentation/presentation-view';
import { requireSiteTenant } from '@/site-config/load';

/**
 * Eski biçimli sunum bağlantısı (/koleksiyon/<anahtar>). Daha önce paylaşılmış bağlantılar çalışmaya devam eder; ancak
 * sunucu anahtarı İŞLEMEZ (okumaz, sorgulamaz, yönlendirme başlığına yazmaz): tarayıcı adresi /s#<anahtar>'a çevirir ve akış
 * yeni biçimle sürer. Yeni bağlantılar doğrudan /s#<anahtar> olarak üretilir.
 */
export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Size özel ilan seçkisi',
  robots: { index: false, follow: false, nocache: true },
  referrer: 'no-referrer',
};

export default async function LegacyCollectionPage({ params }: PageProps<'/t/[tenant]/koleksiyon/[token]'>) {
  const { tenant: key } = await params;
  await requireSiteTenant(key);
  return (
    <>
      <PresentationView />
      <noscript>
        <p className="container-page py-16 text-center text-muted-foreground">Sunumu görmek için tarayıcınızda JavaScript açık olmalıdır.</p>
      </noscript>
    </>
  );
}
