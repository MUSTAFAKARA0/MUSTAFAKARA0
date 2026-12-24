import { modul } from '@/i18n/cekirdek';

/** İki adımlı doğrulama ekranı ve kurulumu */
export const IKI_ADIM = modul('panel/dogrulama', {
  baslik: 'İki adımlı doğrulama',
  farkliHesap: 'Farklı hesapla giriş yap',
  kod: 'Doğrulama kodu',
  korunuyor: 'Hesabınız iki adımlı doğrulama ile korunuyor.',
  telefonYokPlatform: 'Telefonunuza erişemiyorsanız doğrulama faktörü Supabase › Authentication › Users bölümünden sıfırlanabilir.',
  telefonYok: 'Telefonunuza erişemiyorsanız ofis sahibinden iki adımlı doğrulamanızı sıfırlamasını isteyin.',
  kurulumAciklama: 'Şifrenize ek olarak telefonunuzdaki uygulamanın ürettiği kod istenir.',
  kodIpucu: 'Telefonunuzdaki doğrulama uygulamasında görünen 6 haneli kod. Kod 30 saniyede bir yenilenir.',
  dogrulaDevam: 'Doğrula ve devam et',
  zorunluPlatform: 'KARAYS platform politikası gereği konsola devam etmeden önce iki adımlı doğrulamayı kurmanız gerekiyor.',
  zorunlu: 'Ofisinizin güvenlik politikası gereği panele devam etmeden önce iki adımlı doğrulamayı kurmanız gerekiyor.',
  adim1: 'Telefonunuza bir doğrulama uygulaması kurun (ör. Google Authenticator, Microsoft Authenticator veya parola yöneticiniz).',
  adim2: 'Bir sonraki adımda gösterilecek QR kodunu uygulamayla taratın.',
  adim3: 'Uygulamada görünen 6 haneli kodu girin.',
  kurulumaBasla: 'Kuruluma başla',
  acildi: 'İki adımlı doğrulama açıldı.',
  qrKodu: 'Doğrulama uygulaması için QR kodu',
  tarayamiyorum: 'QR kodunu tarayamıyorum',
  elleGir: 'Uygulamada “anahtarı elle gir” seçeneğine bu kodu yazın:',
  anahtariKopyala: 'Anahtarı kopyala',
  kopyalandi: 'Anahtar kopyalandı.',
  uygulamadakiKod: 'Uygulamadaki kod',
  kurulumuTamamla: 'Kurulumu tamamla',
});
