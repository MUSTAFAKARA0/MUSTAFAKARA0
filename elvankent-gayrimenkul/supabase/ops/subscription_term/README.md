# Abonelik dönemi: elle plan atamada süresiz tam hak yok; ödeme olayları yalnız faturalama yetkilisine (ST)

`supabase/pending/20270524000001_subscription_term.sql` — abonelik bulguları 3 ve 4 (17.12.2026, ana dalda doğrulandı).

Yalnızca **sahip**, **yazılı onaydan sonra** çalıştırır (Supabase SQL Editor). CI `scripts/rehearse-runbooks.sh` ile prova eder;
davranış `tests/security/subscription-term.test.mjs` (ST-01…09), `tests/unit/subscription-term.test.mjs`.

**Bulgu 3 (öncelikli):** Konsoldaki "Plan ve abonelik" formu (`platform_set_org_plan`) "Aktif" atamada `renewal_at` yazmıyordu.
`org_entitlement_core` dönem sonu ve iptal bildirimi olmayan aktif aboneliği **süresiz tam hak** (`active_open_ended`) sayar:
elle "Aktif" yapılan her ofis ödeme alınmadan süresiz tam hak kazanıyordu.
**Şimdi:** "Aktif" atamada dönem sonu yazılır. Konsol formu dönem sonunu zorunlu ister (1 ay / 1 yıl kısayolu ya da tarih);
eski çağrı (dönem sonu yok) varsayılan **1 ay** alır. Sınır: bugünden sonra, en çok 400 gün (ödeme olayıyla aynı). Deneme
(14 gün) ve ödeme gecikmesi davranışı aynıdır; bu durumlarda dönem sonu verilemez. Denetim kaydı: `subscription.plan_set`.

**Bulgu 4:** `subscription_payment_events` okuma politikası `settings.manage`'e bağlıydı (yönetici de görüyordu); `billing.manage`
yalnız sahipte. **Şimdi:** iki adımlı doğrulanmış (aal2) süper yönetici + `billing.manage`. Abonelik satırının kendisi
(`subscriptions`, üye okur) değişmez.

**İnceleme düzeltmeleri (PR #80):**
- **O-1:** `platform_set_org_plan` ödemesiz en çok 400 günlük tam hak açabildiği için yalnız **aal2** oturumdaki süper yöneticiye
  açıktır (`is_super_admin() VE session_aal() = 'aal2'`); MFA zorunluluğu bayrağı kapalı olsa bile aal1 oturum `42501` alır,
  hiçbir satır yazılmaz. Okuma politikasının süper yönetici dalı da aal2 ister. Konsol aal1 oturumda formu kapatır ve
  "Bu işlem için iki adımlı doğrulama gerekir" der; eylem veritabanına gitmeden reddeder.
- **D-1:** atama, ödeme olaylarının aldığı kurum kilidini alır (`pg_advisory_xact_lock(hashtextextended('payment:' || kurum, 0))`).
- **D-2:** `platform_open_ended_orgs()` (salt okunur, yalnız süper yönetici): süresiz aktif aboneliği olan kurumlar, ofis durumundan
  bağımsız (askıdakiler dahil), iptal bildirimi olan satır hariç. Konsol uyarı listesi bunu kullanır.

| Konu | Durum |
|---|---|
| Bağımlılık | L (`subscription_entitlements`) canlıda olmalı (01 DUR verir) |
| Mevcut veri | **Değişmez.** Süresiz aktif abonelikler (ör. Elvankent) olduğu gibi kalır; 01 satır 7 sayısını yazar, 04 aynı olmalı |
| Süresiz abonelikler | Konsol › Organizasyonlar üstte uyarıyla listeler; ofis sayfasında uyarı. Dönem ataması süper yöneticinin elle kararıdır (aal2 oturumla Plan ve abonelik › Aktif + dönem sonu) |
| Bayraklar | `enforce_subscription_policy`, `enforce_subscription_limits`, `enforce_feature_matrix` DEĞİŞMEZ |
| Ödeme olayı fonksiyonu | `platform_record_payment_event` DEĞİŞMEZ (sırasız `failed` ve `cancelled` bulguları P6 çekirdeğinde ele alınır) |
| Kod sırası | **Önce kod** (bu PR birleşir, Vercel yayınlar), **kısa süre sonra** migration (01 → 02 → yedek → 03 → 04). Aradaki pencerede kırılan TEK işlev: konsoldan "Aktif" plan atama / aktif ofisin planını değiştirme ("Dönem sonu ayarı henüz etkin değil (bekleyen migration ST)" mesajıyla reddedilir; süresiz abonelik açılmaz, veri değişmez). Deneme ve ödeme gecikmesi ataması çalışır (aal2 oturumla). Pencerede "Aktif" atama gerekiyorsa deneme olarak atanır, migration sonrası "Aktif"e çevrilir. Ters sıra (önce veritabanı) sessizce farklı davranır: eski konsol "Aktif"e uyarısız 1 aylık dönem yazar |
| Geri alma | **Yalnız `05_rollback.sql`; uygulama geri ALINMAZ.** Yeni uygulama eski veritabanıyla kapalı başarısız olur (yukarıdaki pencereyle aynı); eski uygulama ise eski fonksiyonla "Aktif" atamada yeniden süresiz tam hak açar. 05 eski fonksiyon ve politikayı birebir kurar, `platform_open_ended_orgs` kaldırılır; girilmiş dönem sonları ve denetim kayıtları kalır. **P6 ödeme çekirdeği (payment_provider) kuruluysa 05 DUR verir:** önce payment_extension/05 (varsa), sonra payment_provider/05 |
| Adım | Dosya | Not |
|---|---|---|
| Ön kontrol | `01_preflight.sql` | Yalnız okur; 5. satır eski gövde özetini ve politikayı doğrular |
| Durum kaydı | `02_save_state.sql` | Yalnız okur |
| Uygulama | `03_apply.sql` | Tek işlem; bir fonksiyon (imza `+ p_renewal_at`; aal2, ödeme kilidi), bir politika (aal2 süper yönetici + `billing.manage`), bir okuma fonksiyonu (`platform_open_ended_orgs`) |
| Son kontrol | `04_postflight.sql` | 1–3. ve 7. satır TAMAM; 4–5. satır 02 ile aynı |
| Geri alma | `05_rollback.sql` | Eski tanımlara birebir döner; veri değişmez; PP kuruluysa DUR |
