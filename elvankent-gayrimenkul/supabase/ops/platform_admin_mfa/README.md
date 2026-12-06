# Platform yöneticisi MFA zorunluluğu runbook'u — `supabase/pending/20261206000001_platform_admin_mfa.sql` (P1-A, K)

Yalnızca **sahip**, **yazılı onaydan sonra** çalıştırır (Supabase SQL Editor). CI `scripts/rehearse-runbooks.sh` ile prova eder;
davranış `tests/security/platform-admin-mfa.test.mjs` (PM-01…07).

**Ne yapar:** KARAYS süper yönetici yetkisi (`is_super_admin()`) yalnız iki adımlı doğrulanmış (**aal2**) oturumda geçerli olur.
Şifresi ele geçirilmiş bir süper admin hesabı, telefondaki kod olmadan platform işlemi yapamaz (doğrudan API dahil). Ofis
kullanıcılarının girişi **değişmez**. Zorunluluk `platform_settings.require_platform_admin_mfa` (varsayılan `true`) ile yönetilir;
bu değer **API ile değiştirilemez** (süper admin ve service_role dahil: güncelleme tetikleyiciyle, satır silip yeniden ekleme yetkiyle kapalı), yalnız SQL Editor ile.

| Konu | Durum |
|---|---|
| Bağımlılık | Yok (M/20260928000002_stage3_mfa.sql canlıda) |
| Kod sırası | Serbest: uygulama fonksiyon yoksa eski davranışı (`PLATFORM_ADMIN_MFA_REQUIRED`) izler |
| Mevcut veri | Değişmez (yeni sütun varsayılanla eklenir) |
| Geri alma | `05_rollback.sql` (kurulmuş MFA faktörleri kalır) |

**Sıra:**
1. **Önce (zorunlu)** her süper admin hesabında MFA kur; 01'in 7. satırı faktörsüz süper admin varken **DUR** verir. Neden: faktörü
   olmayan hesapta ilk kodu, şifreyi bilen herkes kurabilir. Kurulum: karays.com/platform/giris ile gir → aynı sekmede
   `karays.com/admin/dogrulama?kurulum=1&next=%2Fplatform` adresini aç → telefondaki doğrulama uygulamasıyla (Google Authenticator, Microsoft Authenticator vb.) QR
   kodunu okut → ilk kodu gir. (Kilitlenme olmaz: faktörsüz hesap 03 sonrası ilk girişte kurulum ekranına yönlenir.)
2. Taze yedek → 01 (DUR yok; 7. satır TAMAM olmalı) → 02 (çıktıyı sakla) → 03 → 04 (1–5 TAMAM).
   03 anında açık olan kodsuz (aal1) süper admin oturumları yetkisini hemen kaybeder; yeniden kod girilir.
3. **Kabul testi (~3 dk):** platformdan çık → yeniden gir → kod ekranı gelir → kodu gir → konsol açılır. Bir ofis kullanıcısıyla
   (MFA'sız danışman) ofis paneline gir → kod istenmez.

## Erişim kaybı ve kurtarma

| Durum | Ne yapılır |
|---|---|
| Telefon kayboldu / uygulama silindi | Supabase panel › Authentication › Users › süper admin hesabı › **MFA factors** › faktörü sil, **hemen ardından** yeniden kur (faktör silindiği anda şifreyi bilen kişi kendi kodunu kurabilir; gerekirse önce şifreyi de değiştir). Sonraki girişte yeni kurulum istenir. Supabase hesabının kendisi de MFA ile korunmalıdır (Supabase › Account › Security). |
| Supabase paneline de erişim yok | Supabase destek (hesap kurtarma). KARAYS tarafında yapılacak bir şey yoktur; bu yüzden Supabase hesabının kurtarma kodları ayrıca saklanmalıdır. |
| Telefon saati kaymış ("kod hatalı") | Telefonda tarih/saat "otomatik" olmalı; kod 30 sn geçerlidir. |
| Acil durumda zorunluluğu geçici kapatmak | SQL Editor: `update public.platform_settings set require_platform_admin_mfa = false where id;` → iş bitince `true`. Faktörü olan hesap kapalıyken de kod girer (eski kural). Bu değişiklik denetim günlüğü yerine Supabase SQL geçmişinde görünür. |
| İkinci (yedek) cihaz | Bugünkü arayüz tek faktör kurar. Yedek için aynı QR kodu kurulum anında iki cihaza okutulabilir (aynı gizli anahtar). |

Testler: `tests/security/platform-admin-mfa.test.mjs` (PM-01…07), `tests/unit/platform-mfa.test.mjs`, `tests/e2e/platform-mfa.spec.ts`.
