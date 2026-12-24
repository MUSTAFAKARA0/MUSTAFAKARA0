import { modul } from '@/i18n/cekirdek';

/** Liste, favoriler ve karşılaştırma sayfalarının sunucuda çizilen metni: sayfalama, sayfa başlıkları, bulunamadı, iskelet */
export const LISTE = modul('site/liste', {
  sayfalama: 'Sayfalama',
  oncekiSayfa: 'Önceki sayfa',
  onceki: 'Önceki',
  sonrakiSayfa: 'Sonraki sayfa',
  sonraki: 'Sonraki',
  sayfaNo: 'Sayfa {no}',
  /** Tarayıcı sekmesi: "Satılık gayrimenkuller – Sayfa 2" */
  sayfaliBaslik: '{baslik} – Sayfa {no}',
  ilanBulunamadi: 'İlan bulunamadı',
  ilanYokBaslik: 'Aradığınız gayrimenkul bulunamadı.',
  ilanYokAciklama: 'Bu ilan yayından kaldırılmış veya satılmış olabilir. Güncel ilanlarımıza göz atabilirsiniz.',
  favorilerim: 'Favorilerim',
  favorilerMeta: 'Favorilerinize eklediğiniz ilanlar.',
  favorilerAciklama: 'Beğendiğiniz ilanlar bu cihazda saklanır; üyelik gerekmez.',
  favorilerYukleniyor: 'Favoriler yükleniyor',
  karsilastirma: 'İlan karşılaştırma',
  karsilastirmaMeta: 'Seçtiğiniz ilanları fiyat, alan, oda, kat, bina yaşı ve özelliklerine göre yan yana karşılaştırın.',
  karsilastirmaAciklama: 'En fazla 4 ilanı yan yana karşılaştırabilirsiniz. İlan kartlarındaki “Karşılaştır” ile ekleyin.',
  karsilastir: 'Karşılaştır',
  ilanlarYukleniyor: 'İlanlar yükleniyor',
  ilanYukleniyor: 'İlan yükleniyor',
  bolgelerYukleniyor: 'Bölgeler yükleniyor',
});
