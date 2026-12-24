import { modul } from '@/i18n/cekirdek';

/** Bildirim zilinin metinleri (modules/crm/notifications.ts); yalnız sunucuda üretilir. Anahtar: tur.kod */
export const BILDIRIM = modul('panel/bildirim', {
  'tur.task_assigned': 'Size görev atandı',
  'tur.task_due': 'Bugün son günü olan görev',
  'tur.task_overdue': 'Geciken görev',
  'tur.task_reminder': 'Görev hatırlatması',
  'tur.lead_assigned': 'Size talep atandı',
  'tur.appointment_assigned': 'Size randevu atandı',
  'tur.match_new': 'Yeni eşleşme',
  'tur.collection_opened': 'Sunumunuz ilk kez açıldı',
  'tur.collection_appointment': 'Sunumdan randevu isteği',
  talep: 'Talep',
  ilan: 'İlan',
  randevu: 'Randevu',
  kriter: '{ref} · müşteri kriterine uydu',
  seckiAcildi: 'Müşteriniz paylaştığınız seçkiyi açtı',
  talepEkraninda: 'Talep ayrıntısı Talepler ekranında',
  bildirim: 'Bildirim',
  erisilemez: 'Kayıt artık erişilebilir değil',
});
