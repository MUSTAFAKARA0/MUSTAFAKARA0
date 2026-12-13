# Etkinlik kaydı bütünlüğü ve talep devri kaydı (P2-E, AI)

Kaynak: `supabase/pending/20270115000001_activity_integrity.sql`. Sahip onayı (13.12): talep devri kaydı ve etkinlik güvenliği düzeltmeleri. **Canlıya uygulama ayrı yazılı onaya tabidir.** Ön koşul: P2-C2.

## Ne değişir

- **Güvenlik düzeltmesi:** panelden eklenen etkinlikte kaydeden kişi, zaman ve üst veri veritabanında zorlanır; istemci yalnız not / arama / WhatsApp / e-posta / görüşme ekleyebilir. (Açık yerel testte gösterildi: AI-01…03.)
- **Devir kaydı:** talep sorumlusu gerçekten değiştiğinde aynı işlemde etkinlik geçmişine 'system' kaydı yazılır. Kullanıcısız işlem 'Sistem' olarak kaydedilir. Geriye dönük kayıt üretilmez.
- Yürürlük anı `platform_settings.activity_integrity_since` (analitik bundan önceki temasları "doğrulanmamış" işaretler).
- Mevcut veri DEĞİŞMEZ. Yeni tablo yok.

## Sıra

| Adım | Dosya | Ne yapar | Beklenen |
|---|---|---|---|
| 1 | `01_preflight.sql` | Yalnız okur | Hiçbir satırda **DUR** yok |
| 2 | `02_save_state.sql` | Yalnız okur | Çıktıyı saklayın |
| 3 | `03_apply.sql` | Tek işlem, kendi kontrolü | etkinlik_sayisi = 02 |
| 4 | `04_postflight.sql` | Yalnız okur | 1–3 **TAMAM**, 4–5 = 02 |
| — | `05_rollback.sql` | Yalnız devir tetikleyicisini kaldırır | Güvenlik kuralı ve kayıtlar kalır |

## Kilit etkisi

Tetikleyici oluşturma `leads` ve `lead_activities` üzerinde kısa süreli ACCESS EXCLUSIVE / SHARE ROW EXCLUSIVE kilit alır (`lock_timeout 3s`). Canlıda tablolar küçük; saniyenin altında beklenir. "lock timeout" (55P03) alınırsa hiçbir şey değişmemiştir; birkaç dakika sonra yeniden çalıştırın.
