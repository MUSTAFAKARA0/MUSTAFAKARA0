import { modul } from '@/i18n/cekirdek';

/** /bolgeler ve /bolgeler/{bölge} */
export const BOLGE = modul('site/bolge', {
  metaAciklama: '{ofis} bölge rehberleri: güncel ilanlar ve yayındaki ilanlara göre fiyat aralıkları.',
  bolgeRehberi: 'Bölge rehberi',
  aciklama: 'Çalıştığımız bölgelerdeki güncel ilanlar ve yayındaki ilanlardan hesaplanan fiyat aralıkları.',
  bosBaslik: 'Henüz bölge sayfası yok',
  bosAciklama: 'Şu anda yayında bölge rehberi yok. Güncel ilanlara göz atabilirsiniz.',
  yayindaIlan: { other: '{n} yayında ilan' },
  ilcelereGore: 'İlçelere göre ilanlar',
  bolgeBaslik: '{bolge} satılık ve kiralık gayrimenkuller',
  /** Yalnız Türkçe olmayan sayfanın arama motoru açıklaması (ofisin tanıtımı Türkçedir) */
  bolgeMeta: '{bolge} bölgesindeki güncel ilanlar ve yayındaki ilanlardan hesaplanan fiyat aralıkları.',
  fiyatAraliklari: '{bolge} fiyat aralıkları',
  tutar: '{sayi} {birim}',
  medyan: 'medyan',
  aralik: 'Aralık: {enAz} – {enCok}',
  m2Medyani: 'm² medyanı {tutar}',
  azIlan: 'Fiyat aralığı gösterebilmek için bu bölgede aynı türde en az 3 yayında ilan gerekir.',
  hesapNotu: 'Değerler yalnızca şu anda yayındaki ilanlarımızın fiyatlarından otomatik hesaplanır; bölgenin genel piyasa ortalamasını temsil etmez.',
  bolgeIlanlari: '{bolge} ilanları',
  tumIlanlari: 'Tüm {bolge} ilanları ({adet}) →',
  sss: 'Sık sorulan sorular',
  harita: '{bolge} haritası',
  haritaEtiketi: '{bolge} bölgesi',
});
