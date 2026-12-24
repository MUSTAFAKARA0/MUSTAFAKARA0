# Bildirim ayarı işlem kaydı düzeltmesi runbook'u — `supabase/pending/20270616000002_notification_audit_fix.sql` (BN)

Bekleyen migration'ı canlıda **tek başına** uygulayan betikler. Yalnızca **sahip**, **yazılı onaydan sonra** çalıştırır.
CI `scripts/rehearse-runbooks.sh` ile yerel veritabanında prova eder.

**Ne yapar:** Kayıtlı bildirim ayarında adres ya da "yeni talep" seçimi değiştirilince ayar hata verip kaydedilmiyordu. Hata, işlem
kaydını yazan `audit_notification_settings()` fonksiyonunun iki satırındaydı; ikisi `array_append` ile düzeltilir. İşlem kaydına yine
yalnız değişen alanın adı yazılır, e-posta adresleri yazılmaz.

| Konu | Durum |
|---|---|
| Bağımlılık | Yok (temel şema) |
| Kod sırası | Serbest: uygulama kodu değişmez |
| Mevcut veri | Değişmez; 03 ve 05 kayıt sayılarını, sahibi ve yetkiyi işlem içinde karşılaştırır |
| Kesinti | Yok; `lock_timeout` 3 sn, aşılırsa hiçbir şey değişmez |
| Geri alma | `05_rollback.sql` — fonksiyon eski tanımına birebir döner; ayar değiştirme hatası geri gelir |

**Sınama:** `tests/security/notification-settings-audit.test.mjs` (BN-01…05) ve `tests/e2e/notification-settings.spec.ts` (BNE-01).

**Rol:** `postgres` (Supabase SQL Editor'ün varsayılanı).

**Sıra:** taze yedek → 01 (DUR yok) → 02 (sakla) → 03 → 04 (1–3 TAMAM; 4 ve 5, 02 ile aynı). Canlıda gerçek bir ofisin ayarını
değiştirerek deneme yapılmaz.
