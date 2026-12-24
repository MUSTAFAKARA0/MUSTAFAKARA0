import { modul } from '@/i18n/cekirdek';

/** Marka görseli alanı (logo, site simgesi, ana sayfa görseli) ve tarayıcıdaki SVG dönüşümü */
export const MARKA_GORSELI = modul('panel/marka-gorseli', {
  kaldirilamadi: 'Görsel kaldırılamadı.',
  ulasilamadi: 'Sunucuya ulaşılamadı.',
  yuklenemedi: 'Görsel yüklenemedi. Lütfen tekrar deneyin.',
  guncellendi: '{ad} güncellendi.',
  baglanti: 'Sunucuya ulaşılamadı. İnternet bağlantınızı kontrol edip tekrar deneyin.',
  onizleme: '{ad} önizlemesi',
  gorselYok: 'Görsel yok',
  degistir: 'Değiştir',
  yukle: 'Yükle',
  kaldir: 'Kaldır',
  yukleniyor: '{ad} yükleniyor',
  kaldirBaslik: '{ad} kaldırılsın mı?',
  kaldirAciklama: 'Sitede varsayılan görünüm kullanılır. Daha sonra yeni bir görsel yükleyebilirsiniz.',
  turGecersiz: 'Geçersiz görsel türü.',
  kaldirildi: '{ad} kaldırıldı.',
  svgYalnizLogo: 'SVG yalnızca logo ve site simgesi için kabul edilir. Bu alan için JPG, PNG veya WEBP yükleyin.',
  svgDonusmedi: 'Bu SVG dönüştürülemedi. Logoyu PNG olarak kaydedip yükleyin.',
  svgBuyuk: 'SVG dosyası çok büyük (en fazla 1 MB).',
  svgGuvenlik: 'Bu SVG dosyası güvenlik nedeniyle kabul edilmedi (betik, dış bağlantı veya gömülü içerik var). Düz bir SVG veya PNG yükleyin.',
});
