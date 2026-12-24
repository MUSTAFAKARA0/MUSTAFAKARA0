// '#i18n/…': permissions.ts düz Node ile de yüklenir
import { modul } from '#i18n/cekirdek';

/** Yetki adları (platform/auth/permissions.ts). Anahtar: yetki.kod */
export const YETKILER = modul('panel/yetkiler', {
  'yetki.properties.read': 'İlanları görüntüleme',
  'yetki.properties.create': 'İlan oluşturma',
  'yetki.properties.update': 'İlan düzenleme',
  'yetki.properties.publish': 'İlan yayınlama / yayından kaldırma',
  'yetki.properties.delete': 'İlan silme ve geri yükleme',
  'yetki.media.manage': 'Fotoğraf ve medya yönetimi',
  'yetki.leads.read': 'Müşteri ve talepleri görüntüleme',
  'yetki.leads.create': 'Müşteri / talep oluşturma',
  'yetki.leads.update': 'Müşteri / talep güncelleme',
  'yetki.leads.delete': 'Müşteri / talep silme',
  'yetki.appointments.read': 'Randevuları görüntüleme',
  'yetki.appointments.manage': 'Randevu yönetimi',
  'yetki.collections.manage': 'Müşteri koleksiyonları',
  'yetki.content.manage': 'Blog, sayfa ve bölge içerikleri',
  'yetki.seo.manage': 'SEO ayarları ve yönlendirmeler',
  'yetki.settings.manage': 'Şirket ve site ayarları',
  'yetki.users.manage': 'Kullanıcı ve rol yönetimi',
  'yetki.analytics.read': 'Analitik raporlar',
  'yetki.audit.read': 'Güvenlik ve işlem kayıtları',
  'yetki.data.export': 'Veri dışa aktarma (CSV/JSON)',
  'yetki.billing.manage': 'Plan ve abonelik',
  platform: 'Süper admin (platform yönetimi)',
});
