# Bayrak yalnız sunucuda runbook'u — `supabase/pending/20270614000003_password_flag_server_only.sql` (G-SEC-11 C-1, PF)

Yalnızca **sahip**, **yazılı onaydan sonra** çalıştırır (Supabase SQL Editor ya da psql). CI `scripts/rehearse-runbooks.sh` ile
prova eder; davranış `tests/security/password-flag-server-only.test.mjs` (PFS-01…05) ile sınanır.

**Sorun (C-1):** `clear_password_change_required()` oturum açmış kullanıcıya açıktı. Üye sıfırlama bağlantısıyla giren
("şifre değişikliği bekliyor" bayraklı) kişi, şifresini değiştirmeden veri API'sinden bu fonksiyonu çağırıp bayrağı kaldırabiliyor
ve panelin tamamına geçebiliyordu.

**Ne yapar:** Fonksiyonun yürütme yetkisini `authenticated`, `anon` ve `PUBLIC`'ten alır; `service_role`'de bırakır. Bayrağı artık
yalnız uygulama temizler: `updatePassword` (src/app/actions/auth.ts), şifre değişikliği kimlik sunucusunda başarılı olduktan
**sonra**, aynı istekte, sunucu anahtarıyla. Fonksiyon gövdesi, tablolar, politikalar ve veri değişmez.

| Konu | Durum |
|---|---|
| Kod sırası | **Önce uygulama, sonra bu betik.** Ters sırada şifresini yeni değiştiren kullanıcı "durum kaldırılamadı" iletisini görür (M-2) ve Hesabım'da kalır; uygulama güncellenince şifreyi yeniden kaydetmek yeter. Uygulama sürümü migration'dan önce de çalışır (service_role ile temizler; sunucu anahtarı yoksa eski RPC yoluna düşer — bu geri dönüş yalnız migration ÖNCESİNDE çalışır; migration sonrasında anahtar yoksa veya geçersizse şifre değiştiren kullanıcı Hesabım'da kalır, açık oluşmaz) |
| Bağımlılık | Yalnız 20260926000007 (fonksiyon). Başka bekleyen dosyaya bağlı değil |
| Mevcut veri | Değişmez (bayraklı hesap sayısı 02 ve 04'te aynı olmalı) |
| Değişmeyen | Fonksiyon gövdesi (özet `b3fbb383f5ec90062877ddb05907b54e`; 01 / 03 farklıysa DUR), profil sütun yetkileri (oturum kullanıcısı yalnız `full_name`, `phone` güncelleyebilir), RLS |
| Geri alma | `05_rollback.sql`: `authenticated` yetkisini geri verir (önceki durum; canlı şema denetimindeki yetki özeti `authenticated + service_role`). Veri durağı gerekmez. **Geri alınınca C-1 yeniden açılır** |
| Kapsam dışı (C-2) | Bayraklı oturum, veri API'sinde (PostgREST) RLS'nin rolüne izin verdiği ölçüde kendi ofisinin verisine erişmeye devam eder; başka ofise erişemez. Kapı uygulama katmanındadır (`tests/security/password-flag-db-boundary.test.mjs`, PFB-01…04) |

| Adım | Dosya | Not |
|---|---|---|
| Ön kontrol | `01_preflight.sql` | Yalnız okur; 3–5 TAMAM, 7. satır uygulama öncesi `true` |
| Durum kaydı | `02_save_state.sql` | Yalnız okur; yetki listesi ve bayraklı hesap sayısı |
| Uygulama | `03_apply.sql` | Tek işlem; bir `revoke`, bir `grant`; sonda yetkileri denetler, tutmazsa geri alır |
| Son kontrol | `04_postflight.sql` | 1–2 TAMAM; 3. satır 02 ile aynı |
| Geri alma | `05_rollback.sql` | `authenticated` yetkisi geri; veri değişmez |

**Sıra:** Bayrağı service_role ile temizleyen uygulama sürümü canlıda → Vercel Production'da `SUPABASE_SERVICE_ROLE_KEY` tanımlı ve geçerli (01 bunu göremez; sahip panelden teyit eder) → taze yedek → 01 (DUR yok) → 02 (sakla) → 03 → 04
(1–2 TAMAM) → Hesabım'dan şifre değiştirme denemesi (sentetik hesapla).


**Beklenen fark:** 04 sonrasında `canli_sema_denetimi.sql` bu fonksiyonun yetki özetini (önceden `authenticated + service_role`) FARKLI gösterir; bu migration'ın amacıdır, hata değildir. Yetki artık yalnız `service_role`.
