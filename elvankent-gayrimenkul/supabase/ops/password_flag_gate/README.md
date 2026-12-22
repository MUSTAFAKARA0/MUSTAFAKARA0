# Şifre değişikliği bekleyen oturuma veritabanı kapısı — `supabase/pending/20270614000004_password_flag_db_gate.sql` (G-SEC-11 C-2, PG)

Yalnızca **sahip**, **yazılı onaydan sonra** çalıştırır (Supabase SQL Editor ya da psql). CI `scripts/rehearse-runbooks.sh` ile
prova eder; davranış `tests/security/password-flag-db-boundary.test.mjs` (PFB-01…) ile sınanır.

**Sorun (C-2):** "Şifre değişikliği bekliyor" bayrağı yalnız uygulamada denetleniyordu; bayraklı oturum veri API'sine doğrudan
gidince kendi ofisinde rolünün izin verdiği veriye erişebiliyordu.

**Ne yapar:** `user_org_ids()` bayrak açıkken boş küme döner. Bütün ofis tablosu ve depolama politikaları ile
`has_org_permission()` kullanan fonksiyonlar kuralı kendiliğinden uygular (iki adımlı doğrulama kuralıyla aynı yer).
`set_require_admin_mfa()` ve yayınlanmamış site taslağı (`site_configs`, kısıtlayıcı okuma politikası) aynı koşulu ayrıca taşır. Bayrak tablodan okunur: kalkınca bir sonraki istekte erişim döner.

| Konu | Durum |
|---|---|
| Kod sırası | #108 (Hesabım kapısı) canlıda olmalı; bu betik için yeni uygulama sürümü gerekmez |
| Bağımlılık | 20260928000002, 20260930000002. **Ön koşul: `password_flag` (20270614000003).** 01 (satır 9) ve 03 denetler; uygulanmamışsa DUR |
| Diğer bekleyenler | `privilege_cleanup` ve `payment_extension` ile sırası serbest (ortak nesne yok) |
| Etki | 01 satır 10'daki üyeler şifre belirleyene kadar veri API'sinde de ofis verisi görmez; panelde zaten yalnız Hesabım açılıyordu |
| Bilerek açık | Kendi profili ve üyelik satırı, ofisin adı / markası / abonelik, özellik ve kurulum durumu, kendi bildirim (tür + kimlik) ve özet tercihi satırları, favoriler. Hesabım sayfası bunlarla açılır |
| Kapsam dışı | Süper yönetici yetkisi (`is_super_admin`) bayrağa bağlı değildir: platform girişinde zorunlu şifre adımı yok, eklenmeden kural kilitlenme yaratırdı; platform yetkisi ayrıca iki adımlı doğrulama ister |
| Sabah özeti (bilinçli sınır) | `digest_eligible()` bayrağa bakmaz: özeti açık ve şifre değişikliği bekleyen üyeye sabah e-postası gitmeyi sürdürür. E-posta kişinin kayıtlı adresine gider, oturum açmaz; fonksiyonu yalnız sunucu çağırır |
| Mevcut veri | Değişmez |
| Geri alma | `05_rollback.sql`: iki fonksiyon önceki tanımına birebir döner, politika kaldırılır. Veri durağı gerekmez. **C-2 yeniden açılır** |

| Adım | Dosya | Not |
|---|---|---|
| Ön kontrol | `01_preflight.sql` | Yalnız okur; 3–9 TAMAM |
| Durum kaydı | `02_save_state.sql` | Yalnız okur; özetler, yetkiler, sayı |
| Uygulama | `03_apply.sql` | Tek işlem; `site_configs` üzerinde kısa kilit (3 sn'de alınamazsa durur; sonra yeniden denenir); sonda gövde, politika ve yetkileri denetler, tutmazsa geri alır |
| Son kontrol | `04_postflight.sql` | 1–3 ve 6 TAMAM; 4. satır 02 ile aynı |
| Geri alma | `05_rollback.sql` | Önceki tanım |

**Sıra:** `password_flag` 04 TAMAM → taze yedek → 01 (DUR yok) → 02 (sakla) → 03 → 04 → panel duman testi (giriş, ilan listesi,
müşteri listesi). Panel verisi boş gelirse hemen 05.

**Beklenen fark:** `canli_sema_denetimi.sql` iki fonksiyonu (`user_org_ids(text)`, `set_require_admin_mfa(uuid,boolean)`) FARKLI,
`site_configs.site_configs_password_gate` politikasını FAZLA gösterir; bu migration'ın amacıdır.
