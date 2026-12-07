# Satış aşamaları, Kanban ve zaman çizelgesi (P2-B, SP)

Kaynak: `supabase/pending/20261215000001_sales_pipeline.sql`. Sahibin onayı: "KARAYS 3.0 – P2-A Kabulü ve P2-B Geliştirme Onayı" §4–§5.
**Canlıya uygulama ayrı yazılı onaya tabidir.** Ön koşul: P2-A (customer_management), P2-0 (feature_matrix), L.

## Ne değişir

- Her ofise 8 standart aşama: Yeni · İletişim kuruldu · Görüşme · Randevu / gösterim · Takipte · Pazarlık / teklif · Kazanıldı · Kaybedildi.
- Açık talepler durumlarına karşılık gelen aşamaya yerleşir; kapanmış / iptal talepler aşamasız kalır. Talep durumu (eski liste)
  aynen kalır ve aşamayla eşlenir. Güncelleme zamanları değişmez, geçiş sırasında geçmiş kaydı yazılmaz.
- Başlangıç: talep detayında standart aşamalar arasında taşıma. Profesyonel / Kurumsal: Kanban panosu (/admin/satis), özel
  aşamalar (/admin/satis/asamalar), müşteri zaman çizelgesi.

## Sıra

| Adım | Dosya | Ne yapar | Beklenen |
|---|---|---|---|
| 1 | `01_preflight.sql` | Yalnız okur | Hiçbir satırda **DUR** yok |
| 2 | `02_save_state.sql` | Yalnız okur; geri dönüş referansı | Çıktıyı saklayın |
| 3 | `03_apply.sql` | Tek işlem; kendi kontrolünü yapar, tutmazsa her şeyi geri alır | aşama = 8 × ofis |
| 4 | `04_postflight.sql` | Yalnız okur | 1–7 ve 11 **TAMAM**, 8 = 0, 10 = 02 satır 2 ve 4 |
| — | `05_rollback.sql` | Geri dönüş (gerekirse) | DUR yoksa tek işlemde geri alır |

## Uyarılar

- **Geri dönüşte önce uygulamayı** P2-B öncesi sürüme döndürün (Vercel'de önceki dağıtım), sonra 05'i çalıştırın: yeni kod
  silinen sütunları okur.
- 03 tek işlemdir ve leads tablosunu kısa süre kilitler (bugünkü veri boyutunda saniyenin altında). 01 satır 10, tablo
  20 000 talebi aşarsa DURUR; o durumda parçalı geçiş planı hazırlanır.
- Kazanıldı'ya taşınan talepler geri dönüşten sonra "Kapandı" durumunda kalır (talep durumu geri alınmaz).
- P2-A runbook'u (`customer_management/03_apply.sql`) SP'den sonra yeniden çalıştırılırsa SP etkilenmez (ayrı nesneler).
- Geri dönüş özel aşamaları, aşama geçmişini, tahmini değer ve satış sonuçlarını siler; 05 bu durumda durur. Bilinçli geri dönüş
  için dışa aktardıktan sonra `set karay.sp_rollback_force = 'evet';` ile çalıştırın.
