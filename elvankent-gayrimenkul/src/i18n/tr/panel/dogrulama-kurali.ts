import { modul } from '@/i18n/cekirdek';

/** Ofisin iki adımlı doğrulama kuralı (components/admin/mfa/mfa-policy.tsx) */
export const IKI_ADIM_KURALI = modul('panel/dogrulama-kurali', {
  kaydedildi: 'Kaydedildi.',
  etiket: 'Sahip ve yöneticiler için iki adımlı doğrulama zorunlu',
  aciklama: 'Açıkken bu roldeki kişiler, doğrulamayı kurmadan ve girişte kodu girmeden panele erişemez. Kural veritabanında da uygulanır.',
  yalnizSahip: 'Bu ayarı yalnızca ofis sahibi değiştirebilir.',
  once: 'Önce kendi hesabınızda {baglanti}; böylece kendinizi panelin dışında bırakmazsınız.',
  kurun: 'iki adımlı doğrulamayı kurun',
});
