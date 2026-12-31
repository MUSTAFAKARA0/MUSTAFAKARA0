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
  /** "Yalnız site ve ilan" kipinde menüde yok (izin ve özelliğe bağlı olmayan öğe) */
  customerArea?: boolean;
  children?: AdminNavLink[];
}

export interface AdminNavSection {
  title?: string;
  items: AdminNavItem[];
}

/** Şartnamedeki menü yapısı; kullanıcının yetkisi/planı olmayan öğeler gösterilmez. */
export const ADMIN_NAV: AdminNavSection[] = [
  {
    items: [
      { href: '/admin/bugun', label: 'Bugün', icon: 'today', match: ['/admin/bugun'], customerArea: true },
      { href: '/admin', label: 'Genel bakış', icon: 'dashboard', match: ['/admin'] },
      {
        href: '/admin/ilanlar',
        label: 'İlanlar',
        icon: 'listings',
        permission: 'properties.read',
        match: ['/admin/ilanlar'],
        children: [
          { href: '/admin/ilanlar', label: 'Tüm ilanlar' },
          { href: '/admin/ilanlar/yeni', label: 'Yeni ilan', permission: 'properties.create' },
          { href: '/admin/ilanlar?durum=draft', label: 'Taslaklar' },
          { href: '/admin/ilanlar?durum=pending', label: 'Onay bekleyenler' },
          { href: '/admin/ilanlar?durum=published', label: 'Aktif ilanlar' },
          { href: '/admin/ilanlar?durum=sold', label: 'Satılanlar' },
          { href: '/admin/ilanlar?durum=rented', label: 'Kiralananlar' },
          { href: '/admin/ilanlar?durum=cop', label: 'Çöp kutusu', permission: 'properties.delete' },
        ],
      },
    ],
  },
  {
    title: 'Müşteri ilişkileri',
    items: [
      { href: '/admin/musteriler', label: 'Müşteriler', icon: 'customers', permission: 'leads.read', feature: 'crm.customers' },
      { href: '/admin/talepler', label: 'Talepler', icon: 'leads', permission: 'leads.read' },
      { href: '/admin/gorevler', label: 'Görevler', icon: 'tasks', permission: 'leads.read', feature: 'crm.tasks', match: ['/admin/gorevler'] },
      { href: '/admin/eslesmeler', label: 'Eşleşmeler', icon: 'matches', permission: 'leads.read', feature: 'match.core', match: ['/admin/eslesmeler'] },
      { href: '/admin/satis', label: 'Satış panosu', icon: 'pipeline', permission: 'leads.read', feature: 'crm.kanban', match: ['/admin/satis'] },
      { href: '/admin/takvim', label: 'Takvim', icon: 'calendar', permission: 'appointments.read', feature: 'crm.calendar_advanced', match: ['/admin/takvim'] },
      { href: '/admin/randevular', label: 'Randevular', icon: 'appointments', permission: 'appointments.read', feature: 'crm.appointments' },
      { href: '/admin/koleksiyonlar', label: 'Sunumlar', icon: 'collections', permission: 'collections.manage', feature: 'crm.collections' },
      { href: '/admin/analitik', label: 'Analitik', icon: 'analytics', permission: 'analytics.read', feature: 'analytics.engagement' },
    ],
  },
  {
    title: 'Web sitesi',
    items: [
      { href: '/admin/sirket', label: 'Marka ve Görünüm', icon: 'company', permission: 'settings.manage' },
      { href: '/admin/site', label: 'Site yönetimi', icon: 'design', permission: 'settings.manage', match: ['/admin/site', '/admin/tasarim'] },
      { href: '/admin/icerikler', label: 'Blog / İçerikler', icon: 'content', permission: 'content.manage' },
      { href: '/admin/bolgeler', label: 'Bölgeler', icon: 'regions', permission: 'content.manage' },
      { href: '/admin/medya', label: 'Medya', icon: 'media', permission: 'media.manage' },
      { href: '/admin/seo', label: 'SEO ve yönlendirmeler', icon: 'seo', permission: 'seo.manage' },
    ],
  },
  {
    title: 'Yönetim',
    items: [
      { href: '/admin/ayarlar', label: 'Ayarlar', icon: 'settings', permission: 'settings.manage' },
      { href: '/admin/kullanicilar', label: 'Kullanıcılar', icon: 'users', permission: 'users.manage' },
      { href: '/admin/guvenlik', label: 'Güvenlik / Loglar', icon: 'security', permission: 'audit.read' },
    ],
  },
];

export function filterNav(
  can: (p: Permission) => boolean,
  hasFeature: (key: FeatureKey) => boolean,
  siteOnly = false,
): AdminNavSection[] {
  const sections: AdminNavSection[] = ADMIN_NAV.map((section) => ({
    ...section,
    // Müşteri bölümünde yalnız Analitik kalır
    title: siteOnly && section.title === 'Müşteri ilişkileri' ? 'Raporlar' : section.title,
    items: section.items
      .filter((item) => (!item.permission || can(item.permission)) && (!item.feature || hasFeature(item.feature)) && !(siteOnly && item.customerArea))
      .map((item) => ({ ...item, children: item.children?.filter((c) => !c.permission || can(c.permission)) })),
  })).filter((s) => s.items.length > 0);
  return sections;
}
