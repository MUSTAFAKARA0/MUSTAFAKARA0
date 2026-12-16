# Görev bildirimi ve sabah özeti: görev görünürlüğüyle aynı kural (TN)

`supabase/pending/20270322000001_task_notify_scope.sql` — bulgu G-6 (16.12.2026).

Müşterisi başka danışmana devredilen ama görevde sorumlu kalan danışman, artık okuyamadığı görev (G-1) için bildirim ve sabah
özeti sayısı almaya devam ediyordu. Bu değişiklikle:

- **Bildirim:** `crm_sync_my_notifications` yeni bildirimi yalnız görev okuma politikasıyla **aynı kuraldan**
  (`crm_task_visible_for`) geçen görev için üretir; müşteri koşulu küme olarak hesaplanır (`crm_visible_customer_ids`). Daha önce üretilmiş olup görevi artık görünmeyen görev bildirimleri,
  kullanıcının kendi eşitlemesinde (panel açılınca) silinir. Erişim geri gelirse zamanlı bildirimler (hatırlatma, bugün,
  gecikme) yeniden üretilir; bir kerelik "size görev atandı" bildirimi yeniden üretilmez.
  Oturum geçici olarak yetkisiz göründüğünde (iki adımlı doğrulaması tamamlanmamış oturum, askıdaki ofis) hiçbir şey silinmez.
- **Sabah özeti:** `digest_compose` üç görev sayısını alıcının görebildiği görevlerle sınırlar (`digest_task_visible`; alıcı
  açık parametredir, kimlik taklidi yoktur).

**Değişmeyenler:** tablo, sütun, tetikleyici, politika, paket ve abonelik kuralları; görev atandığında üretilen bildirim;
talep ve randevu sayıları; sahip / yönetici ve "Tümü" görünürlüğündeki danışman. Görev, müşteri ve talep verisi değişmez.

**Bilinen sınır:** görevi göremeyecek bir danışmana görev atandığında atama bildirimi satırı üretilir ve danışmanın bir sonraki
eşitlemesine kadar durur (satırda yalnız görev kimliği vardır; başlık ve müşteri görünmez).

| Adım | Dosya | Not |
|---|---|---|
| Ön kontrol | `01_preflight.sql` | Yalnız okur; 4. ve 5. satır canlıdaki tanımın P2-C1 / P2-C2 ile aynı olduğunu doğrular |
| Durum kaydı | `02_save_state.sql` | Yalnız okur |
| Uygulama | `03_apply.sql` | Tek işlem (16,8 KB); iki yardımcı, iki fonksiyon |
| Son kontrol | `04_postflight.sql` | 1. satır TAMAM |
| Geri alma | `05_rollback.sql` | Önceki tanımlara birebir döner (G-6 yeniden oluşur); veri silmez |

Sıra: `tasks_today`, `calendar_digest` ve `task_scope` uygulanmış olmalıdır.

Testler: `tests/security/task-notify-scope.test.mjs` (TN-01…15).
