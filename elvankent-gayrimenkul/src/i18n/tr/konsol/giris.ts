import { modul } from '@/i18n/cekirdek';

/** Platform giriş ve şifre sayfaları; yalnız sunucuda okunur (formlar: panel/giris) */
export const KONSOL_GIRIS = modul('konsol/giris', {
  sayfa: 'Giriş',
  aciklama: 'Platform yöneticisi hesabınızla giriş yapın.',
  ofisOturumu: 'Bu alan yalnızca platform yöneticileri içindir. Ofis paneli oturumunuz platforma geçiş sağlamaz; giriş yaptığınızda o oturum kapanır.',
  konsol: 'Platform konsolu',
  yalnizEkip: 'Yalnız KARAYS ekibi',
  unuttumAciklama: 'Platform yöneticisi hesabınızın e-posta adresini girin; şifre yenileme bağlantısı gönderelim.',
  giriseGit: 'Platform girişine git',
});
