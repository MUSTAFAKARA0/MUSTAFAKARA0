import { modul } from '@/i18n/cekirdek';

/** /blog ve /blog/{yazı}; yazının kendisi ofisin metnidir */
export const BLOG = modul('site/blog', {
  baslik: 'Gayrimenkul rehberi',
  baslikSayfa: 'Gayrimenkul rehberi – Sayfa {sayfa}',
  metaAciklama: '{ofis} rehberi: alım, satım, kiralama ve yatırım süreçleri hakkında bilgilendirici yazılar.',
  aciklama: 'Alım, satım, kiralama ve yatırım süreçlerinde bilmeniz gerekenler; tapu, kredi ve bölge bilgileri.',
  yaziyiOkuyun: 'Yazıyı okuyun',
  bosBaslik: 'Henüz yazı yayınlanmadı',
  bosAciklama: 'Şu anda yayında rehber yazısı yok. Güncel ilanlara göz atabilirsiniz.',
  bulunamadi: 'Yazı bulunamadı',
  okumaSuresi: { other: '{n} dk okuma' },
  sonGuncelleme: 'Son güncelleme: {tarih}',
  iletisim: 'İletişim',
  birlikteBulalim: 'Aradığınız gayrimenkulü birlikte bulalım',
  birlikteBulalimMetin: 'Bütçenizi ve beklentilerinizi paylaşın; uygun seçenekleri sizin için değerlendirelim.',
  ilanlariInceleyin: 'İlanları inceleyin',
  bizeUlasin: 'Bize ulaşın',
  digerYazilar: 'Diğer yazılar',
  tumYazilar: 'Tüm yazılar',
});
