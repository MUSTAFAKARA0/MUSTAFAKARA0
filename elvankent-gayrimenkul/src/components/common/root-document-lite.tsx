import type { Locale } from '@/i18n/cekirdek';
import { VercelInsights } from '@/components/common/vercel-insights';
import { EARLY_INPUT_SCRIPT } from '@/lib/early-input';

/**
 * RootDocument'ın bildirim kutusuz (sonner) ve demo şeritsiz hafif sürümü: bildirim göstermeyen, örnek veri içermeyen yüzeyler
 * (KARAYS sayfası) için. Bir istemci bileşeni, render edilmese bile rotanın grafında statik içe aktarılıysa betik paketine girer;
 * bu yüzden Toaster bu dosyadan hiç içe aktarılmaz (ilk betik paketi ~13 KB gzip küçülür). Ölçüm yalnızca çerez onayıyla yüklenir.
 */
export function RootDocumentLite({ children, lang = 'tr' }: { children: React.ReactNode; lang?: Locale }) {
  return (
    <html lang={lang} data-scroll-behavior="smooth">
      <body className="min-h-dvh">
        {/* Sayfa etkinleşmeden yazılanlar kaybolmasın (RootDocument ile aynı) */}
        <script dangerouslySetInnerHTML={{ __html: EARLY_INPUT_SCRIPT }} />
        {children}
        {/* Vercel Speed Insights / Analytics yalnızca Vercel ortamında (VERCEL=1) */}
        {process.env.VERCEL === '1' && <VercelInsights />}
      </body>
    </html>
  );
}
