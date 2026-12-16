# Ekip yönetimi: yönetici başka yöneticiyi yönetemez (MG)

`supabase/pending/20270315000001_member_admin_guard.sql` — sahip kararı (16.12.2026), bulgu G-3.

Hedef üye **yönetici** ise rolünü düşürmek, onu devre dışı bırakmak ve ofisten çıkarmak yalnız **ofis sahibindedir**. Kural
veritabanındadır (tetikleyici): panel dışından doğrudan veri API'siyle yapılan denemeler de reddedilir (`admin_peer_forbidden`).

**Değişmeyenler:** sahip satırlarının korunması, kişinin kendi üyeliğini değiştirememesi, plan limiti; yöneticinin danışman /
editör / izleyici üyeleri yönetmesi; ofis açılışı, davet kabulü ve diğer sistem yolları; KARAYS süper yöneticisi; ofis silinirken
zincirleme silme. Sahiplik devri ayrı süreçtir. Mevcut veri değişmez.

| Adım | Dosya | Not |
|---|---|---|
| Ön kontrol | `01_preflight.sql` | Yalnız okur; 6. satır kuralın fiilen etkilediği ofis sayısı |
| Durum kaydı | `02_save_state.sql` | Yalnız okur |
| Uygulama | `03_apply.sql` | Tek işlem (4,5 KB); bir fonksiyon, bir tetikleyici |
| Son kontrol | `04_postflight.sql` | 1. satır TAMAM |
| Geri alma | `05_rollback.sql` | Tetikleyici ve fonksiyon kaldırılır (açık yeniden oluşur); veri silmez |

Testler: `tests/security/member-admin-guard.test.mjs` (MG-01…11).
