import { modul } from '@/i18n/cekirdek';

/** Sunucuda çizilen çerçeve: üst çubuk desenleri, içeriğe geç, bakım/önizleme, demo şeridi, sayfa konumu, 404, ilan listesi başlığı */
export const CERCEVE = modul('site/cerceve', {
  /** Ziyaretçinin ofise gönderdiği hazır ileti */
  whatsappMesaj: 'Merhaba, bilgi almak istiyorum.',
  icerigeGec: 'İçeriğe geç',
  telefon: 'Telefon',
  whatsappIleYazin: 'WhatsApp ile yazın',
  calismaSaatleri: 'Çalışma saatleri',
  ilanAra: 'İlan ara',
  aramaOrnegi: 'Semt, ilan adı veya ilan no',
  ara: 'Ara',
  hizliKesif: 'Hızlı keşif',
  haritadaAra: 'Haritada ara',
  yakinda: 'Sitemiz çok yakında yayında',
  bakimda: 'Sitemiz kısa bir bakımda',
  yakindaAciklama: 'Yeni web sitemiz hazırlanıyor.',
  /** Abonelik askısı: ziyaretçiye abonelik ayrıntısı söylenmez (platform/tenant/subscription-site-state.ts) */
  askidaAciklama: 'Bu site geçici olarak hizmet dışıdır. Lütfen daha sonra tekrar deneyin.',
  bakimdaAciklama: 'Kısa süre içinde tekrar hizmetinizdeyiz. Anlayışınız için teşekkür ederiz.',
  onizleme: 'ÖNİZLEME · Yayınlanmamış değişiklikler gösteriliyor; canlı site etkilenmez.',
  onizlemedenCik: 'Önizlemeden çık',
  demo: 'DEMO ORTAMI · Bu sitedeki ilanlar, kişiler ve bilgiler örnektir; gerçek değildir.',
  sayfaKonumu: 'Sayfa konumu',
  anaSayfa: 'Ana sayfa',
  ilanlar: 'İlanlar',
  bulunamadi: 'Aradığınız gayrimenkul bulunamadı.',
  bulunamadiAciklama: 'Sayfa taşınmış, ilan yayından kaldırılmış veya adres hatalı yazılmış olabilir. Güncel ilanlarımıza göz atabilirsiniz.',
  anaSayfayaDon: 'Ana sayfaya dön',
  ilanlaraGit: 'İlanlara git',
  /** Sayı kalın yazılır (lib/sayi-metni.ts) */
  ilanSayisi: { other: '{n} ilan' },
  bolgeRehberi: '{bolge} bölge rehberi →',
  aramaSonuclari: 'Arama sonuçları',
  bolgeler: 'Bölgeler',
  tumBolgeler: 'Tüm bölgeler',
  /** Harita sağlayıcısının atıf satırı; {osm} bağlantıdır */
  haritaAtfi: '{osm} katkıda bulunanlar',
});
