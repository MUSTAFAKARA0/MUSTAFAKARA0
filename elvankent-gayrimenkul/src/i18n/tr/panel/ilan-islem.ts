import { modul } from '@/i18n/cekirdek';

/** İlan işlemlerinin iletileri (app/actions/admin-properties.ts); yalnız sunucuda okunur */
export const ILAN_ISLEM = modul('panel/ilan-islem', {
  yok: 'İlan bulunamadı.',
  yabanci: 'İlan bulunamadı veya erişim yetkiniz yok.',
  alanlar: 'Lütfen işaretli alanları kontrol edin.',
  tipGecersiz: 'Geçersiz emlak tipi.',
  copte: 'Bu ilan çöp kutusunda. Düzenlemek için önce geri yükleyin.',
  cakismaYukle: 'Bu ilan siz düzenlerken başka bir oturumda değiştirildi. Son hali yüklenecek.',
  cakisma: 'Bu ilan siz düzenlerken başka bir oturumda değiştirildi.',
  vitrinYetkisi: 'Öne çıkarma ve ana sayfa vitrini için yayın yetkisi gerekir.',
  paylasimGorseli: 'Paylaşım görseli bu ilana ait olmalıdır.',
  copteDurum: 'Çöp kutusundaki ilanın durumu değiştirilemez.',
  yayindakiYetki: 'Yayındaki ilanların durumunu değiştirme yetkiniz yok.',
  secilmedi: 'İlan seçilmedi.',
  enFazla100: 'Tek seferde en fazla 100 ilan seçilebilir.',
  uygulanamadi: 'İşlem bu ilana uygulanamadı.',
  kopyalanamadi: 'İlan kopyalanamadı.',
  kopyalandi: 'İlan kopyalandı. Fotoğrafları yeni taslağa ekleyebilirsiniz.',
});
