import { modul } from '@/i18n/cekirdek';

/** Hesabım sayfası; yalnız sunucuda okunur (şifre formu: panel/giris, iki adımlı doğrulama kuralı: panel/dogrulama-kurali) */
export const HESABIM = modul('panel/hesabim', {
  baslik: 'Hesabım',
  sifreGerekli: 'Hesabınız için şifre değişikliği gerekiyor. Panelin diğer bölümlerine geçmeden önce kendinize ait yeni bir şifre belirleyin.',
  sifreDegistir: 'Şifre değiştir',
  sifreAciklama: 'Güçlü ve başka sitelerde kullanmadığınız bir şifre seçin.',
  ikiAdim: 'İki adımlı doğrulama',
  ikiAdimAciklama: 'Girişte şifrenize ek olarak telefonunuzdaki doğrulama uygulamasının ürettiği kod istenir. Hesabınız ele geçirilse bile panele erişilemez.',
  acik: 'Açık',
  kapali: 'Kapalı',
  zorunlu: 'Ofis politikası: zorunlu',
  kapatBaslik: 'İki adımlı doğrulama kapatılsın mı?',
  kapatAciklama: 'Hesabınız yalnızca şifreyle korunur.',
  kapat: 'Kapat',
  kur: 'Kur',
  bildirimler: 'Bildirimler',
  bildirimlerAciklama: '{ofis} için e-posta tercihleri. Panel içi bildirimler her zaman açıktır.',
  kisisel: 'Kişisel bilgiler',
  rolunuz: 'Rolünüz ve yetkileriniz',
});
