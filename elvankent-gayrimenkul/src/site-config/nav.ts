import { trCevirici, type T } from '@/i18n/cekirdek';
import { MENU } from '@/i18n/tr/site/menu';
import type { SiteView } from '@/site-config/load';
import type { NavItemConfig, PageKey } from '@/site-config/schema';

export interface NavItem {
  href: string;
  label: string;
  /** Aktif sayılacak yol önekleri */
  match?: string[];
  external?: boolean;
  /** İngilizce sayfada Türkçe kalan etiket: bağlantı `lang="tr"` alır */
  dil?: 'tr';
  children?: NavItem[];
}

/** Varsayılan menü (yapılandırma yoksa; bugünkü site menüsü) */
export function mainNav(hasBlog: boolean, t: T<typeof MENU.tr> = trCevirici(MENU)): NavItem[] {
  return [
    { href: '/satilik', label: t('satilik'), match: ['/satilik'] },
    { href: '/kiralik', label: t('kiralik'), match: ['/kiralik'] },
    { href: '/bolgeler', label: t('bolgeler'), match: ['/bolgeler'] },
    { href: '/hizmetlerimiz', label: t('hizmetler'), match: ['/hizmetlerimiz', '/degerleme'] },
    ...(hasBlog ? [{ href: '/blog', label: t('rehber'), match: ['/blog'] }] : []),
    { href: '/hakkimizda', label: t('hakkimizda'), match: ['/hakkimizda'] },
    { href: '/iletisim', label: t('iletisim'), match: ['/iletisim'] },
  ];
}

/** Site içi yolun hangi yönetilen sayfaya karşılık geldiği (gizli sayfa/özellik menüden düşer) */
const PAGE_BY_PATH: Record<string, PageKey> = {
  '/hakkimizda': 'hakkimizda',
  '/hizmetlerimiz': 'hizmetlerimiz',
  '/iletisim': 'iletisim',
  '/degerleme': 'degerleme',
  '/blog': 'blog',
  '/bolgeler': 'bolgeler',
};

/** Bağlantı sitede gösterilebilir mi (sayfa gizli veya özellik kapalıysa hayır) */
export function isHrefAvailable(href: string, view: SiteView, hasBlog: boolean): boolean {
  if (/^https?:|^tel:|^mailto:/.test(href)) return true;
  const path = href.split(/[?#]/)[0].replace(/\/+$/, '') || '/';
  const root = `/${path.split('/')[1] ?? ''}`;
  if (root === '/blog' && (!view.features.blog || !hasBlog)) return false;
  if (root === '/degerleme' && !view.features.valuation) return false;
  if ((root === '/favoriler' || root === '/karsilastir') && !view.features.favorites) return false;
  const key = PAGE_BY_PATH[root];
  if (key && view.config.pages[key]?.visible === false) return false;
  return true;
}

function fromConfig(items: NavItemConfig[], view: SiteView, hasBlog: boolean): NavItem[] {
  return items
    .filter((i) => i.visible && isHrefAvailable(i.href, view, hasBlog))
    .map((i) => ({
      href: i.href,
      label: i.label,
      external: /^https?:/.test(i.href),
      ...(i.dil ? { dil: i.dil } : {}),
      match: /^\//.test(i.href) && i.href !== '/' ? [i.href.split(/[?#]/)[0]] : undefined,
      children: i.children
        .filter((c) => c.visible && isHrefAvailable(c.href, view, hasBlog))
        .map((c) => ({ href: c.href, label: c.label, external: /^https?:/.test(c.href), ...(c.dil ? { dil: c.dil } : {}) })),
    }));
}

/** Sitenin menüsü: yapılandırma varsa o, yoksa varsayılan; gizli sayfalar ve kapalı özellikler çıkarılır */
export function resolveNav(view: SiteView, hasBlog: boolean, t?: T<typeof MENU.tr>): NavItem[] {
  if (view.config.navigation && view.config.navigation.length > 0) return fromConfig(view.config.navigation, view, hasBlog);
  return mainNav(hasBlog && view.features.blog, t).filter((i) => isHrefAvailable(i.href, view, hasBlog));
}
