import { modul } from '@/i18n/cekirdek';

/** Davetle hesap etkinleştirme formu (components/panel/activation-form.tsx) */
export const DAVET = modul('panel/davet', {
  kontrol: 'Davet kontrol ediliyor…',
  reddedildi: 'Daveti reddettiniz. Ekibe eklenmediniz; bu bağlantı artık kullanılamaz.',
  giriseGit: 'Giriş sayfasına git',
  rolDaveti: 'Sizi ekibine {rol} olarak davet etti.',
  hesapVar: 'Bu e-posta ile bir KARAYS hesabınız var. Daveti kabul etmek için hesabınızın mevcut şifresini girin. Kabul etmezseniz ekibe eklenmezsiniz.',
  hesapYok: 'Daveti kabul etmek için hesabınızın şifresini belirleyin. Kabul etmezseniz hesap açılmaz ve ekibe eklenmezsiniz.',
  sifreniz: 'Şifreniz',
  kod: 'Doğrulama kodu',
  kodIpucu: 'Hesabınızda iki adımlı doğrulama açık: doğrulayıcı uygulamanızdaki 6 haneli kodu girin.',
  kabul: 'Daveti kabul et',
  kabulEtkinlestir: 'Daveti kabul et ve hesabımı etkinleştir',
  reddet: 'Daveti reddet',
  etkinlestir: 'Hesabımı etkinleştir',
});
