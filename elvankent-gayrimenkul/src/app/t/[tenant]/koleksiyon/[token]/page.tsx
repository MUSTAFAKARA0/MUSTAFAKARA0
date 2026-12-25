import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { PresentationView } from '@/components/presentation/presentation-view';
import { openSiteTenant } from '@/site-config/load';

/**
 * Eski biçimli sunum bağlantısı (/koleksiyon/<anahtar>). Daha önce paylaşılmış bağlantılar çalışmaya devam eder; ancak
 * uygulama kodu anahtarı İŞLEMEZ (okumaz, sorgulamaz, yönlendirme başlığına yazmaz): tarayıcı adresi /s#<anahtar>'a çevirir ve akış
 * yeni biçimle sürer. Yeni bağlantılar doğrudan /s#<anahtar> olarak üretilir.
 * Sınır: eski biçimde anahtar isteğin adres yolundadır; ilk istekte barındırma katmanının erişim günlüğüne girmesi önlenemez
 * (bağlantı öyle paylaşılmıştı). Bu yüzden eski bağlantılar süreyle sınırlıdır ve yenisi üretilebilir.
 */
export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Size özel ilan seçkisi',
  robots: { index: false, follow: false, nocache: true },
  referrer: 'no-referrer',
};

export default async function LegacyCollectionPage({ params }: PageProps<'/t/[tenant]/koleksiyon/[token]'>) {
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
