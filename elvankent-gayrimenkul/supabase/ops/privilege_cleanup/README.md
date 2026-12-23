# Yetki temizliği: istemci rollerinde gereksiz tablo ve sıra yetkileri (PC)

`supabase/pending/20270329000001_privilege_cleanup.sql` — bulgu G-5 (16.12.2026).

Supabase varsayılan yetkileri yeni tabloya ziyaretçi (`anon`) ve oturum açmış kullanıcı (`authenticated`) için bütün yetkileri
verir; eski migration'ların bir kısmı bunları geri almamıştı. RLS satır okuma ve yazmayı engellediği, veri API'si de TRUNCATE
sunmadığı için etki yalnız bu rollerle doğrudan SQL bağlantısı kurabilen biri içindi.

**Kaldırılanlar (canlı envanter, 16.12.2026: toplam 195 yetki):**

- İki rolde bütün tablolarda `TRUNCATE`, `REFERENCES`, `TRIGGER` (127).
- Ziyaretçinin `platform_leads` ve `platform_settings` üzerindeki bütün yetkileri; oturum açmış kullanıcının
  `platform_leads` üzerindeki `INSERT` / `DELETE` yetkisi (12 satırın 6 + 2'si; platform yöneticisinin okuma ve güncelleme
  yetkisi olan 4'ü kalır).
- Ziyaretçinin 20 sıra (sequence) üzerindeki `USAGE` / `SELECT` / `UPDATE` yetkisi (60).

**Kullanım kanıtı:** ziyaretçi formu `submit_platform_lead` (yalnız sunucu), kurumsal profil `public_platform_profile`
fonksiyonuyla çalışır; uygulama `platform_leads` / `platform_settings` tablolarına yalnız sunucu anahtarıyla ya da platform
yöneticisi oturumuyla (okuma, güncelleme) erişir. Ziyaretçi hiçbir tabloya doğrudan satır eklemez.

**Değişmeyenler:** diğer bütün `SELECT / INSERT / UPDATE / DELETE` yetkileri, RLS politikaları, fonksiyon yetkileri,
`service_role`, oturum açmış kullanıcının sıra yetkileri, varsayılan yetkiler. Veri değişmez.

**Bilinçli olarak dokunulmayanlar:** (1) varsayılan yetkiler (default privileges) — yeni tablo yine geniş yetkiyle doğar;
bunu `public.privilege_audit()` ve `tests/security/privileges.test.mjs` yakalar. (2) Oturum açmış kullanıcının sıra
yetkileri (seri kimlikli tablolara ekleme için gerekir). (3) Politikası olmayan tekil yetkiler (ör. `neighborhoods` INSERT).

| Adım | Dosya | Not |
|---|---|---|
| Ön kontrol | `01_preflight.sql` | Yalnız okur; 5. satır önceki durumun envanterle aynı olduğunu doğrular |
| Durum kaydı | `02_save_state.sql` | Yalnız okur |
| Uygulama | `03_apply.sql` | Tek işlem (7,2 KB); dört `revoke`, bir denetim fonksiyonu |
| Son kontrol | `04_postflight.sql` | 1. ve 2. satır TAMAM |
| Geri alma | `05_rollback.sql` | Kaldırılan 195 yetkiyi geri verir (G-5 yeniden oluşur); ziyaretçi rolünün iki platform tablosundaki `MAINTAIN` yetkisi geri gelmez, uygulama bunu kullanmaz; veri değişmez |

Testler: `tests/security/privileges.test.mjs` (PV-01…).
