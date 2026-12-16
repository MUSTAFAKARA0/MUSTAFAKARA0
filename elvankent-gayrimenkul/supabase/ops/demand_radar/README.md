# Talep Radar (P5-1, DR)

Kaynak: `supabase/pending/20270510000001_demand_radar.sql`. Sahip: "P5 kodlamasına başla" (16.12.2026); açık kararlarda plan varsayılanları
(OD-1…OD-16, sabah raporunda onaya sunulur). **Canlıya uygulama ayrı yazılı onaya tabidir.** Ön koşul: search_criteria (P2-D) ve
crm_analytics (P2-E: `_crm_an_window`, `_crm_an_stat`).

## Ne değişir

- Yalnız OKUMA fonksiyonları: `crm_radar` (anlık bölgesel talep, arz, profil) ve `crm_radar_trend` (yeni / karşılanan / iptal
  zaman serisi) + yardımcılar `_crm_radar_gate`, `_crm_radar_cell`, `_crm_radar_filters`, `_crm_radar_active`. Hepsi
  **SECURITY INVOKER**, boş search_path: satırlar çağıranın RLS'inden geçer (danışman own / own_pool / all aynen).
- Yeni paket anahtarı `analytics.demand` (Profesyonel + Kurumsal): bir katalog satırı + iki paket satırı.
- **Yeni tablo, görünüm, politika, indeks YOK; mevcut veri değişmez; tablo kilidi alınmaz.**
- Kişisel veri yok: çıktıda müşteri / kriter kimliği, ad, iletişim, başlık, not bulunmaz. k = 5: kırılmış hücrede 1–4 müşteri
  bastırılır (fonksiyon çıktısında; arayüz ve CSV atlayamaz).

## Sıra

| Adım | Dosya | Ne yapar | Beklenen |
|---|---|---|---|
| 1 | `01_preflight.sql` | Yalnız okur | Hiçbir satırda **DUR** yok |
| 2 | `02_save_state.sql` | Yalnız okur; geri dönüş referansı | Çıktıyı saklayın |
| 3 | `03_apply.sql` | Tek işlem; kendi kontrolünü yapar (sayı, invoker, yetkiler, gövde özeti), tutmazsa geri alır | paket_satiri = 02 + 2 |
| 3 (telefon) | `03_parca_1…3.sql` | Aynı gövde, sırayla; her parça tek işlem; son parça bütünlük kontrolü | Son parçada paket_satiri = 02 + 2 |
| 4 | `04_postflight.sql` | Yalnız okur | 1–4 **TAMAM**; 5 = 02 + 2; 6 = 02 + 1; 7–8 = 02 |
| — | `05_rollback.sql` | Geri dönüş (gerekirse) | Ofise özel `analytics.demand` hakkı varsa **DURUR**; yoksa fonksiyonları, paket ve katalog satırlarını siler |

## Kilit ve performans

Fonksiyon oluşturma tablo kilidi almaz; `plan_features` / `feature_catalog` satır eklemesi anlıktır. İndeks eklenmez: yerel
M ölçeğinde (5.000 etkin kriter, ~10.000 konum, 2.000 yayında ilan) `crm_radar` ve `crm_radar_trend` (366 gün) p95 ≤ 500 ms
(sahip ve own danışman; ölçüm P5-1 raporunda). Fonksiyonlar yalnız sekme açıldığında çalışır.

## Kayıt

`supabase/ops/canli_sema_tespiti.sql` satırı: bu dosya **64** numarayla eklendi (main'de son bekleyen 63). Açık PR'lar G-4
(member_invites) ve G-5 (privilege_cleanup) da 64 / 65'i bekliyor; birleştirme sırasında numaralar yeniden sıralanmalı
(KT-02 numaraların ardışık olmasını ister; DR, G-4 ve G-5'ten sonra birleşirse **66** olur).
