# KARAYS Match çekirdeği (P3-1, MC)

`supabase/pending/20270208000001_match_core.sql` — yapılandırılmış arama kriteri ↔ yayındaki ilan eşleştirmesi (yalnız okuma).

- **Tek ortak kural:** `_crm_match_pairs`; `crm_match_for_criteria` (müşteriden ilana) ve `crm_match_for_property` (ilandan müşteriye) aynı kuralı çağırır.
- **Güvenlik:** bütün fonksiyonlar çağıran yetkisiyle (security invoker): RLS ve P2-A görünürlüğü (own / own_pool / all) aynen geçerli. Ayrıca `leads.read` izni ve `match.core` paket hakkı (Profesyonel, Kurumsal); askıdaki ofiste kapalı, kısıtlı ofis okuyabilir. Ziyaretçi çalıştıramaz.
- **Yeni tablo yok, veri değişmez, tablo kilidi yok.** Olaylar / bildirimler / "iletildi" P3-2'dedir (ayrı onay).

| Adım | Dosya | Not |
|---|---|---|
| Ön kontrol | `01_preflight.sql` | Yalnız okur; DUR satırı olmamalı |
| Durum kaydı | `02_save_state.sql` | Yalnız okur; çıktıyı saklayın |
| Uygulama | `03_apply.sql` | Tek işlem (13,8 KB); gövde özeti ve yetkiler içeride denetlenir |
| Son kontrol | `04_postflight.sql` | 1. satır TAMAM; 2–3 = 02 ile aynı. Yalnız match_events uygulanmadan ÖNCE geçerlidir: match_events `_crm_match_pairs` gövdesini bilerek değiştirir, sonrasında 1. satırın HATA vermesi beklenir (o noktada match_events/04 esas alınır) |
| Geri alma | `05_rollback.sql` | Yalnız fonksiyonları kaldırır; veri silmez. P5-3 boşluk (`crm_radar_gap`) kuruluysa **DURUR**: önce `demand_radar_gap/05_rollback.sql` |

Uygulama kodu fonksiyon yokken (eski şema) eşleştirme bölümlerinde bilgi gösterir; geçiş sırası serbesttir. Testler: `tests/security/match-core.test.mjs` (MA-01…12, MS-01…06), `tests/e2e/match.spec.ts` (MU-01…06).
