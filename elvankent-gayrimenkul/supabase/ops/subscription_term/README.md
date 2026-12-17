# Abonelik dönemi: elle plan atamada süresiz tam hak yok; ödeme olayları yalnız faturalama yetkilisine (ST)

`supabase/pending/20270412000001_subscription_term.sql` — abonelik bulguları 3 ve 4 (17.12.2026, ana dalda doğrulandı).

Yalnızca **sahip**, **yazılı onaydan sonra** çalıştırır (Supabase SQL Editor). CI `scripts/rehearse-runbooks.sh` ile prova eder;
davranış `tests/security/subscription-term.test.mjs` (ST-01…07), `tests/unit/subscription-term.test.mjs`.

**Bulgu 3 (öncelikli):** Konsoldaki "Plan ve abonelik" formu (`platform_set_org_plan`) "Aktif" atamada `renewal_at` yazmıyordu.
`org_entitlement_core` dönem sonu ve iptal bildirimi olmayan aktif aboneliği **süresiz tam hak** (`active_open_ended`) sayar:
elle "Aktif" yapılan her ofis ödeme alınmadan süresiz tam hak kazanıyordu.
**Şimdi:** "Aktif" atamada dönem sonu yazılır. Konsol formu dönem sonunu zorunlu ister (1 ay / 1 yıl kısayolu ya da tarih);
eski çağrı (dönem sonu yok) varsayılan **1 ay** alır. Sınır: bugünden sonra, en çok 400 gün (ödeme olayıyla aynı). Deneme
(14 gün) ve ödeme gecikmesi davranışı aynıdır; bu durumlarda dönem sonu verilemez. Denetim kaydı: `subscription.plan_set`.

**Bulgu 4:** `subscription_payment_events` okuma politikası `settings.manage`'e bağlıydı (yönetici de görüyordu); `billing.manage`
yalnız sahipte. **Şimdi:** süper yönetici + `billing.manage`. Abonelik satırının kendisi (`subscriptions`, üye okur) değişmez.

| Konu | Durum |
|---|---|
| Bağımlılık | L (`subscription_entitlements`) canlıda olmalı (01 DUR verir) |
| Mevcut veri | **Değişmez.** Süresiz aktif abonelikler (ör. Elvankent) olduğu gibi kalır; 01 satır 7 sayısını yazar, 04 aynı olmalı |
| Süresiz abonelikler | Konsol › Organizasyonlar üstte uyarıyla listeler; ofis sayfasında uyarı. Dönem ataması süper yöneticinin elle kararıdır (Plan ve abonelik › Aktif + dönem sonu) |
| Bayraklar | `enforce_subscription_policy`, `enforce_subscription_limits`, `enforce_feature_matrix` DEĞİŞMEZ |
| Ödeme olayı fonksiyonu | `platform_record_payment_event` DEĞİŞMEZ (sırasız `failed` ve `cancelled` bulguları P6 çekirdeğinde ele alınır) |
| Kod sırası | Önce veritabanı (03), sonra uygulama. Uygulama önce giderse konsolda "Aktif" atama "bekleyen migration ST" uyarısıyla reddedilir (süresiz abonelik açılmaz); deneme / ödeme gecikmesi ataması çalışır. Eski uygulama yeni veritabanıyla çalışır (dönem sonu varsayılan 1 ay) |
| Geri alma | `05_rollback.sql`: eski fonksiyon ve politika birebir döner; girilmiş dönem sonları ve denetim kayıtları kalır. Geri dönüşten sonra "Aktif" atama yeniden süresiz tam hak açar |

| Adım | Dosya | Not |
|---|---|---|
| Ön kontrol | `01_preflight.sql` | Yalnız okur; 5. satır eski gövde özetini ve politikayı doğrular |
| Durum kaydı | `02_save_state.sql` | Yalnız okur |
| Uygulama | `03_apply.sql` | Tek işlem; bir fonksiyon (imza `+ p_renewal_at`), bir politika |
| Son kontrol | `04_postflight.sql` | 1–3. satır TAMAM; 4–5. satır 02 ile aynı |
| Geri alma | `05_rollback.sql` | Eski tanımlara birebir döner; veri değişmez |
