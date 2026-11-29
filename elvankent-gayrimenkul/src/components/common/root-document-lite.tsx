import { VercelInsights } from '@/components/common/vercel-insights';

/**
 * RootDocument'ın bildirim kutusuz (sonner) ve demo şeritsiz hafif sürümü: bildirim göstermeyen, örnek veri içermeyen yüzeyler
 * (KARAYS sayfası) için. Bir istemci bileşeni, render edilmese bile rotanın grafında statik içe aktarılıysa betik paketine girer;
 * bu yüzden Toaster bu dosyadan hiç içe aktarılmaz (ilk betik paketi ~13 KB gzip küçülür). Ölçüm yalnızca çerez onayıyla yüklenir.
 */
export function RootDocumentLite({ children }: { children: React.ReactNode }) {
  return (
    <html lang="tr" data-scroll-behavior="smooth">
      <body className="min-h-dvh">
        {children}
        {/* Vercel Speed Insights / Analytics yalnızca Vercel ortamında (VERCEL=1) */}
        {process.env.VERCEL === '1' && <VercelInsights />}
      </body>
    </html>
  );
}
