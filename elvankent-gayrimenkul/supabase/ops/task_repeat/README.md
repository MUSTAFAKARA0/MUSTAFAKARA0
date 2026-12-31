# Tekrarlayan görev runbook'u — `supabase/pending/20270625000001_task_repeat.sql` (TR)

Bekleyen migration'ı canlıda **tek başına** uygulayan betikler. Yalnızca **sahip**, **yazılı onaydan sonra** çalıştırır.
CI `scripts/rehearse-runbooks.sh` ile yerel veritabanında prova eder. **Canlıya uygulanmadı.**

| Konu | Durum |
|---|---|
| Ne değişir | Göreve dört boş sütun (tekrar, bitiş, ayın günü, sıradaki görev) ve iki yardımcı fonksiyon eklenir. `crm_save_task` tekrar alanlarını kabul eder; `crm_set_task_status` tekrarlayan görev tamamlanınca sıradaki tek görevi aynı işlemde açar |
| Mevcut veri | Değişmez: bütün görevler tek seferlik kalır. 03 ve 05 görev sayılarını, sahibi ve yetkiyi işlem içinde karşılaştırır |
| Bağımlılık | `tasks_today`, `task_scope` (canlıda uygulanmış). Öteki bekleyen paketlerin hiçbiri bu nesnelere dokunmaz; sıra serbesttir |
| Kod sırası | Serbest. Paket uygulanmadan panelde tekrar alanı görünmez, görevler bugünkü gibi çalışır |
| Kesinti | Yok; `lock_timeout` 3 sn, aşılırsa hiçbir şey değişmez |
| Geri alma | `05_rollback.sql` tekrarlayan görev varsa **DURUR** (tamamlanmış ve iptal edilmişler dahil); aşağıdaki **Geri alma** adımları. İki fonksiyon önceki tanımına birebir döner |

Paket kuruluyken `task_scope/04` iki görev fonksiyonunun özetini farklı bulur; bu beklenir. `task_scope` 03 ya da 05 çalıştırılacaksa önce bu paket geri alınır.

**Sıra:** taze yedek → 01 (DUR yok) → 02 (sakla) → 03 → 04 (1–4 TAMAM; 5 ve 6, 02 ile aynı) → panelde deneme görevi: **Tekrar: Her hafta**, tamamla, sıradaki göründü mü.

**Deneme görevini temizleme** (yoksa 05 durur): ilk görevi **Yeniden aç** (sıradaki kendiliğinden kalkar) → **Düzenle**, **Tekrar yok**, **Kaydet** → **İptal et**. Kapanmış görevin tekrarı panelden değiştirilemez; önce yeniden açılır.

## Geri alma

1. Taze yedek ve 02 (sakla).
2. Tekrarlayan görev kaldıysa sayısına bakın:

   ```sql
   select status, count(*) from public.tasks where repeat_rule is not null group by status;
   ```

   Yalnız deneme göreviyse yukarıdaki gibi panelden temizleyin. **Gerçek kullanım başladıysa** tekrar bilgisi kaybolur: önce listeyi saklayın (yalnız kimlik ve tekrar bilgisi), sahibin onayından sonra boşaltın. Görevler ve son tarihleri kalır, yalnız tekrarlanmaz olurlar.

   ```sql
   -- çıktıyı saklayın
   select id, status, repeat_rule, repeat_until, repeat_day, repeat_next from public.tasks where repeat_rule is not null or repeat_next is not null order by created_at;
   -- sonra
   update public.tasks set repeat_rule = null, repeat_until = null, repeat_day = null where repeat_rule is not null;
   ```

3. 05.
4. **Tekrar** alanı panelden en geç bir dakika içinde kalkar. Bu arada açık duran düzenleyicilerde kaydetme "Bilinmeyen alan" hatası verebilir; sayfa yenilenince düzelir. Beklemek istemezseniz uygulamayı yeniden dağıtın.
