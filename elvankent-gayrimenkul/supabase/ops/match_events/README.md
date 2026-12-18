# KARAYS Match olayları ve bildirimler (P3-2, ME)

`supabase/pending/20270222000001_match_events.sql` — kesin eşleşme olayları, uygulama içi bildirim, "müşteriye ilettim" / "ilgisiz" işaretleri.

- **Ön koşul:** P3-1 (`match_core`) canlıda. Kural P3-1'deki tek ortak kuraldır; bu adım yalnız kapının tetikleyici zincirinde atlanmasını ekler (istemci için kapı aynen).
- **Tablolar boş başlar:** ilk kurulumda geriye dönük olay ve bildirim YOK. Olay yalnız kurulumdan sonraki ilan / kriter değişikliğinde oluşur.
- **Güvenlik:** istemci tablolara yazamaz; okuma RLS (P2-A görünürlüğü + match.core). Olay üretimi tek amaçlı tanımlayıcı fonksiyondadır ve hiçbir role açık değildir. Kısıtlı ve askıdaki ofiste yeni olay / bildirim yok; kısıtlı ofis okuyabilir, işaret koyamaz.
- **Hata yalıtımı:** olay üretimi hata verirse ilan / kriter kaydı yine başarılı olur, `match_refresh_failures` sayacı artar (kişisel veri yok).
- **Kilit:** tetikleyici eklemek beş tabloda kısa kilit alır; 3 sn içinde alınamazsa hiçbir şey değişmeden durur. Sakin saatte çalıştırın.

| Adım | Dosya | Not |
|---|---|---|
| Ön kontrol | `01_preflight.sql` | Yalnız okur; DUR satırı olmamalı |
| Durum kaydı | `02_save_state.sql` | Yalnız okur; çıktıyı saklayın |
| Uygulama | `03_apply.sql` (41 KB) ya da telefon için `03_parca_1..6.sql` | Tek işlem / parça başına tek işlem; son parça bütünlüğü denetler |
| Son kontrol | `04_postflight.sql` | 1–5. satır TAMAM; 6 = 0 / 0; 7 = 02 ile aynı |
| Geri alma | `05_rollback.sql` | Olay, işaret geçmişi ya da eşleşme bildirimi VARSA DURUR (veri kaybı yok); P5-3 boşluk (`crm_radar_gap`) kuruluysa da DURUR: önce `demand_radar_gap/05_rollback.sql` |

**Yalnız tetikleyiciler (veri varken olay üretimini durdurmak):** `05_rollback.sql`'deki dokuz `drop trigger` satırını tek işlemde çalıştırın. Tablolar, satırlar, işaret geçmişi ve bildirimler korunur; ekranlar mevcut olayları göstermeye devam eder, yeni olay oluşmaz.

Testler: `tests/security/match-events.test.mjs` (ME-01…11, MS-07…13), `tests/e2e/match-events.spec.ts`.
