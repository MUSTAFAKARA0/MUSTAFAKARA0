# Görev yetkisi: okuma = yazma, görme ≠ devretme (TS)

`supabase/pending/20270308000001_task_scope.sql` — sahip kararı (16.12.2026), bulgular G-1 ve G-2.

**G-1:** görev okuma politikası ile yazma fonksiyonları artık **aynı kuralı** (`crm_task_visible_for`; yazma tarafında `crm_task_visible` girişiyle) kullanır. Müşteriye erişimi
kalkan eski sorumlu ya da görevi oluşturan kişi görevi okuyamaz, düzenleyemez, tamamlayamaz, müşteri bağını koparamaz. Sorumlusuz
görevde (havuz kapalı ofis) ilgisiz danışmanın yazabilmesi de kapanır.

**G-2:** görev sorumlusunu belirlemek yalnız **sahip ve yöneticidedir**. Danışman yeni görevi yalnız kendine açar; sorumluyu
değiştiremez; tek istisna sorumlusuz görevi kendine almaktır. "Tümü" görünürlüğü devretme hakkı vermez.

**Değişmeyenler:** tablo, sütun, tetikleyici, bildirim, paket ve abonelik kuralları; sahip / yönetici davranışı; danışman
çıkarılınca devir, müşteri birleştirme ve anonimleştirme yolları. Mevcut veri değişmez.

| Adım | Dosya | Not |
|---|---|---|
| Ön kontrol | `01_preflight.sql` | Yalnız okur; 4. ve 5. satır canlıdaki tanımın P2-C1 ile aynı olduğunu doğrular |
| Durum kaydı | `02_save_state.sql` | Yalnız okur |
| Uygulama | `03_apply.sql` | Tek işlem (21,1 KB); iki yardımcı, iki fonksiyon, bir politika |
| Son kontrol | `04_postflight.sql` | 1. satır TAMAM |
| Geri alma | `05_rollback.sql` | P2-C1 tanımına birebir döner (açıklar yeniden oluşur); veri silmez |

Sıra: `tasks_today` ve `assignment_scope` uygulanmış olmalıdır.

Testler: `tests/security/task-visibility.test.mjs` (TV-01…09), `tests/security/task-assignment.test.mjs` (TA-01…09).
