import { modul } from '@/i18n/cekirdek';

/** Satış panosu ve satış aşamaları sayfaları (app/admin/(panel)/satis); yalnız sunucuda okunur */
export const SATIS = modul('panel/satis', {
  baslik: 'Satış panosu',
  asamalarBaslik: 'Satış aşamaları',
  paketBaslik: 'Kanban satış panosu Profesyonel ve Kurumsal paketlerde',
  paketAciklama: 'Başlangıç paketinde talepleri standart satış aşamalarına talep listesinden ve talep detayından taşıyabilirsiniz.',
  etkinDegil: 'Satış panosu henüz etkin değil',
  etkinDegilAciklama: 'Satış aşamaları güncellemesi uygulandığında pano burada görünür.',
  ekipUyesi: 'Ekip üyesi',
  musteri: 'Müşteri',
  aciklama: 'Talepleri aşamalar arasında sürükleyin ya da kartın üzerinde aşama seçin. Kazanılan ve kaybedilenler son 30 gün için görünür.',
  tumTalepler: 'Tüm talepler',
  banaAtananlar: 'Bana atananlar',
  asamalar: 'Aşamalar',
  acikTalep: 'Açık talep',
  hattakiDeger: 'Hattaki tahmini değer',
  kazanilan: 'Kazanılan (90 gün)',
  kaybedilen: 'Kaybedilen (90 gün)',
  enSik: '{adet} · en sık: {neden}',
  panoSiniri: 'Panoda en çok 500 açık talep gösterilir; diğerleri talep listesindedir.',
  asamaPaketBaslik: 'Özelleştirilebilir aşamalar Profesyonel ve Kurumsal paketlerde',
  asamaPaketAciklama: 'Başlangıç paketinde standart satış aşamaları kullanılır.',
  asamaEtkinDegil: 'Satış aşamaları henüz etkin değil',
  asamaAciklama: 'Aşamaları ofisinizin çalışma biçimine göre adlandırın ve sıralayın. Kazanıldı ve Kaybedildi sabittir; açık talebi olan aşama arşivlenemez.',
  asamaKisitli: 'Aboneliğiniz kısıtlı: aşamalar şu anda değiştirilemez.',
});
