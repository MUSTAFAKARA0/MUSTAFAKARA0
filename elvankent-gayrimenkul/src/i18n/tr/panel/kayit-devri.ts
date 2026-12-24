import { modul } from '@/i18n/cekirdek';

/** Toplu kayıt devri (Kullanıcılar) ve danışman görünürlüğü (Ayarlar): components/admin/crm/{transfer-form,agent-scope-form}.tsx */
export const KAYIT_DEVRI = modul('panel/kayit-devri', {
  kimden: 'Kimden',
  danismanSecin: 'Danışman seçin',
  pasif: '{ad} (pasif)',
  kime: 'Kime',
  havuz: 'Ortak havuz (atanmamış)',
  kapanmislar: 'Kapanmış talepleri ve geçmiş randevuları da devret',
  kapanmislarAciklama: 'Önerilir: eski danışman bu müşterilerin geçmiş kayıtlarını da göremez.',
  kayitlariDevret: 'Kayıtları devret',
  onayBaslik: 'Kayıtlar devredilsin mi?',
  onayAciklama: '{kimden} kişisine atanmış müşteriler, {talepler} ve bekleyen randevular {kime} geçer. {kimden} bu kayıtlara erişimini hemen kaybeder (görünürlük "herkes görür" değilse).',
  butunTalepler: 'bütün talepler',
  acikTalepler: 'açık talepler',
  havuza: 'ortak havuza',
  devret: 'Devret',
  devredildi: '{musteri} müşteri, {talep} talep ve {randevu} randevu devredildi.',
  gorunurluk: 'Danışman görünürlüğü',
  kaydet: 'Kaydet',
});
