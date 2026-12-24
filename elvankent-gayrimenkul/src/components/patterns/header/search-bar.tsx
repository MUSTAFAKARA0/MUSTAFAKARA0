import Link from '@/components/common/site-link';
import { Map as MapIcon, Search } from 'lucide-react';
import { getT } from '#i18n';
import { headerModel, type HeaderPatternInput } from '@/components/patterns/header/parts';
import { CERCEVE } from '@/i18n/tr/site/cerceve';
import { ILAN } from '@/i18n/tr/taksonomi/ilan';
import { dilliYol } from '@/i18n/yol';
import { cn } from '@/lib/utils';

/**
 * Header deseni · search-bar (Map First): arama her sayfada bir dokunuş uzakta. Header'ın
 * ortasında serbest metin araması (ilan no veya semt/ilan adı) — düz HTML formu, /ilanlar?q=
 * adresine gider (mevcut arama sözleşmesi; JavaScript gerekmez). Altında hızlı keşif satırı:
 * Satılık · Kiralık · Haritada ara. Telefonda arama kutusu ikinci satırdadır.
 */
export function SearchBarHeader(props: HeaderPatternInput) {
  const t = getT(CERCEVE);
  const tur = getT(ILAN);
  const m = headerModel(props);
  const form = (id: string, className: string) => (
    <form action={dilliYol(t.locale, '/ilanlar')} method="get" role="search" className={cn('kp-hdr-search', className)}>
      <label htmlFor={id} className="sr-only">
        {t('ilanAra')}
      </label>
      <Search className="size-4 shrink-0 text-muted-foreground" aria-hidden />
      <input id={id} name="q" type="search" maxLength={60} placeholder={t('aramaOrnegi')} className="min-w-0 flex-1 bg-transparent text-[14.5px] outline-none" />
      <button type="submit" className="kp-hdr-search-go">
        {t('ara')}
      </button>
    </form>
  );
  return (
    <header data-pattern="karay-pattern:header/search-bar" className={cn('site-header kp-header-search top-0 z-40 border-b border-border bg-surface text-foreground', m.h.sticky ? 'sticky' : 'relative')}>
      <div className="kp-hdr-row container-page">
        {m.logo('min-w-[6.5rem] max-w-[min(100%,17rem)]')}
        {form('kp-hdr-q', 'kp-hdr-search-desk')}
        <div className="kp-hdr-actions">
          {m.dil('lg')}
          {m.quick({ compact: true })}
          {m.menu()}
        </div>
      </div>
      <div className="container-page kp-hdr-mobile-search">{form('kp-hdr-q-m', '')}</div>
      <nav aria-label={t('hizliKesif')} className="kp-hdr-quick">
        <ul className="container-page flex items-center gap-1 overflow-x-auto">
          {[
            { href: '/satilik', label: tur('tur.sale') },
            { href: '/kiralik', label: tur('tur.rent') },
            ...m.nav.filter((i) => !['/satilik', '/kiralik', '/', '/ilanlar'].includes(i.href)).slice(0, 4),
          ].map((i) => (
            <li key={i.href + i.label}>
              <Link href={i.href} className="kp-hdr-quick-link">
                {i.label}
              </Link>
            </li>
          ))}
          <li className="ml-auto">
            <Link href="/ilanlar" className="kp-hdr-quick-link kp-hdr-quick-map">
              <MapIcon className="size-4" aria-hidden /> {t('haritadaAra')}
            </Link>
          </li>
        </ul>
      </nav>
    </header>
  );
}
