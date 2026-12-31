# Talep Radar listesi (DRL)

Kaynak: `supabase/pending/20270626000001_demand_radar_list.sql`. **Canlıya uygulama ayrı yazılı onaya tabidir.** Ön koşul: `demand_radar` ve KARAYS Match (`match_core` + `match_events`).

## Ne değişir

- Tek OKUMA fonksiyonu: `crm_radar_customers(org, filters, cell, from, to, limit, offset)` — Talep Radar'daki tek bir sayıyı oluşturan
  müşterilerin sayısı ve kimlikleri. Radar'daki sayılar bu fonksiyon varken listeye bağlantı olur.
- **SECURITY INVOKER**, stable, boş search_path: satırlar çağıranın RLS'inden geçer; danışman görme yetkisi olmayan müşterinin
  kimliğini de sayısını da almaz. Kapılar Radar ile aynıdır.
- **Yeni tablo, indeks, politika, paket anahtarı YOK; veri ve mevcut fonksiyonlar değişmez.**

## Sıra

| Adım | Dosya | Ne yapar | Beklenen |
|---|---|---|---|
| 1 | `01_preflight.sql` | Yalnız okur | Hiçbir satırda **DUR** yok |
| 2 | `02_save_state.sql` | Yalnız okur; geri dönüş referansı | Çıktıyı saklayın |
| 3 | `03_apply.sql` | Tek işlem; kendi kontrolünü yapar, tutmazsa geri alır | crm_radar_customers_var = true; paket_satiri = 02 |
| 4 | `04_postflight.sql` | Yalnız okur | 1–4 **TAMAM**; 5–7 = 02 |
| — | `05_rollback.sql` | Geri dönüş (gerekirse) | Fonksiyonu siler; veri yok, DURMAZ |

Uygulama bu paket olmadan da çalışır: sayılar bağlantısız görünür. `demand_radar` ya da `match_core` geri alınacaksa önce bu 05
çalıştırılır (fonksiyon onlara dayanır). Fonksiyon oluşturma tablo kilidi almaz.
