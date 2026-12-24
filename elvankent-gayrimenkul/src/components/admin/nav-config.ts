import { trCevirici, type T } from '@/i18n/cekirdek';
import { PANEL_MENU } from '@/i18n/tr/panel/menu';
import type { Permission } from '@/platform/auth/permissions';
import type { FeatureKey } from '@/platform/features/catalog';

export type AdminIconKey =
  | 'dashboard'
  | 'today'
  | 'tasks'
  | 'matches'
  | 'calendar'
  | 'design'
  | 'listings'
  | 'customers'
  | 'leads'
  | 'pipeline'
  | 'appointments'
  | 'collections'
  | 'analytics'
  | 'media'
  | 'regions'
  | 'content'
  | 'seo'
  | 'settings'
  | 'users'
  | 'company'
  | 'security';


export interface AdminNavLink {
  href: string;
  label: string;
  permission?: Permission;
}

export interface AdminNavItem extends AdminNavLink {
  icon: AdminIconKey;
  /** P2-0: merkezi özellik anahtarı (src/platform/features/catalog.ts); okunur kümede yoksa menüde görünmez */
  feature?: FeatureKey;
  /** Aktif sayılacak yol önekleri (varsayılan: href) */
  match?: string[];
  children?: AdminNavLink[];
}

export type AdminSectionKey = 'ofis' | 'crm' | 'site' | 'yonetim';

export interface AdminNavSection {
  key: AdminSectionKey;
  /** Başlıksız ilk bölümde yoktur */
  title?: string;
  /** Ray düğmesindeki kısa ad */
  short: string;
  items: AdminNavItem[];
}

type MenuT = T<typeof PANEL_MENU.tr>;

/** Şartnamedeki menü yapısı; kullanıcının yetkisi/planı olmayan öğeler gösterilmez. Metinler `t`nin dilindedir, adresler aynıdır. */
export function adminNav(t: MenuT = trCevirici(PANEL_MENU)): AdminNavSection[] {
  const bolum = (key: Exclude<AdminSectionKey, 'ofis'>) => ({ key, title: t(`bolum.${key}`), short: t(`kisa.${key}`) });
  return [
    {
      key: 'ofis',
      short: t('kisa.ofis'),
      items: [
        { href: '/admin/bugun', label: t('oge.bugun'), icon: 'today', match: ['/admin/bugun'] },
        { href: '/admin', label: t('oge.genelBakis'), icon: 'dashboard', match: ['/admin'] },
        {
          href: '/admin/ilanlar',
          label: t('oge.ilanlar'),
          icon: 'listings',
          permission: 'properties.read',
          match: ['/admin/ilanlar'],
          children: [
            { href: '/admin/ilanlar', label: t('oge.tumIlanlar') },
            { href: '/admin/ilanlar/yeni', label: t('oge.yeniIlan'), permission: 'properties.create' },
            { href: '/admin/ilanlar?durum=draft', label: t('oge.taslaklar') },
            { href: '/admin/ilanlar?durum=pending', label: t('oge.onayBekleyenler') },
            { href: '/admin/ilanlar?durum=published', label: t('oge.aktifIlanlar') },
            { href: '/admin/ilanlar?durum=sold', label: t('oge.satilanlar') },
            { href: '/admin/ilanlar?durum=rented', label: t('oge.kiralananlar') },
            { href: '/admin/ilanlar?durum=cop', label: t('oge.copKutusu'), permission: 'properties.delete' },
          ],
        },
      ],
    },
    {
      ...bolum('crm'),
      items: [
        { href: '/admin/musteriler', label: t('oge.musteriler'), icon: 'customers', permission: 'leads.read', feature: 'crm.customers' },
        { href: '/admin/talepler', label: t('oge.talepler'), icon: 'leads', permission: 'leads.read' },
        { href: '/admin/gorevler', label: t('oge.gorevler'), icon: 'tasks', permission: 'leads.read', feature: 'crm.tasks', match: ['/admin/gorevler'] },
        { href: '/admin/eslesmeler', label: t('oge.eslesmeler'), icon: 'matches', permission: 'leads.read', feature: 'match.core', match: ['/admin/eslesmeler'] },
        { href: '/admin/satis', label: t('oge.satis'), icon: 'pipeline', permission: 'leads.read', feature: 'crm.kanban', match: ['/admin/satis'] },
        { href: '/admin/takvim', label: t('oge.takvim'), icon: 'calendar', permission: 'appointments.read', feature: 'crm.calendar_advanced', match: ['/admin/takvim'] },
        { href: '/admin/randevular', label: t('oge.randevular'), icon: 'appointments', permission: 'appointments.read', feature: 'crm.appointments' },
        { href: '/admin/koleksiyonlar', label: t('oge.koleksiyonlar'), icon: 'collections', permission: 'collections.manage', feature: 'crm.collections' },
        { href: '/admin/analitik', label: t('oge.analitik'), icon: 'analytics', permission: 'analytics.read', feature: 'analytics.engagement' },
      ],
    },
    {
      ...bolum('site'),
      items: [
        { href: '/admin/sirket', label: t('oge.marka'), icon: 'company', permission: 'settings.manage' },
        { href: '/admin/site', label: t('oge.siteYonetimi'), icon: 'design', permission: 'settings.manage', match: ['/admin/site', '/admin/tasarim'] },
        { href: '/admin/icerikler', label: t('oge.icerikler'), icon: 'content', permission: 'content.manage' },
        { href: '/admin/bolgeler', label: t('oge.bolgeler'), icon: 'regions', permission: 'content.manage' },
        { href: '/admin/medya', label: t('oge.medya'), icon: 'media', permission: 'media.manage' },
        { href: '/admin/seo', label: t('oge.seo'), icon: 'seo', permission: 'seo.manage' },
      ],
    },
    {
      ...bolum('yonetim'),
      items: [
        { href: '/admin/ayarlar', label: t('oge.ayarlar'), icon: 'settings', permission: 'settings.manage' },
        { href: '/admin/kullanicilar', label: t('oge.kullanicilar'), icon: 'users', permission: 'users.manage' },
        { href: '/admin/guvenlik', label: t('oge.guvenlik'), icon: 'security', permission: 'audit.read' },
      ],
    },
  ];
}

export function filterNav(
  can: (p: Permission) => boolean,
  hasFeature: (key: FeatureKey) => boolean,
  t?: MenuT,
): AdminNavSection[] {
  const sections: AdminNavSection[] = adminNav(t).map((section) => ({
    ...section,
    items: section.items
      .filter((item) => (!item.permission || can(item.permission)) && (!item.feature || hasFeature(item.feature)))
      .map((item) => ({ ...item, children: item.children?.filter((c) => !c.permission || can(c.permission)) })),
  })).filter((s) => s.items.length > 0);
  return sections;
}
