import { trCevirici } from '@/i18n/cekirdek';
import { MENU } from '@/i18n/tr/site/menu';
import { mainNav } from '@/site-config/nav';
import type { FooterConfig, NavItemConfig } from '@/site-config/schema';

/** Yapılandırılmamış siteler için yönetim ekranında gösterilen başlangıç menüsü (bugünkü site menüsü) */
export function defaultNavigation(): NavItemConfig[] {
  return mainNav(true).map((i) => ({
    id: i.href.replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'ana-sayfa',
    label: i.label,
    href: i.href,
    visible: true,
    children: [],
  }));
}

/** Footer için başlangıç sütunları (bugünkü footer'ın sabit bağlantıları) */
export function defaultFooterColumns(): NonNullable<FooterConfig['columns']> {
  // Panelde ofisin düzenleyeceği başlangıç metni: her zaman Türkçe
  const t = trCevirici(MENU);
  const link = (id: string, label: string, href: string) => ({ id, label, href, visible: true });
  return [
    {
      id: 'ilanlar',
      title: t('ilanlar'),
      links: [
        link('satilik-daire', t('satilikDaire'), '/satilik-daire'),
        link('kiralik-daire', t('kiralikDaire'), '/kiralik-daire'),
        link('satilik-villa', t('satilikVilla'), '/satilik-villa'),
        link('arsa', t('arsa'), '/arsa'),
        link('ticari', t('ticari'), '/ticari'),
        link('ilanlar', t('tumIlanlar'), '/ilanlar'),
      ],
    },
    {
      id: 'kurumsal',
      title: t('kurumsal'),
      links: [
        link('hakkimizda', t('hakkimizda'), '/hakkimizda'),
        link('hizmetlerimiz', t('hizmetlerimiz'), '/hizmetlerimiz'),
        link('degerleme', t('degerleme'), '/degerleme'),
        link('bolgeler', t('bolgeler'), '/bolgeler'),
        link('iletisim', t('iletisim'), '/iletisim'),
      ],
    },
  ];
}
