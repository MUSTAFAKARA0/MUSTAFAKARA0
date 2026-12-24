import { modul } from '@/i18n/cekirdek';

/** Fotoğraf kaydına yazılan hata nedenleri (media_assets.error). Veritabanında Türkçesi durur; modules/media/hata-metni.ts ekrandaki karşılığını bulur */
export const FOTOGRAF_HATASI = modul('panel/fotograf-hatasi', {
  bicim: 'Bu dosya desteklenmeyen bir formatta. JPG, PNG, WEBP veya AVIF yükleyin.',
  bozuk: 'Dosya okunamadı. Bozuk veya desteklenmeyen bir görsel olabilir.',
  cozunurluk: 'Bu görselin çözünürlüğü çok yüksek (en fazla 100 megapiksel).',
  heic: 'HEIC dosyası sunucuda işlenemiyor. Lütfen fotoğrafı JPEG olarak kaydedip tekrar yükleyin.',
  boyutsuz: 'Görsel boyutları okunamadı.',
  bicimCozunurlugu: 'Bu görselin çözünürlüğü bu dosya biçimi için çok yüksek (en fazla 65 megapiksel). Fotoğrafı standart JPEG olarak kaydedip tekrar yükleyin.',
  kucuk: 'Görsel çok küçük ({en}×{boy}). En az {enAz}×{boyAz} piksel olmalı.',
  orijinalYok: 'Orijinal dosya depolamada bulunamadı; yükleme tamamlanmamış olabilir.',
  sinir: 'Dosya 50 MB sınırını aşıyor.',
  islenemedi: 'Görsel işlenemedi.',
  varyant: 'Varyantlar depolamaya yazılamadı.',
  sonlandirilamadi: 'Fotoğraf sonlandırılamadı.',
  kota: 'quota: depolama kotası doldu.',
});
