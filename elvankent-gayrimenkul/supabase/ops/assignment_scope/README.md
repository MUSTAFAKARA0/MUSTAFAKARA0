# Atama yetkisi: görme ≠ devretme (AS)

`supabase/pending/20270215000001_assignment_scope.sql` — sahip kararı (13.12.2026).

Danışman görünürlüğü **"Tümü"** olan ofiste normal danışman artık yalnız **görür**; başkasının müşterisini, talebini ya da randevusunu
**devredemez**, kendi kaydını havuza bırakamaz. Atamayı serbestçe değiştirmek yalnız **sahip ve yöneticidedir**.

**Değişmeyenler:** havuzdaki (sorumlusuz) kaydı kendine alma ("Tümü" kapsamında doğrudan, "kendi + havuz" kapsamında "Üstlen"),
danışmanın açtığı yeni kaydın kendisine atanması, web formu / otomatik atama, sahip / yönetici devirleri, toplu devir, danışman
çıkarılınca devir, "Yalnız kendi" ve "kendi + havuz" kuralları, bütün görünürlük (RLS) politikaları. Mevcut veri değişmez.

| Adım | Dosya | Not |
|---|---|---|
| Ön kontrol | `01_preflight.sql` | Yalnız okur; 4. satır P2-A tanımını doğrular; 5. satır etkilenen ("Tümü") ofis sayısı |
| Durum kaydı | `02_save_state.sql` | Yalnız okur |
| Uygulama | `03_apply.sql` | Tek işlem (5,1 KB); iki fonksiyon tanımı; tablo kilidi yok |
| Son kontrol | `04_postflight.sql` | 1. satır TAMAM |
| Geri alma | `05_rollback.sql` | `crm_scope_guard` P2-A tanımına birebir döner; veri silmez |

Testler: `tests/security/assignment-scope.test.mjs` (AS-01…07); güncellenen beklentiler CM-13 ve CA-09.
