import SiteLink from '@/components/common/site-link';
import { Home, Search } from 'lucide-react';
import { getT } from '#i18n';
import { Button } from '@/components/ui/button';
import { CERCEVE } from '@/i18n/tr/site/cerceve';

/** Profesyonel 404 görünümü */
export function NotFoundView({
  title,
  description,
  children,
  link: Link = SiteLink,
}: {
  title?: string;
  description?: string;
  children?: React.ReactNode;
  /** Panel 404'ü: panel dili ofis sitesinin adresini değiştirmesin diye öneksiz bağlantı verir */
  link?: React.ElementType<{ href: string; children?: React.ReactNode }>;
}) {
  const t = getT(CERCEVE);
  return (
    <div className="container-page flex flex-col items-center py-16 text-center sm:py-24">
      {/* Süs: metin düğümü değil CSS içeriği; bilgi başlıkta. Soluk renkte gerçek metin bırakılmaz (WCAG 1.4.3) */}
      <p className="numeric font-display text-[5.5rem] leading-none text-primary/15 before:content-[attr(data-code)] sm:text-[8rem]" data-code="404" aria-hidden />
      <h1 className="mt-2 max-w-2xl font-display text-display-lg text-foreground">{title ?? t('bulunamadi')}</h1>
      <p className="mt-4 max-w-lg text-[15.5px] leading-relaxed text-muted-foreground">{description ?? t('bulunamadiAciklama')}</p>
      <div className="mt-8 flex flex-wrap justify-center gap-3">
        <Button asChild size="lg">
          <Link href="/">
            <Home /> {t('anaSayfayaDon')}
          </Link>
        </Button>
        <Button asChild size="lg" variant="outline">
          <Link href="/ilanlar">
            <Search /> {t('ilanlaraGit')}
          </Link>
        </Button>
      </div>
      {children}
    </div>
  );
}
