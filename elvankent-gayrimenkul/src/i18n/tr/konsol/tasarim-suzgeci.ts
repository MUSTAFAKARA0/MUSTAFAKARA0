import { modul } from '@/i18n/cekirdek';

/** Tasarım ailesi süzgeci. Bölüm (segment) adları Türkçede site-factory/catalog-segments.ts kaynağından gelir; buradaki Türkçe karşılıktır (birim testi eşitler) */
export const TASARIM_SUZGECI = modul('konsol/tasarim-suzgeci', {
  filtreler: 'Tasarım ailesi filtreleri',
  segment: 'Segment',
  tumu: 'Tümü',
  ara: 'Tasarım ailelerinde ara',
  araIpucu: 'Ad, etiket veya kime uygun olduğu',
  sirala: 'Sırala',
  koyuTema: 'Koyu tema',
  temizle: 'Filtreleri temizle',
  sonucYok: 'Eşleşen aile yok',
  sonucTumu: { other: '{n} aile gösteriliyor' },
  sonucKismi: '{toplam} aileden {gosterilen} gösteriliyor',
  'bolum.konut': 'Konut',
  'bolum.villa-luks': 'Villa ve lüks',
  'bolum.sahil-yazlik': 'Sahil ve yazlık',
  'bolum.proje': 'Proje',
  'bolum.ticari': 'Ticari',
  'bolum.arsa': 'Arsa ve tarla',
  'bolum.kiralik': 'Kiralık',
  'bolum.kurumsal': 'Kurumsal',
  'bolum.butik': 'Butik',
  'bolum.miras': 'Tarihi doku',
  'bolum.koyu': 'Koyu tema',
});
