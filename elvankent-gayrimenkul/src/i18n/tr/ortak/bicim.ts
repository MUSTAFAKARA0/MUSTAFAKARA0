// '#i18n/…' (package.json › imports): lib/format.ts takma ad çözücüsü olmadan, düz Node ile de yüklenir (tests/security)
import { modul } from '#i18n/cekirdek';

/** lib/format.ts: fiyat, göreli tarih, evet/hayır */
export const BICIM = modul('ortak/bicim', {
  fiyatIcinArayin: 'Fiyat için arayın',
  aylikFiyat: '{fiyat} / ay',
  bugun: 'Bugün',
  dun: 'Dün',
  gunOnce: '{n} gün önce',
  haftaOnce: '{n} hafta önce',
  ayOnce: '{n} ay önce',
  evet: 'Evet',
  hayir: 'Hayır',
  // Oda bilgisi Türkçede verideki yazımıyla ("3+1") gösterilir; bu satırları yalnız başka dil kullanır (formatRooms)
  'oda.tam': '{yatak}+{salon}',
  'oda.yatak': '{n}{arti}',
  'oda.salon': '{n}',
  'oda.yatakDar': '{n}{arti}',
  'oda.salonDar': '{n}',
  'oda.studyo': '1+0',
});
