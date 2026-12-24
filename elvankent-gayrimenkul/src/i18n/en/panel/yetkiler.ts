import type { Ceviri } from '@/i18n/cekirdek';
import type { YETKILER } from '@/i18n/tr/panel/yetkiler';

const en = {
  'yetki.properties.read': 'View listings',
  'yetki.properties.create': 'Create listings',
  'yetki.properties.update': 'Edit listings',
  'yetki.properties.publish': 'Publish and unpublish listings',
  'yetki.properties.delete': 'Delete and restore listings',
  'yetki.media.manage': 'Manage photos and media',
  'yetki.leads.read': 'View clients and leads',
  'yetki.leads.create': 'Create clients and leads',
  'yetki.leads.update': 'Update clients and leads',
  'yetki.leads.delete': 'Delete clients and leads',
  'yetki.appointments.read': 'View appointments',
  'yetki.appointments.manage': 'Manage appointments',
  'yetki.collections.manage': 'Client presentations',
  'yetki.content.manage': 'Blog, page and area content',
  'yetki.seo.manage': 'SEO settings and redirects',
  'yetki.settings.manage': 'Company and website settings',
  'yetki.users.manage': 'Manage users and roles',
  'yetki.analytics.read': 'Analytics reports',
  'yetki.audit.read': 'Security and activity logs',
  'yetki.data.export': 'Export data (CSV/JSON)',
  'yetki.billing.manage': 'Plan and subscription',
  platform: 'Platform admin',
} satisfies Ceviri<typeof YETKILER>;
export default en;
