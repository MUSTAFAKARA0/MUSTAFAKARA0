import { modul } from '@/i18n/cekirdek';

/** Satış aşamalarını adlandırma ve sıralama (components/admin/crm/stage-manager.tsx) */
export const ASAMA_YONETIMI = modul('panel/asama-yonetimi', {
  baglantiYok: 'Sunucuya ulaşılamadı. Bağlantınızı kontrol edip tekrar deneyin.',
  acikAsamalar: 'Açık aşamalar (sıralı)',
  acik: '{n} açık',
  acikUyarisi: 'talep var; arşivlemek için önce talepleri taşıyın',
  yukari: '{asama} yukarı',
  asagi: '{asama} aşağı',
  arsivle: '{asama} aşamasını arşivle',
  kazanildiSabit: 'Satış kazanıldı (sabit)',
  kaybedildiSabit: 'Satış kaybedildi (sabit)',
  yeniAd: 'Yeni aşama adı',
  yeniIpucu: 'Yeni aşama (ör. Ekspertiz)',
  ekle: 'Ekle',
  arsivlenmis: 'Arşivlenmiş aşamalar',
  geriAl: 'Geri al',
  asamaAdi: '{asama} aşamasının adı',
  adiKaydet: 'Adı kaydet',
});
