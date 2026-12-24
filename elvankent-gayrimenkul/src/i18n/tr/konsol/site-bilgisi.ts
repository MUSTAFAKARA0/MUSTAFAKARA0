import { modul } from '@/i18n/cekirdek';

/** Yeni site bilgilerinin doğrulama iletileri (site-factory/site-info.ts); sihirbazda ve sunucuda okunur */
export const SITE_BILGISI = modul('konsol/site-bilgisi', {
  baglanti: 'Bağlantı https:// ile başlayan geçerli bir adres olmalıdır; boşluk, tırnak ve < > \\ işaretleri kullanılamaz.',
  telefon: 'Geçerli bir telefon numarası girin.',
  siteAdi: 'Site adı en az 2 karakter olmalıdır.',
  eposta: 'Geçerli bir e-posta adresi girin.',
});
