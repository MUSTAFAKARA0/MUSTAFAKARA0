# Görev okuma politikası runbook'u — `supabase/pending/20270614000010_task_read_fast.sql` (TQ)

Bekleyen migration'ı canlıda **tek başına** uygulayan betikler. Yalnızca **sahip**, **yazılı onaydan sonra** çalıştırır.
CI `scripts/rehearse-runbooks.sh` ile yerel veritabanında prova eder.

**Ne yapar:** `tasks` tablosunun okuma politikasını (`tasks_read`) aynı kuralın daha hızlı yazılışıyla değiştirir. Eski yazılış,
danışmanın görünür her müşterili görevi için `crm_customer_visible()` fonksiyonunu ayrı ayrı çağırıyordu (görev başına ~10 ms). Yenisi
aynı koşulu `customers` tablosunun kendi okuma politikasıyla uygular; ofis ve müşteri kümeleri sorgu başına bir kez hesaplanır.

**Kim ne görür: değişmez.** Yazma yolu (`crm_save_task`, `crm_set_task_status`), yetkiler, fonksiyonlar ve veri de değişmez.

**Ölçüm** (yerel yük testi: 60.000 görev; 9.532 görevli ofis, 184 görevi gören danışman; 2 tur × 3 çalıştırma, ms):

| Sorgu | Önce | Sonra |
|---|---|---|
| Danışman, açık görevler | 231–309 | 16–39 |
| Danışman, bütün görevleri | 1.667–2.004 | 20–28 |
| Danışman, satış analitiği | 1.619–1.881 | 160–280 |
| Sahip, bütün görevler | 4,8–7,6 | 5,1–7,7 (değişmedi) |

**Eşdeğerliğin kanıtı**
- `tests/security/task-read-policy.test.mjs` (TQ-01…08) beklenen kümeleri sabitler ve **iki politikada da** geçer: sahip, yönetici,
  danışman (own / own_pool / all), editör, izleyici, başka ofis, askıdaki üye ve ofis, iki adımlı doğrulama, bekleyen şifre
  değişikliği, birden çok ofiste üye olan kişi, üyeliği olmayan platform yöneticisi, müşterisiz görev, silinmiş ve anonimleştirilmiş müşteri; okuma, ekleme, güncelleme, silme.
- Yük verisinde 30 ofisten 276 üyenin gördüğü görev kümeleri iki politikada birebir aynıdır.
- `01`, `03` ve `04` aynı ölçütü kullanır: `tasks_read`, `customers_read` ve `customers` `crm_scope` koşullarının özeti (boşluklar
  sadeleştirilmiş md5) ile komutu, rolü ve türü; dört görünürlük fonksiyonunun gövde özeti; `tasks` ve `customers` tablolarında satır
  güvenliğinin (RLS) açık olması. Biri farklıysa `01` ve `03` `DUR`, `04` `HATA` der: önce inceleyin, eşdeğerliği yeniden sınayın.
- `scripts/rehearse-runbooks.sh` bozuk durumları (koşula `or true` eklenmiş, elle sıkılaştırılmış, role açılmış, `customers`
  politikaları değişmiş, RLS kapalı) kurar ve betiklerin durduğunu, politikaya dokunmadığını sınar.

**Kabul edilen `tasks_read` tanımları:** `TS` (`task_scope`) ve `TQ` (bu değişiklik). `tasks_today`'in daha eski tanımı kabul edilmez;
önce `task_scope` uygulanır. `customers_read` temel şemadan, `crm_scope` `customer_management`'tan gelir; ikisinin de tek sürümü vardır.
Özetler Postgres 17'de ve varsayılan `search_path` (`"$user", public, extensions`) ile alınmıştır; başka bir ana sürüm ya da
`search_path` aynı politikayı farklı yazabilir, o durumda betikler yanlışlıkla geçmez, `DUR` der.

| Konu | Durum |
|---|---|
| Bağımlılık | `task_scope` (ve onun ön koşulları) |
| Kod sırası | Serbest: kod değişmez |
| Mevcut veri | Değişmez |
| Kesinti | Politika değişimi `tasks` tablosunu çok kısa süre kilitler (okuma dahil); `lock_timeout` 3 sn, aşılırsa hiçbir şey değişmez |
| Geri alma | `05_rollback.sql` — politika `task_scope` tanımına birebir döner; görünürlük aynı, hız eski. `tasks_read` elle değiştirilmişse ya da RLS kapalıysa `DUR` der, politikayı silmez |

**`task_scope` runbook'u ile ilişki:** TQ uygulandıktan sonra `task_scope/04` yine `TAMAM` verir. `task_scope/03` yeniden çalıştırılırsa
politika eski (yavaş) yazılışına döner; ardından bu runbook'un `03`'ü yeniden uygulanır. `task_scope/05` çalıştırılacaksa önce bu
runbook'un `05`'i çalıştırılır.

**Bakım kuralı:** `customers` okuma politikası ile `crm_customer_visible()` birlikte değiştirilir. Yalnız biri değişirse TQ-02 kırmızı olur.

**Rol:** betikleri `postgres` rolüyle çalıştırın (Supabase SQL Editor'ün varsayılanı). `03` ve `05` arama yolunu kendileri ayarlar; `01` ve `04`
başka bir rolle sağlam şemada da `DUR` / `HATA` verebilir. `tasks_read` gerçekten elle değiştirilmişse `task_scope/03` onu bilinen hâline döndürür.

**Sıra:** taze yedek → 01 (DUR yok) → 02 (sakla) → 03 → 04 (1. satır TAMAM) → kabul testi: danışman hesabıyla Görevler ve Analitik ›
Satış açılır; görev sayısı öncekiyle aynıdır.
