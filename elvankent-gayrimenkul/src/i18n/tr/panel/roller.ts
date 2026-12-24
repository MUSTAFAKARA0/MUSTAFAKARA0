// '#i18n/…': permissions.ts düz Node ile de yüklenir
import { modul } from '#i18n/cekirdek';

/** Rol adları (platform/auth/permissions.ts). Kod değerleri çevrilmez. Anahtar: rol.kod, rolAciklama.kod */
export const ROLLER = modul('panel/roller', {
  'rol.owner': 'Sahip',
  'rol.admin': 'Yönetici',
  'rol.agent': 'Danışman',
  'rol.editor': 'Editör',
  'rol.viewer': 'İzleyici',
  'rolAciklama.owner': 'Tüm yetkiler, abonelik ve sahiplik işlemleri.',
  'rolAciklama.admin': 'Kullanıcı, ayar ve tüm içerik yönetimi (abonelik hariç).',
  'rolAciklama.agent': 'İlan ekler, yayınlar; müşteri, talep ve randevuları yönetir.',
  'rolAciklama.editor': 'İlan ve içerik hazırlar; yayın için onaya gönderir.',
  'rolAciklama.viewer': 'Sadece görüntüler; değişiklik yapamaz.',
});
