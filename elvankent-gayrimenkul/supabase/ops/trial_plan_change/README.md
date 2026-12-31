# Denemede paket değişikliği runbook'u — `supabase/pending/20270614000007_trial_plan_change.sql` (TP)

Yalnızca **sahip**, **yazılı onaydan sonra** çalıştırır (Supabase SQL Editor ya da psql). CI `scripts/rehearse-runbooks.sh` ile prova
eder; davranış `tests/security/trial-plan-change.test.mjs` (TP-01…) ile sınanır.

**Sorun:** `platform_set_org_plan` her "Deneme" atamasında 14 günlük yeni kayıt açar. Konsol eski bitişi ikinci bir istekle geri
yazıyordu; ikinci istek başarısız olursa ya da birincinin yanıtı kaybolursa ofisin kalan deneme süresi 14 güne iniyordu.

**Ne yapar:** `platform_change_trial_plan(ofis, yeni paket, beklenen paket, beklenen bitiş)` fonksiyonunu ekler. Eski satırı kapatır,
yeni satırı **eski bitişle** açar, denetim kaydını yazar. Hepsi tek işlemdir.

| Konu | Kural |
|---|---|
| Kim çağırır | Yalnız iki adımlı doğrulanmış (aal2) süper yönetici; service_role, SQL Editor, ofis kullanıcısı ve ziyaretçi çağıramaz |
| Eşzamanlılık | Ödeme olayları ve (`subscription_term` uygulanmışsa) `platform_set_org_plan` ile aynı ofis kilidi; istekler sırayla işlenir. Uygulanmamışsa satır kilidi ve tek güncel abonelik dizini korur |
| Ret | Denemede değil: `no_trial_subscription` · deneme bitmiş: `trial_expired` · paket ya da bitiş ekrandakinden farklı: `subscription_changed` · bilinmeyen paket: `invalid_plan`. Reddedilen istek hiçbir satır yazmaz |
| Yinelenen istek | `unchanged` döner; yeni satır ve denetim kaydı açılmaz |
| Denetim | `subscription.trial_plan_changed`: eski ve yeni paket, deneme bitişi |
| Bağımlılık | Yalnız ana migration'lar; başka bekleyen dosyaya bağlı değil |
| Değişmeyen | `platform_set_org_plan`, `platform_set_trial_end`, ödeme olayları, tablolar, politikalar, mevcut veri |
| Kod sırası | Serbest. Fonksiyon yokken konsol, denemedeki ofiste paket değişikliğini kapalı gösterir ve **hiçbir şey yazmaz**. **31.12.2026'dan sonraki kod bu paketi kurulu varsayar**: paket geri alınırsa ilgili konsol işlemi hata verir ve hiçbir şey yazmaz; önce eski uygulama sürümüne dönülür. |
| Geri alma | `05_rollback.sql` yalnız fonksiyonu kaldırır; abonelik satırları ve denetim kayıtları kalır |

**Bilinen sınırlar**
- Yeni satır ödeme sağlayıcısı bağını (`provider_*`, `billing_period`) taşımaz; `platform_set_org_plan` da taşımaz. Bugün bu alanları
  yazan kod yoktur. Çevrimiçi ödeme açılmadan önce ikisi birlikte ele alınmalıdır.
- Bitmiş denemeyi onayla yenileme eski yoldadır (`platform_set_org_plan`): tam o anda başka bir yönetici deneme bitişini uzatırsa yeni
  14 günlük deneme onun üzerine yazabilir. Bu dar aralık önceden de vardı.

**Sıra:** Taze yedek → `01` (DUR yok) → `02` (sakla) → `03` → `04` (1–2 TAMAM; 3. satır `02` ile aynı).
