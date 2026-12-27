import Link from 'next/link';
import { Home, Search } from 'lucide-react';
import { Button } from '@/components/ui/button';

/** Profesyonel 404 görünümü. Varsayılan metin genel sayfa içindir; ilan adresi kendi metnini verir (ilan/[slug]/not-found.tsx) */
export function NotFoundView({
  title = 'Aradığınız sayfa bulunamadı.',
  description = 'Sayfa taşınmış veya adres hatalı yazılmış olabilir. Güncel ilanlarımıza göz atabilirsiniz.',
  homeHref = '/',
  listings = true,
  children,
}: {
  title?: string;
  description?: string;
  homeHref?: string;
  /** "İlanlara git" düğmesi; ilan listesi olmayan yüzeyde kapatılır */
  listings?: boolean;
  children?: React.ReactNode;
}) {
  return (
    <div className="container-page flex flex-col items-center py-16 text-center sm:py-24">
      {/* Süs: metin düğümü değil CSS içeriği; bilgi başlıkta. Soluk renkte gerçek metin bırakılmaz (WCAG 1.4.3) */}
      <p className="numeric font-display text-[5.5rem] leading-none text-primary/15 before:content-[attr(data-code)] sm:text-[8rem]" data-code="404" aria-hidden />
      <h1 className="mt-2 max-w-2xl font-display text-display-lg text-foreground">{title}</h1>
      <p className="mt-4 max-w-lg text-[15.5px] leading-relaxed text-muted-foreground">{description}</p>
      <div className="mt-8 flex flex-wrap justify-center gap-3">
        <Button asChild size="lg">
          <Link href={homeHref}>
            <Home /> Ana sayfaya dön
          </Link>
        </Button>
        {listings && (
          <Button asChild size="lg" variant="outline">
            <Link href="/ilanlar">
              <Search /> İlanlara git
            </Link>
          </Button>
        )}
      </div>
      {children}
    </div>
  );
}
