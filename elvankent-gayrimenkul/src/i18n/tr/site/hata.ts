import { modul } from '@/i18n/cekirdek';

/** Sayfa yüklenemedi (app/t/[tenant]/error.tsx) */
export const HATA = modul('site/hata', {
  baslik: 'Sayfa şu anda yüklenemedi',
  aciklama: 'Geçici bir sorun oluştu; işleminiz etkilenmedi. Birkaç saniye sonra tekrar deneyebilir veya ana sayfaya dönebilirsiniz.',
  tekrarDene: 'Tekrar dene',
  anaSayfayaDon: 'Ana sayfaya dön',
  hataKodu: 'Hata kodu: {kod}',
});
