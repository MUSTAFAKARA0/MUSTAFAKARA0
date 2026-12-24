import { Toaster } from 'sonner';
import { AppToaster } from '@/components/ui/toaster';
import { DemoNotice } from '@/components/common/demo-notice';
import { VercelInsights } from '@/components/common/vercel-insights';
import type { Kayit, Locale } from '@/i18n/cekirdek';
import { DilSaglayici } from '@/i18n/saglayici';
import { FormValidationTr } from '@/components/common/form-validation-tr';
import { EARLY_INPUT_SCRIPT } from '@/lib/early-input';

/**
 * Kök layout'ların ortak <html>/<body> kabuğu. Her yüzeyin (kiracı sitesi, ofis paneli,
 * KARAY platformu, KARAY sayfası) kendi kök layout'u vardır ve yalnızca kendi yazı
 * tiplerini/CSS'ini yükler; bu bileşen yalnızca ortak iskeleti verir.
 *
 *   fontClassName  <html> üzerindeki yazı tipi değişken sınıfları (tokenlar :root'ta çözülür)
 *   demoNotice     demo ortamı şeridi (KARAY sayfasında yok: örnek veri içermez)
 *   appToaster     yalnızca panel (admin/platform) yüzeylerinde AppToaster; diğer yüzeyler önceki Toaster'ı korur
 *   surface        <html data-surface>: panel / platform konsolu CSS'i yalnızca kendi kapsamında (kiracı sitesi ve ortak ui/* görünümü değişmez)
 *   headScript     içerikten önce çalışan satır içi betik (ofis paneli: tema + hareket seviyesi)
 *   lang           sayfa dili (yalnız İngilizcesi açık ofis sitesinde 'en')
 *   sozluk         Türkçe dışındaki dilde, kabuğun kendi istemci metinleri (doğrulama iletileri) için; Türkçede verilmez
 *   dogrulama      doğrulama iletilerinin kendi dil sağlayıcısı (konsol: dil ekrana göre değişir); verilmezse yukarıdaki kural
 */
export function RootDocument({
  children,
  fontClassName,
  demoNotice = true,
  appToaster = false,
  surface,
  headScript,
  lang = 'tr',
  sozluk,
  dogrulama,
}: {
  children: React.ReactNode;
  fontClassName?: string;
  demoNotice?: boolean;
  appToaster?: boolean;
  surface?: 'panel' | 'platform';
  headScript?: string;
  lang?: Locale;
  sozluk?: Kayit;
  dogrulama?: React.ReactNode;
}) {
  return (
    <html lang={lang} data-scroll-behavior="smooth" className={fontClassName} data-surface={surface} suppressHydrationWarning={headScript ? true : undefined}>
      <body className="min-h-dvh">
        {/* Sayfa etkinleşmeden yazılanlar kaybolmasın */}
        <script dangerouslySetInnerHTML={{ __html: EARLY_INPUT_SCRIPT }} />
        {/* İçerik boyanmadan önce çalışır (tema/hareket yanlış görünmez) */}
        {headScript && <script dangerouslySetInnerHTML={{ __html: headScript }} />}
        {demoNotice && <DemoNotice />}
        {children}
        {/* KT-09: yerel doğrulama mesajları sayfa dilinde ve alan altında */}
        {dogrulama ?? (sozluk ? (
          <DilSaglayici locale={lang} sozluk={sozluk}>
            <FormValidationTr />
          </DilSaglayici>
        ) : (
          <FormValidationTr />
        ))}
        {/* Vercel Speed Insights / Analytics yalnızca Vercel ortamında (VERCEL=1) */}
        {process.env.VERCEL === '1' && <VercelInsights />}
        {appToaster ? <AppToaster /> : <Toaster position="top-center" richColors closeButton toastOptions={{ classNames: { toast: 'font-sans rounded-xl' } }} />}
      </body>
    </html>
  );
}

export { rootMetadata, rootViewport } from '@/components/common/root-meta';
