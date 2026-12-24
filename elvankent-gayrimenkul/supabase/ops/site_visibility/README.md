# Site durumu ve herkese açık okuma kapsamı runbook'u — `supabase/pending/20270616000003_site_visibility.sql` (SD)

Bekleyen migration'ı canlıda **tek başına** uygulayan betikler. Yalnızca **sahip**, **yazılı onaydan sonra** çalıştırır.
CI `scripts/rehearse-runbooks.sh` ile yerel veritabanında prova eder.

**Ne yapar:** Herkese açık okuma kapsamı sitenin yayın durumuyla aynı olur. Ofisin kendi üyeleri, platform yöneticisi ve sunucu için
kapsam değişmez. Yayında olmayan sitenin bilgi sayfası görünümünü (tema, renk, yazı tipi) korur.

| Konu | Durum |
|---|---|
| Bağımlılık | `subscription_entitlements` (canlıda uygulanmış) |
| Kod sırası | **Önce kod:** panel ve imzalı site önizlemesi yayında olmayan ofiste bu sürümle çalışır (`src/site-config/site-reader.ts` bulunan sürüm) |
| Mevcut veri | Değişmez; 03 ve 05 kayıt sayılarını, yayındaki ofislerin kapsamını, sahibi ve yetkiyi işlem içinde karşılaştırır |
| Kesinti | Yok; `lock_timeout` 3 sn, aşılırsa hiçbir şey değişmez |
| Geri alma | `05_rollback.sql` — iki fonksiyon önceki tanımına birebir döner |

**Sınama:** `tests/security/site-visibility.test.mjs` (SD-01…08) ve `tests/e2e/kapali-site.spec.ts` (KPS).

**Rol:** `postgres` (Supabase SQL Editor'ün varsayılanı).

**Sıra:** taze yedek → 01 (DUR yok) → 02 (sakla) → 03 → 04 (1–4 TAMAM; 5, 6 ve 7, 02 ile aynı) → panelde "Siteyi önizle".
