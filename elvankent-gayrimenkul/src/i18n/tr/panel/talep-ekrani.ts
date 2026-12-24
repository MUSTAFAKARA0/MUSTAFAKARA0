import { modul } from '@/i18n/cekirdek';

/** Talep sayfasının istemci parçaları: takip tarihi, görüşme kaydı, aşama ve satış bilgisi, arama kriterleri (components/admin/crm/lead-*.tsx) */
export const TALEP_EKRANI = modul('panel/talep-ekrani', {
  takipKaydedildi: 'Takip tarihi kaydedildi.',
  takipKaldirildi: 'Takip tarihi kaldırıldı.',
  sonrakiTakip: 'Sonraki takip',
  takibiKaldir: 'Takibi kaldır',
  kaydet: 'Kaydet',
  kayitEklendi: 'Kayıt eklendi.',
  kayitTuru: 'Kayıt türü',
  not: 'Not',
  gorusmeIpucu: 'Görüşmenin özeti, müşterinin beklentileri…',
  notIpucu: 'Not ekleyin…',
  kriterYok: 'Bu talepten henüz yapılandırılmış arama kriteri oluşturulmadı.',
  kriterNo: 'Kriter {no}',
  kritereDonustur: 'Kritere dönüştür',
  tumKriterler: 'Müşterinin tüm kriterleri',
  kazanildi: 'Satış kazanıldı olarak kapatıldı.',
  kaybedildi: 'Satış kaybedildi olarak kapatıldı.',
  asamaGuncellendi: 'Aşama güncellendi.',
  baglantiYok: 'Sunucuya ulaşılamadı. Bağlantınızı kontrol edip tekrar deneyin.',
  satisAsamasi: 'Satış aşaması',
  asamaYok: 'Aşama yok (kapanmış talep)',
  degerGecersiz: 'Tahmini değeri tam lira olarak yazın (ör. 4.500.000).',
  tahminiDeger: 'Tahmini işlem değeri (₺)',
  degerIpucu: 'ör. 4500000',
  oncelik: 'Öncelik',
});
