import { modul } from '@/i18n/cekirdek';

/** Satış hattı işlemlerinin iletileri (app/actions/admin-pipeline.ts); yalnız sunucuda okunur */
export const SATIS_ISLEM = modul('panel/satis-islem', {
  notUzun: 'Not en fazla 300 karakter olabilir.',
  tasindi: 'Talep taşındı.',
  satisKaydedildi: 'Satış bilgisi kaydedildi.',
  asamaBos: 'Aşama adı boş olamaz.',
  asamaUzun: 'Aşama adı en fazla 40 karakter olabilir.',
  asamaVar: 'Bu adla bir aşama zaten var.',
  asamaEklendi: 'Aşama eklendi.',
  asamaAdlandirildi: 'Aşama adı güncellendi.',
  siraGecersiz: 'Sıralama geçersiz.',
  siraKaydedildi: 'Aşama sırası kaydedildi.',
  asamaArsivlendi: 'Aşama arşivlendi.',
  asamaEtkin: 'Aşama yeniden etkin.',
});
