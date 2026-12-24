import { modul } from '@/i18n/cekirdek';

/** Görev ve takvim eylemlerinin iletileri (app/actions/admin-tasks.ts, admin-calendar.ts, modules/crm/tasks.ts); yalnız sunucuda okunur */
export const GOREV_ISLEM = modul('panel/gorev-islem', {
  guncellendi: 'Görev güncellendi.',
  eklendi: 'Görev eklendi.',
  tamamlandi: 'Görev tamamlandı.',
  yenidenAcildi: 'Görev yeniden açıldı.',
  iptalEdildi: 'Görev iptal edildi.',
  ustlenildi: 'Görev üstlenildi.',
  cakisma: 'Bu kayıt siz düzenlerken değişti. Takvimi yenileyip tekrar deneyin.',
  tarih: 'Geçerli bir tarih seçin.',
  saat: 'Saat SS:DD biçiminde olmalı.',
  kapaliGorev: 'Kapalı görevin zamanı değiştirilemez; önce yeniden açın.',
  gorevZamani: 'Görevin zamanı değiştirildi.',
  kapaliRandevu: 'Tamamlanan ya da iptal edilen randevunun zamanı değiştirilemez.',
  randevuZamani: 'Randevunun zamanı değiştirildi.',
  'db.invalid_task': 'Görev bilgileri geçersiz (başlık, tarih ya da hatırlatma).',
  'db.forbidden_assignment': 'Görev sorumlusunu yalnız ofis sahibi ya da yöneticisi değiştirebilir.',
});
