# Yapılandırılmış müşteri talep (arama) kriterleri (P2-D, SC)

Kaynak: `supabase/pending/20261222000001_search_criteria.sql`. Sahibin onayı: "KARAYS 3.0 – P2-B Nihai Kabulü ve P2-D Geliştirme Onayı".
**Canlıya uygulama ayrı yazılı onaya tabidir.** Ön koşul: P2-B (sales_pipeline), P2-A, P2-0, L.

## Ne değişir

- Yeni tablolar: `search_criteria` (bir müşteriye birden çok kriter), `search_criteria_locations` (il / ilçe / mahalle),
  `search_criteria_events` (sürüm geçmişi). Yeni sütun: `customers.marketing_consent_at` (yalnız açık onayla yazılır).
- Mevcut müşteri ve talep verisi değişmez. Serbest metin bütçe / konum alanları korunur; otomatik dönüştürme yoktur (panelde
  talepten kullanıcı onaylı dönüştürme).
- Panel: müşteri › Arama kriterleri sekmesi, talep › Kritere dönüştür. Ziyaretçi sitesi: İletişim › "Gayrimenkul arıyorum".
- Paket: üç pakette de açık (`crm.requests`); kısıtlı / askıdaki ofis yeni kriter oluşturamaz ve düzenleyemez, iptal edebilir.

## Sıra

| Adım | Dosya | Ne yapar | Beklenen |
|---|---|---|---|
| 1 | `01_preflight.sql` | Yalnız okur | Hiçbir satırda **DUR** yok |
| 2 | `02_save_state.sql` | Yalnız okur; geri dönüş referansı | Çıktıyı saklayın |
| 3 | `03_apply.sql` | Tek işlem; kendi kontrolünü yapar, tutmazsa her şeyi geri alır | kriter_sayisi 0 (ilk kurulumda; yeniden çalıştırmada mevcut sayı) |
| 4 | `04_postflight.sql` | Yalnız okur | 1–5 **TAMAM**, 6 = 0, 7 ve 8 = 02 |
| — | `05_rollback.sql` | Geri dönüş (gerekirse) | DUR yoksa tek işlemde geri alır |

## Uyarılar

- **Geri dönüşte önce uygulamayı** P2-D öncesi sürüme döndürün (Vercel'de önceki dağıtım), sonra 05'i çalıştırın.
- P2-A runbook'u (`customer_management/03_apply.sql`) sonradan yeniden çalıştırılırsa SC etkilenmez: P2-A fonksiyonları
  değiştirilmedi; birleştirme ve anonimleştirme uyumu ayrı tetikleyicidedir (`customers_search_criteria_follow`).
- Kur dönüşümü yoktur: farklı para birimindeki bütçeler olduğu gibi saklanır ve karşılaştırılmaz (P3).
